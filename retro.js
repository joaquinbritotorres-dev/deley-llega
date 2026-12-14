// "Si el bot nuevo hubiera estado": revisa hacia atrás cada pedido devuelto y decide, con reglas estrictas,
// si las funciones nuevas lo habrían salvado. Solo cuenta lo que se puede señalar con los mensajes y estados
// que ya están guardados; ante la duda, no se cuenta. No devuelve nombres, teléfonos ni textos de las clientas.

import { tipoNovedad } from './novedades.js';
import { direccionDebil } from './validar.js';

const H = 3600 * 1000;
const sinTildes = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Ya no lo quería, no tenía la plata o pidió cancelar: eso no lo arregla el bot
const NEGATIVO = /\b(no (lo )?quiero|ya no (lo )?quiero|no muchas gracias|no gracias|cancel\w*|no tengo (la )?plata|no tengo dinero|no tengo para|no me interesa|devuelvan|no lo voy a recibir|no voy a recibir|no (lo )?recib\w*|desisto|ya no)\b/;
// Le llegó otro producto o hubo una confusión de producto: tampoco
const OTRO_PRODUCTO = /(no me trajeron lo que|no es lo que (ped|orden)|no era lo que|otro producto|producto equivocado|me trajeron (otra|otro|eso)|yo ped[ií] (una|un) )/;
// Dio una salida: otro día, una hora, otra dirección, que sí va a estar, o que quiere recibirlo
const SALIDA = /\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo|manana|pasado manana|\d{1,2} de [a-z]+|horario|a las \d+|otra direccion|otra direcion|entregar(me)? (en|el|la)|me lo (puede|pueden|pude|pudo) (entregar|traer|dejar)|si estare|si estoy|si puedo|ya estoy|lo recibe|traigan|volver a (intentar|traer))\b/;
const BOTON_SALIDA = /^(si, manana|si, estare|hoy no puedo|corregir datos|recibe otra persona|otro dia|lo retiro en oficina|lo retiro|a mi casa|si, otro dia)$/;

// Analiza un pedido devuelto. msgs: [{ sentido, tipo, texto, creado_en }] en orden; cierre: cuándo se devolvió;
// dup: { repetido: bool } si había otro pedido con el mismo teléfono despachado en los 7 días previos.
export function analizarDevuelto(p, msgs, cierre, dup) {
  const novedades = msgs.filter((m) => m.sentido !== 'in' && /novedad/.test(m.tipo || ''));
  const motivos = novedades.map((m) => (String(m.texto || '').match(/Nos dijeron: ([^.]*)/) || [])[1]).filter(Boolean);
  const tipo = motivos.length ? tipoNovedad(motivos[0]) : null;
  const primera = novedades.length ? Math.min(...novedades.map((m) => m.creado_en)) : null;
  const entrantes = msgs.filter((m) => m.sentido === 'in' && ['texto', 'boton'].includes(m.tipo));
  const todoLoQueDijo = sinTildes(entrantes.map((m) => m.texto).join(' \n '));
  const base = { num: p.num, real: 'DEVUELTO', tipo, tuvoNovedad: novedades.length > 0, salvable: false };

  if (OTRO_PRODUCTO.test(todoLoQueDijo)) return { ...base, regla: 'otro_producto', motivo: 'Le llegó otro producto o hubo una confusión de producto: eso no lo arregla el bot.' };
  const despues = primera ? entrantes.filter((m) => m.creado_en > primera) : [];
  const negativo = despues.find((m) => NEGATIVO.test(sinTildes(m.texto)));
  if (negativo) return { ...base, regla: 'no_queria', motivo: 'Después de la novedad dijo que ya no lo quería o que no tenía la plata.' };

  if (dup && dup.repetido) return { ...base, salvable: true, regla: 'duplicado', motivo: 'Era un pedido repetido y los dos se despacharon: el bot nuevo le preguntaba antes de crear la segunda orden.' };

  if (tipo === 'direccion' && direccionDebil(p.direccion)) return { ...base, salvable: true, regla: 'direccion', motivo: 'Novedad por dirección y la dirección no tenía calle: el bot nuevo pedía la calle y una referencia antes de despachar.' };

  const salida = despues.find((m) => {
    const t = sinTildes(m.texto).trim();
    return m.tipo === 'boton' ? BOTON_SALIDA.test(t) : SALIDA.test(t);
  });
  if (salida && cierre && cierre - salida.creado_en >= 4 * H) {
    const horas = Math.round((cierre - salida.creado_en) / H);
    return { ...base, salvable: true, regla: 'respondio_a_tiempo', horasAntes: horas, motivo: `Dio una salida (otro día, una hora u otra dirección) ${horas >= 48 ? Math.round(horas / 24) + ' días' : horas + ' h'} antes de la devolución: el bot nuevo dejaba la solución lista para Dropi y el guardián te avisaba a las 2 h.` };
  }
  if (salida) return { ...base, regla: 'respondio_tarde', motivo: 'Respondió, pero menos de 4 h antes de que se creara la devolución.' };
  if (!novedades.length) return { ...base, regla: 'sin_novedad', motivo: 'No hay registro de la novedad en el bot.' };
  if (!despues.length) return { ...base, regla: 'sin_respuesta', motivo: 'Nunca respondió a la novedad.' };
  return { ...base, regla: 'sin_salida', motivo: 'Respondió, pero sin dar una salida clara.' };
}

// Corre el análisis sobre los pedidos cerrados de D1. filtro: el SQL que saca los pedidos de prueba (alias p).
// hasta: solo pedidos hechos antes de esa fecha (ms), para que "antes del bot nuevo" no mezcle pedidos nuevos
export async function analisisRetro(env, filtro = '1=1', hasta = null) {
  const ped = await env.DB.prepare(`SELECT p.id, p.num, p.estado, p.telefono, p.direccion, p.creado_en, p.dropi_check,
      (SELECT t FROM cierres c WHERE c.pedido_id=p.id) cierre
    FROM pedidos p WHERE p.estado IN ('ENTREGADO','DEVUELTO') AND ${filtro} AND p.creado_en < ? ORDER BY p.creado_en`).bind(hasta || 8.64e15).all();
  const filas = [];
  let entregados = 0, devueltos = 0;
  for (const p of ped.results || []) {
    if (p.estado === 'ENTREGADO') { entregados++; continue; }
    devueltos++;
    const m = await env.DB.prepare(`SELECT sentido, tipo, texto, creado_en FROM mensajes WHERE pedido_id=? ORDER BY creado_en, id`).bind(p.id).all();
    const otro = p.telefono ? await env.DB.prepare(`SELECT 1 FROM pedidos q WHERE q.telefono=? AND q.id<>? AND q.estado NOT IN ('CHAT','CANCELADO')
        AND q.dropi_id IS NOT NULL AND q.dropi_id NOT IN ('', 'creada', 'creando') AND q.creado_en BETWEEN ? AND ? LIMIT 1`).bind(p.telefono, p.id, p.creado_en - 7 * 24 * H, p.creado_en).first() : null;
    filas.push(analizarDevuelto(p, m.results || [], p.cierre || p.dropi_check, { repetido: !!otro }));
  }
  const salvables = filas.filter((f) => f.salvable).length;
  const conNovedad = filas.filter((f) => f.tuvoNovedad).length;
  const cerradas = entregados + devueltos;
  return {
    entregados, devueltos, salvables, conNovedad, filas,
    tasaReal: cerradas ? entregados / cerradas : null,
    tasaConBot: cerradas ? (entregados + salvables) / cerradas : null,
  };
}

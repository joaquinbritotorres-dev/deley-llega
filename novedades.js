// Guardián de novedades: cuenta regresiva de 4 h desde que aparece una novedad, alertas a las 2 h y a las 3 h,
// la salida que corresponde según el tipo, y el texto exacto para pegar en Dropi.
// La transportadora suele crear la devolución antes del plazo oficial; una vez creada ya no se puede salvar.

const H = 3600 * 1000;
export const LIMITE_H = 4;
const ALERTAS = [[2, 1], [3, 2], [4, 4]]; // [horas, bit]
const sinTildes = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);

const listas = new WeakSet();
export async function tablaNovedades(env) {
  if (listas.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS novedades (id INTEGER PRIMARY KEY AUTOINCREMENT, pedido_id TEXT, inicio INTEGER, motivo TEXT, tipo TEXT,
      estado TEXT DEFAULT 'abierta', alertas INTEGER DEFAULT 0, resuelta_en INTEGER)`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_novedades_estado ON novedades(estado, inicio)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_novedades_pedido ON novedades(pedido_id)'),
  ]);
  listas.add(env.DB);
}

// Tipo de novedad según lo que dijo la transportadora
export function tipoNovedad(motivo) {
  const s = sinTildes(motivo);
  if (/devoluci|existe una devolucion/.test(s)) return 'devolucion';
  if (/oficina|agencia|retiro|retirar|bodega|punto de entrega/.test(s)) return 'oficina';
  if (/rechaz|no (lo )?quiere|no acepta|desiste|no lo recibe|no desea|cancel/.test(s)) return 'rechaza';
  if (/no contest|no respond|no atiende|apagado|fuera de servicio|buzon|numero (equivocado|errado|incorrecto|no existe)|telefono (errado|incorrecto|equivocado)|no se (pudo|logro) (contactar|comunicar)|sin contacto|incomunicad/.test(s)) return 'no_contesta';
  if (/direcci|domicilio|no existe|incomplet|no (se )?ubica|no (se )?encuentra la|no localiza|zona|sector|calle|referencia|nomenclatura/.test(s)) return 'direccion';
  if (/ausente|nadie|cerrad|no se encuentra|no estaba|no esta/.test(s)) return 'ausente';
  return 'otro';
}

// Qué se le dice a ella según el tipo (cuando la ventana de 24 h está abierta) y qué botones se le dan
export function preguntaPorTipo(tipo, n, datos = {}) {
  const transp = datos.transportadora ? ` de ${datos.transportadora}` : ' de la transportadora';
  switch (tipo) {
    case 'oficina':
      return { texto: `${n}, tu paquete está en la oficina${transp}${datos.ciudad ? ' en ' + datos.ciudad : ''} 📦 ¿Lo puedes retirar ahí o prefieres que te lo lleven a la casa?`, botones: [['NOV_RETIRA', 'Lo retiro'], ['NOV_DOMICILIO', 'A mi casa']] };
    case 'no_contesta':
      return { texto: `${n}, el mensajero te llamó y no pudo comunicarse 😕 ¿Nos pasas un número donde te contesten seguro? Así lo vuelve a intentar.` };
    case 'direccion':
      return { texto: `${n}, el mensajero no encontró tu dirección 😕 ¿Me escribes la calle principal, la que cruza y una referencia (un local, un parque, el color de la casa)?` };
    case 'rechaza':
      return { texto: `${n}, nos dijeron que no se pudo entregar tu pedido. ¿Pasó algo? Si quieres, te lo volvemos a llevar otro día 😊`, botones: [['NOV_OTRO_DIA', 'Sí, otro día'], ['CANCELAR', 'Ya no lo quiero']] };
    default:
      return null;
  }
}

export async function abrirNovedad(env, pedidoId, motivo, ahora = Date.now()) {
  await tablaNovedades(env);
  const ya = await env.DB.prepare(`SELECT id, inicio FROM novedades WHERE pedido_id=? AND estado='abierta'`).bind(pedidoId).first();
  if (ya) return { id: ya.id, inicio: ya.inicio, tipo: tipoNovedad(motivo), nueva: false };
  const tipo = tipoNovedad(motivo);
  const r = await env.DB.prepare('INSERT INTO novedades (pedido_id, inicio, motivo, tipo) VALUES (?, ?, ?, ?)').bind(pedidoId, ahora, String(motivo || '').slice(0, 300), tipo).run();
  return { id: r.meta && r.meta.last_row_id, inicio: ahora, tipo, nueva: true };
}

// Cuando el pedido cambia de estado: la novedad abierta se cierra según cómo terminó.
// ENTREGADO → salvada, DEVUELTO → perdida, vuelve a reparto o a despachado → resuelta (sigue contando para salvada cuando se entregue).
export async function alCambiarEstado(env, pedidoId, estado, ahora = Date.now()) {
  await tablaNovedades(env);
  if (estado === 'ENTREGADO') {
    const r = await env.DB.prepare(`UPDATE novedades SET estado='salvada', resuelta_en=COALESCE(resuelta_en, ?) WHERE pedido_id=? AND estado IN ('abierta','resuelta')`).bind(ahora, pedidoId).run();
    return r.meta && r.meta.changes ? 'salvada' : null;
  }
  if (estado === 'DEVUELTO') {
    const r = await env.DB.prepare(`UPDATE novedades SET estado='perdida', resuelta_en=COALESCE(resuelta_en, ?) WHERE pedido_id=? AND estado IN ('abierta','resuelta')`).bind(ahora, pedidoId).run();
    return r.meta && r.meta.changes ? 'perdida' : null;
  }
  if (['EN_REPARTO', 'DESPACHADO'].includes(estado)) {
    await resolverNovedad(env, pedidoId, ahora);
  }
  return null;
}

// Yo la solucioné en Dropi (botón en Telegram, o Dropi dice "novedad solucionada")
export async function resolverNovedad(env, pedidoId, ahora = Date.now()) {
  await tablaNovedades(env);
  const r = await env.DB.prepare(`UPDATE novedades SET estado='resuelta', resuelta_en=? WHERE pedido_id=? AND estado='abierta'`).bind(ahora, pedidoId).run();
  return !!(r.meta && r.meta.changes);
}

// Novedades abiertas que tienen que avisar ahora (2 h, 3 h o el límite de 4 h). Marca la alerta como dada.
export async function alertasPendientes(env, ahora = Date.now()) {
  await tablaNovedades(env);
  const r = await env.DB.prepare(`SELECT * FROM novedades WHERE estado='abierta' AND inicio<=? ORDER BY inicio`).bind(ahora - 2 * H).all();
  const out = [];
  for (const n of r.results || []) {
    const horas = (ahora - n.inicio) / H;
    // la alerta más alta que corresponde y todavía no se dio (si el cron estuvo parado, no manda las tres juntas)
    const toca = ALERTAS.filter(([h, bit]) => horas >= h && !(n.alertas & bit)).pop();
    if (!toca) continue;
    const bits = ALERTAS.filter(([h]) => h <= toca[0]).reduce((s, [, b]) => s | b, n.alertas);
    await env.DB.prepare('UPDATE novedades SET alertas=? WHERE id=?').bind(bits, n.id).run();
    out.push({ ...n, horas: toca[0], vence: n.inicio + LIMITE_H * H });
  }
  return out;
}

export async function abiertas(env) {
  await tablaNovedades(env);
  const r = await env.DB.prepare(`SELECT * FROM novedades WHERE estado='abierta' ORDER BY inicio`).all();
  return (r.results || []).map((n) => ({ ...n, vence: n.inicio + LIMITE_H * H }));
}

/* ---------- textos ---------- */

// Hora de Ecuador (UTC-5) y la de Joaquín en Shanghái (UTC+8)
export function horaDoble(ts) {
  const f = (off) => new Date(ts + off * H).toISOString().slice(11, 16);
  return `${f(-5)} Ecuador · ${f(8)} China`;
}

export function faltaTexto(vence, ahora) {
  const min = Math.round((vence - ahora) / 60000);
  if (min <= 0) return `venció hace ${fmtMin(-min)}`;
  return `quedan ${fmtMin(min)}`;
}
function fmtMin(m) {
  return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}` : `${m} min`;
}

// El nombre exacto de la orden en Dropi (con tildes), sacado de la respuesta de get_order
export function nombreDeOrden(r) {
  const cands = [r, r && r.objects, r && r.data, r && r.order].flatMap((x) => (Array.isArray(x) ? x : [x])).filter((x) => x && typeof x === 'object');
  for (const o of cands) {
    const n = [o.name, o.surname].filter((x) => typeof x === 'string' && x.trim()).join(' ').trim();
    if (n) return n.replace(/\s+/g, ' ');
    if (typeof o.customer_name === 'string' && o.customer_name.trim()) return o.customer_name.trim();
  }
  return '';
}

const SOLUCION_POR_TIPO = {
  oficina: 'Cliente retira en oficina',
  no_contesta: 'Volver a intentar la entrega; cliente atenta al teléfono',
  direccion: 'Volver a intentar con la dirección corregida',
  rechaza: 'Volver a intentar otro día; cliente sí lo recibe',
  ausente: 'Volver a intentar la entrega',
  otro: 'Volver a intentar la entrega',
};

// Bloque para copiar y pegar en Dropi → Solucionar novedad. El nombre tiene que ser el de la orden, con tildes.
export function textoParaDropi({ solucion, tipo, nombre, direccion, ciudad, celular }) {
  const l = ['<b>Para pegar en Dropi (Solucionar novedad):</b>'];
  l.push(`Solución: <code>${esc(solucion || SOLUCION_POR_TIPO[tipo] || SOLUCION_POR_TIPO.otro)}</code>`);
  l.push(`Nombre: <code>${esc(nombre || '')}</code>${nombre ? '' : ' (no lo tengo: cópialo de la orden)'}`);
  if (direccion) l.push(`Dirección: <code>${esc(direccion)}${ciudad ? ', ' + esc(ciudad) : ''}</code>`);
  if (celular) l.push(`Celular: <code>${esc(celular)}</code>`);
  return l.join('\n');
}

export function textoAlerta(n, p, ahora) {
  const quien = `#${p.num || '?'} ${esc(String(p.nombre || '').split(/\s+/)[0] || '')}`;
  const cuando = n.horas >= LIMITE_H
    ? `⛔ <b>Novedad ${quien}: pasó el límite de ${LIMITE_H} h</b> sin solución. Si Dropi todavía deja solucionarla, hazlo ya.`
    : `⏳ <b>Novedad ${quien}: ${n.horas} h sin solución</b> · ${faltaTexto(n.vence, ahora)} (vence ${horaDoble(n.vence)})`;
  return `${cuando}\nMotivo: ${esc(n.motivo || '-')}`;
}

// Lista para el resumen de la mañana: primero las que están por vencer (o ya vencieron)
export function textoResumenNovedades(lista, ahora) {
  if (!lista.length) return '✅ Sin novedades abiertas.';
  const orden = [...lista].sort((a, b) => a.vence - b.vence);
  return [`🚨 <b>Novedades abiertas (${lista.length})</b>, primero las que vencen:`, ...orden.map((n) => `• #${n.num || '?'} ${esc(n.tipo)} — ${faltaTexto(n.vence, ahora)} · ${esc(String(n.motivo || '').slice(0, 60))}`)].join('\n');
}

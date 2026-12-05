// Abono inteligente: cuánto descuento darle a una clienta por abonar, según su huella de Dropi y mis números,
// y la revisión con IA de la foto del comprobante.

const redondear = (x) => Math.floor(x * 2 + 1e-9) / 2; // hacia abajo, de 0,50 en 0,50

// Ganancia esperada de un pedido:
//   sin abono: q·G − (1−q)·F                 (si se devuelve, pierdo el flete)
//   con abono: q1·(G − D) − (1−q1)·(F − A)   (si igual se devuelve, el abono cubre parte del flete)
// El descuento D nunca pasa de lo que me ahorra el abono (con abono − sin abono ≥ 0) ni del tope.
// q: tasa de entrega de su huella (0 a 1). G: mi ganancia si se entrega. F: flete de devolución. A: monto del abono.
// q1: entrega de los pedidos con abono (quien paga antes casi siempre recibe).
export function calcularDescuento({ entrega, ganancia, flete, abono, entregaConAbono = 0.95, tope = Infinity, minimo = 1 }) {
  const q = Math.min(1, Math.max(0, Number(entrega)));
  const G = Number(ganancia), F = Number(flete), A = Number(abono), q1 = Math.min(1, Math.max(q, Number(entregaConAbono)));
  if (![q, G, F, A, q1].every((x) => isFinite(x))) return { descuento: null, motivo: 'faltan datos' };
  const sinAbono = q * G - (1 - q) * F;
  const conAbonoSinDescuento = q1 * G - (1 - q1) * Math.max(0, F - A);
  const ahorro = conAbonoSinDescuento - sinAbono;
  const maximo = q1 > 0 ? ahorro / q1 : 0; // el D con el que las dos ganancias quedan iguales
  let descuento = redondear(Math.min(maximo, Number(tope)));
  if (!(descuento >= minimo)) descuento = 0;
  return { descuento, maximo: Math.max(0, maximo), ahorro, sinAbono, conAbono: conAbonoSinDescuento - q1 * descuento };
}

// Lo que se le pide a la IA que lea de la foto
export const PROMPT_COMPROBANTE =
  'Mira la imagen. Si es un comprobante de transferencia o depósito bancario de Ecuador, responde SOLO un JSON con: ' +
  'es_comprobante (true/false), monto (número, en dólares), fecha (AAAA-MM-DD), cuenta_destino (el número de la cuenta que recibe, tal como aparece, aunque esté con asteriscos), ' +
  'banco_destino, titular_destino. Si algo no se lee, déjalo vacío. No inventes nada.';

// Compara lo que leyó la IA con lo esperado. Solo se acepta si cuadran monto, fecha y cuenta.
// esperado: { monto, cuenta, desde (ms), hasta (ms) }
export function revisarComprobante(leido, esperado) {
  const problemas = [];
  if (!leido || leido.es_comprobante === false) return { ok: false, problemas: ['no parece un comprobante de transferencia'] };
  const monto = Number(String(leido.monto ?? '').replace(',', '.'));
  if (!isFinite(monto) || monto <= 0) problemas.push('no se lee el monto');
  else if (monto + 0.009 < Number(esperado.monto)) problemas.push(`el monto es $${monto.toFixed(2)} y el abono es $${Number(esperado.monto).toFixed(2)}`);
  const t = Date.parse(String(leido.fecha || '') + 'T12:00:00-05:00');
  if (!isFinite(t)) problemas.push('no se lee la fecha');
  else if (t < esperado.desde - 36 * 3600e3 || t > esperado.hasta + 36 * 3600e3) problemas.push(`la fecha (${leido.fecha}) no es de estos días`);
  const cuenta = String(leido.cuenta_destino || '').replace(/[^\d*xX]/g, '');
  const mia = String(esperado.cuenta || '').replace(/\D/g, '');
  const ult = mia.slice(-4);
  const digitos = cuenta.replace(/\D/g, '');
  if (!digitos) problemas.push('no se lee la cuenta de destino');
  else if (!ult || !digitos.endsWith(ult.slice(-Math.min(4, digitos.length)))) problemas.push('la cuenta de destino no es la mía');
  else if (digitos.length < 3) problemas.push('la cuenta de destino se lee muy poco');
  return { ok: problemas.length === 0, problemas, monto: isFinite(monto) ? monto : null };
}

// /abono en Telegram: ver y cambiar los números con los que se calcula el descuento, y simular.
export async function comandoAbono(env, texto, { monto, productos }) {
  const leer = async (k) => { const r = await env.DB.prepare('SELECT valor FROM ajustes WHERE clave=?').bind(k).first(); return r ? r.valor : null; };
  const poner = (k, v) => env.DB.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind(k, String(v)).run();
  const partes = String(texto || '').trim().split(/\s+/).slice(1);
  const [que = '', a = '', b = ''] = partes.map((x) => x.toLowerCase());
  const num = (x) => Number(String(x).replace(',', '.').replace('%', ''));
  if (que === 'ganancia' && productos.includes(a) && num(b) > 0) { await poner('ganancia:' + a, num(b)); }
  else if (que === 'tope' && num(a) >= 0) await poner('abono_tope', num(a));
  else if (que === 'flete' && num(a) > 0) await poner('flete_devolucion', num(a));
  else if (que === 'base' && num(a) > 0) await poner('entrega_base', num(a) > 1 ? num(a) / 100 : num(a));
  else if (que === 'conabono' && num(a) > 0) await poner('entrega_con_abono', num(a) > 1 ? num(a) / 100 : num(a));
  else if (que && que !== 'ver') return 'Así:\n/abono ganancia cepillo 12\n/abono tope 5\n/abono flete 5.5\n/abono base 75 (entrega cuando no hay huella)\n/abono conabono 95 (entrega de los que abonan)';
  const conf = {
    flete: Number(await leer('flete_devolucion')) || 5.5,
    tope: (await leer('abono_tope')) != null ? Number(await leer('abono_tope')) : Number(monto),
    base: Number(await leer('entrega_base')) || 0.75,
    conAbono: Number(await leer('entrega_con_abono')) || 0.95,
  };
  const l = [`<b>Abono inteligente</b> (abono de $${Number(monto).toFixed(2)})`, `Flete de devolución $${conf.flete.toFixed(2)} · tope de descuento $${conf.tope.toFixed(2)} · entrega con abono ${Math.round(conf.conAbono * 100)} %`];
  for (const p of productos) {
    const g = Number(await leer('ganancia:' + p));
    if (!(g > 0)) { l.push(`\n<b>${p}</b>: falta tu ganancia → /abono ganancia ${p} 12 (mientras, uso el descuento fijo)`); continue; }
    l.push(`\n<b>${p}</b> (ganas $${g.toFixed(2)} por entrega). Descuento según la huella:`);
    for (const q of [0.3, 0.5, 0.7, 0.85, 0.95]) {
      const r = calcularDescuento({ entrega: q, ganancia: g, flete: conf.flete, abono: monto, entregaConAbono: conf.conAbono, tope: conf.tope });
      l.push(`  entrega ${Math.round(q * 100)} % → ${r.descuento ? '$' + r.descuento.toFixed(2) : 'sin descuento'} (te ahorra hasta $${r.maximo.toFixed(2)})`);
    }
  }
  return l.join('\n');
}

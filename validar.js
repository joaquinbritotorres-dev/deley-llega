// Revisiones para que no salgan pedidos con errores: teléfono, duplicados y dirección.
// Funciones puras (sin red ni base), para poder probarlas solas.

const sinTildes = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Celular de Ecuador en cualquier forma (+593, 593, 00593, 09..., 9 dígitos sin el 0, con espacios o guiones).
// Devuelve { wa: '5939XXXXXXXX', local: '09XXXXXXXX' } o null si no es un celular válido.
export function telefonoEc(t) {
  let n = String(t || '').replace(/\D/g, '');
  if (n.startsWith('00')) n = n.slice(2);
  if (n.startsWith('593')) n = n.slice(3);
  if (n.startsWith('0')) n = n.slice(1);
  if (!/^9\d{8}$/.test(n)) return null;
  return { wa: '593' + n, local: '0' + n };
}

// Un celular cortado (por ejemplo, 7 dígitos) que coincide con el final o el inicio del número desde el que escribe.
// Sirve para unir un pedido de la web con teléfono malo al WhatsApp de la clienta.
export function telefonoParecido(malo, wa) {
  const d = String(malo || '').replace(/\D/g, '').replace(/^(00)?593/, '').replace(/^0/, '');
  const w = telefonoEc(wa);
  if (!w || d.length < 6 || d.length >= 9) return false;
  const local = w.local.slice(1); // 9 dígitos
  return local.startsWith(d) || local.endsWith(d);
}

// El mensaje no es una dirección: es una pregunta, una respuesta corta o algo que no se puede mandar al mensajero.
// Error del pedido #38: «en cuanto tiempo me llega» se guardó como calle.
const PREGUNTA = /^(en\s+)?(cuant[oa]s?|cuando|como|donde|que|qu[eé]|por\s*que|porque|a\s+que|hasta\s+cuando|puedo|se\s+puede|me\s+(llega|llegaria|demora|puede)|llega|demora|hay|tienen|tiene|es\s+original|sirve|funciona|cual|y\s+si|ya\s+(salio|lo\s+enviaron|me\s+lo)|todavia|aun)\b/;
const TEMA_NO_DIRECCION = /\b(cuanto\s+tiempo|cuantos\s+dias|que\s+dia|demora|tarda|precio|cuesta|vale|cuanto\s+es|pago|pagar|transferencia|garantia|original|devolucion|cancelar|ya\s+no\s+quiero|no\s+quiero|me\s+llega|llegaria|cuando\s+llega)\b/;
const MARCA_DIRECCION = /(\bcalles?\b|\bav\b|\bav\.|avenida|\bentre\b|#|\bn[o°º]\.?\s*\d|\bnumero\b|\bmz\b|manzana|\bsolar\b|\bvilla\b|\bcdla\b|ciudadela|\bkm\b|kilometro|\bvia\b|\bpasaje\b|\bpsje\b|\bcoop\b|cooperativa|\burb\b|urbanizacion|\bbarrio\b|\bsector\b|\bfrente\b|\bjunto\b|\bdiagonal\b|\besquina\b|\bal\s+lado\b|\bcasa\b|\bedificio\b|\bdepartamento\b|\bdpto\b|\bpiso\b|\bconjunto\b|\boe?\d|\bn\d|\be\d)/;
export function noEsDireccion(t) {
  const crudo = String(t || '').trim();
  const s = sinTildes(crudo).replace(/[¡!.,;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length < 8) return true;
  if (/^(ok|okay|si|ya|listo|gracias|bueno|dale|perfecto|vale|claro|de\s+una|de\s+ley|chevere|bien)\b/.test(s) && s.split(' ').length <= 4) return true;
  const tieneMarca = MARCA_DIRECCION.test(s);
  if (/[?¿]/.test(crudo) && !tieneMarca) return true;
  if (PREGUNTA.test(s) && !tieneMarca) return true;
  if (TEMA_NO_DIRECCION.test(s) && !tieneMarca) return true;
  return false;
}

// Dirección en partes → texto para Dropi y para el mensajero.
export function armarDireccion(d) {
  if (!d) return '';
  const calles = [d.principal, d.secundaria].map((x) => String(x || '').trim()).filter(Boolean).join(' y ');
  const partes = [calles, d.numero && `casa ${String(d.numero).trim()}`, d.sector && String(d.sector).trim(), d.referencia && `ref: ${String(d.referencia).trim()}`];
  return partes.filter(Boolean).join(', ').replace(/\s+/g, ' ').slice(0, 250);
}

// Qué le falta a una dirección en partes. La calle principal es obligatoria; con la secundaria O una referencia basta.
export function faltaDeDireccion(d) {
  const falta = [];
  if (!d || !String(d.principal || '').trim()) falta.push('calle principal');
  if (!d || (!String(d.secundaria || '').trim() && !String(d.referencia || '').trim() && !String(d.numero || '').trim())) falta.push('calle secundaria o una referencia');
  return falta;
}

// Lo que se le pide: solo lo que falta, en una pregunta corta.
export function pedirLoQueFalta(nombre, falta) {
  const n = nombre ? `${nombre}, ` : '';
  if (!falta.length) return '';
  if (falta.length === 2) return `${n}¿me pasas la calle principal y la que cruza (o una referencia)? Así el mensajero llega sin problema.`;
  if (falta[0] === 'calle principal') return `${n}¿cuál es la calle principal? Con eso ya queda lista la dirección.`;
  return `${n}¿cuál es la calle que cruza o alguna referencia (un local, un parque, el color de la casa)?`;
}

// Mismo nombre: igual sin tildes, o el mismo primer nombre y primer apellido.
export function mismoNombre(a, b) {
  const x = sinTildes(a).replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean);
  const y = sinTildes(b).replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean);
  if (!x.length || !y.length) return false;
  if (x.join(' ') === y.join(' ')) return true;
  return x.length >= 2 && y.length >= 2 && x[0] === y[0] && x[x.length - 1] === y[y.length - 1];
}

// Misma dirección: comparten la mayoría de sus palabras (sin tildes, sin palabras de relleno).
const RELLENO = new Set(['y', 'de', 'la', 'el', 'en', 'a', 'al', 'del', 'calle', 'av', 'avenida', 'ref', 'referencia', 'casa', 'frente', 'junto', 'por', 'con', 'los', 'las']);
export function mismaDireccion(a, b) {
  const pal = (s) => new Set(sinTildes(s).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !RELLENO.has(w)));
  const x = pal(a), y = pal(b);
  if (x.size < 2 || y.size < 2) return false;
  let comun = 0;
  for (const w of x) if (y.has(w)) comun++;
  return comun / Math.min(x.size, y.size) >= 0.7;
}

// Busca entre los pedidos abiertos de los últimos 7 días uno que sea el mismo: mismo teléfono, o mismo nombre y dirección.
export function buscarDuplicado(p, abiertos) {
  for (const o of abiertos || []) {
    if (o.id === p.id) continue;
    if (p.telefono && o.telefono && p.telefono === o.telefono) return { pedido: o, por: 'teléfono' };
    if (mismoNombre(p.nombre, o.nombre) && mismaDireccion(p.direccion, o.direccion)) return { pedido: o, por: 'nombre y dirección' };
  }
  return null;
}

// Respuesta de Dropi que dice que no hay cobertura a domicilio en esa ciudad.
export function sinCobertura(texto) {
  const s = sinTildes(typeof texto === 'string' ? texto : JSON.stringify(texto || ''));
  return /(sin|no (hay|tiene|cuenta con)|not? (available|coverage)|without) ?(cobertura|coverage|transportadora disponible|transportadoras disponibles|carriers? available)|no hay transportadoras?|fuera de cobertura|no covered|not covered/.test(s);
}

// La dirección no tiene calle ni numeración (sin calle, la transportadora la manda a oficina o la devuelve).
export function direccionDebil(dir) {
  const s = String(dir || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!s.trim()) return true;
  return !/(\bcalles?\b|\bav\b|\bav\.|avenida|\by\b|\bentre\b|#|\bn[o°º]\.?\s*\d|\bnumero\b|\bmz\b|manzana|\bsl\b|solar|\bvilla\b|\bcdla\b|ciudadela|\bkm\s*\d|\bkm\b|kilometro|\bvia\b|\bpasaje\b|\bpsje\b|\bcoop\b|cooperativa|\burb\b|urbanizacion|\bbloque\b|\btransversal\b|\bpeatonal\b|\b[nseo]\d+[a-z]?\b|\boe?\d+|\d+-\d+)/.test(s);
}

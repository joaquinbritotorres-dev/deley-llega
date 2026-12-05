// Productos guardados en D1 (tabla productos), para sumar uno nuevo sin tocar el código.
// El cepillo y las gotas siguen en el código; uno de D1 con la misma clave los reemplaza.
// Desde Telegram: /producto buscar, /producto nuevo, precios, ficha, palabras, activar...

const H = 3600 * 1000;
const sinTildes = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);
const dinero = (n) => `$${Number(n).toFixed(2)}`;

// Lo que tiene que tener un producto para venderse
export const OBLIGATORIOS = { PRODUCTO: 'nombre', DROPI_PRODUCTO_ID: 'ID de Dropi', PRECIOS: 'precios', FICHA: 'ficha', PALABRAS: 'palabras' };

const listas = new WeakSet();
export async function tablaProductos(env) {
  if (listas.has(env.DB)) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS productos (clave TEXT PRIMARY KEY, datos TEXT, activo INTEGER DEFAULT 0, actualizado INTEGER)').run();
  listas.add(env.DB);
}

// Caché corta por isolate para no leer D1 en cada mensaje
let cache = { t: 0, db: null, productos: {}, nuevo: null };
export function olvidarCache() { cache = { t: 0, db: null, productos: {}, nuevo: null }; }

export async function productosActivos(env, ahora = Date.now()) {
  if (cache.db === env.DB && ahora - cache.t < 60 * 1000) return cache;
  await tablaProductos(env);
  const r = await env.DB.prepare('SELECT clave, datos FROM productos WHERE activo=1').all();
  const productos = {};
  for (const x of r.results || []) { try { productos[x.clave] = JSON.parse(x.datos); } catch (_) {} }
  const n = await env.DB.prepare(`SELECT valor FROM ajustes WHERE clave='producto_nuevo'`).first();
  cache = { t: ahora, db: env.DB, productos, nuevo: n ? n.valor : null };
  return cache;
}

// Suma los productos de D1 a c.productos (con los mismos campos que los del código).
export function mezclarProductos(c, extra, nuevo) {
  for (const [k, x] of Object.entries(extra || {})) {
    c.productos[k] = { PALABRAS: '', UNIDAD: 'unidad', PISTA: '', PRECIOS_EXTRA: '', EXTRAS: '{}', DROPI_VARIACION_ID: '', INTRO: '', ...x };
  }
  if (nuevo && c.productos[nuevo]) c.PRODUCTO_NUEVO = nuevo;
}

/* ---------- lo que devuelve Dropi ---------- */

// Saca de un producto de list_products lo que hace falta. Dropi no siempre usa los mismos nombres de campo.
export function productoDeDropi(o, moneda) {
  if (!o || typeof o !== 'object') return null;
  const id = o.id ?? o.product_id ?? o.productId;
  if (id == null) return null;
  const num = (v) => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v));
  const variaciones = (Array.isArray(o.variations) ? o.variations : Array.isArray(o.variaciones) ? o.variaciones : []).map((v) => ({
    id: v.id ?? v.variation_id,
    atributos: (Array.isArray(v.attribute_values) ? v.attribute_values : Array.isArray(v.attributes) ? v.attributes : [])
      .map((a) => (a && typeof a === 'object' ? a.value ?? a.name ?? '' : a)).filter(Boolean).join(' / '),
    precio: num(v.sale_price ?? v.price),
    stock: num(v.stock),
  })).filter((v) => v.id != null);
  return {
    id: String(id),
    nombre: String(o.name ?? o.nombre ?? '').trim(),
    precio: num(o.sale_price ?? o.price ?? o.precio ?? o.supplier_price),
    sugerido: num(o.suggested_price ?? o.precio_sugerido),
    moneda: String(o.currency ?? moneda ?? '').trim(),
    stock: num(o.stock ?? o.total_stock),
    variaciones,
  };
}

/* ---------- comandos ---------- */

const AYUDA = [
  '<b>Productos</b>',
  '/producto buscar PALABRA → busca en Dropi',
  '/producto nuevo CLAVE ID [VARIACION] → lo crea con los datos de Dropi',
  '/producto CLAVE precios 1=27.99 2=39.99 3=49.99',
  '/producto CLAVE ficha TEXTO → lo que la IA sabe del producto',
  '/producto CLAVE palabras alisador, cepillo, plancha',
  '/producto CLAVE nombre TEXTO · unidad frasco',
  '/producto CLAVE activar · pausar · ofrecer',
  '/producto CLAVE → ver cómo va',
].join('\n');

function leerPrecios(texto) {
  const out = {};
  for (const m of String(texto).matchAll(/(\d+)\s*[=:x×]\s*\$?\s*(\d+(?:[.,]\d{1,2})?)/g)) out[m[1]] = Number(m[2].replace(',', '.'));
  return out;
}

function palabrasRegex(texto) {
  return String(texto).split(/[,|\n]+/).map((x) => sinTildes(x).trim().replace(/[^a-z0-9ñ ]/g, '').replace(/\s+/g, ' ?')).filter((x) => x.length >= 3).join('|');
}

function faltan(d) {
  return Object.entries(OBLIGATORIOS).filter(([k]) => !String(d[k] || '').trim() || (k === 'PRECIOS' && !Object.keys(JSON.parse(d.PRECIOS || '{}')).length)).map(([, v]) => v);
}

// Margen de cada pack antes del flete: precio de venta menos el precio de proveedor por las unidades.
function margenes(d) {
  const precios = JSON.parse(d.PRECIOS || '{}');
  if (d.PRECIO_PROVEEDOR == null) return '';
  return Object.entries(precios).map(([cant, p]) => `${cant} → ${dinero(p)} (te quedan ${dinero(p - Number(d.PRECIO_PROVEEDOR) * Number(cant))} antes del flete)`).join('\n');
}

function ficha(clave, d, activo) {
  const f = faltan(d);
  const l = [`<b>${esc(clave)}</b> · ${activo ? 'activo' : 'borrador'}`];
  l.push(`Nombre: ${esc(d.PRODUCTO || '—')}`);
  l.push(`Dropi: ${esc(d.DROPI_PRODUCTO_ID || '—')}${d.DROPI_VARIACION_ID ? ' · variación ' + esc(d.DROPI_VARIACION_ID) : ''}${d.NOMBRE_DROPI ? ' (' + esc(d.NOMBRE_DROPI) + ')' : ''}`);
  if (d.PRECIO_PROVEEDOR != null) l.push(`Proveedor: ${dinero(d.PRECIO_PROVEEDOR)}${d.MONEDA ? ' ' + esc(d.MONEDA) : ''}`);
  const m = margenes(d);
  l.push(m ? `Precios:\n${esc(m)}` : `Precios: ${esc(d.PRECIOS || '—')}`);
  l.push(`Unidad: ${esc(d.UNIDAD || 'unidad')}`);
  l.push(`Palabras: ${esc(d.PALABRAS || '—')}`);
  l.push(`Ficha: ${d.FICHA ? esc(String(d.FICHA).slice(0, 160)) + (String(d.FICHA).length > 160 ? '…' : '') : '—'}`);
  if (Array.isArray(d.VARIACIONES) && d.VARIACIONES.length && !d.DROPI_VARIACION_ID) l.push(`⚠️ Tiene variaciones: elige una con /producto nuevo ${esc(clave)} ${esc(d.DROPI_PRODUCTO_ID)} VARIACION (${d.VARIACIONES.map((v) => esc(v.id + (v.atributos ? ' ' + v.atributos : ''))).join(', ')})`);
  l.push(f.length ? `Falta: ${f.join(', ')}` : activo ? 'Listo y vendiéndose.' : 'Todo listo: /producto ' + esc(clave) + ' activar');
  return l.join('\n');
}

async function leer(env, clave) {
  const r = await env.DB.prepare('SELECT datos, activo FROM productos WHERE clave=?').bind(clave).first();
  return r ? { d: JSON.parse(r.datos), activo: !!r.activo } : null;
}
async function guardar(env, clave, d, activo, ahora) {
  await env.DB.prepare('INSERT OR REPLACE INTO productos (clave, datos, activo, actualizado) VALUES (?, ?, ?, ?)').bind(clave, JSON.stringify(d), activo ? 1 : 0, ahora).run();
  olvidarCache();
}

// texto: el mensaje completo ("/producto ..."). dropi.listar(args) llama a list_products del MCP.
// enCodigo: las claves de los productos que viven en el código (cepillo, gotas), para no pisarlos sin querer.
export async function comandoProducto(env, texto, dropi, enCodigo = [], ahora = Date.now()) {
  await tablaProductos(env);
  const resto = String(texto || '').trim().replace(/^\/producto(@\w+)?\s*/i, '');
  const [primera = '', segunda = '', ...demas] = resto.split(/\s+/);
  const accion = primera.toLowerCase();

  if (!accion) {
    const r = await env.DB.prepare('SELECT clave, datos, activo FROM productos ORDER BY clave').all();
    const nuevo = await env.DB.prepare(`SELECT valor FROM ajustes WHERE clave='producto_nuevo'`).first();
    const l = ['<b>Productos</b>'];
    for (const k of enCodigo) l.push(`${esc(k)} · en el código${nuevo && nuevo.valor === k ? ' · se ofrece en el chat' : ''}`);
    for (const x of r.results || []) {
      const d = JSON.parse(x.datos);
      const f = faltan(d);
      l.push(`${esc(x.clave)} · ${x.activo ? 'activo' : 'borrador'}${f.length ? ' · falta ' + f.join(', ') : ''}${nuevo && nuevo.valor === x.clave ? ' · se ofrece en el chat' : ''}`);
    }
    l.push('', AYUDA);
    return l.join('\n');
  }

  if (accion === 'buscar') {
    const q = [segunda, ...demas].join(' ').trim();
    if (!q) return 'Dime qué buscar: /producto buscar alisador';
    let r;
    try { r = await dropi.listar({ search: q, page_size: 8, get_stock: true }); } catch (e) { return `No pude buscar en Dropi: ${esc(String(e.message || e).slice(0, 200))}`; }
    const moneda = r && (r.currency || r.moneda);
    const items = (dropi.items ? dropi.items(r) : (r && (r.items || r.products || r.data || r.objects)) || []).map((o) => productoDeDropi(o, moneda)).filter(Boolean);
    if (!items.length) return `Dropi no encontró «${esc(q)}». Prueba con una sola palabra del nombre.`;
    await env.DB.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind('producto_busqueda', JSON.stringify(items)).run();
    const l = [`<b>Dropi: «${esc(q)}»</b>`];
    for (const p of items) {
      l.push(`<code>${esc(p.id)}</code> · ${esc(p.nombre)} · ${p.precio != null ? dinero(p.precio) + (p.moneda ? ' ' + esc(p.moneda) : '') : 'sin precio'}${p.stock != null ? ' · stock ' + p.stock : ''}`);
      if (p.variaciones.length) l.push(`   variaciones: ${p.variaciones.slice(0, 6).map((v) => `<code>${esc(v.id)}</code>${v.atributos ? ' ' + esc(v.atributos) : ''}`).join(', ')}`);
    }
    l.push('', 'Para agregarlo: /producto nuevo CLAVE ID (la clave es una palabra corta, por ejemplo: secador)');
    return l.join('\n');
  }

  if (accion === 'nuevo') {
    const clave = sinTildes(segunda).replace(/[^a-z0-9]/g, '');
    const [id = '', variacion = ''] = demas;
    if (!clave || !/^\d+$/.test(id)) return 'Así: /producto nuevo CLAVE ID [VARIACION]. Busca el ID con /producto buscar.';
    if (enCodigo.includes(clave)) return `«${esc(clave)}» ya existe en el código. Usa otra clave, o si de verdad quieres reemplazarlo, escribe /producto nuevo ${esc(clave)}2 ${esc(id)} y luego te ayudo a cambiarlo.`;
    const ya = await leer(env, clave);
    const busqueda = JSON.parse((await env.DB.prepare(`SELECT valor FROM ajustes WHERE clave='producto_busqueda'`).first() || { valor: '[]' }).valor);
    let p = busqueda.find((x) => x.id === id);
    if (!p && dropi.porId) { try { p = await dropi.porId(id); } catch (_) {} }
    if (!p) return `No tengo los datos del producto ${esc(id)}. Búscalo primero con /producto buscar.`;
    if (p.variaciones.length && variacion && !p.variaciones.some((v) => String(v.id) === variacion)) return `La variación ${esc(variacion)} no es de ese producto. Las que tiene: ${p.variaciones.map((v) => esc(v.id)).join(', ')}`;
    const d = {
      ...(ya ? ya.d : {}),
      PRODUCTO: (ya && ya.d.PRODUCTO) || p.nombre,
      NOMBRE_DROPI: p.nombre,
      DROPI_PRODUCTO_ID: p.id,
      DROPI_VARIACION_ID: variacion || (p.variaciones.length === 1 ? String(p.variaciones[0].id) : ''),
      PRECIO_PROVEEDOR: p.variaciones.find((v) => String(v.id) === variacion)?.precio ?? p.precio,
      PRECIO_SUGERIDO: p.sugerido,
      MONEDA: p.moneda,
      VARIACIONES: p.variaciones,
      UNIDAD: (ya && ya.d.UNIDAD) || 'unidad',
      PRECIOS: (ya && ya.d.PRECIOS) || '{}',
    };
    await guardar(env, clave, d, ya ? ya.activo : false, ahora);
    return ficha(clave, d, ya ? ya.activo : false);
  }

  // /producto CLAVE [campo valor]
  const clave = sinTildes(primera).replace(/[^a-z0-9]/g, '');
  const campo = segunda.toLowerCase();
  const valor = resto.replace(/^\S+\s+\S+\s*/, '').trim();
  if (campo === 'ofrecer' && enCodigo.includes(clave)) {
    await env.DB.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind('producto_nuevo', clave).run();
    olvidarCache();
    return `Listo: a quien escriba sin pedido le ofrezco el de «${esc(clave)}».`;
  }
  const prod = await leer(env, clave);
  if (!prod) return enCodigo.includes(clave) ? `«${esc(clave)}» está en el código; esos se cambian con un deploy.` : `No existe «${esc(clave)}». Créalo con /producto nuevo ${esc(clave)} ID.\n\n${AYUDA}`;
  const { d } = prod;
  let activo = prod.activo;

  if (!campo) return ficha(clave, d, activo);
  if (campo === 'precios') {
    const pr = leerPrecios(valor);
    if (!Object.keys(pr).length) return 'Así: /producto ' + esc(clave) + ' precios 1=27.99 2=39.99 3=49.99';
    const bajo = d.PRECIO_PROVEEDOR != null ? Object.entries(pr).filter(([cant, p]) => p <= Number(d.PRECIO_PROVEEDOR) * Number(cant)) : [];
    if (bajo.length) return `Ojo: ${bajo.map(([cant, p]) => `${cant} por ${dinero(p)}`).join(', ')} no cubre el precio de proveedor (${dinero(d.PRECIO_PROVEEDOR)} c/u). No lo guardé.`;
    d.PRECIOS = JSON.stringify(pr);
  } else if (campo === 'ficha') {
    if (valor.length < 40) return 'La ficha es lo que la IA sabe del producto: para qué sirve, cómo se usa, qué trae, garantía. Escríbela con más detalle.';
    d.FICHA = valor.slice(0, 4000);
  } else if (campo === 'palabras') {
    const re = palabrasRegex(valor);
    if (!re) return 'Así: /producto ' + esc(clave) + ' palabras secador, secadora, blower';
    d.PALABRAS = re;
  } else if (campo === 'nombre') {
    if (valor.length < 3) return 'Dime el nombre como lo verá la clienta.';
    d.PRODUCTO = valor.slice(0, 120);
  } else if (campo === 'unidad') {
    d.UNIDAD = valor.split(/\s+/)[0].slice(0, 20) || 'unidad';
  } else if (campo === 'activar') {
    const f = faltan(d);
    if (f.length) return `Todavía falta: ${f.join(', ')}.\n\n${ficha(clave, d, false)}`;
    if (Array.isArray(d.VARIACIONES) && d.VARIACIONES.length > 1 && !d.DROPI_VARIACION_ID) return `Tiene variaciones: elige una con /producto nuevo ${esc(clave)} ${esc(d.DROPI_PRODUCTO_ID)} VARIACION.`;
    activo = true;
  } else if (campo === 'pausar') {
    activo = false;
  } else if (campo === 'ofrecer') {
    if (!activo) return 'Primero actívalo: /producto ' + esc(clave) + ' activar';
    await env.DB.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind('producto_nuevo', clave).run();
    olvidarCache();
    return `Listo: a quien escriba sin pedido (por ejemplo, desde un anuncio) le ofrezco ${esc(d.PRODUCTO)}.`;
  } else {
    return AYUDA;
  }
  await guardar(env, clave, d, activo, ahora);
  return ficha(clave, d, activo);
}

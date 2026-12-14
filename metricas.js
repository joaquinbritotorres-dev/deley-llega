import { analisisRetro } from './retro.js';
import { resumenVideo, paginaVideo } from './video_panel.js';

// Panel de impacto: cuenta pedidos, entregas, devoluciones, novedades y lo que cuesta el bot.
// Solo números: nada de nombres, teléfonos ni direcciones sale de aquí.

const H = 3600 * 1000;
const DIA = 24 * H;
const EC_OFFSET = -5 * H;

// Valores por defecto; cada uno se puede cambiar con un ajuste en D1 (tabla ajustes).
export const PRECIOS_DEF = {
  flete_devolucion: 5.5, // lo que se pierde en flete por cada devolución
  ia_precio_entrada: 0.28, // USD por millón de tokens de entrada
  ia_precio_salida: 1.1, // USD por millón de tokens de salida
  wa_precio_plantilla: 0.011, // USD por plantilla de utilidad en Ecuador
  asr_precio_segundo: 0.000032, // USD por segundo de nota de voz (qwen3-asr-flash, Pekín)
  ref_sin_confirmar_min: 0.45, // entrega típica de contraentrega sin confirmar (investigación)
  ref_sin_confirmar_max: 0.65,
};

// Nombre de cada contador de la tabla eventos, como sale en el panel.
export const CONTADORES = {
  abono: 'Abonos recibidos',
  cancelacion_a_tiempo: 'Cancelaciones antes de despachar',
  telefono_corregido: 'Teléfonos corregidos',
  duplicado_evitado: 'Pedidos duplicados evitados',
  direccion_completada: 'Direcciones completadas',
  video_enviado: 'Videos enviados',
  si_estoy: '"Sí, estoy" el día de entrega',
  no_estoy: '"No voy a estar" resueltos',
  alerta_guardian: 'Alertas del guardián de novedades',
  novedad_salvada: 'Novedades salvadas',
  reenvio: 'Devueltos reenviados',
  reclamo_proveedor: 'Reclamos al proveedor',
  meta_entregado: 'Entregas avisadas a Meta',
  nota_voz: 'Notas de voz entendidas',
  foto_entendida: 'Fotos entendidas (dirección o casa)',
  producto_mal: 'Producto equivocado o dañado (pasado a ti)',
};

const tablasListas = new WeakSet();
export async function asegurarTablas(env) {
  if (tablasListas.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS ia_uso (id INTEGER PRIMARY KEY AUTOINCREMENT, creado_en INTEGER, modelo TEXT, entrada INTEGER, salida INTEGER)`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_ia_uso_fecha ON ia_uso(creado_en)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS eventos (id INTEGER PRIMARY KEY AUTOINCREMENT, creado_en INTEGER, tipo TEXT, pedido_id TEXT, valor REAL, unico TEXT UNIQUE)`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_eventos_tipo ON eventos(tipo, creado_en)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS dropi_hist (id TEXT PRIMARY KEY, fecha TEXT, estado TEXT, total REAL, actualizado INTEGER)`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_dropi_hist_fecha ON dropi_hist(fecha)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS cierres (pedido_id TEXT PRIMARY KEY, estado TEXT, t INTEGER)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS novedades (id INTEGER PRIMARY KEY AUTOINCREMENT, pedido_id TEXT, inicio INTEGER, motivo TEXT, tipo TEXT, estado TEXT DEFAULT 'abierta', alertas INTEGER DEFAULT 0, resuelta_en INTEGER)`),
  ]);
  tablasListas.add(env.DB);
}

// Guarda lo que gastó una llamada a la IA. `usage` es el que devuelve la API (formato OpenAI).
export async function guardarUsoIA(env, modelo, usage, ahora = Date.now()) {
  if (!env || !env.DB || !usage) return;
  const entrada = Number(usage.prompt_tokens || usage.input_tokens || 0);
  const salida = Number(usage.completion_tokens || usage.output_tokens || 0);
  if (!entrada && !salida) return;
  await asegurarTablas(env);
  await env.DB.prepare('INSERT INTO ia_uso (creado_en, modelo, entrada, salida) VALUES (?, ?, ?, ?)').bind(ahora, String(modelo || ''), entrada, salida).run();
}

// Suma 1 a un contador. Con `unico`, el mismo evento no se cuenta dos veces (por ejemplo, un abono por pedido).
export async function contar(env, tipo, pedidoId, valor = 1, unico = null, ahora = Date.now()) {
  if (!env || !env.DB) return;
  await asegurarTablas(env);
  await env.DB.prepare('INSERT OR IGNORE INTO eventos (creado_en, tipo, pedido_id, valor, unico) VALUES (?, ?, ?, ?, ?)')
    .bind(ahora, tipo, pedidoId || null, Number(valor) || 0, unico ? `${tipo}:${unico}` : null).run();
}

// Estado de Dropi → entregado, devuelto, cancelado o en curso.
export function claseEstado(estado) {
  const s = String(estado || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (!s) return 'curso';
  if (/DEVOLU|DEVUELT|RETORN/.test(s)) return 'devuelto';
  if (/CANCELAD|ANULAD|RECHAZAD/.test(s)) return 'cancelado';
  if (/ENTREGAD/.test(s) && !/NO ENTREGAD|POR ENTREGAR|ENTREGADO A TRANSPORTADORA/.test(s)) return 'entregado';
  return 'curso';
}

export function fechaEc(ms) {
  return new Date(ms + EC_OFFSET).toISOString().slice(0, 10);
}
export function inicioDiaEc(fecha) {
  return Date.parse(fecha + 'T00:00:00Z') - EC_OFFSET;
}

async function leerAjuste(env, clave) {
  const r = await env.DB.prepare('SELECT valor FROM ajustes WHERE clave=?').bind(clave).first();
  return r ? r.valor : null;
}

export async function precios(env) {
  const out = { ...PRECIOS_DEF };
  for (const k of Object.keys(PRECIOS_DEF)) {
    const v = await leerAjuste(env, k);
    if (v != null && v !== '' && !isNaN(Number(v))) out[k] = Number(v);
  }
  return out;
}

// Día en que el bot empezó a atender. Se fija con el ajuste bot_desde (YYYY-MM-DD); si no, el primer pedido.
export async function botDesde(env) {
  const v = await leerAjuste(env, 'bot_desde');
  if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const r = await env.DB.prepare(`SELECT MIN(creado_en) t FROM pedidos WHERE estado<>'CHAT'`).first();
  return r && r.t ? fechaEc(r.t) : fechaEc(Date.now());
}

function tasa(a, b) {
  return b > 0 ? a / b : null;
}

// Entregas y devoluciones de Dropi entre dos fechas (YYYY-MM-DD, la segunda sin incluir).
export async function resumenDropi(env, desde, hasta) {
  await asegurarTablas(env);
  const r = await env.DB.prepare('SELECT estado, COUNT(*) n, SUM(total) plata FROM dropi_hist WHERE fecha>=? AND fecha<? GROUP BY estado').bind(desde, hasta).all();
  const o = { ordenes: 0, entregado: 0, devuelto: 0, cancelado: 0, curso: 0, ventas: 0 };
  for (const x of r.results || []) {
    const k = claseEstado(x.estado);
    o[k] += x.n;
    o.ordenes += x.n;
    if (k === 'entregado') o.ventas += Number(x.plata) || 0;
  }
  o.cerradas = o.entregado + o.devuelto;
  o.tasaEntrega = tasa(o.entregado, o.cerradas);
  o.tasaDevolucion = tasa(o.devuelto, o.cerradas);
  return o;
}

// Pedidos que no cuentan: los de prueba (por número, por nombre o por mi teléfono).
// Números: ajuste metricas_excluir ("37,38"). Teléfono: MI_WHATSAPP.
async function filtroPrueba(env, op) {
  const nums = String(op.excluir ?? (await leerAjuste(env, 'metricas_excluir')) ?? '').split(/[^\d]+/).filter(Boolean).map(Number);
  const tel = String(op.miTelefono ?? env.MI_WHATSAPP ?? '').replace(/\D/g, '');
  const partes = [`lower(COALESCE(p.nombre,'')) NOT LIKE '%prueba%'`, `lower(COALESCE(p.nombre,'')) NOT LIKE '%test%'`];
  if (nums.length) partes.push(`COALESCE(p.num, -1) NOT IN (${nums.join(',')})`);
  if (tel) partes.push(`COALESCE(p.telefono,'') <> '${tel}'`);
  return partes.join(' AND ');
}

// Todo lo que muestra el panel, para un rango de fechas.
export async function calcular(env, op = {}) {
  await asegurarTablas(env);
  const p = await precios(env);
  const inicioBot = await botDesde(env);
  const hoy = fechaEc(op.ahora || Date.now());
  const desde = op.desde && op.desde > inicioBot ? op.desde : inicioBot;
  const hasta = op.hasta || fechaEc((op.ahora || Date.now()) + DIA); // sin incluir
  const histDesde = (await leerAjuste(env, 'hist_desde')) || '2000-01-01';
  const t0 = inicioDiaEc(desde), t1 = inicioDiaEc(hasta);
  const real = await filtroPrueba(env, op);
  // Fecha en que el pedido se entregó o se devolvió (del historial de Dropi; si no, cuando el bot lo vio cerrado)
  const CIERRE = `COALESCE((SELECT t FROM cierres c WHERE c.pedido_id=p.id), p.dropi_check, p.creado_en)`;
  const CANCELO_ELLA = `EXISTS (SELECT 1 FROM mensajes m WHERE m.pedido_id=p.id AND m.sentido='out' AND m.texto LIKE '%queda cancelado y no te llegar%')`;
  const HUELLA = `(COALESCE(p.ultimo_aviso,'') LIKE '%ABONO_OBLIGATORIO%' OR EXISTS (SELECT 1 FROM ajustes a WHERE a.clave='huella_frenada:' || p.id))`;
  const TUVO_NOVEDAD = `(p.dropi_estado LIKE 'NOVEDAD%' OR p.estado='NOVEDAD'
      OR EXISTS (SELECT 1 FROM mensajes m WHERE m.pedido_id=p.id AND m.tipo IN ('plantilla:novedad','libre:novedad'))
      OR EXISTS (SELECT 1 FROM novedades n WHERE n.pedido_id=p.id)
      OR EXISTS (SELECT 1 FROM ajustes a WHERE a.clave='tuvo_novedad:' || p.id))`;

  // Embudo, con los pedidos hechos en el rango
  const f = await env.DB.prepare(`SELECT
      COUNT(*) pedidos,
      SUM(confirmado_en IS NOT NULL) confirmados,
      SUM(dropi_id IS NOT NULL AND dropi_id NOT IN ('', 'creada', 'creando')) despachados,
      SUM(estado IN ('DESPACHADO','EN_REPARTO','NOVEDAD')) en_camino,
      SUM(abono='PAGADO') abonos,
      SUM(estado='CANCELADO' AND confirmado_en IS NOT NULL AND COALESCE(guia,'')='' AND ${CANCELO_ELLA} AND NOT ${HUELLA}) cancelados_a_tiempo,
      SUM(estado IN ('CANCELADO','SIN_RESPUESTA') AND confirmado_en IS NULL AND NOT ${HUELLA}) nunca_contestaron,
      SUM(estado IN ('CANCELADO','SIN_RESPUESTA') AND ${HUELLA}) frenados_huella,
      SUM(estado='CANCELADO' AND confirmado_en IS NOT NULL AND NOT ${CANCELO_ELLA} AND NOT ${HUELLA}) cancelados_por_mi
    FROM pedidos p WHERE estado<>'CHAT' AND creado_en>=? AND creado_en<? AND ${real}`).bind(t0, t1).first();
  const e = {};
  for (const k of Object.keys(f || {})) e[k] = Number(f[k]) || 0;
  // Entregados y devueltos: por la fecha en que se cerraron (no por la del pedido)
  const cerr = await env.DB.prepare(`SELECT SUM(estado='ENTREGADO') entregados, SUM(estado='DEVUELTO') devueltos FROM pedidos p
      WHERE estado IN ('ENTREGADO','DEVUELTO') AND ${CIERRE}>=? AND ${CIERRE}<? AND ${real}`).bind(t0, t1).first();
  e.entregados = Number(cerr && cerr.entregados) || 0;
  e.devueltos = Number(cerr && cerr.devueltos) || 0;

  // Novedades cerradas en el rango: salvada si terminó entregada (aunque la hayas solucionado a mano en Dropi), perdida si se devolvió
  const nov = await env.DB.prepare(`SELECT estado, COUNT(*) n FROM pedidos p
      WHERE estado<>'CHAT' AND ${TUVO_NOVEDAD} AND ${real}
        AND ((estado IN ('ENTREGADO','DEVUELTO') AND ${CIERRE}>=? AND ${CIERRE}<?) OR (estado NOT IN ('ENTREGADO','DEVUELTO','CANCELADO') AND creado_en<?))
      GROUP BY estado`).bind(t0, t1, t1).all();
  const novedades = { total: 0, salvadas: 0, perdidas: 0, abiertas: 0 };
  for (const x of nov.results || []) {
    novedades.total += x.n;
    if (x.estado === 'ENTREGADO') novedades.salvadas += x.n;
    else if (x.estado === 'DEVUELTO') novedades.perdidas += x.n;
    else novedades.abiertas += x.n;
  }

  const cerradas = e.entregados + e.devueltos;
  e.tasaEntrega = tasa(e.entregados, cerradas);
  e.tasaDevolucion = tasa(e.devueltos, cerradas);
  e.tasaConfirmacion = tasa(e.confirmados, e.pedidos);

  const antes = await resumenDropi(env, histDesde, inicioBot);
  const con = await resumenDropi(env, desde, hasta);

  // 1. Confirmados por WhatsApp contra despachados sin confirmar (cerrados en el rango)
  const grupos = await env.DB.prepare(`SELECT (confirmado_en IS NOT NULL) conf, SUM(estado='ENTREGADO') ent, SUM(estado='DEVUELTO') dev
      FROM pedidos p WHERE estado IN ('ENTREGADO','DEVUELTO') AND ${CIERRE}>=? AND ${CIERRE}<? AND ${real}
      GROUP BY conf`).bind(t0, t1).all();
  const grupo = (x) => { const ent = Number(x && x.ent) || 0, dev = Number(x && x.dev) || 0; return { entregados: ent, devueltos: dev, cerradas: ent + dev, tasaEntrega: tasa(ent, ent + dev) }; };
  const confirmacion = {
    confirmados: grupo((grupos.results || []).find((x) => x.conf === 1)),
    sinConfirmar: grupo((grupos.results || []).find((x) => x.conf === 0)),
    // 2. Promedio de contraentrega sin confirmar, de la investigación
    referencia: { min: p.ref_sin_confirmar_min, max: p.ref_sin_confirmar_max },
  };

  // 3. Semana contra semana, hacia atrás desde hoy: pedidos por el día en que se hicieron;
  //    entregas y devoluciones por el día en que se cerraron
  const semanas = [];
  const finHoy = inicioDiaEc(hoy) + DIA;
  for (let i = 0; i < (op.semanas || 6); i++) {
    const b = finHoy - i * 7 * DIA, a = b - 7 * DIA;
    if (b <= inicioDiaEc(inicioBot)) break;
    const r1 = await env.DB.prepare(`SELECT COUNT(*) pedidos, SUM(confirmado_en IS NOT NULL) confirmados FROM pedidos p WHERE estado<>'CHAT' AND creado_en>=? AND creado_en<? AND ${real}`).bind(a, b).first();
    const r2 = await env.DB.prepare(`SELECT SUM(estado='ENTREGADO') entregados, SUM(estado='DEVUELTO') devueltos FROM pedidos p WHERE estado IN ('ENTREGADO','DEVUELTO') AND ${CIERRE}>=? AND ${CIERRE}<? AND ${real}`).bind(a, b).first();
    const s = { desde: fechaEc(a), hasta: fechaEc(b - 1) };
    for (const k of ['pedidos', 'confirmados']) s[k] = Number(r1 && r1[k]) || 0;
    for (const k of ['entregados', 'devueltos']) s[k] = Number(r2 && r2[k]) || 0;
    s.tasaEntrega = tasa(s.entregados, s.entregados + s.devueltos);
    semanas.push(s);
  }

  // Costos: IA (tokens guardados) y plantillas de WhatsApp
  const ia = await env.DB.prepare('SELECT COUNT(*) llamadas, COALESCE(SUM(entrada),0) entrada, COALESCE(SUM(salida),0) salida FROM ia_uso WHERE creado_en>=? AND creado_en<?').bind(t0, t1).first();
  const costoIA = (Number(ia.entrada) * p.ia_precio_entrada + Number(ia.salida) * p.ia_precio_salida) / 1e6;
  const pl = await env.DB.prepare(`SELECT COUNT(*) n FROM mensajes m JOIN pedidos p ON p.id=m.pedido_id WHERE m.tipo LIKE 'plantilla:%' AND m.creado_en>=? AND m.creado_en<? AND ${real}`).bind(t0, t1).first();
  const costoWA = (Number(pl && pl.n) || 0) * p.wa_precio_plantilla;
  const voz = await env.DB.prepare(`SELECT COALESCE(SUM(valor),0) s FROM eventos WHERE tipo='nota_voz' AND creado_en>=? AND creado_en<?`).bind(t0, t1).first();
  const costoVoz = (Number(voz && voz.s) || 0) * p.asr_precio_segundo;
  const costoTotal = costoIA + costoWA + costoVoz;

  // Contadores de cada función
  const ev = await env.DB.prepare('SELECT tipo, COUNT(*) n FROM eventos WHERE creado_en>=? AND creado_en<? GROUP BY tipo').bind(t0, t1).all();
  const contadores = {};
  for (const k of Object.keys(CONTADORES)) contadores[k] = 0;
  for (const x of ev.results || []) contadores[x.tipo] = x.n;
  contadores.abono = Math.max(contadores.abono || 0, e.abonos);
  contadores.cancelacion_a_tiempo = e.cancelados_a_tiempo;
  contadores.novedad_salvada = novedades.salvadas;

  // Devoluciones evitadas REALES: solo las que se pueden contar una por una.
  //  - novedades salvadas: tuvieron novedad y terminaron entregadas
  //  - cancelaciones a tiempo: confirmó, se arrepintió y canceló antes de que saliera
  //  - duplicados evitados: el pedido repetido no se despachó
  const dup = contadores.duplicado_evitado || 0;
  const evitadas = novedades.salvadas + e.cancelados_a_tiempo + dup;
  const ahorro = evitadas * p.flete_devolucion;
  const comoSeCalcula = `(${novedades.salvadas} novedades salvadas + ${e.cancelados_a_tiempo} cancelaciones a tiempo + ${dup} duplicados evitados) × $${p.flete_devolucion.toFixed(2).replace('.', ',')} de flete`;

  // "Si el bot nuevo hubiera estado": todos los pedidos cerrados, revisados uno por uno con reglas estrictas
  // Ajuste bot_nuevo_desde (AAAA-MM-DD): el día en que entró el bot nuevo; lo de antes es la línea base
  let retro = null;
  const nuevoDesde = await leerAjuste(env, 'bot_nuevo_desde');
  try { retro = await analisisRetro(env, real, /^\d{4}-\d{2}-\d{2}$/.test(nuevoDesde || '') ? inicioDiaEc(nuevoDesde) : null); if (retro) retro.hastaFecha = nuevoDesde || null; } catch (_) {}
  // Lo que el bot mandó solo (mensajes y plantillas), para la tarjeta de "lo que hace solo"
  const solo = await env.DB.prepare(`SELECT COUNT(*) n FROM mensajes m JOIN pedidos p ON p.id=m.pedido_id WHERE m.sentido='out' AND m.tipo<>'tu' AND m.creado_en>=? AND m.creado_en<? AND ${real}`).bind(t0, t1).first();

  const sync = await leerAjuste(env, 'hist_sync');
  return {
    retro,
    mensajesBot: Number(solo && solo.n) || 0,
    rango: { desde, hasta, inicioBot, histDesde, hoy },
    embudo: e,
    novedades,
    antes,
    con,
    confirmacion,
    semanas,
    evitadas,
    ahorro,
    comoSeCalcula,
    costos: {
      ia: costoIA, voz: costoVoz, iaLlamadas: Number(ia.llamadas) || 0, iaTokens: Number(ia.entrada) + Number(ia.salida),
      whatsapp: costoWA, plantillas: Number(pl && pl.n) || 0,
      total: costoTotal, porPedido: e.pedidos ? costoTotal / e.pedidos : null, porEntrega: e.entregados ? costoTotal / e.entregados : null,
    },
    contadores,
    precios: p,
    sync: sync ? JSON.parse(sync) : null,
  };
}

/* ---------- historial de cada orden en Dropi ---------- */

// De la orden de get_order: los estados por los que pasó, si tuvo novedad y cuándo se entregó o devolvió.
// Las fechas de Dropi vienen sin zona horaria y son de Ecuador/Colombia (UTC-5).
export function leerHistorial(orden) {
  const buscar = (o, hondo = 0) => {
    if (!o || typeof o !== 'object' || hondo > 3) return null;
    for (const k of ['history', 'historial', 'status_history', 'histories']) if (Array.isArray(o[k])) return o[k];
    for (const v of Object.values(o)) { const r = buscar(Array.isArray(v) ? v[0] : v, hondo + 1); if (r) return r; }
    return null;
  };
  const lista = buscar(orden) || [];
  const estados = lista.map((h) => {
    const crudo = String(h.created_at || h.date || h.fecha || '');
    const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(crudo) ? crudo : crudo.replace(' ', 'T') + '-05:00');
    return { estado: String(h.status || h.estado || h.name || ''), t: isNaN(t) ? null : t };
  }).filter((x) => x.estado);
  const tuvoNovedad = estados.some((x) => /NOVEDAD/i.test(x.estado));
  let cierre = null;
  for (const x of estados) {
    const k = claseEstado(x.estado);
    if ((k === 'entregado' || k === 'devuelto') && x.t) { cierre = { estado: k === 'entregado' ? 'ENTREGADO' : 'DEVUELTO', t: x.t }; break; }
  }
  return { estados, tuvoNovedad, cierre, leido: lista.length > 0 };
}

export async function registrarCierre(env, pedidoId, estado, t, pisar = false) {
  await asegurarTablas(env);
  await env.DB.prepare(`INSERT ${pisar ? 'OR REPLACE' : 'OR IGNORE'} INTO cierres (pedido_id, estado, t) VALUES (?, ?, ?)`).bind(pedidoId, estado, t).run();
}

// Lee de Dropi (get_order) las órdenes del bot que ya se cerraron o que tuvieron novedad, para saber
// la fecha real de entrega o devolución y si pasaron por una novedad. leer(id) devuelve la orden.
export async function sincronizarPedidos(env, leer, op = {}) {
  await asegurarTablas(env);
  const max = op.max || 15;
  const r = await env.DB.prepare(`SELECT id, dropi_id FROM pedidos WHERE dropi_id IS NOT NULL AND dropi_id NOT IN ('', 'creada', 'creando')
      AND estado IN ('ENTREGADO','DEVUELTO')
      AND NOT EXISTS (SELECT 1 FROM ajustes a WHERE a.clave='hist_ok:' || pedidos.id)
      ORDER BY creado_en LIMIT ?`).bind(max).all();
  let leidas = 0, novedades = 0, cierres = 0, sinHistorial = 0;
  for (const x of r.results || []) {
    let orden;
    try { orden = await leer(x.dropi_id); } catch (e) { continue; }
    leidas++;
    const h = leerHistorial(orden);
    if (!h.leido) { sinHistorial++; await env.DB.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind('hist_pedido_muestra', JSON.stringify(orden).slice(0, 1500)).run(); }
    if (h.tuvoNovedad) { novedades++; await env.DB.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind('tuvo_novedad:' + x.id, '1').run(); }
    if (h.cierre) { cierres++; await registrarCierre(env, x.id, h.cierre.estado, h.cierre.t, true); }
    // Ya cerradas: no hace falta volver a leerlas
    await env.DB.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind('hist_ok:' + x.id, '1').run();
  }
  const quedan = await env.DB.prepare(`SELECT COUNT(*) n FROM pedidos WHERE dropi_id IS NOT NULL AND dropi_id NOT IN ('', 'creada', 'creando') AND estado IN ('ENTREGADO','DEVUELTO')
      AND NOT EXISTS (SELECT 1 FROM ajustes a WHERE a.clave='hist_ok:' || pedidos.id)`).first();
  await env.DB.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind('hist_sync', JSON.stringify({ t: op.ahora || Date.now(), ordenes: leidas, pendiente: (quedan.n || 0) > 0 })).run();
  return { leidas, novedades, cierres, sinHistorial, pendientes: quedan.n || 0 };
}

/* ---------- histórico de Dropi ---------- */

// Saca de una orden de Dropi solo lo que el panel necesita. Nada de datos de la clienta.
export function ordenMinima(o) {
  if (!o || typeof o !== 'object') return null;
  const id = o.id ?? o.order_id ?? o.orderId;
  if (id == null) return null;
  const fechaCruda = o.created_at || o.createdAt || o.fecha || o.date || '';
  const t = Date.parse(fechaCruda);
  const fecha = isNaN(t) ? String(fechaCruda).slice(0, 10) : fechaEc(t);
  const estado = typeof o.status === 'string' ? o.status : (o.status && (o.status.name || o.status.id)) || o.estado || '';
  const total = Number(o.total_order ?? o.total ?? o.totalOrder ?? 0) || 0;
  return { id: String(id), fecha, estado: String(estado), total };
}

export function itemsDeLista(r) {
  if (!r) return [];
  if (Array.isArray(r)) return r;
  for (const k of ['items', 'objects', 'orders', 'data', 'results']) if (Array.isArray(r[k])) return r[k];
  if (r.data && typeof r.data === 'object') return itemsDeLista(r.data);
  return [];
}

export async function guardarOrdenes(env, ordenes, ahora = Date.now()) {
  await asegurarTablas(env);
  const stmts = ordenes.filter(Boolean).filter((o) => /^\d{4}-\d{2}-\d{2}$/.test(o.fecha)).map((o) =>
    env.DB.prepare(`INSERT INTO dropi_hist (id, fecha, estado, total, actualizado) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET estado=excluded.estado, total=excluded.total, actualizado=excluded.actualizado`).bind(o.id, o.fecha, o.estado, o.total, ahora));
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return stmts.length;
}

function sumarDias(fecha, n) {
  return new Date(Date.parse(fecha + 'T00:00:00Z') + n * DIA).toISOString().slice(0, 10);
}

// Baja las órdenes de Dropi con la herramienta list_orders del MCP, en ventanas de 90 días y páginas de 100.
// `listar(args)` es la llamada al MCP (en el worker, dropiTool(c, env, 'list_orders', args)).
// Para no pasarse del límite de llamadas por ejecución, corta en `maxLlamadas` y deja guardado por dónde iba.
export async function sincronizarHistorial(env, listar, op = {}) {
  await asegurarTablas(env);
  const hoy = fechaEc(op.ahora || Date.now());
  const maxLlamadas = op.maxLlamadas || 20;
  const previo = JSON.parse((await leerAjuste(env, 'hist_cursor')) || 'null');
  let cur = op.desde ? { desde: op.desde, start: 0, hasta: op.hasta || sumarDias(hoy, 1) } : previo;
  if (!cur) return { hecho: true, llamadas: 0, guardadas: 0 };
  let llamadas = 0, guardadas = 0;
  while (llamadas < maxLlamadas) {
    if (cur.desde > cur.hasta) break;
    const fin = sumarDias(cur.desde, 89) < cur.hasta ? sumarDias(cur.desde, 89) : cur.hasta;
    const r = await listar({ from: cur.desde, until: fin, result_number: 100, start: cur.start });
    llamadas++;
    const items = (op.items || itemsDeLista)(r);
    const minimas = items.map(ordenMinima).filter(Boolean);
    guardadas += await guardarOrdenes(env, minimas, op.ahora);
    // Si Dropi respondió algo pero no entendí ninguna orden, guardo una muestra (solo en D1) para revisar el formato.
    if (!minimas.length && r) await env.DB.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind('hist_muestra', JSON.stringify(r).slice(0, 1500)).run();
    if (items.length >= 100) cur.start += 100;
    else { cur.desde = sumarDias(fin, 1); cur.start = 0; }
  }
  const hecho = cur.desde > cur.hasta;
  await env.DB.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind('hist_cursor', hecho ? '' : JSON.stringify(cur)).run();
  const total = await env.DB.prepare('SELECT COUNT(*) n FROM dropi_hist').first();
  await env.DB.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind('hist_sync', JSON.stringify({ t: op.ahora || Date.now(), ordenes: total.n, pendiente: !hecho })).run();
  return { hecho, llamadas, guardadas, ordenes: total.n };
}

/* ---------- presentación ---------- */

const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)} %`);
const usd = (x) => (x == null ? '—' : `$${x.toFixed(2).replace('.', ',')}`);
const usd4 = (x) => (x == null ? '—' : `$${x < 1 ? x.toFixed(3).replace('.', ',') : x.toFixed(2).replace('.', ',')}`);
const num = (x) => (x == null ? '—' : String(x));
const fechaCorta = (f) => {
  const [a, m, d] = f.split('-');
  return `${Number(d)} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][Number(m) - 1]}${a !== String(new Date().getUTCFullYear()) ? ' ' + a : ''}`;
};

export function textoTelegram(m) {
  const e = m.embudo, cf = m.confirmacion;
  const l = [];
  l.push(`<b>Impacto del bot</b> (${fechaCorta(m.rango.desde)} a hoy)`);
  l.push('');
  l.push(`Pedidos: ${e.pedidos} · confirmados ${e.confirmados} (${pct(e.tasaConfirmacion)})`);
  l.push(`Despachados: ${e.despachados} · en camino ${e.en_camino}`);
  l.push(`Entregados: ${e.entregados} · devueltos ${e.devueltos}`);
  l.push(`<b>Tasa de entrega: ${pct(e.tasaEntrega)}</b> · devolución ${pct(e.tasaDevolucion)}`);
  l.push('');
  l.push(`<b>Confirmados por WhatsApp:</b> ${pct(cf.confirmados.tasaEntrega)} entregados (${cf.confirmados.entregados} de ${cf.confirmados.cerradas})`);
  l.push(`<b>Despachados sin confirmar:</b> ${pct(cf.sinConfirmar.tasaEntrega)} (${cf.sinConfirmar.entregados} de ${cf.sinConfirmar.cerradas})`);
  l.push(`Promedio de contraentrega sin confirmar: ${pct(cf.referencia.min)} a ${pct(cf.referencia.max)}`);
  if (m.antes.cerradas) l.push(`Antes del bot (Dropi): ${pct(m.antes.tasaEntrega)} de ${m.antes.cerradas}`);
  l.push('');
  l.push('<b>Semana contra semana</b> (entregas y devoluciones por el día en que pasaron)');
  for (const s of m.semanas) l.push(`${fechaCorta(s.desde)}–${fechaCorta(s.hasta)}: ${s.pedidos} ped · ${s.entregados} ent · ${s.devueltos} dev · ${pct(s.tasaEntrega)}`);
  l.push('');
  l.push(`Novedades: ${m.novedades.salvadas} salvadas · ${m.novedades.perdidas} perdidas · ${m.novedades.abiertas} abiertas`);
  l.push(`Cancelaciones a tiempo (confirmó y se arrepintió antes de salir): ${e.cancelados_a_tiempo}`);
  l.push(`Nunca contestaron: ${e.nunca_contestaron} · frenados por la huella: ${e.frenados_huella} · cancelados por ti: ${e.cancelados_por_mi}`);
  l.push(`<b>Devoluciones evitadas: ${num(m.evitadas)} → ahorro ${usd(m.ahorro)}</b>`);
  l.push(`<i>= ${m.comoSeCalcula}</i>`);
  l.push('');
  l.push(`Costo IA ${usd4(m.costos.ia)} (${m.costos.iaLlamadas} llamadas)${m.costos.voz ? ` · voz ${usd4(m.costos.voz)}` : ''} · WhatsApp ${usd4(m.costos.whatsapp)}`);
  l.push(`Costo por pedido: ${usd4(m.costos.porPedido)}`);
  if (m.retro && m.retro.devueltos) {
    l.push('');
    l.push(`<b>Si el bot nuevo hubiera estado</b> (pedido por pedido, regla estricta)`);
    l.push(`${m.retro.salvables} de ${m.retro.devueltos} devoluciones se salvaban → entrega ${pct(m.retro.tasaReal)} → <b>${pct(m.retro.tasaConBot)}</b>`);
    for (const f of m.retro.filas) l.push(`#${f.num}: ${f.salvable ? 'sí' : 'no'} — ${f.motivo}`);
  }
  const yaArriba = new Set(['cancelacion_a_tiempo', 'novedad_salvada']);
  const extra = Object.entries(m.contadores).filter(([k, n]) => n > 0 && !yaArriba.has(k)).map(([k, n]) => `${CONTADORES[k] || k}: ${n}`);
  if (extra.length) { l.push(''); l.push(extra.join('\n')); }
  return l.join('\n');
}

const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

export function paginaPanel(m) {
  const e = m.embudo, cf = m.confirmacion;
  const barra = (v, clase = '') => `<div class="barra ${clase}"><i style="width:${v == null ? 0 : Math.round(v * 100)}%"></i></div>`;
  const fila = (k, v) => `<div class="fila"><span>${esc(k)}</span><b>${esc(v)}</b></div>`;
  const embudo = [['Pedidos', e.pedidos], ['Confirmados', e.confirmados], ['Despachados', e.despachados], ['Entregados', e.entregados], ['Devueltos', e.devueltos]];
  const maxE = Math.max(1, e.pedidos);
  const contadores = Object.entries(CONTADORES).filter(([k]) => !['cancelacion_a_tiempo', 'novedad_salvada'].includes(k)).map(([k, nombre]) => fila(nombre, num(m.contadores[k] || 0))).join('');
  // Comparación de tasas de entrega: barras con la banda del promedio de contraentrega sin confirmar
  const ref = cf.referencia;
  const comp = [
    ['Confirmados por WhatsApp', cf.confirmados, 'bueno'],
    ['Despachados sin confirmar', cf.sinConfirmar, 'gris'],
  ];
  const banda = `<span class="banda" style="left:${Math.round(ref.min * 100)}%;width:${Math.round((ref.max - ref.min) * 100)}%"></span>`;
  const compHtml = comp.map(([k, g, clase]) => `<div class="comp"><div class="comp-k"><span>${k}</span><b>${pct(g.tasaEntrega)}</b></div><div class="pista">${banda}${barra(g.tasaEntrega, clase)}</div><div class="comp-n">${g.entregados} entregados de ${g.cerradas} cerrados</div></div>`).join('');
  const semanas = m.semanas.map((s) => `<tr><td>${fechaCorta(s.desde)}–${fechaCorta(s.hasta)}</td><td>${s.pedidos}</td><td>${s.entregados}</td><td>${s.devueltos}</td><td><b>${pct(s.tasaEntrega)}</b></td></tr>`).join('');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Panel de impacto</title>
<style>
:root{--fondo:#fff;--texto:#16181d;--suave:#5f6672;--linea:#e6e8ec;--marca:#1f6f5c;--malo:#b54834;--caja:#f6f7f9;--banda:#d9e7e2}
*{box-sizing:border-box}body{margin:0;background:var(--fondo);color:var(--texto);font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
main{max-width:720px;margin:0 auto;padding:20px 16px 40px}
h1{font-size:20px;margin:0 0 2px}h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--suave);margin:28px 0 10px;font-weight:600}
.sub{color:var(--suave);font-size:13px}
.grande{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px}
.tarjeta{background:var(--caja);border-radius:10px;padding:14px}
.tarjeta .n{font-size:30px;font-weight:700;font-variant-numeric:tabular-nums;line-height:1.1}
.tarjeta .k{color:var(--suave);font-size:13px}
.tarjeta.marca .n{color:var(--marca)}
.fila{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid var(--linea)}
.fila b{font-variant-numeric:tabular-nums;font-weight:600}
.embudo .fila{display:grid;grid-template-columns:110px 1fr 44px;align-items:center}
.barra{height:10px;background:var(--caja);border-radius:5px;overflow:hidden}.barra i{display:block;height:100%;background:var(--marca)}
.embudo .malo .barra i,.barra.malo i{background:var(--malo)}.barra.gris i{background:#8a919c}
.comp{margin-bottom:14px}.comp-k{display:flex;justify-content:space-between}.comp-k b{font-size:18px;font-variant-numeric:tabular-nums}
.comp-n{color:var(--suave);font-size:12px;margin-top:3px}
.pista{position:relative;margin-top:6px}.pista .barra{position:relative;background:transparent;height:14px;border-radius:4px}.pista .barra i{border-radius:4px;opacity:.92}
.pista::before{content:"";position:absolute;inset:0;background:var(--caja);border-radius:4px}
.banda{position:absolute;top:-3px;bottom:-3px;background:var(--banda);border-radius:3px}
.leyenda{display:flex;align-items:center;gap:6px;color:var(--suave);font-size:12px;margin-top:4px}.leyenda i{display:inline-block;width:14px;height:10px;background:var(--banda);border-radius:2px}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:14px}
th{font-weight:600;color:var(--suave);font-size:12px;text-align:right;padding:6px 4px;border-bottom:1px solid var(--linea)}
td{text-align:right;padding:8px 4px;border-bottom:1px solid var(--linea)}th:first-child,td:first-child{text-align:left}
form{display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin-top:14px;font-size:13px;color:var(--suave)}
input{font:inherit;padding:6px 8px;border:1px solid var(--linea);border-radius:6px;color:var(--texto);background:var(--fondo)}
button{font:inherit;padding:7px 12px;border:0;border-radius:6px;background:var(--texto);color:var(--fondo)}
.nota{color:var(--suave);font-size:12px;margin-top:20px}
.retro .fila span{font-size:14px}.retro b.si{color:var(--marca)}.retro b.no{color:var(--suave)}
@media (max-width:420px){.tarjeta .n{font-size:26px}.embudo .fila{grid-template-columns:96px 1fr 40px}}
</style></head><body><main>
<h1>Panel de impacto</h1>
<div class="sub">De Ley Llega · ${esc(fechaCorta(m.rango.desde))} a ${esc(fechaCorta(m.rango.hoy))}</div>
<form method="get"><label>Desde<br><input type="date" name="desde" value="${esc(m.rango.desde)}"></label><label>Hasta<br><input type="date" name="hasta" value="${esc(m.rango.hasta)}"></label><button>Ver</button></form>

<div class="grande">
  <div class="tarjeta marca"><div class="n">${pct(cf.confirmados.tasaEntrega)}</div><div class="k">entrega de los confirmados por WhatsApp</div></div>
  <div class="tarjeta"><div class="n">${pct(ref.min).replace(' %', '')}–${pct(ref.max)}</div><div class="k">promedio de contraentrega sin confirmar</div></div>
  <div class="tarjeta"><div class="n">${num(m.evitadas)}</div><div class="k">devoluciones evitadas (contadas una por una)</div></div>
  <div class="tarjeta marca"><div class="n">${usd(m.ahorro)}</div><div class="k">ahorro en fletes</div></div>
</div>

<h2>Tasa de entrega</h2>
${compHtml}
<div class="leyenda"><i></i> promedio de contraentrega sin confirmar (${pct(ref.min)} a ${pct(ref.max)})</div>
${m.antes.cerradas ? fila('Antes del bot (Dropi)', `${pct(m.antes.tasaEntrega)} · ${m.antes.entregado} de ${m.antes.cerradas}`) : ''}

${m.retro && m.retro.devueltos ? `<h2>Si el bot nuevo hubiera estado</h2>
<div class="grande"><div class="tarjeta"><div class="n">${pct(m.retro.tasaReal)}</div><div class="k">entrega real (${m.retro.entregados} de ${m.retro.entregados + m.retro.devueltos})</div></div>
<div class="tarjeta marca"><div class="n">${pct(m.retro.tasaConBot)}</div><div class="k">con el bot nuevo: ${m.retro.salvables} de ${m.retro.devueltos} devoluciones se salvaban</div></div></div>
<div class="retro">${m.retro.filas.map((f) => `<div class="fila"><span><b>#${f.num}</b> ${esc(f.motivo)}</span><b class="${f.salvable ? 'si' : 'no'}">${f.salvable ? 'Sí' : 'No'}</b></div>`).join('')}</div>
<p class="nota">Revisé cada pedido devuelto con sus mensajes y estados guardados. Solo cuenta como salvable si hay evidencia: dio otro día u otra dirección al menos 4 h antes de la devolución, era un pedido repetido despachado dos veces, o la novedad fue por dirección y la dirección no tenía calle. Si dijo que no lo quería, no tenía la plata, le llegó otro producto o nunca respondió, no cuenta.</p>` : ''}

<h2>Semana contra semana</h2>
<table><thead><tr><th>Semana</th><th>Pedidos</th><th>Entreg.</th><th>Devuel.</th><th>Entrega</th></tr></thead><tbody>${semanas}</tbody></table>

<h2>Embudo</h2>
<div class="embudo">${embudo.map(([k, v], i) => `<div class="fila${i === 4 ? ' malo' : ''}"><span>${k}</span>${barra(v / maxE)}<b>${v}</b></div>`).join('')}</div>
${fila('Confirmación por WhatsApp', pct(e.tasaConfirmacion))}
${fila('Tasa de entrega (todos los pedidos del bot)', pct(e.tasaEntrega))}
${fila('Tasa de devolución', pct(e.tasaDevolucion))}
${fila('En camino', num(e.en_camino))}

<h2>Novedades</h2>
${fila('Salvadas', num(m.novedades.salvadas))}
${fila('Perdidas', num(m.novedades.perdidas))}
${fila('Abiertas', num(m.novedades.abiertas))}
${fila('Cancelaciones a tiempo (confirmó y se arrepintió)', num(e.cancelados_a_tiempo))}
${fila('Nunca contestaron', num(e.nunca_contestaron))}
${fila('Frenados por la huella', num(e.frenados_huella))}
${fila('Cancelados por ti', num(e.cancelados_por_mi))}

<h2>Costos</h2>
${fila('IA', `${usd4(m.costos.ia)} · ${m.costos.iaLlamadas} llamadas`)}
${fila('Notas de voz a texto', usd4(m.costos.voz))}
${fila('Plantillas de WhatsApp', `${usd4(m.costos.whatsapp)} · ${m.costos.plantillas}`)}
${fila('Costo por pedido', usd4(m.costos.porPedido))}
${fila('Costo por entrega', usd4(m.costos.porEntrega))}

<h2>Funciones</h2>
${contadores}

<p class="nota">Ahorro = ${esc(m.comoSeCalcula)}. Solo cuenta devoluciones evitadas que se pueden señalar una por una: novedades que terminaron entregadas, clientas que confirmaron y cancelaron antes de que saliera, y pedidos repetidos que no se despacharon. Tasa de entrega = entregados ÷ (entregados + devueltos), por el día en que se cerró cada pedido. Semana contra semana: bloques de 7 días hacia atrás desde hoy. No cuentan los pedidos de prueba.</p>
</main></body></html>`;
}

/* ---------- acceso a /panel ---------- */

async function hashClave(clave) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('panel:' + clave));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

function igual(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const LOGIN = (error) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Panel</title>
<style>body{margin:0;background:#fff;color:#16181d;font:15px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}form{max-width:320px;margin:18vh auto;padding:0 16px;display:grid;gap:10px}input,button{font:inherit;padding:10px;border-radius:6px;border:1px solid #d6d9de}button{background:#16181d;color:#fff;border:0}p{color:#b54834;margin:0}</style>
</head><body><form method="post"><b>Panel de impacto</b><input type="password" name="clave" placeholder="Clave" autofocus>${error ? '<p>Clave incorrecta</p>' : ''}<button>Entrar</button></form></body></html>`;

// Maneja /panel: pide la clave (secret PANEL_CLAVE), deja una cookie y muestra el panel.
export async function servirPanel(req, env) {
  const html = (cuerpo, status = 200, extra = {}) => new Response(cuerpo, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...extra } });
  if (!env.PANEL_CLAVE) return html('El panel no tiene clave todavía (secret PANEL_CLAVE).', 503);
  const esperado = await hashClave(env.PANEL_CLAVE);
  const url = new URL(req.url);
  if (req.method === 'POST') {
    const f = await req.formData().catch(() => null);
    const clave = f ? String(f.get('clave') || '') : '';
    if (!igual(await hashClave(clave), esperado)) return html(LOGIN(true), 403);
    return new Response(null, { status: 303, headers: { location: url.pathname + url.search, 'set-cookie': `panel=${esperado}; Path=/panel; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000` } });
  }
  const cookie = (req.headers.get('cookie') || '').split(/;\s*/).find((x) => x.startsWith('panel='));
  if (!cookie || !igual(cookie.slice(6), esperado)) return html(LOGIN(false), 401);
  const fecha = (k) => (/^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get(k) || '') ? url.searchParams.get(k) : null);
  const hasta = fecha('hasta');
  const m = await calcular(env, { desde: fecha('desde'), hasta: hasta ? new Date(Date.parse(hasta) + DIA).toISOString().slice(0, 10) : null });
  m.rango.hasta = hasta || m.rango.hoy;
  if (url.searchParams.get('video') === '1') return html(paginaVideo(resumenVideo(m)));
  return html(paginaPanel(m));
}

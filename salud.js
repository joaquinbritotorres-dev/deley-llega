// Salud del sistema: cada problema avisa UNA vez cuando empieza y otra vez cuando se resuelve.
// El estado vive en ajustes (salud:<clave>) para que no se repita entre ejecuciones del worker.

const cache = new Map(); // clave → { activo, t } para no leer D1 en cada llamada exitosa

async function leer(env, clave) {
  const r = await env.DB.prepare('SELECT valor FROM ajustes WHERE clave=?').bind('salud:' + clave).first();
  try { return r ? JSON.parse(r.valor) : null; } catch (_) { return null; }
}

// activo: true si el problema está pasando ahora, false si todo salió bien.
// op.umbral: cuántas veces seguidas tiene que pasar antes de avisar (para no avisar por un tropiezo).
// op.avisar(html): cómo se avisa (Telegram). Devuelve 'avisado', 'resuelto' o null.
export async function problema(env, clave, activo, op = {}) {
  if (!env || !env.DB) return null;
  const ahora = op.ahora || Date.now();
  const c = cache.get(clave);
  if (!activo && c && !c.activo && ahora - c.t < 5 * 60 * 1000) return null;
  const estado = await leer(env, clave);
  if (!activo) {
    cache.set(clave, { activo: false, t: ahora });
    if (!estado) return null;
    await env.DB.prepare('DELETE FROM ajustes WHERE clave=?').bind('salud:' + clave).run();
    // solo el que logra borrar la marca de aviso manda el "ya se resolvió" (puede haber varias ejecuciones a la vez)
    const borrado = await env.DB.prepare('DELETE FROM ajustes WHERE clave=?').bind('salud_aviso:' + clave).run();
    const tocaAvisar = borrado && borrado.meta && borrado.meta.changes > 0;
    if (tocaAvisar && op.resuelto && op.avisar) { await op.avisar(op.resuelto); return 'resuelto'; }
    return null;
  }
  cache.set(clave, { activo: true, t: ahora });
  const e = estado || { desde: ahora, n: 0, avisado: false };
  e.n += 1;
  e.ultimo = ahora;
  let r = null;
  await env.DB.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind('salud:' + clave, JSON.stringify(e)).run();
  if (e.n >= (op.umbral || 1)) {
    // marca atómica: si dos ejecuciones llegan a la vez, solo una logra insertarla y solo esa avisa
    const ins = await env.DB.prepare('INSERT OR IGNORE INTO ajustes (clave, valor) VALUES (?, ?)').bind('salud_aviso:' + clave, String(ahora)).run();
    if (ins && ins.meta && ins.meta.changes > 0 && op.avisar && op.mensaje) { await op.avisar(op.mensaje); r = 'avisado'; }
  }
  return r;
}

export function olvidarSalud() { cache.clear(); }

// El cron deja su latido; cualquier request revisa que no lleve más de 20 min sin correr (corre cada 5).
export const CRON_MAX_MIN = 20;
let revisadoCron = 0;
export async function revisarCron(env, avisar, ahora = Date.now()) {
  if (ahora - revisadoCron < 60 * 1000) return null;
  revisadoCron = ahora;
  const r = await env.DB.prepare(`SELECT valor FROM ajustes WHERE clave='cron_latido'`).first();
  const ultimo = r ? Number(r.valor) : 0;
  if (!ultimo || ahora - ultimo < CRON_MAX_MIN * 60 * 1000) return null;
  const min = Math.round((ahora - ultimo) / 60000);
  return problema(env, 'cron', true, { avisar, ahora, mensaje: `⛔ <b>El cron no corre desde hace ${min} min</b> (debería correr cada 5). Sin él no salen recordatorios, avisos de envío ni el seguimiento en Dropi. Revisa en Cloudflare → Workers → okaa-bot → Triggers.` });
}
export function olvidarRevisionCron() { revisadoCron = 0; }

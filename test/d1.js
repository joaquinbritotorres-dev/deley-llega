// D1 falsa para las pruebas: SQLite en memoria (node:sqlite) con la misma forma que el binding de Cloudflare.
import { DatabaseSync } from 'node:sqlite';

export function d1Falsa() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE pedidos (id TEXT PRIMARY KEY, num INTEGER, nombre TEXT, primer_nombre TEXT, telefono TEXT, telefono_original TEXT, ciudad TEXT, direccion TEXT, detalle TEXT, total TEXT, quiere_abono INTEGER DEFAULT 0, estado TEXT DEFAULT 'PENDIENTE', abono TEXT DEFAULT '', guia TEXT, transportadora TEXT, topic_id INTEGER, card_msg_id INTEGER, creado_en INTEGER, confirmado_en INTEGER, ultimo_msg_cliente INTEGER, ultimo_msg_bot INTEGER, ultimo_ack INTEGER, recordatorios INTEGER DEFAULT 0, atencion INTEGER DEFAULT 0, cerrado INTEGER DEFAULT 0, ultimo_aviso TEXT DEFAULT '', ultima_alerta INTEGER, provincia TEXT, dropi_id TEXT, dropi_estado TEXT, dropi_check INTEGER);
    CREATE TABLE mensajes (id INTEGER PRIMARY KEY AUTOINCREMENT, pedido_id TEXT, telefono TEXT, sentido TEXT, tipo TEXT, texto TEXT, wa_id TEXT, creado_en INTEGER);
    CREATE TABLE outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, pedido_id TEXT, tipo TEXT, datos TEXT, enviar_desde INTEGER, creado_en INTEGER);
    CREATE TABLE ajustes (clave TEXT PRIMARY KEY, valor TEXT);
    CREATE TABLE vistos (wa_id TEXT PRIMARY KEY, creado_en INTEGER);
    CREATE TABLE paginas (ruta TEXT PRIMARY KEY, html TEXT, actualizado INTEGER);`);
  const limpiar = (v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v);
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => stmt(sql, a.map(limpiar)),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
  });
  return {
    db,
    prepare: (sql) => stmt(sql),
    batch: async (lista) => { const out = []; for (const s of lista) out.push(await s.run()); return out; },
    exec: async (sql) => db.exec(sql),
  };
}

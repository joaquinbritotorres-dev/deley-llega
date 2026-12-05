// Paso 4, salida fácil antes de despachar. Sin red y con datos inventados.
import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { d1Falsa } from './d1.js';
import worker from '../worker.js';
import { asegurarTablas } from '../metricas.js';

const H = 3600 * 1000;
const T0 = Date.parse('2026-12-07T15:00:00Z');
const TEL = '593991234567';
let red, DB, env;
beforeEach(async () => {
  mock.method(Date, 'now', () => T0);
  red = { tg: [], wa: [] };
  mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const u = String(url);
    const cuerpo = init.body ? JSON.parse(init.body) : null;
    if (u.startsWith('https://api.telegram.org/')) { red.tg.push(cuerpo); return Response.json({ ok: true, result: { message_id: 1, message_thread_id: 7 } }); }
    if (u.startsWith('https://graph.facebook.com/') && u.endsWith('/messages')) { if (cuerpo.status !== 'read') red.wa.push(cuerpo); return Response.json({ messages: [{ id: 'wamid.x' }] }); }
    throw new Error('red no permitida en pruebas: ' + u);
  });
  DB = d1Falsa();
  await asegurarTablas({ DB });
  env = { DB, WA_TOKEN: 'wa', WA_PHONE_ID: '1', TG_TOKEN: 'tg', TG_ADMIN_ID: '111', SIN_PAUSA: '1', HORA_INICIO: '8', HORA_FIN: '21' };
});
afterEach(() => {
  mock.restoreAll();
  assert.deepEqual(red.tg.filter((x) => /Error en /.test((x && x.text) || '')).map((x) => x.text.slice(0, 300)), []);
});
async function llamar(req) { const t = []; const r = await worker.fetch(req, env, { waitUntil: (p) => t.push(p) }); await Promise.all(t); return r; }
const boton = (id) => llamar(new Request('https://bot.test/webhook/whatsapp', { method: 'POST', body: JSON.stringify({ entry: [{ changes: [{ value: { contacts: [{ wa_id: TEL, profile: { name: 'Ana' } }], messages: [{ from: TEL, id: 'wamid.in' + Math.random(), timestamp: String(T0 / 1000), type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title: id } } }] } }] }] }) }));
function pedido(estado, extra = {}) {
  const d = { dropi_id: null, guia: null, confirmado_en: estado === 'PENDIENTE' ? null : T0 - H, ...extra };
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, primer_nombre, telefono, ciudad, direccion, detalle, total, estado, creado_en, confirmado_en, dropi_id, guia, ultimo_msg_cliente, ultimo_aviso)
    VALUES ('s1', 901, 'Ana Prueba', 'Ana', ?, 'Quito', 'Av. Amazonas y Colón', '1 cepillo', '$27.99', ?, ?, ?, ?, ?, ?, '')`).run(TEL, estado, T0 - 2 * H, d.confirmado_en, d.dropi_id, d.guia, T0 - 10 * 60000);
}
const evento = () => DB.db.prepare(`SELECT COUNT(*) n FROM eventos WHERE tipo='cancelacion_a_tiempo'`).get().n;
const estado = () => DB.db.prepare(`SELECT estado FROM pedidos WHERE id='s1'`).get().estado;

test('al confirmar le dice que si cambia de opinión avise antes de que salga', async () => {
  pedido('PENDIENTE');
  await boton('SI');
  assert.equal(estado(), 'CONFIRMADO');
  assert.ok(red.wa.some((m) => m.text && /Si cambias de opinión, avísame antes de que salga y no pasa nada/.test(m.text.body)));
});

test('se arrepiente antes de que salga: se cancela y cuenta como flete ahorrado', async () => {
  pedido('CONFIRMADO');
  await boton('CANCELAR_SI');
  assert.equal(estado(), 'CANCELADO');
  assert.equal(evento(), 1);
});

test('con orden en Dropi sin guía: se cancela y me avisa que la cancele yo en Dropi', async () => {
  pedido('CONFIRMADO', { dropi_id: '90009' });
  await boton('CANCELAR_SI');
  assert.equal(estado(), 'CANCELADO');
  assert.equal(evento(), 1);
  assert.ok(red.tg.some((x) => x && /Dropi no deja cancelar por API, así que cancélala tú/.test(x.text || '')));
});

test('si ya salió, no se cancela ni cuenta', async () => {
  pedido('DESPACHADO', { dropi_id: '90010', guia: 'LC5' });
  await boton('CANCELAR_SI');
  assert.equal(estado(), 'DESPACHADO');
  assert.equal(evento(), 0);
});

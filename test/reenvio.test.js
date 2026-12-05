// Paso 8, rescate de devueltos. Sin red y con datos inventados.
import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { d1Falsa } from './d1.js';
import worker from '../worker.js';

const H = 3600 * 1000;
const T0 = Date.parse('2026-12-07T15:00:00Z');
const TEL = '593991234567';
let red, DB, env, reloj;
beforeEach(() => {
  reloj = T0;
  mock.method(Date, 'now', () => reloj);
  red = { tg: [], wa: [] };
  mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const u = String(url);
    const cuerpo = init.body ? JSON.parse(init.body) : null;
    if (u.startsWith('https://api.telegram.org/')) { red.tg.push(cuerpo); return Response.json({ ok: true, result: { message_id: 1, message_thread_id: 7 } }); }
    if (u.startsWith('https://graph.facebook.com/') && u.endsWith('/messages')) { if (cuerpo.status !== 'read') red.wa.push(cuerpo); return Response.json({ messages: [{ id: 'wamid.x' + red.wa.length }] }); }
    throw new Error('red no permitida en pruebas: ' + u);
  });
  DB = d1Falsa();
  env = { DB, WA_TOKEN: 'wa', WA_PHONE_ID: '1', TG_TOKEN: 'tg', TG_ADMIN_ID: '111', SIN_PAUSA: '1', HORA_INICIO: '8', HORA_FIN: '21', MI_WHATSAPP: '593980000000' };
});
afterEach(() => {
  mock.restoreAll();
  assert.deepEqual(red.tg.filter((x) => /Error en /.test((x && x.text) || '')).map((x) => x.text.slice(0, 300)), []);
});
async function llamar(req) { const t = []; const r = await worker.fetch(req, env, { waitUntil: (p) => t.push(p) }); await Promise.all(t); return r; }
async function cron() { const t = []; await worker.scheduled({}, env, { waitUntil: (p) => t.push(p) }); await Promise.all(t); }
const wa = (m) => llamar(new Request('https://bot.test/webhook/whatsapp', { method: 'POST', body: JSON.stringify({ entry: [{ changes: [{ value: { contacts: [{ wa_id: TEL, profile: { name: 'Ana' } }], messages: [{ from: TEL, id: 'wamid.in' + Math.random(), timestamp: String(reloj / 1000), ...m }] } }] }] }) }));
const texto = (body) => wa({ type: 'text', text: { body } });
const verMensaje = () => wa({ type: 'button', button: { payload: 'VER_MENSAJE', text: 'Ver mensaje' } });
function pedido(ventanaAbierta, nombre = 'Ana Inventada', tel = TEL) {
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, primer_nombre, telefono, ciudad, direccion, detalle, total, estado, creado_en, confirmado_en, dropi_id, guia, ultimo_msg_cliente, ultimo_aviso)
    VALUES ('d1', 1101, ?, 'Ana', ?, 'Quito', 'Av. Amazonas y Colón', '1 cepillo', '$27.99', 'NOVEDAD', ?, ?, '90030', 'LC9', ?, '')`).run(nombre, tel, T0 - 10 * 24 * H, T0 - 10 * 24 * H, ventanaAbierta ? T0 - H : T0 - 5 * 24 * H);
}
const devuelto = () => llamar(new Request('https://bot.test/estado', { method: 'POST', body: JSON.stringify({ id: 'd1', estado: 'DEVUELTO' }) }));
const fila = () => DB.db.prepare(`SELECT * FROM pedidos WHERE id='d1'`).get();

test('devuelto con la ventana cerrada: le llega "Ver mensaje" y al tocarlo, la oferta de reenvío', async () => {
  pedido(false);
  await devuelto();
  assert.equal(red.wa.length, 0, 'no le escribe al instante');
  reloj = T0 + 15 * 60000; await cron();
  const plantilla = red.wa.at(-1);
  assert.equal(plantilla.type, 'template');
  assert.equal(plantilla.template.name, 'okaa_mensaje_pedido');
  await verMensaje();
  assert.match(red.wa.at(-1).text.body, /volvamos a enviar/);
  assert.equal(fila().estado, 'DEVUELTO', 'tocar "Ver mensaje" no cuenta como respuesta');
  await texto('sí, mándamelo de nuevo porfa');
  assert.equal(fila().estado, 'CONFIRMADO');
  assert.equal(fila().dropi_id, null, 'lista para crear la orden nueva');
  assert.equal(DB.db.prepare(`SELECT COUNT(*) n FROM eventos WHERE tipo='reenvio'`).get().n, 1);
});

test('si responde otra cosa, el bot se calla y me avisa', async () => {
  pedido(true);
  await devuelto();
  reloj = T0 + 15 * 60000; await cron();
  assert.match(red.wa.at(-1).text.body, /volvamos a enviar/);
  await texto('es que no estuve ese dia, quien me lo trae?');
  assert.equal(fila().estado, 'DEVUELTO');
  assert.match(fila().ultimo_aviso, /PAUSA/);
  assert.ok(red.tg.some((x) => x && /no fue un sí claro/.test(x.text || '')));
});

test('se ofrece una sola vez por número', async () => {
  pedido(true);
  await devuelto();
  reloj = T0 + 15 * 60000; await cron();
  const n = red.wa.length;
  DB.db.prepare(`DELETE FROM ajustes WHERE clave LIKE 'reenvio:%'`).run();
  DB.db.prepare(`INSERT INTO outbox (pedido_id, tipo, datos, enviar_desde, creado_en) VALUES ('d1', 'reenvio_ofrecer', '{}', ?, ?)`).run(reloj, reloj);
  reloj += 10 * 60000; await cron();
  assert.equal(red.wa.length, n);
});

test('de noche espera a las 8:00 de Ecuador', async () => {
  reloj = Date.parse('2026-12-07T03:00:00Z'); // 22:00 en Ecuador
  pedido(true);
  await devuelto();
  reloj += 15 * 60000; await cron();
  assert.equal(red.wa.length, 0);
  reloj = Date.parse('2026-12-07T13:05:00Z'); await cron(); // 8:05
  assert.ok(red.wa.some((m) => (m.text && /volvamos a enviar/.test(m.text.body)) || m.type === 'template'));
});

test('a los pedidos de prueba no se les ofrece', async () => {
  pedido(true, 'PRUEBA bot');
  await devuelto();
  reloj = T0 + 15 * 60000; await cron();
  assert.equal(red.wa.length, 0);
});

test('un sí con condiciones no cuenta como sí claro', async () => {
  pedido(true);
  await devuelto();
  reloj = T0 + 15 * 60000; await cron();
  await texto('si pero a otra direccion');
  assert.equal(fila().estado, 'DEVUELTO');
  assert.match(fila().ultimo_aviso, /PAUSA/);
});

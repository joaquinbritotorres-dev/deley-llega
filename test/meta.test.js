// Paso 9, evento "Entregado" para Meta. Sin red: Meta es de mentira. Datos inventados.
import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { d1Falsa } from './d1.js';
import worker from '../worker.js';

const H = 3600 * 1000;
const T0 = Date.parse('2026-12-07T15:00:00Z');
const TEL = '593991234567';
let red, DB, env;
beforeEach(() => {
  mock.method(Date, 'now', () => T0);
  red = { tg: [], wa: [], meta: [] };
  mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const u = String(url);
    const cuerpo = init.body ? JSON.parse(init.body) : null;
    if (u.startsWith('https://api.telegram.org/')) { red.tg.push(cuerpo); return Response.json({ ok: true, result: { message_id: 1, message_thread_id: 7 } }); }
    if (u.endsWith('/events')) { red.meta.push({ url: u, ...cuerpo }); return Response.json({ events_received: 1 }); }
    if (u.startsWith('https://graph.facebook.com/') && u.endsWith('/messages')) { if (cuerpo.status !== 'read') red.wa.push(cuerpo); return Response.json({ messages: [{ id: 'wamid.x' }] }); }
    throw new Error('red no permitida en pruebas: ' + u);
  });
  DB = d1Falsa();
  env = { DB, WA_TOKEN: 'wa', WA_PHONE_ID: '1', TG_TOKEN: 'tg', TG_ADMIN_ID: '111', SIN_PAUSA: '1', META_CAPI_TOKEN: 'token-falso', PIXEL_WEB_ID: '999' };
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, primer_nombre, telefono, ciudad, direccion, detalle, total, estado, creado_en, confirmado_en, dropi_id, guia, ultimo_msg_cliente, ultimo_aviso)
    VALUES ('m1', 1001, 'María José Peñafiel', 'María', ?, 'Cuenca', 'Av. Solano', '1 cepillo', '$27.99', 'EN_REPARTO', ?, ?, '90020', 'LC1', ?, '')`).run(TEL, T0 - 96 * H, T0 - 95 * H, T0 - 30 * H);
});
afterEach(() => {
  mock.restoreAll();
  assert.deepEqual(red.tg.filter((x) => /Error en /.test((x && x.text) || '')).map((x) => x.text.slice(0, 300)), []);
});
async function llamar(req) { const t = []; const r = await worker.fetch(req, env, { waitUntil: (p) => t.push(p) }); await Promise.all(t); return r; }
const entregado = () => llamar(new Request('https://bot.test/estado', { method: 'POST', body: JSON.stringify({ id: 'm1', estado: 'ENTREGADO' }) }));
const entregados = () => red.meta.flatMap((x) => x.data).filter((e) => e.event_name === 'Entregado');

test('si vino por un anuncio de WhatsApp: Entregado con su ctwa_clid, valor y moneda', async () => {
  DB.db.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('ctwa:991234567', ?), ('capi_dataset', '555')`).run(JSON.stringify({ clid: 'clid-prueba', t: T0 - 5 * 24 * H }));
  await entregado();
  const ev = entregados();
  assert.equal(ev.length, 1);
  assert.equal(ev[0].user_data.ctwa_clid, 'clid-prueba');
  assert.equal(ev[0].action_source, 'business_messaging');
  assert.deepEqual(ev[0].custom_data, { currency: 'USD', value: 27.99, content_ids: ['cepillo'], content_type: 'product' });
  assert.equal(ev[0].event_id, 'entregado-m1');
  assert.match(red.meta[0].url, /\/555\/events$/);
});

test('si vino por la web: Entregado al píxel con datos cifrados y el fbp/fbc de su compra', async () => {
  DB.db.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('fbweb:991234567', ?)`).run(JSON.stringify({ fbp: 'fb.1.123', fbc: 'fb.1.456', t: T0 - 5 * 24 * H }));
  await entregado();
  const ev = entregados()[0];
  assert.match(red.meta[0].url, /\/999\/events$/);
  assert.equal(ev.action_source, 'system_generated');
  assert.equal(ev.user_data.fbp, 'fb.1.123');
  assert.match(ev.user_data.ph[0], /^[0-9a-f]{64}$/, 'el teléfono va cifrado');
  assert.ok(!JSON.stringify(ev).includes('991234567'), 'el teléfono nunca va en claro');
  assert.ok(!JSON.stringify(ev).includes('María'), 'el nombre nunca va en claro');
  assert.equal(ev.custom_data.value, 27.99);
});

test('se manda una sola vez por pedido y cuenta en el panel', async () => {
  await entregado();
  DB.db.prepare(`UPDATE pedidos SET estado='EN_REPARTO', cerrado=0 WHERE id='m1'`).run();
  await entregado();
  assert.equal(entregados().length, 1);
  assert.equal(DB.db.prepare(`SELECT COUNT(*) n FROM eventos WHERE tipo='meta_entregado'`).get().n, 1);
});

test('el Purchase de la web sigue saliendo igual que antes', async () => {
  const d = { ev: 'Purchase', id: 'ev-123', value: 27.99, tel: '0991234567', fbp: 'fb.1.123', prod: 'cepillo', url: 'https://okaa.store/cepillo', num: 1 };
  await llamar(new Request('https://okaa.store/gotas/ev', { method: 'POST', body: JSON.stringify(d), headers: { 'user-agent': 'prueba' } }));
  const ev = red.meta.at(-1).data[0];
  assert.equal(ev.event_name, 'Purchase');
  assert.equal(ev.event_id, 'ev-123');
  assert.equal(ev.action_source, 'website');
  assert.deepEqual(ev.custom_data, { currency: 'USD', value: 27.99, content_type: 'product', content_ids: ['cepillo'], num_items: 1 });
});

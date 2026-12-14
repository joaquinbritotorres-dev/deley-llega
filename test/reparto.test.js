// Paso 6, día de entrega. Sin red y con datos inventados.
import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { d1Falsa } from './d1.js';
import worker from '../worker.js';

const H = 3600 * 1000;
const T0 = Date.parse('2026-12-07T13:30:00Z'); // 8:30 en Ecuador
const TEL = '593991234567';
let red, DB, env, reloj;

beforeEach(() => {
  reloj = T0;
  mock.method(Date, 'now', () => reloj);
  red = { tg: [], wa: [] };
  mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const u = String(url);
    const cuerpo = init.body ? JSON.parse(init.body) : null;
    if (u.startsWith('https://api.telegram.org/')) { red.tg.push(cuerpo); return Response.json({ ok: true, result: { message_id: red.tg.length, message_thread_id: 7 } }); }
    if (u.startsWith('https://graph.facebook.com/') && u.endsWith('/messages')) { if (cuerpo.status !== 'read') red.wa.push(cuerpo); return Response.json({ messages: [{ id: 'wamid.x' + red.wa.length }] }); }
    throw new Error('red no permitida en pruebas: ' + u);
  });
  DB = d1Falsa();
  env = { DB, WA_TOKEN: 'wa', WA_PHONE_ID: '1', TG_TOKEN: 'tg', TG_ADMIN_ID: '111', SIN_PAUSA: '1', HORA_INICIO: '8', HORA_FIN: '21' };
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, primer_nombre, telefono, ciudad, direccion, detalle, total, estado, creado_en, confirmado_en, dropi_id, guia, transportadora, ultimo_msg_cliente, ultimo_aviso)
    VALUES ('r1', 601, 'Rosa Inventada', 'Rosa', ?, 'Guayaquil', 'Cdla. Los Ceibos mz 12 villa 4', '1 cepillo', '$27.99', 'DESPACHADO', ?, ?, '90002', 'LC999', 'LAARCOURIER', ?, '')`).run(TEL, T0 - 72 * H, T0 - 71 * H, T0 - 30 * H);
});
afterEach(() => {
  mock.restoreAll();
  assert.deepEqual(red.tg.filter((x) => /Error en /.test(x.text || '')).map((x) => x.text.slice(0, 300)), []);
});

async function llamar(req) { const t = []; const r = await worker.fetch(req, env, { waitUntil: (p) => t.push(p) }); await Promise.all(t); return r; }
const estado = (d) => llamar(new Request('https://bot.test/estado', { method: 'POST', body: JSON.stringify(d) }));
const wa = (m) => llamar(new Request('https://bot.test/webhook/whatsapp', { method: 'POST', body: JSON.stringify({ entry: [{ changes: [{ value: { contacts: [{ wa_id: TEL, profile: { name: 'Rosa' } }], messages: [{ from: TEL, id: 'wamid.in' + Math.random(), timestamp: String(Math.floor(reloj / 1000)), ...m }] } }] }] }) }));
const boton = (id) => wa({ type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title: id } } });
const texto = (body) => wa({ type: 'text', text: { body } });
const eventos = (t) => DB.db.prepare('SELECT COUNT(*) n FROM eventos WHERE tipo=?').get(t).n;
const tg = () => red.tg.map((x) => x.text || '');

test('sale a reparto: le avisa con el total y los botones, con la plantilla aprobada', async () => {
  await estado({ id: 'r1', estado: 'EN_REPARTO' });
  const m = red.wa.at(-1);
  assert.equal(m.type, 'template');
  assert.equal(m.template.name, 'okaa_en_reparto');
});

test('de noche no le escribe: el aviso queda para las 8:00 de Ecuador', async () => {
  reloj = Date.parse('2026-12-07T04:00:00Z'); // 23:00 en Ecuador
  await estado({ id: 'r1', estado: 'EN_REPARTO' });
  assert.equal(red.wa.length, 0);
  assert.ok(DB.db.prepare(`SELECT 1 FROM outbox WHERE pedido_id='r1' AND tipo='aviso'`).get());
});

test('"Sí, estaré" cuenta en el panel una vez', async () => {
  await estado({ id: 'r1', estado: 'EN_REPARTO' });
  await boton('REPARTO_SI');
  await boton('REPARTO_SI');
  assert.equal(eventos('si_estoy'), 1);
});

test('"Hoy no puedo" → recibe otra persona: pide nombre y celular, y deja la solución lista', async () => {
  await estado({ id: 'r1', estado: 'EN_REPARTO' });
  await boton('REPARTO_NO');
  assert.deepEqual(red.wa.at(-1).interactive.action.buttons.map((b) => b.reply.id), ['REP_OTRA', 'REP_DIA', 'REP_OFICINA']);
  await boton('REP_OTRA');
  assert.match(red.wa.at(-1).text.body, /nombre y el celular/);
  await texto('mi hermana carmen');
  assert.match(red.wa.at(-1).text.body, /celular de esa persona/);
  await texto('0987654321');
  assert.match(red.wa.at(-1).text.body, /lo recibe hermana carmen, al 0987654321/);
  const sol = tg().find((t) => /Para pegar en Dropi/.test(t));
  assert.match(sol, /Recibe hermana carmen \(0987654321\)/);
  assert.match(sol, /Celular: <code>0987654321<\/code>/);
  assert.equal(eventos('no_estoy'), 1);
});

test('recibe otra persona, todo en un mensaje con jerga', async () => {
  await estado({ id: 'r1', estado: 'EN_REPARTO' });
  await boton('REPARTO_NO');
  await boton('REP_OTRA');
  await texto('lo recibe mi mami Luz 099 765 4321');
  assert.match(red.wa.at(-1).text.body, /lo recibe .*Luz, al 0997654321/);
});

test('"Otro día": anota el día para la transportadora', async () => {
  await estado({ id: 'r1', estado: 'EN_REPARTO' });
  await boton('REPARTO_NO');
  await boton('REP_DIA');
  await texto('el sabado en la mañana porfa');
  assert.match(red.wa.at(-1).text.body, /te lo llevan el sabado en la mañana\. Te aviso/);
  assert.ok(tg().some((t) => /Entrega: el sabado en la mañana porfa/.test(t)));
});

test('"Lo retiro en oficina": deja la solución y le dice que lleve la cédula', async () => {
  await estado({ id: 'r1', estado: 'EN_REPARTO' });
  await boton('REPARTO_NO');
  await boton('REP_OFICINA');
  assert.ok(tg().some((t) => /Cliente retira en oficina/.test(t) && /Nombre: <code>Rosa Inventada<\/code>/.test(t)));
  assert.match(red.wa.at(-1).text.body, /cédula/);
});

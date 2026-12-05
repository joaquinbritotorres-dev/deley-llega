// Paso 5, video "mira lo que te va a llegar". Sin red: Telegram y WhatsApp de mentira. Datos inventados.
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
  red = { tg: [], wa: [], subidas: 0 };
  mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const u = String(url);
    let cuerpo = null; try { cuerpo = typeof init.body === 'string' ? JSON.parse(init.body) : null; } catch (_) {}
    if (u.endsWith('/getFile')) return Response.json({ ok: true, result: { file_path: 'videos/file_1.mp4' } });
    if (u.includes('api.telegram.org/file/')) return new Response(new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]));
    if (u.startsWith('https://api.telegram.org/')) { red.tg.push(cuerpo); return Response.json({ ok: true, result: { message_id: 1, message_thread_id: 7 } }); }
    if (u.endsWith('/media') && init.body instanceof FormData) { red.subidas++; return Response.json({ id: 'media-video-' + red.subidas }); }
    if (u.startsWith('https://graph.facebook.com/') && u.endsWith('/messages')) { if (cuerpo.status !== 'read') red.wa.push(cuerpo); return Response.json({ messages: [{ id: 'wamid.x' }] }); }
    throw new Error('red no permitida en pruebas: ' + u);
  });
  DB = d1Falsa();
  env = { DB, WA_TOKEN: 'wa', WA_PHONE_ID: '1', TG_TOKEN: 'tg', TG_ADMIN_ID: '111', SIN_PAUSA: '1', HORA_INICIO: '8', HORA_FIN: '21' };
});
afterEach(() => {
  mock.restoreAll();
  assert.deepEqual(red.tg.filter((x) => /Error en /.test((x && x.text) || '')).map((x) => x.text.slice(0, 300)), []);
});

async function llamar(req) { const t = []; const r = await worker.fetch(req, env, { waitUntil: (p) => t.push(p) }); await Promise.all(t); return r; }
const telegram = (message) => llamar(new Request('https://bot.test/webhook/telegram', { method: 'POST', body: JSON.stringify({ update_id: 1, message: { message_id: 50, from: { id: 111, is_bot: false }, chat: { id: -100, type: 'supergroup' }, ...message } }) }));
const respuestaTg = () => red.tg.filter((x) => x && x.text).at(-1).text;
const estado = (d) => llamar(new Request('https://bot.test/estado', { method: 'POST', body: JSON.stringify(d) }));
const texto = (body) => llamar(new Request('https://bot.test/webhook/whatsapp', { method: 'POST', body: JSON.stringify({ entry: [{ changes: [{ value: { contacts: [{ wa_id: TEL, profile: { name: 'Ana' } }], messages: [{ from: TEL, id: 'wamid.in' + Math.random(), timestamp: String(reloj / 1000), type: 'text', text: { body } }] } }] }] }) }));
const subirVideo = (extra = '') => telegram({ text: '/video cepillo' + extra, reply_to_message: { message_id: 49, video: { file_id: 'tg-video-1', file_size: 3e6, mime_type: 'video/mp4' } } });
function pedido(ventanaAbierta) {
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, primer_nombre, telefono, ciudad, direccion, detalle, total, estado, creado_en, confirmado_en, dropi_id, ultimo_msg_cliente, ultimo_aviso)
    VALUES ('v1', 801, 'Ana Prueba', 'Ana', ?, 'Quito', 'Av. Amazonas y Colón', '1 cepillo', '$27.99', 'CONFIRMADO', ?, ?, '90003', ?, '')`).run(TEL, T0 - 5 * H, T0 - 5 * H, ventanaAbierta ? T0 - H : T0 - 30 * H);
}
const videos = () => red.wa.filter((x) => x.type === 'video' || (x.type === 'template' && x.template.name === 'okaa_video_pedido'));

test('/video respondiendo a un video lo sube a WhatsApp y lo guarda para el producto', async () => {
  await subirVideo(' Mira tu cepillo en acción 💖');
  assert.equal(red.subidas, 1);
  const v = JSON.parse(DB.db.prepare(`SELECT valor FROM ajustes WHERE clave='video:cepillo'`).get().valor);
  assert.equal(v.media, 'media-video-1');
  assert.equal(v.tg, 'tg-video-1');
  assert.equal(v.texto, 'Mira tu cepillo en acción 💖');
  assert.match(respuestaTg(), /Video del <b>cepillo<\/b> listo/);
  assert.match(respuestaTg(), /okaa_video_pedido/, 'me deja la plantilla para aprobar');
});

test('/video sin responder a un video, o con un producto que no existe, explica qué hacer', async () => {
  await telegram({ text: '/video cepillo' });
  assert.match(respuestaTg(), /Responde a un video/);
  await telegram({ text: '/video secador', reply_to_message: { video: { file_id: 'x' } } });
  assert.match(respuestaTg(), /No conozco el producto/);
  await telegram({ text: '/video cepillo', reply_to_message: { video: { file_id: 'x', file_size: 30e6 } } });
  assert.match(respuestaTg(), /hasta 16 MB/);
});

test('cuando sale el pedido y la ventana está abierta, le manda el video una sola vez', async () => {
  await subirVideo(' Mira tu cepillo en acción 💖');
  pedido(true);
  await estado({ id: 'v1', estado: 'DESPACHADO', guia: 'LC1', transportadora: 'LAARCOURIER' });
  assert.equal(videos().length, 1);
  assert.deepEqual(videos()[0].video, { id: 'media-video-1', caption: 'Mira tu cepillo en acción 💖' });
  await estado({ id: 'v1', estado: 'DESPACHADO' });
  assert.equal(videos().length, 1, 'no lo repite');
  assert.equal(DB.db.prepare(`SELECT COUNT(*) n FROM eventos WHERE tipo='video_enviado'`).get().n, 1);
});

test('con la ventana cerrada lo deja pendiente y se lo manda apenas escriba', async () => {
  await subirVideo();
  pedido(false);
  await estado({ id: 'v1', estado: 'DESPACHADO', guia: 'LC1' });
  assert.equal(videos().length, 0, 'no manda texto libre fuera de las 24 h');
  await texto('gracias!! cuando llega');
  assert.equal(videos().length, 1);
  assert.match(videos()[0].video.caption, /así es lo que te va a llegar/);
});

test('con la plantilla aprobada, la usa fuera de la ventana', async () => {
  await subirVideo();
  await telegram({ text: '/video plantilla' });
  pedido(false);
  await estado({ id: 'v1', estado: 'DESPACHADO', guia: 'LC1' });
  const t = videos()[0];
  assert.equal(t.type, 'template');
  assert.deepEqual(t.template.components[0], { type: 'header', parameters: [{ type: 'video', video: { id: 'media-video-1' } }] });
});

test('pasados 25 días vuelve a subir el video desde Telegram (el id de WhatsApp vence a los 30)', async () => {
  await subirVideo();
  reloj = T0 + 26 * 24 * H;
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, primer_nombre, telefono, detalle, total, estado, creado_en, dropi_id, ultimo_msg_cliente, ultimo_aviso)
    VALUES ('v2', 802, 'Ana Prueba', 'Ana', ?, '1 cepillo', '$27.99', 'CONFIRMADO', ?, '90004', ?, '')`).run(TEL, reloj - 5 * H, reloj - H);
  await estado({ id: 'v2', estado: 'DESPACHADO', guia: 'LC2' });
  assert.equal(red.subidas, 2);
  assert.equal(videos().at(-1).video.id, 'media-video-2');
});

// Paso 11, salud del sistema: una sola alerta por problema, y otra cuando se resuelve. Sin red.
import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { d1Falsa } from './d1.js';
import { problema, olvidarSalud, olvidarRevisionCron } from '../salud.js';
import worker from '../worker.js';

const T0 = Date.parse('2026-12-06T15:00:00Z');
let reloj, red, DB, env, respuestaIA, respuestaDropi, respuestaWA;
beforeEach(() => {
  olvidarSalud(); olvidarRevisionCron();
  reloj = T0;
  mock.method(Date, 'now', () => reloj);
  red = { tg: [], ia: 0, dropi: 0 };
  respuestaIA = () => new Response('{"error":{"message":"Arrearage"}}', { status: 500 });
  respuestaDropi = () => Response.json({ isSuccess: false, message: 'Unauthorized' }, { status: 401 });
  respuestaWA = () => Response.json({ messages: [{ id: 'wamid.x' }] });
  mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const u = String(url);
    const cuerpo = init.body && typeof init.body === 'string' ? JSON.parse(init.body) : null;
    if (u.startsWith('https://api.telegram.org/')) { red.tg.push(cuerpo); return Response.json({ ok: true, result: { message_id: 1, message_thread_id: 7 } }); }
    if (u.includes('/chat/completions')) { red.ia++; return respuestaIA(); }
    if (u.startsWith('https://api.dropi.ec/')) { red.dropi++; return respuestaDropi(); }
    if (u.startsWith('https://graph.facebook.com/') && u.endsWith('/messages')) return respuestaWA();
    throw new Error('red no permitida en pruebas: ' + u);
  });
  DB = d1Falsa();
  env = { DB, TG_TOKEN: 'tg', TG_ADMIN_ID: '111', WA_TOKEN: 'wa', WA_PHONE_ID: '1', LLM_KEY: 'llm', SIN_PAUSA: '1', PRUEBA_IA_CLAVE: 'k', DROPI_TOKEN: 'dropi-falso', LLM_MAX_DIA: '2' };
});
afterEach(() => mock.restoreAll());
async function llamar(req) { const t = []; const r = await worker.fetch(req, env, { waitUntil: (p) => t.push(p) }); await Promise.all(t); return r; }
async function cron() { const t = []; await worker.scheduled({}, env, { waitUntil: (p) => t.push(p) }); await Promise.all(t); }
const avisos = (re) => red.tg.filter((x) => x && re.test(x.text || ''));

test('un problema avisa una sola vez, respeta el umbral y avisa cuando se resuelve', async () => {
  const env2 = { DB: d1Falsa() };
  const dichos = [];
  const op = { umbral: 3, avisar: async (t) => dichos.push(t), mensaje: 'se cayó', resuelto: 'volvió' };
  assert.equal(await problema(env2, 'x', true, op), null);
  assert.equal(await problema(env2, 'x', true, op), null);
  assert.equal(await problema(env2, 'x', true, op), 'avisado');
  for (let i = 0; i < 20; i++) await problema(env2, 'x', true, op);
  assert.deepEqual(dichos, ['se cayó']);
  assert.equal(await problema(env2, 'x', false, op), 'resuelto');
  assert.equal(await problema(env2, 'x', false, op), null);
  assert.deepEqual(dichos, ['se cayó', 'volvió']);
  // un tropiezo que se resuelve antes del umbral no avisa nada
  olvidarSalud();
  await problema(env2, 'y', true, op);
  assert.equal(await problema(env2, 'y', false, op), null);
  assert.deepEqual(dichos, ['se cayó', 'volvió']);
});

test('la IA caída avisa una vez, aunque falle muchas veces', async () => {
  const caso = { titulo: 'x', nombre: 'Ana', mensajes: ['hola cuanto cuesta', 'y el envio', 'ok', 'gracias'] };
  for (let i = 0; i < 3; i++) await llamar(new Request('https://bot.test/admin/prueba-ia', { method: 'POST', body: JSON.stringify({ k: 'k', casos: [caso] }) }));
  assert.ok(red.ia >= 3);
  assert.equal(avisos(/La IA no responde/).length, 1);
  respuestaIA = () => Response.json({ choices: [{ message: { content: '{"intencion":"pregunta","respuesta":"ok"}' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  olvidarSalud();
  await llamar(new Request('https://bot.test/admin/prueba-ia', { method: 'POST', body: JSON.stringify({ k: 'k', casos: [{ ...caso, mensajes: ['hola'] }] }) }));
  assert.equal(avisos(/La IA volvió a responder/).length, 1);
});

test('Dropi rechaza el token (401): un aviso con cómo arreglarlo', async () => {
  for (let i = 0; i < 4; i++) await llamar(new Request('https://bot.test/admin/prueba-ia', { method: 'POST', body: JSON.stringify({ k: 'k', dropiProducto: '123' }) }));
  assert.ok(red.dropi >= 4);
  const a = avisos(/Dropi rechaza el token de la tienda/);
  assert.equal(a.length, 1);
  assert.match(a[0].text, /wrangler secret put DROPI_TOKEN/);
  respuestaDropi = () => Response.json({ isSuccess: true, objects: { id: 123, name: 'Producto' } });
  olvidarSalud();
  await llamar(new Request('https://bot.test/admin/prueba-ia', { method: 'POST', body: JSON.stringify({ k: 'k', dropiProducto: '123' }) }));
  assert.equal(avisos(/token de Dropi volvió a funcionar/).length, 1);
});

test('el cron parado se detecta desde cualquier request, una sola vez, y avisa cuando vuelve', async () => {
  DB.db.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('cron_latido', ?)`).run(String(T0 - 10 * 60000));
  await llamar(new Request('https://bot.test/nada'));
  assert.equal(avisos(/El cron no corre/).length, 0, 'con 10 min no pasa nada');
  reloj = T0 + 30 * 60000; olvidarRevisionCron();
  await llamar(new Request('https://bot.test/nada'));
  assert.equal(avisos(/El cron no corre desde hace 40 min/).length, 1);
  reloj += 5 * 60000; olvidarRevisionCron();
  await llamar(new Request('https://bot.test/nada'));
  assert.equal(avisos(/El cron no corre/).length, 1, 'no repite');
  olvidarSalud();
  await cron();
  assert.equal(avisos(/El cron volvió a correr/).length, 1);
});

test('el token de WhatsApp vencido avisa una vez aunque fallen muchos envíos', async () => {
  respuestaWA = () => Response.json({ error: { code: 190, message: 'Error validating access token' } }, { status: 401 });
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, primer_nombre, telefono, detalle, total, estado, creado_en, ultimo_msg_cliente, ultimo_aviso) VALUES ('w', 1, 'Ana Inventada', 'Ana', '593991234567', '1 cepillo', '$27.99', 'EN_REPARTO', ?, ?, '')`).run(T0 - 3600e3, T0 - 600e3);
  for (const id of ['REPARTO_SI', 'REPARTO_SI', 'REPARTO_SI']) {
    await llamar(new Request('https://bot.test/webhook/whatsapp', { method: 'POST', body: JSON.stringify({ entry: [{ changes: [{ value: { contacts: [], messages: [{ from: '593991234567', id: 'in' + Math.random(), timestamp: String(T0 / 1000), type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title: id } } }] } }] }] }) }));
  }
  assert.equal(avisos(/<b>El token de WhatsApp venció\.<\/b>/).length, 1);
});

test('una conversación que llega al límite diario de IA avisa una vez', async () => {
  respuestaIA = () => Response.json({ choices: [{ message: { content: '{"intencion":"pregunta","respuesta":"Te llega en 2 a 7 días según la ciudad"}' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, primer_nombre, telefono, detalle, total, estado, creado_en, confirmado_en, ultimo_msg_cliente, ultimo_aviso) VALUES ('l', 7, 'Ana Inventada', 'Ana', '593991234567', '1 cepillo', '$27.99', 'CONFIRMADO', ?, ?, ?, '')`).run(T0 - 3600e3, T0 - 3600e3, T0 - 600e3);
  for (const t of ['cuando llega', 'y por donde viene', 'a que hora', 'ok y si no estoy']) {
    reloj += 60000;
    await llamar(new Request('https://bot.test/webhook/whatsapp', { method: 'POST', body: JSON.stringify({ entry: [{ changes: [{ value: { contacts: [], messages: [{ from: '593991234567', id: 'in' + Math.random(), timestamp: String(reloj / 1000), type: 'text', text: { body: t } }] } }] }] }) }));
  }
  assert.equal(avisos(/llegó al límite de 2 respuestas de IA/).length, 1);
});

test('las marcas de límite de IA de días anteriores se limpian en el cron', async () => {
  DB.db.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('salud:ia_limite:l:2026-12-01', '{}'), ('salud_aviso:ia_limite:l:2026-12-01', '1'), ('salud:ia_limite:l:2026-12-06', '{}')`).run();
  await cron();
  const quedan = DB.db.prepare(`SELECT clave FROM ajustes WHERE clave LIKE '%ia_limite%'`).all().map((x) => x.clave);
  assert.deepEqual(quedan, ['salud:ia_limite:l:2026-12-06']);
});

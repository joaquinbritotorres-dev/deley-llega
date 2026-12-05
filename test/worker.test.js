// Pruebas del worker entero, sin red: fetch de mentira que solo responde a Telegram y a la IA, y falla con cualquier otro.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { d1Falsa } from './d1.js';
import worker from '../worker.js';

function redFalsa() {
  const llamadas = [];
  const fetchFalso = async (url, init = {}) => {
    const u = String(url);
    const cuerpo = init.body ? JSON.parse(init.body) : null;
    llamadas.push({ url: u, cuerpo });
    if (u.startsWith('https://api.telegram.org/')) return Response.json({ ok: true, result: { message_id: 1 } });
    if (u.includes('/chat/completions')) {
      return Response.json({
        model: cuerpo.model,
        choices: [{ message: { content: JSON.stringify({ intencion: 'pregunta', respuesta: 'Llega en 2 a 7 días según la ciudad', listo: false }) } }],
        usage: { prompt_tokens: 1200, completion_tokens: 80, total_tokens: 1280 },
      });
    }
    throw new Error('red no permitida en pruebas: ' + u);
  };
  return { llamadas, fetchFalso };
}

function ctxFalso() {
  const pendientes = [];
  return { pendientes, waitUntil: (p) => pendientes.push(p), listo: () => Promise.all(pendientes) };
}

const ENV = (DB) => ({ DB, TG_TOKEN: 'tg-falso', TG_ADMIN_ID: '111', TG_SECRET: 'secreto-falso', PANEL_CLAVE: 'clave-panel', LLM_KEY: 'llm-falsa', SIN_PAUSA: '1' });

test('/panel está ruteado en el worker y pide clave', async () => {
  const { fetchFalso } = redFalsa();
  mock.method(globalThis, 'fetch', fetchFalso);
  const r = await worker.fetch(new Request('https://okaa.store/panel'), ENV(d1Falsa()), ctxFalso());
  assert.equal(r.status, 401);
  assert.match(await r.text(), /Clave/);
  mock.restoreAll();
});

test('/metricas en Telegram responde con números', async () => {
  const { llamadas, fetchFalso } = redFalsa();
  mock.method(globalThis, 'fetch', fetchFalso);
  const DB = d1Falsa();
  await DB.prepare(`INSERT INTO pedidos (id, nombre, telefono, estado, creado_en, confirmado_en) VALUES ('x1', 'Clienta Inventada', '0990000000', 'ENTREGADO', ?, ?)`).bind(Date.now() - 3600e3, Date.now() - 3000e3).run();
  const ctx = ctxFalso();
  const upd = { update_id: 1, message: { message_id: 5, from: { id: 111, is_bot: false }, chat: { id: -100, type: 'private' }, text: '/metricas' } };
  const r = await worker.fetch(new Request('https://bot.test/webhook/telegram', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': 'secreto-falso', 'content-type': 'application/json' }, body: JSON.stringify(upd) }), ENV(DB), ctx);
  assert.equal(r.status, 200);
  await ctx.listo();
  const enviado = llamadas.find((x) => x.url.endsWith('/sendMessage'));
  assert.ok(enviado, 'mandó un mensaje a Telegram');
  assert.match(enviado.cuerpo.text, /Impacto del bot/);
  assert.match(enviado.cuerpo.text, /Entregados: 1/);
  assert.ok(!/Clienta|0990000000/.test(enviado.cuerpo.text));
  mock.restoreAll();
});

test('/metricas de alguien que no es el admin no responde nada', async () => {
  const { llamadas, fetchFalso } = redFalsa();
  mock.method(globalThis, 'fetch', fetchFalso);
  const ctx = ctxFalso();
  const upd = { update_id: 2, message: { message_id: 6, from: { id: 999, is_bot: false }, chat: { id: -100, type: 'private' }, text: '/metricas' } };
  await worker.fetch(new Request('https://bot.test/webhook/telegram', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': 'secreto-falso' }, body: JSON.stringify(upd) }), ENV(d1Falsa()), ctx);
  await ctx.listo();
  assert.ok(!llamadas.some((x) => x.cuerpo && /Impacto del bot/.test(x.cuerpo.text || '')));
  mock.restoreAll();
});

test('cada llamada a la IA guarda sus tokens en D1', async () => {
  const { fetchFalso } = redFalsa();
  mock.method(globalThis, 'fetch', fetchFalso);
  mock.method(Date, 'now', () => Date.parse('2026-12-06T15:00:00Z')); // la ruta de pruebas vale hasta el 7 de diciembre
  const DB = d1Falsa();
  const env = { ...ENV(DB), PRUEBA_IA_CLAVE: 'clave-ia' };
  const cuerpo = { k: 'clave-ia', casos: [{ titulo: 'demora', nombre: 'Ana', mensajes: ['en cuanto tiempo me llega'] }] };
  const r = await worker.fetch(new Request('https://bot.test/admin/prueba-ia', { method: 'POST', body: JSON.stringify(cuerpo) }), env, ctxFalso());
  assert.equal(r.status, 200);
  const uso = DB.db.prepare('SELECT COUNT(*) n, SUM(entrada) e, SUM(salida) s FROM ia_uso').get();
  assert.ok(uso.n >= 1, 'guardó al menos una llamada');
  assert.equal(uso.e, 1200 * uso.n);
  assert.equal(uso.s, 80 * uso.n);
  // Sin el secret, la ruta de pruebas queda cerrada
  const cerrada = await worker.fetch(new Request('https://bot.test/admin/prueba-ia', { method: 'POST', body: JSON.stringify(cuerpo) }), ENV(DB), ctxFalso());
  assert.equal(cerrada.status, 403);
  mock.restoreAll();
});

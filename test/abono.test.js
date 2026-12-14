// Paso 3, abono inteligente. Sin red: la IA "lee" comprobantes inventados.
import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { d1Falsa } from './d1.js';
import { calcularDescuento, revisarComprobante, comandoAbono } from '../abono.js';
import worker from '../worker.js';

const H = 3600 * 1000;
const base = { ganancia: 12, flete: 5.5, abono: 5, entregaConAbono: 0.95, tope: 5 };

test('el descuento sube cuanto peor es la huella, y nunca pasa del tope ni de lo que ahorro', () => {
  const d = (q, extra = {}) => calcularDescuento({ ...base, entrega: q, ...extra });
  assert.equal(d(0.3).descuento, 5, 'huella mala: llega al tope');
  assert.equal(d(0.85).descuento, 2);
  assert.equal(d(0.95).descuento, 0, 'si casi siempre recibe, el abono no me ahorra nada');
  assert.ok(d(0.85).descuento <= d(0.85).maximo);
  assert.equal(d(0.3, { tope: Infinity }).descuento, Math.floor(d(0.3, { tope: Infinity }).maximo * 2) / 2);
  // con el descuento máximo, gano lo mismo con o sin abono: nunca pierdo plata por dar el descuento
  for (const q of [0.2, 0.5, 0.7, 0.85]) {
    const r = d(q, { tope: Infinity });
    assert.ok(r.conAbono >= r.sinAbono - 1e-9, `entrega ${q}`);
  }
  assert.equal(calcularDescuento({ ...base, entrega: 0.5, ganancia: NaN }).descuento, null);
});

const ESPERADO = { monto: 5, cuenta: '2200001234', desde: Date.parse('2026-12-06T15:00:00Z'), hasta: Date.parse('2026-12-07T15:00:00Z') };

test('acepta el comprobante solo si cuadran monto, fecha y cuenta', () => {
  assert.equal(revisarComprobante({ es_comprobante: true, monto: '5.00', fecha: '2026-12-07', cuenta_destino: '******1234' }, ESPERADO).ok, true);
  assert.equal(revisarComprobante({ es_comprobante: true, monto: 5, fecha: '2026-12-06', cuenta_destino: '2200001234' }, ESPERADO).ok, true);
  const mal = (x) => revisarComprobante({ es_comprobante: true, monto: 5, fecha: '2026-12-07', cuenta_destino: '****1234', ...x }, ESPERADO);
  assert.match(mal({ monto: 3 }).problemas.join(), /el monto es \$3\.00/);
  assert.match(mal({ fecha: '2026-11-01' }).problemas.join(), /no es de estos días/);
  assert.match(mal({ cuenta_destino: '****9999' }).problemas.join(), /no es la mía/);
  assert.match(mal({ cuenta_destino: '' }).problemas.join(), /no se lee la cuenta/);
  assert.match(mal({ monto: '' }).problemas.join(), /no se lee el monto/);
  assert.equal(revisarComprobante({ es_comprobante: false }, ESPERADO).ok, false);
});

test('/abono muestra cuánto descuento sale con cada huella', async () => {
  const env = { DB: d1Falsa() };
  let r = await comandoAbono(env, '/abono', { monto: 5, productos: ['cepillo'] });
  assert.match(r, /falta tu ganancia/);
  r = await comandoAbono(env, '/abono ganancia cepillo 12', { monto: 5, productos: ['cepillo'] });
  assert.match(r, /entrega 30 % → \$5\.00/);
  assert.match(r, /entrega 95 % → sin descuento/);
  r = await comandoAbono(env, '/abono tope 3', { monto: 5, productos: ['cepillo'] });
  assert.match(r, /entrega 30 % → \$3\.00/);
  assert.match(await comandoAbono(env, '/abono algo', { monto: 5, productos: ['cepillo'] }), /Así:/);
});

/* ---------- la foto del comprobante, de punta a punta ---------- */

const T0 = Date.parse('2026-12-07T15:00:00Z');
const TEL = '593991234567';
let red, DB, env, lectura;
beforeEach(() => {
  mock.method(Date, 'now', () => T0);
  red = { tg: [], wa: [], ia: [] };
  mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const u = String(url);
    let cuerpo = null; try { cuerpo = init.body ? JSON.parse(init.body) : null; } catch (_) {}
    if (u.startsWith('https://api.telegram.org/')) { red.tg.push(cuerpo); return Response.json({ ok: true, result: { message_id: 1, message_thread_id: 7 } }); }
    if (u === 'https://graph.facebook.com/v22.0/media123') return Response.json({ url: 'https://lookaside.fbsbx.com/foto' });
    if (u === 'https://lookaside.fbsbx.com/foto') return new Response(new Uint8Array([255, 216, 255, 0, 1, 2]), { headers: { 'content-type': 'image/jpeg' } });
    if (u.startsWith('https://graph.facebook.com/') && u.endsWith('/messages')) { if (cuerpo.status !== 'read') red.wa.push(cuerpo); return Response.json({ messages: [{ id: 'wamid.x' }] }); }
    if (u.includes('/chat/completions')) {
      red.ia.push(cuerpo);
      return Response.json({ choices: [{ message: { content: JSON.stringify(lectura) } }], usage: { prompt_tokens: 900, completion_tokens: 50 } });
    }
    throw new Error('red no permitida en pruebas: ' + u);
  });
  DB = d1Falsa();
  env = { DB, WA_TOKEN: 'wa', WA_PHONE_ID: '1', TG_TOKEN: 'tg', TG_ADMIN_ID: '111', LLM_KEY: 'llm', SIN_PAUSA: '1', CUENTA: '2200001234', ABONO_MONTO: '5', ABONO_DESCUENTO: '3' };
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, primer_nombre, telefono, ciudad, direccion, detalle, total, estado, creado_en, confirmado_en, quiere_abono, abono, ultimo_msg_cliente, ultimo_aviso)
    VALUES ('a1', 701, 'Ana Prueba', 'Ana', ?, 'Quito', 'Av. Amazonas y Colón', '1 cepillo', '$27.99', 'CONFIRMADO', ?, ?, 1, 'QUIERE', ?, '')`).run(TEL, T0 - 2 * H, T0 - 2 * H, T0 - H);
});
afterEach(() => {
  mock.restoreAll();
  assert.deepEqual(red.tg.filter((x) => /Error en /.test((x && x.text) || '')).map((x) => x.text.slice(0, 300)), []);
});
const foto = async () => {
  const t = [];
  const body = { entry: [{ changes: [{ value: { contacts: [{ wa_id: TEL, profile: { name: 'Ana' } }], messages: [{ from: TEL, id: 'wamid.in' + Math.random(), timestamp: String(T0 / 1000), type: 'image', image: { id: 'media123', mime_type: 'image/jpeg' } }] } }] }] };
  await worker.fetch(new Request('https://bot.test/webhook/whatsapp', { method: 'POST', body: JSON.stringify(body) }), env, { waitUntil: (p) => t.push(p) });
  await Promise.all(t);
};
const abono = () => DB.db.prepare(`SELECT abono FROM pedidos WHERE id='a1'`).get().abono;
const tg = () => red.tg.map((x) => (x && x.text) || '');

test('comprobante que cuadra: la IA lo da por pagado y se aplica el descuento', async () => {
  lectura = { es_comprobante: true, monto: 5, fecha: '2026-12-07', cuenta_destino: '****1234' };
  await foto();
  assert.equal(abono(), 'PAGADO');
  const pedido = red.ia.find((x) => Array.isArray(x.messages[0].content));
  assert.equal(pedido.messages[0].content[0].type, 'image_url');
  assert.match(pedido.messages[0].content[0].image_url.url, /^data:image\/jpeg;base64,/);
  assert.ok(tg().some((t) => /Cuadra el monto, la fecha y la cuenta/.test(t)));
  assert.equal(DB.db.prepare(`SELECT COUNT(*) n FROM eventos WHERE tipo='abono'`).get().n, 1);
});

test('comprobante que no cuadra: no baja el precio, me avisa qué no cuadra', async () => {
  lectura = { es_comprobante: true, monto: 2, fecha: '2026-12-07', cuenta_destino: '****9999' };
  await foto();
  assert.equal(abono(), 'COMPROBANTE');
  assert.ok(tg().some((t) => /algo no cuadra: el monto es \$2\.00.*no es la mía/.test(t)));
  assert.match(red.wa.at(-1).text.body, /lo revisamos/i);
});

test('una foto cualquiera nunca baja el precio', async () => {
  lectura = { es_comprobante: false };
  await foto();
  assert.equal(abono(), 'QUIERE');
  assert.ok(tg().some((t) => /no es un comprobante/.test(t)));
});

test('si la IA no responde, queda para que yo la revise y tampoco baja el precio', async () => {
  lectura = 'esto no es json';
  await foto();
  assert.equal(abono(), 'COMPROBANTE');
  assert.match(red.wa.at(-1).text.body, /lo revisamos/i);
});

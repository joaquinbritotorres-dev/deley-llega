// Paso 10, más IA: notas de voz, fotos y producto equivocado. Sin red: la IA y WhatsApp son de mentira.
import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { d1Falsa } from './d1.js';
import { productoEquivocado, cuerpoASR, audioDataUri, textoDeRespuesta, segundosAudio, leerFoto, textoDeFoto } from '../masia.js';
import worker from '../worker.js';

test('reconoce "me llegó otro producto" y "llegó dañado", con jerga y faltas', () => {
  for (const t of ['No me trajeron lo que pedí', 'me llego otro producto', 'me trajeron otra cosa', 'llego dañado el cepillo', 'vino roto', 'no prende!!', 'ya lo cargue y no calienta', 'no es lo que pedi', 'se equivocaron de producto', 'me mandaron uno que no es', 'el cepillo no funciona', 'ya lo use y no sirve']) {
    assert.equal(productoEquivocado(t), true, t);
  }
});

test('no confunde preguntas antes de comprar ni mensajes normales', () => {
  for (const t of ['y si no funciona?', 'si no prende me lo cambian?', 'que pasa si llega dañado?', 'cuando me llega', 'ok gracias', 'quiero otro mas', 'me llego hoy, gracias!', '', 'el link no funciona', 'la pagina no carga', 'la transferencia no sirve en mi banco']) {
    assert.equal(productoEquivocado(t), false, t);
  }
});

test('arma el pedido a qwen3-asr-flash como dice la documentación de Model Studio', () => {
  const uri = audioDataUri(new Uint8Array([79, 103, 103, 83]), 'audio/ogg; codecs=opus');
  assert.equal(uri, 'data:audio/ogg;base64,T2dnUw==');
  assert.deepEqual(cuerpoASR('qwen3-asr-flash', uri), {
    model: 'qwen3-asr-flash',
    messages: [{ role: 'user', content: [{ type: 'input_audio', input_audio: { data: uri } }] }],
    asr_options: { language: 'es', enable_itn: false },
    stream: false,
  });
  assert.equal(textoDeRespuesta({ choices: [{ message: { content: 'hola quiero el cepillo' } }] }), 'hola quiero el cepillo');
  assert.equal(textoDeRespuesta({ choices: [{ message: { content: [{ text: 'hola' }] } }] }), 'hola');
  assert.equal(textoDeRespuesta({}), '');
  assert.equal(segundosAudio({ usage: { seconds: 12 } }, 99999), 12);
  assert.equal(segundosAudio({}, 40000), 20);
});

test('lee lo que la IA dice de la foto y no inventa', () => {
  assert.deepEqual(leerFoto({ tipo: 'direccion', texto: ' Av. 10 de Agosto  y Colón ' }), { tipo: 'direccion', texto: 'Av. 10 de Agosto y Colón' });
  assert.deepEqual(leerFoto({ tipo: 'direccion', texto: '' }), { tipo: 'otro', texto: '' });
  assert.equal(leerFoto({ tipo: 'meme' }).tipo, 'otro');
  assert.equal(leerFoto(null), null);
  assert.equal(textoDeFoto({ tipo: 'casa', texto: 'casa verde de dos pisos' }), 'Referencia de mi casa: casa verde de dos pisos');
  assert.equal(textoDeFoto({ tipo: 'producto', texto: '' }), null);
});

/* ---------- de punta a punta ---------- */
const T0 = Date.parse('2026-12-07T15:00:00Z');
const TEL = '593991234567';
let red, DB, env, iaFoto, iaVoz;
beforeEach(() => {
  mock.method(Date, 'now', () => T0);
  red = { tg: [], wa: [], asr: [], vision: [] };
  iaFoto = { tipo: 'otro', texto: '' };
  iaVoz = () => Response.json({ choices: [{ message: { content: 'hola, quiero saber cuando me llega mi pedido' } }], usage: { seconds: 6 } });
  mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const u = String(url);
    let cuerpo = null; try { cuerpo = typeof init.body === 'string' ? JSON.parse(init.body) : null; } catch (_) {}
    if (u.startsWith('https://api.telegram.org/')) { red.tg.push(cuerpo); return Response.json({ ok: true, result: { message_id: 1, message_thread_id: 7 } }); }
    if (u === 'https://graph.facebook.com/v22.0/media1') return Response.json({ url: 'https://lookaside.fbsbx.com/m1', mime_type: 'audio/ogg; codecs=opus' });
    if (u === 'https://graph.facebook.com/v22.0/foto1') return Response.json({ url: 'https://lookaside.fbsbx.com/f1', mime_type: 'image/jpeg' });
    if (u.startsWith('https://lookaside.fbsbx.com/')) return new Response(new Uint8Array(12000));
    if (u.includes('/chat/completions')) {
      if (cuerpo.model === 'qwen3-asr-flash') { red.asr.push(cuerpo); return iaVoz(); }
      const c0 = cuerpo.messages[0].content;
      if (Array.isArray(c0) && c0[0].type === 'image_url' && /comprobante de transferencia o depósito bancario/.test(c0[1].text)) return Response.json({ choices: [{ message: { content: JSON.stringify(iaFoto.tipo === 'comprobante' ? { es_comprobante: true } : { es_comprobante: false }) } }] });
      if (Array.isArray(c0) && c0[0].type === 'image_url') { red.vision.push(cuerpo); return Response.json({ choices: [{ message: { content: JSON.stringify(iaFoto) } }], usage: { prompt_tokens: 800, completion_tokens: 30 } }); }
      if (typeof c0 === 'string' && /Lees direcciones/.test(c0)) return Response.json({ choices: [{ message: { content: JSON.stringify({ es_direccion: true, principal: 'Av. Amazonas N34-120', secundaria: 'Colón', referencia: 'frente a la farmacia' }) } }] });
      return Response.json({ choices: [{ message: { content: JSON.stringify({ intencion: 'pregunta', respuesta: 'Te llega en 2 a 7 días según la ciudad 😊' }) } }], usage: { prompt_tokens: 500, completion_tokens: 30 } });
    }
    if (u.startsWith('https://graph.facebook.com/') && u.endsWith('/messages')) { if (cuerpo.status !== 'read') red.wa.push(cuerpo); return Response.json({ messages: [{ id: 'wamid.x' }] }); }
    if (u.endsWith('/sendVoice') || u.endsWith('/sendPhoto')) return Response.json({ ok: true, result: { message_id: 2 } });
    throw new Error('red no permitida en pruebas: ' + u);
  });
  DB = d1Falsa();
  env = { DB, WA_TOKEN: 'wa', WA_PHONE_ID: '1', TG_TOKEN: 'tg', TG_ADMIN_ID: '111', LLM_KEY: 'llm', SIN_PAUSA: '1', HORA_INICIO: '8', HORA_FIN: '21' };
});
afterEach(() => {
  mock.restoreAll();
  assert.deepEqual(red.tg.filter((x) => x && /Error en /.test(x.text || '')).map((x) => x.text.slice(0, 300)), []);
});
async function llamar(req) { const t = []; const r = await worker.fetch(req, env, { waitUntil: (p) => t.push(p) }); await Promise.all(t); return r; }
const wa = (m) => llamar(new Request('https://bot.test/webhook/whatsapp', { method: 'POST', body: JSON.stringify({ entry: [{ changes: [{ value: { contacts: [{ wa_id: TEL, profile: { name: 'Ana' } }], messages: [{ from: TEL, id: 'wamid.in' + Math.random(), timestamp: String(T0 / 1000), ...m }] } }] }] }) }));
function pedido(estado, extra = '') {
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, primer_nombre, telefono, ciudad, direccion, detalle, total, estado, creado_en, confirmado_en, dropi_id, ultimo_msg_cliente, ultimo_aviso)
    VALUES ('x1', 1201, 'Ana Inventada', 'Ana', ?, 'Quito', 'Quito centro', '1 cepillo', '$27.99', ?, ?, ?, ?, ?, ?)`).run(TEL, estado, T0 - 50 * 3600e3, T0 - 49 * 3600e3, estado === 'CONFIRMADO' ? null : '90040', T0 - 3600e3, extra);
}
const tg = () => red.tg.map((x) => (x && x.text) || '');

test('nota de voz: se pasa a texto con qwen3-asr-flash y el bot responde como si hubiera escrito', async () => {
  pedido('DESPACHADO');
  await wa({ type: 'audio', audio: { id: 'media1', mime_type: 'audio/ogg; codecs=opus', voice: true } });
  assert.equal(red.asr.length, 1);
  assert.match(red.asr[0].messages[0].content[0].input_audio.data, /^data:audio\/ogg;base64,/);
  assert.ok(tg().some((t) => /🎤 Dijo: <i>hola, quiero saber cuando me llega mi pedido<\/i>/.test(t)));
  assert.match(red.wa.at(-1).text.body, /2 a 7 días/);
  assert.equal(DB.db.prepare(`SELECT SUM(valor) s FROM eventos WHERE tipo='nota_voz'`).get().s, 6);
});

test('si la voz a texto falla, le pide que escriba como antes', async () => {
  iaVoz = () => Response.json({ error: { message: 'model not found' } }, { status: 404 });
  pedido('DESPACHADO');
  await wa({ type: 'audio', audio: { id: 'media1', voice: true } });
  assert.match(red.wa.at(-1).text.body, /escrib/i);
});

test('nota de voz diciendo que llegó dañado: pasa directo a mí', async () => {
  iaVoz = () => Response.json({ choices: [{ message: { content: 'oiga me llego roto el cepillo no prende' } }], usage: { seconds: 4 } });
  pedido('ENTREGADO');
  await wa({ type: 'audio', audio: { id: 'media1', voice: true } });
  assert.match(red.wa.at(-1).text.body, /Ya le paso tu caso a Joaquín/);
  assert.ok(tg().some((t) => /le llegó otro producto o que llegó mal/.test(t)));
});

test('"me llegó otro producto": una respuesta, el bot se calla y no gira en círculos', async () => {
  pedido('ENTREGADO');
  await wa({ type: 'text', text: { body: 'No me trajeron lo que pedí' } });
  const n = red.wa.length;
  assert.match(red.wa.at(-1).text.body, /Ya le paso tu caso/);
  await wa({ type: 'text', text: { body: 'yo pedi una mini plancha' } });
  await wa({ type: 'text', text: { body: 'hola??' } });
  assert.equal(red.wa.length, n, 'después no responde nada: te toca a ti');
  assert.equal(DB.db.prepare(`SELECT COUNT(*) n FROM eventos WHERE tipo='producto_mal'`).get().n, 1);
});

test('foto de una dirección escrita a mano: se usa como la calle que faltaba', async () => {
  iaFoto = { tipo: 'direccion', texto: 'Av. Amazonas N34-120 y Colón, frente a la farmacia' };
  pedido('CONFIRMADO', 'PIDE_CALLE:' + T0);
  await wa({ type: 'image', image: { id: 'foto1', mime_type: 'image/jpeg' } });
  assert.equal(red.vision.length, 1);
  assert.match(DB.db.prepare(`SELECT direccion FROM pedidos WHERE id='x1'`).get().direccion, /Amazonas N34-120/);
  assert.ok(tg().some((t) => /En la foto hay una dirección/.test(t)));
});

test('foto del producto roto: pasa directo a mí', async () => {
  iaFoto = { tipo: 'producto_mal', texto: 'el cepillo está partido' };
  pedido('ENTREGADO');
  await wa({ type: 'image', image: { id: 'foto1', mime_type: 'image/jpeg' } });
  assert.match(red.wa.at(-1).text.body, /Ya le paso tu caso/);
});

test('una foto que no se entiende sigue como antes (te la paso y le pido que escriba)', async () => {
  iaFoto = { tipo: 'otro', texto: '' };
  pedido('DESPACHADO');
  await wa({ type: 'image', image: { id: 'foto1', mime_type: 'image/jpeg' } });
  assert.equal(DB.db.prepare(`SELECT atencion FROM pedidos WHERE id='x1'`).get().atencion, 1);
});

// Paso 2 de punta a punta por los webhooks, sin red: teléfono, duplicados, el #38 y la dirección con IA.
// WhatsApp, Telegram y la IA son de mentira; cualquier otra llamada a internet hace fallar la prueba.
import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { d1Falsa } from './d1.js';
import worker from '../worker.js';

let red, DB, env;

function redFalsa(leerDireccion) {
  const r = { llamadas: [], whatsapp: [], n: 0 };
  r.fetch = async (url, init = {}) => {
    const u = String(url);
    let cuerpo = null;
    try { cuerpo = init.body ? JSON.parse(init.body) : null; } catch (_) {}
    r.llamadas.push({ url: u, cuerpo });
    if (u.startsWith('https://api.telegram.org/')) return Response.json({ ok: true, result: { message_id: ++r.n, message_thread_id: 7 } });
    if (u.startsWith('https://graph.facebook.com/') && u.endsWith('/messages')) {
      if (cuerpo && cuerpo.status === 'read') return Response.json({ success: true });
      r.whatsapp.push(cuerpo);
      return Response.json({ messages: [{ id: 'wamid.prueba' + ++r.n }] });
    }
    if (u.includes('/chat/completions')) {
      const sistema = cuerpo.messages[0].content;
      const usuario = cuerpo.messages[cuerpo.messages.length - 1].content;
      const contenido = /Lees direcciones/.test(sistema)
        ? leerDireccion(usuario)
        : { intencion: 'pregunta', respuesta: 'Te llega en 2 a 7 días según la ciudad 😊', listo: false };
      return Response.json({ model: cuerpo.model, choices: [{ message: { content: JSON.stringify(contenido) } }], usage: { prompt_tokens: 500, completion_tokens: 40 } });
    }
    throw new Error('red no permitida en pruebas: ' + u);
  };
  return r;
}

// Lo que "lee" la IA de cada dirección inventada
const LECTURAS = [
  [/en cuanto tiempo/, { es_direccion: false }],
  [/av amazonas$/i, { es_direccion: true, principal: 'Av. Amazonas' }],
  [/farmacia/, { es_direccion: true, referencia: 'frente a la farmacia Cruz Azul' }],
  [/La Mariscal$/, { es_direccion: true, sector: 'La Mariscal' }],
  [/Amazonas y Colón/, { es_direccion: true, principal: 'Av. Amazonas', secundaria: 'Colón' }],
];
const leer = (texto) => (LECTURAS.find(([re]) => re.test(texto.split('Texto: ')[1] || texto)) || [null, { es_direccion: true }])[1];

beforeEach(() => {
  red = redFalsa(leer);
  mock.method(globalThis, 'fetch', red.fetch);
  DB = d1Falsa();
  env = { DB, WA_TOKEN: 'wa-falso', WA_PHONE_ID: '123', TG_TOKEN: 'tg-falso', TG_ADMIN_ID: '111', LLM_KEY: 'llm-falsa', SIN_PAUSA: '1' };
});
afterEach(() => {
  mock.restoreAll();
  // seguro() se traga los errores y me los manda a Telegram: si hubo alguno, la prueba falla
  const errores = red.llamadas.filter((x) => x.url.includes('api.telegram.org') && /Error en /.test((x.cuerpo && x.cuerpo.text) || ''));
  assert.deepEqual(errores.map((x) => x.cuerpo.text.slice(0, 300)), []);
});

async function llamar(req) {
  const tareas = [];
  const ctx = { waitUntil: (p) => tareas.push(p) };
  const r = await worker.fetch(req, env, ctx);
  await Promise.all(tareas);
  return r;
}
const pedido = (d) => llamar(new Request('https://bot.test/pedido', { method: 'POST', body: JSON.stringify(d) }));
let wamid = 0;
function whatsapp(from, m) {
  const msg = { from, id: 'wamid.in' + ++wamid, timestamp: String(Math.floor(Date.now() / 1000)), ...m };
  const body = { entry: [{ changes: [{ value: { contacts: [{ wa_id: from, profile: { name: 'Ana' } }], messages: [msg] } }] }] };
  return llamar(new Request('https://bot.test/webhook/whatsapp', { method: 'POST', body: JSON.stringify(body) }));
}
const texto = (from, body) => whatsapp(from, { type: 'text', text: { body } });
const boton = (from, id) => whatsapp(from, { type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title: id } } });
const fila = (id) => DB.db.prepare('SELECT * FROM pedidos WHERE id=?').get(id);
const eventos = (tipo) => DB.db.prepare('SELECT COUNT(*) n FROM eventos WHERE tipo=?').get(tipo).n;
const ultimoWA = () => red.whatsapp.filter((x) => x.type !== 'template').slice(-1)[0];
const textoWA = (x) => (x.text && x.text.body) || (x.interactive && x.interactive.body.text) || '';
const TEL = '593991234567';
const base = { nombre: 'Ana Prueba', ciudad: 'Quito', direccion: 'Av. Amazonas y Colón', total: '27.99', paquete: '1' };

test('teléfono con +593 y espacios: se guarda normalizado y cuenta como corregido', async () => {
  await pedido({ ...base, id: 'w1', num: 101, telefono: '+593 99 123 4567' });
  assert.equal(fila('w1').telefono, TEL);
  assert.equal(fila('w1').estado, 'PENDIENTE');
  assert.equal(eventos('telefono_corregido'), 1);
  await pedido({ ...base, id: 'w2', num: 102, telefono: '0990000002', nombre: 'Otra Prueba', direccion: 'Calle Bolívar y Sucre' });
  assert.equal(eventos('telefono_corregido'), 1, 'un número ya bien escrito no cuenta');
});

test('celular cortado a 7 dígitos: no se le escribe, y si escribe desde un número que coincide, se une', async () => {
  await pedido({ ...base, id: 'w3', num: 103, telefono: '0991234' });
  assert.equal(fila('w3').estado, 'SIN_WHATSAPP');
  assert.equal(fila('w3').telefono, '');
  const avisos = red.llamadas.filter((x) => x.url.includes('api.telegram.org') && /no parece un número ecuatoriano válido/.test((x.cuerpo && x.cuerpo.text) || ''));
  assert.ok(avisos.length, 'me avisa por Telegram');
  await texto(TEL, 'hola buenas, hice un pedido');
  assert.equal(fila('w3').telefono, TEL);
  assert.equal(fila('w3').estado, 'PENDIENTE');
  assert.equal(eventos('telefono_corregido'), 1);
  assert.ok(DB.db.prepare(`SELECT 1 FROM outbox WHERE pedido_id='w3' AND tipo='confirmar'`).get(), 'queda programada la confirmación');
});

test('pedido duplicado: no se confirma sin preguntar, y si fue un error se cancela', async () => {
  await pedido({ ...base, id: 'd1', num: 201, telefono: '0991234567' });
  await pedido({ ...base, id: 'd2', num: 202, telefono: '0991234567' });
  assert.match(fila('d2').ultimo_aviso, /DUP:/);
  assert.doesNotMatch(fila('d1').ultimo_aviso || '', /DUP:/);
  await boton(TEL, 'SI');
  assert.equal(fila('d2').estado, 'PENDIENTE', 'no lo confirma todavía');
  const q = ultimoWA();
  assert.equal(q.type, 'interactive');
  assert.match(textoWA(q), /ya tienes otro pedido/);
  assert.deepEqual(q.interactive.action.buttons.map((b) => b.reply.id), ['DUP_DOS', 'DUP_ERROR']);
  await boton(TEL, 'DUP_ERROR');
  assert.equal(fila('d2').estado, 'CANCELADO');
  assert.equal(fila('d1').estado, 'PENDIENTE', 'el primero sigue normal');
  assert.equal(eventos('duplicado_evitado'), 1);
});

test('pedido duplicado: si quiere los dos, se confirma', async () => {
  await pedido({ ...base, id: 'd3', num: 203, telefono: '0991234567' });
  await pedido({ ...base, id: 'd4', num: 204, telefono: '0990000009', nombre: 'ana prueba', direccion: 'av amazonas y colon' });
  assert.match(fila('d4').ultimo_aviso, /DUP:/, 'mismo nombre y dirección aunque cambie el teléfono');
  await boton('593990000009', 'SI');
  await boton('593990000009', 'DUP_DOS');
  assert.equal(fila('d4').estado, 'CONFIRMADO');
  assert.equal(eventos('duplicado_evitado'), 0);
});

test('#38: «en cuanto tiempo me llega» no se guarda como calle; responde y vuelve a pedir la calle', async () => {
  await pedido({ ...base, id: 'c1', num: 301, telefono: '0991234567', direccion: 'Quito centro' });
  DB.db.prepare(`UPDATE pedidos SET estado='CONFIRMADO', confirmado_en=?, ultimo_aviso=?, ultimo_msg_cliente=? WHERE id='c1'`).run(Date.now(), 'PIDE_CALLE:' + Date.now(), Date.now());
  await texto(TEL, 'en cuanto tiempo me llega');
  assert.equal(fila('c1').direccion, 'Quito centro', 'la dirección no cambia');
  const r = textoWA(ultimoWA());
  assert.match(r, /2 a 7 días/);
  assert.match(r, /calle principal/);
});

test('dirección por partes: pide solo lo que falta y después la completa', async () => {
  await pedido({ ...base, id: 'c2', num: 302, telefono: '0991234567', direccion: 'Quito centro' });
  DB.db.prepare(`UPDATE pedidos SET estado='CONFIRMADO', confirmado_en=?, ultimo_aviso=?, ultimo_msg_cliente=? WHERE id='c2'`).run(Date.now(), 'PIDE_CALLE:' + Date.now(), Date.now());
  await texto(TEL, 'av amazonas');
  assert.match(textoWA(ultimoWA()), /calle que cruza o alguna referencia/);
  assert.equal(fila('c2').direccion, 'Quito centro', 'todavía no la cambia');
  await texto(TEL, 'frente a la farmacia cruz azul');
  assert.match(fila('c2').direccion, /^Av\. Amazonas, ref: frente a la farmacia Cruz Azul/);
  assert.match(fila('c2').ultimo_aviso, /CALLE_OK/);
  assert.equal(eventos('direccion_completada'), 1);
});

test('al confirmar, si la dirección es solo un barrio, la IA pide la calle principal y la que cruza', async () => {
  await pedido({ ...base, id: 'c3', num: 303, telefono: '0991234567', direccion: 'La Mariscal' });
  DB.db.prepare(`UPDATE pedidos SET ultimo_msg_cliente=? WHERE id='c3'`).run(Date.now());
  await boton(TEL, 'SI');
  assert.equal(fila('c3').estado, 'CONFIRMADO');
  const r = textoWA(ultimoWA());
  assert.match(r, /«La Mariscal, Quito»/);
  assert.match(r, /calle principal y la que cruza/);
});

test('al confirmar, una dirección completa no se vuelve a pedir', async () => {
  await pedido({ ...base, id: 'c4', num: 304, telefono: '0991234567' });
  DB.db.prepare(`UPDATE pedidos SET ultimo_msg_cliente=? WHERE id='c4'`).run(Date.now());
  await boton(TEL, 'SI');
  assert.equal(fila('c4').estado, 'CONFIRMADO');
  assert.doesNotMatch(fila('c4').ultimo_aviso || '', /PIDE_CALLE/);
});


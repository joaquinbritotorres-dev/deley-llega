// Modo demo: corre el bot DE VERDAD (worker.js) sin red, con una clienta inventada, y graba lo que pasa.
// Dropi, WhatsApp, Telegram, la IA y Meta son de mentira. Nada sale a internet.
// Uso: node demo/simular.mjs  →  escribe demo/guion.json y demo/index.html
import { writeFileSync, readFileSync } from 'node:fs';
import { d1Falsa } from '../test/d1.js';
import worker from '../worker.js';
import { paginaVideo } from '../video_panel.js';

const H = 3600 * 1000, MIN = 60 * 1000;
const TEL = '593991234567'; // ficticio
let reloj = Date.parse('2026-12-07T14:40:00Z'); // lunes 9:40 en Ecuador
Date.now = () => reloj;

const guion = [];
const anotar = (x) => guion.push({ t: reloj, ...x });

// ---------- la IA de mentira: responde como respondería Qwen en cada momento ----------
function ia(cuerpo) {
  const primero = cuerpo.messages[0].content;
  const ultimo = cuerpo.messages[cuerpo.messages.length - 1].content;
  const texto = typeof ultimo === 'string' ? ultimo : '';
  if (Array.isArray(primero) && primero[0].type === 'image_url') {
    return { es_comprobante: true, monto: 5, fecha: '2026-12-07', cuenta_destino: '******1234', banco_destino: 'Banco de prueba' };
  }
  if (typeof primero === 'string' && /Lees direcciones/.test(primero)) {
    if (/25 de julio/i.test(texto)) return { es_direccion: true, ciudad: 'Guayaquil', sector: 'La Florida', principal: 'Av. 25 de Julio', secundaria: 'calle 9', numero: '', referencia: 'frente al parque' };
    return { es_direccion: true, ciudad: 'Guayaquil', sector: 'La Florida', principal: '', secundaria: '', numero: '', referencia: '' };
  }
  if (/cuando sale/i.test(texto)) return { intencion: 'pregunta', respuesta: 'Sale en las próximas horas 😊 Apenas lo entreguen a la transportadora te paso la guía por aquí.' };
  if (/cuando llega|q no me llegue tarde/i.test(texto)) return { intencion: 'pregunta', respuesta: 'Te llega en 2 a 7 días según la ciudad 😊 y el mensajero te llama antes de llegar.' };
  return { intencion: 'pregunta', respuesta: 'Claro que sí 😊' };
}

// ---------- Dropi MCP de mentira (JSON-RPC) ----------
let ordenes = 91000120;
let estadoDropi = 'PENDIENTE'; // lo que Dropi dice de la orden en cada momento
function dropiMcp(cuerpo) {
  const { id, method, params } = cuerpo;
  const ok = (result) => Response.json({ jsonrpc: '2.0', id, result }, { headers: { 'mcp-session-id': 'sesion-demo' } });
  if (method === 'initialize') return ok({ protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'dropi-demo' } });
  if (method.startsWith('notifications/')) return new Response(null, { status: 202 });
  if (method === 'tools/list') {
    const t = (name, props) => ({ name, inputSchema: { type: 'object', properties: Object.fromEntries(props.map((p) => [p, { type: 'string' }])) } });
    return ok({ tools: [t('get_customer_fingerprint_profile', ['phone']), t('list_departments', []), t('search_cities', ['name']), t('quote_shipping', ['destination_city', 'products', 'cash_on_delivery']), t('create_order', ['name', 'surname', 'phone', 'dir', 'city', 'state', 'products', 'total_order']), t('get_order', ['id']), t('list_orders', ['from', 'until'])] });
  }
  const herramienta = params.name;
  const sc = (structuredContent) => ok({ structuredContent, content: [{ type: 'text', text: JSON.stringify(structuredContent) }] });
  if (herramienta === 'get_customer_fingerprint_profile') return sc({ buyer_type: 'Compradora con devoluciones', risk_label: 'Riesgo medio', delivery_probability: 45, return_probability: 55 });
  if (herramienta === 'list_departments') return sc({ objects: [{ id: 9, name: 'GUAYAS' }] });
  if (herramienta === 'search_cities') return sc({ objects: [{ id: 1001, name: 'GUAYAQUIL', department_id: 9, department: { id: 9, name: 'GUAYAS' } }] });
  if (herramienta === 'quote_shipping') return sc({ objects: [{ distribution_company: { id: 1, name: 'LAARCOURIER' }, price: 7.99 }, { distribution_company: { id: 2, name: 'SERVIENTREGA' }, price: 7.55 }] });
  if (herramienta === 'create_order') { anotar({ canal: 'dropi', texto: `Orden ${++ordenes} creada en Dropi` }); return sc({ isSuccess: true, objects: { id: ordenes } }); }
  if (herramienta === 'get_order') return sc({ isSuccess: true, objects: { id: ordenes, name: 'Carmen', surname: 'Inventada', status: estadoDropi, history: [] } });
  return sc({ isSuccess: true, objects: [] });
}

// ---------- la red de mentira ----------
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  let cuerpo = null;
  try { cuerpo = typeof init.body === 'string' ? JSON.parse(init.body) : null; } catch (_) {}
  if (u.startsWith('https://api.telegram.org/')) {
    const metodo = u.split('/').pop();
    if (metodo === 'sendMessage' && cuerpo && cuerpo.text) anotar({ canal: 'tg', texto: cuerpo.text, botones: ((cuerpo.reply_markup && cuerpo.reply_markup.inline_keyboard) || []).flat().map((b) => b.text) });
    return Response.json({ ok: true, result: { message_id: guion.length + 1, message_thread_id: 77 } });
  }
  if (u === 'https://graph.facebook.com/v22.0/comprobante1') return Response.json({ url: 'https://lookaside.fbsbx.com/comprobante1', mime_type: 'image/jpeg' });
  if (u.startsWith('https://lookaside.fbsbx.com/')) return new Response(new Uint8Array(20000), { headers: { 'content-type': 'image/jpeg' } });
  if (u.startsWith('https://graph.facebook.com/') && u.endsWith('/messages')) {
    if (cuerpo.status === 'read' || cuerpo.typing_indicator) return Response.json({ success: true });
    anotar({ canal: 'wa', de: 'bot', ...mensajeWA(cuerpo) });
    return Response.json({ messages: [{ id: 'wamid.demo' + guion.length }] });
  }
  if (u.endsWith('/events')) { anotar({ canal: 'meta', texto: `Meta recibió «${cuerpo.data[0].event_name}» por $${cuerpo.data[0].custom_data.value}` }); return Response.json({ events_received: 1 }); }
  if (u.includes('/chat/completions')) return Response.json({ choices: [{ message: { content: JSON.stringify(ia(cuerpo)) } }], usage: { prompt_tokens: 900, completion_tokens: 60 } });
  if (u.startsWith('https://mcp.dropi.co/mcp')) return dropiMcp(cuerpo);
  if (u.endsWith('/sendPhoto') || u.endsWith('/sendVoice')) return Response.json({ ok: true, result: { message_id: 1 } });
  throw new Error('La demo no sale a internet: ' + u);
};

function mensajeWA(c) {
  if (c.type === 'text') return { tipo: 'texto', texto: c.text.body };
  if (c.type === 'interactive') return { tipo: 'botones', texto: c.interactive.body.text, botones: c.interactive.action.buttons.map((b) => b.reply.title) };
  if (c.type === 'video') return { tipo: 'video', texto: c.video.caption || '' };
  if (c.type === 'template') return { tipo: 'plantilla', texto: `[plantilla ${c.template.name}]`, plantilla: c.template.name };
  return { tipo: c.type, texto: '' };
}

// ---------- el bot, con configuración inventada ----------
const DB = d1Falsa();
const env = {
  DB, WA_TOKEN: 'demo', WA_PHONE_ID: '1', TG_TOKEN: 'demo', TG_ADMIN_ID: '111', LLM_KEY: 'demo', SIN_PAUSA: '1',
  HORA_INICIO: '8', HORA_FIN: '21', DROPI_AUTO: 'si', DROPI_PRODUCTO_ID: '135524', CUENTA: '2200001234', BANCO: 'Banco de prueba', TIPO_CUENTA: 'Ahorros',
  TITULAR: 'Tienda de prueba', CEDULA: '0000000000', MI_NOMBRE: 'Joaquín', META_CAPI_TOKEN: 'demo', PANEL_CLAVE: 'demo', MI_WHATSAPP: '593980000000',
};
// El cron corre cada 5 minutos, como en Cloudflare
async function pasar(min) {
  const fin = reloj + min * MIN;
  while (reloj + 5 * MIN <= fin) { reloj += 5 * MIN; await cron(); }
  reloj = fin;
}
const pasarHasta = (iso) => pasar((Date.parse(iso) - reloj) / MIN);
async function llamar(req) { const t = []; const r = await worker.fetch(req, env, { waitUntil: (p) => t.push(p) }); await Promise.all(t); return r; }
async function cron() { const t = []; await worker.scheduled({}, env, { waitUntil: (p) => t.push(p) }); await Promise.all(t); }
let n = 0;
async function ella(m, visible) {
  anotar({ canal: 'wa', de: 'clienta', tipo: m.type, texto: visible });
  const body = { entry: [{ changes: [{ value: { contacts: [{ wa_id: TEL, profile: { name: 'Carmen' } }], messages: [{ from: TEL, id: 'wamid.in' + ++n, timestamp: String(Math.floor(reloj / 1000)), ...m }] } }] }] };
  await llamar(new Request('https://okaa-bot.demo/webhook/whatsapp', { method: 'POST', body: JSON.stringify(body) }));
}
const escribe = (t) => ella({ type: 'text', text: { body: t } }, t);
const toca = (id, titulo) => ella({ type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title: titulo } } }, titulo);
function estado(d) {
  estadoDropi = d.dropi || d.estado;
  return llamar(new Request('https://okaa-bot.demo/estado', { method: 'POST', body: JSON.stringify({ id: 'demo1', ...d }) }));
}
const escena = (nombre) => anotar({ canal: 'escena', texto: nombre });
async function toco(data) { // Joaquín toca un botón en Telegram
  const upd = { update_id: ++n, callback_query: { id: 'cb' + n, from: { id: 111 }, data, message: { message_id: 1, chat: { id: -1001234567890 } } } };
  await llamar(new Request('https://okaa-bot.demo/webhook/telegram', { method: 'POST', body: JSON.stringify(upd) }));
}

// Preparación: Dropi conectado, grupo de Telegram, la ganancia y el video del cepillo
await DB.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('dropi_tokens', ?), ('dropi_client', '{}'), ('grupo', '-1001234567890'), ('ganancia:cepillo', '12'), ('video:cepillo', ?), ('bot_desde', '2026-11-06'), ('cron_latido', ?)`)
  .bind(JSON.stringify({ access_token: 'demo', refresh_token: 'demo', vence: reloj + 365 * 24 * H }), JSON.stringify({ media: 'video-demo', tg: 'tg-demo', subido: reloj, texto: 'Mira, Carmen: así es el cepillo que te va a llegar 💖' }), String(reloj)).run();

escena('1. Entra un pedido con la dirección sin calle (caso real #8)');
await llamar(new Request('https://okaa-bot.demo/pedido', { method: 'POST', body: JSON.stringify({ id: 'demo1', num: 501, nombre: 'Carmen Inventada', telefono: '+593 99 123 4567', ciudad: 'Guayaquil', direccion: 'Barrio La Florida', total: '39.99', paquete: '2' }) }));
await pasar(5);

escena('2. Confirma con jerga y faltas');
await pasar(5); await escribe('siii de ley lo kiero');

escena('3. Huella de Dropi y abono inteligente');
await pasar(3); await toca('ABONAR_SI', 'Sí, abono');
await pasar(12); await ella({ type: 'image', image: { id: 'comprobante1', mime_type: 'image/jpeg' } }, '[foto del comprobante]');

escena('4. Pide la calle antes de despachar');
await pasar(4); await escribe('av 25 de julio y calle 9, frente al parque');

escena('5. Sale con el video del producto');
await pasar(3 * 60); await estado({ estado: 'DESPACHADO', guia: 'LC4455', transportadora: 'LAARCOURIER', dropi: 'GUIA_GENERADA' });

escena('6. "Hoy no puedo" → "El dia lunes x favor" (caso real #15)');
await pasarHasta('2026-12-09T13:30:00Z'); await estado({ estado: 'EN_REPARTO' });
await pasar(20); await toca('REPARTO_NO', 'Hoy no puedo');
await pasar(1); await toca('REP_DIA', 'Otro día');
await pasar(2); await escribe('El dia lunes x favor');

escena('7. Novedad salvada: no contesta → número de la hermana');
await pasarHasta('2026-12-14T15:30:00Z'); await estado({ estado: 'NOVEDAD', motivo: 'CLIENTE NO CONTESTA' });
await pasar(25); await escribe('ayy perdon tenia el cel sin bateria, llamen a mi hermana 0987654321');
await pasar(30);
const v = JSON.parse((await DB.prepare(`SELECT valor FROM ajustes WHERE clave='cambio:demo1'`).first() || { valor: '{}' }).valor)._v;
if (v) await toco(`cambio_hecho:demo1:${v}`);
estadoDropi = 'NOVEDAD SOLUCIONADA';
await pasarHasta('2026-12-15T16:00:00Z'); await estado({ estado: 'ENTREGADO' });

escena('8. Mis números reales');
const panel = paginaVideo(JSON.parse(readFileSync(new URL('./datos-reales.json', import.meta.url), 'utf8')));

for (const [i, g] of guion.entries()) {
  if (g.canal !== 'wa' || g.tipo !== 'plantilla') continue;
  const eco = guion.slice(i + 1, i + 4).find((x) => x.canal === 'tg' && /^<i>okaa: /.test(x.texto));
  if (!eco) continue;
  const m = eco.texto.replace(/^<i>okaa: /, '').replace(/<\/i>$/, '');
  const b = m.match(/\n\[([^\]]+)\]$/);
  g.texto = m.replace(/\n\[[^\]]+\]$/, '');
  if (b) g.botones = b[1].split(' · ');
}
writeFileSync(new URL('./guion.json', import.meta.url), JSON.stringify({ guion, panel }, null, 1));
const plantilla = readFileSync(new URL('./plantilla.html', import.meta.url), 'utf8');
writeFileSync(new URL('./index.html', import.meta.url), plantilla.replace('/*GUION*/null', JSON.stringify({ guion, panel }).replace(/</g, '\\u003c')));
console.log(`demo lista: ${guion.length} pasos → demo/index.html`);

// Paso 7, guardián de novedades. Sin red: WhatsApp, Telegram y la IA son de mentira. Datos inventados.
import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { d1Falsa } from './d1.js';
import { tablaNovedades, tipoNovedad, abrirNovedad, alertasPendientes, alCambiarEstado, textoParaDropi, textoResumenNovedades, nombreDeOrden, preguntaPorTipo } from '../novedades.js';
import worker from '../worker.js';

const H = 3600 * 1000;
const T0 = Date.parse('2026-12-07T15:00:00Z'); // 10:00 en Ecuador, dentro del horario

test('clasifica las novedades típicas', () => {
  assert.equal(tipoNovedad('ENVIO LISTO EN OFICINA'), 'oficina');
  assert.equal(tipoNovedad('Cliente no retira en oficina'), 'oficina');
  assert.equal(tipoNovedad('CLIENTE NO CONTESTA'), 'no_contesta');
  assert.equal(tipoNovedad('teléfono apagado'), 'no_contesta');
  assert.equal(tipoNovedad('DIRECCION INCORRECTA'), 'direccion');
  assert.equal(tipoNovedad('dirección incompleta, no ubica'), 'direccion');
  assert.equal(tipoNovedad('RECHAZA EL PEDIDO'), 'rechaza');
  assert.equal(tipoNovedad('cliente ausente'), 'ausente');
  assert.equal(tipoNovedad('Existe una devolución creada'), 'devolucion');
  assert.equal(tipoNovedad('algo raro'), 'otro');
});

test('cada tipo tiene su salida', () => {
  assert.deepEqual(preguntaPorTipo('oficina', 'Ana', { transportadora: 'Laarcourier', ciudad: 'Cuenca' }).botones.map((b) => b[0]), ['NOV_RETIRA', 'NOV_DOMICILIO']);
  assert.match(preguntaPorTipo('oficina', 'Ana', { transportadora: 'Laarcourier', ciudad: 'Cuenca' }).texto, /oficina de Laarcourier en Cuenca/);
  assert.match(preguntaPorTipo('no_contesta', 'Ana').texto, /número donde te contesten/);
  assert.match(preguntaPorTipo('direccion', 'Ana').texto, /calle principal, la que cruza y una referencia/);
  assert.deepEqual(preguntaPorTipo('rechaza', 'Ana').botones.map((b) => b[0]), ['NOV_OTRO_DIA', 'CANCELAR']);
  assert.equal(preguntaPorTipo('otro', 'Ana'), null);
});

test('alertas a las 2 h, 3 h y al límite de 4 h, una sola vez cada una', async () => {
  const env = { DB: d1Falsa() };
  await abrirNovedad(env, 'p1', 'CLIENTE NO CONTESTA', T0);
  assert.deepEqual(await alertasPendientes(env, T0 + 1.9 * H), []);
  let a = await alertasPendientes(env, T0 + 2 * H + 60000);
  assert.equal(a.length, 1);
  assert.equal(a[0].horas, 2);
  assert.deepEqual(await alertasPendientes(env, T0 + 2.5 * H), [], 'no repite la de 2 h');
  a = await alertasPendientes(env, T0 + 3.1 * H);
  assert.equal(a[0].horas, 3);
  a = await alertasPendientes(env, T0 + 4.2 * H);
  assert.equal(a[0].horas, 4);
  assert.deepEqual(await alertasPendientes(env, T0 + 9 * H), []);
});

test('si el cron estuvo parado, manda solo la alerta más alta', async () => {
  const env = { DB: d1Falsa() };
  await abrirNovedad(env, 'p1', 'x', T0);
  const a = await alertasPendientes(env, T0 + 3.5 * H);
  assert.equal(a.length, 1);
  assert.equal(a[0].horas, 3);
  assert.equal((await alertasPendientes(env, T0 + 3.6 * H)).length, 0);
});

test('una novedad no se abre dos veces y se cierra según cómo termina', async () => {
  const env = { DB: d1Falsa() };
  assert.equal((await abrirNovedad(env, 'p1', 'x', T0)).nueva, true);
  assert.equal((await abrirNovedad(env, 'p1', 'x', T0 + H)).nueva, false);
  await alCambiarEstado(env, 'p1', 'EN_REPARTO', T0 + 2 * H);
  assert.deepEqual(await alertasPendientes(env, T0 + 3 * H), [], 'resuelta, no avisa');
  assert.equal(await alCambiarEstado(env, 'p1', 'ENTREGADO', T0 + 30 * H), 'salvada');
  await abrirNovedad(env, 'p2', 'x', T0);
  assert.equal(await alCambiarEstado(env, 'p2', 'DEVUELTO', T0 + 30 * H), 'perdida');
});

test('el texto para Dropi trae solución, nombre exacto con tildes, dirección y celular', () => {
  const t = textoParaDropi({ tipo: 'no_contesta', nombre: 'María José Peñafiel', direccion: 'Av. Amazonas y Colón', ciudad: 'Quito', celular: '0991234567' });
  assert.match(t, /Solución: <code>Volver a intentar la entrega; cliente atenta al teléfono<\/code>/);
  assert.match(t, /Nombre: <code>María José Peñafiel<\/code>/);
  assert.match(t, /Dirección: <code>Av\. Amazonas y Colón, Quito<\/code>/);
  assert.match(t, /Celular: <code>0991234567<\/code>/);
  assert.match(textoParaDropi({ tipo: 'oficina' }), /cópialo de la orden/);
  assert.equal(nombreDeOrden({ isSuccess: true, objects: { name: 'María José', surname: 'Peñafiel' } }), 'María José Peñafiel');
});

test('el resumen pone primero las que vencen antes', () => {
  const t = textoResumenNovedades([{ num: 2, tipo: 'oficina', motivo: 'b', vence: T0 + 3 * H }, { num: 1, tipo: 'no_contesta', motivo: 'a', vence: T0 + H }], T0);
  assert.ok(t.indexOf('#1') < t.indexOf('#2'));
  assert.match(t, /quedan 1 h/);
  assert.match(textoResumenNovedades([{ num: 3, tipo: 'x', motivo: '', vence: T0 - 30 * 60000 }], T0), /venció hace 30 min/);
});

/* ---------- de punta a punta ---------- */

let red, DB, env, reloj;
beforeEach(() => {
  reloj = T0;
  mock.method(Date, 'now', () => reloj);
  red = { tg: [], wa: [] };
  mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const u = String(url);
    const cuerpo = init.body ? JSON.parse(init.body) : null;
    if (u.startsWith('https://api.telegram.org/')) { red.tg.push({ metodo: u.split('/').pop(), ...cuerpo }); return Response.json({ ok: true, result: { message_id: red.tg.length, message_thread_id: 7 } }); }
    if (u.startsWith('https://graph.facebook.com/') && u.endsWith('/messages')) { if (cuerpo.status !== 'read') red.wa.push(cuerpo); return Response.json({ messages: [{ id: 'wamid.x' + red.wa.length }] }); }
    throw new Error('red no permitida en pruebas: ' + u);
  });
  DB = d1Falsa();
  env = { DB, WA_TOKEN: 'wa', WA_PHONE_ID: '1', TG_TOKEN: 'tg', TG_ADMIN_ID: '111', SIN_PAUSA: '1', HORA_INICIO: '8', HORA_FIN: '21' };
});
afterEach(() => {
  mock.restoreAll();
  const errores = red.tg.filter((x) => /Error en /.test(x.text || ''));
  assert.deepEqual(errores.map((x) => x.text.slice(0, 300)), []);
});

async function llamar(req) {
  const tareas = [];
  const r = await worker.fetch(req, env, { waitUntil: (p) => tareas.push(p) });
  await Promise.all(tareas);
  return r;
}
async function cron() {
  const tareas = [];
  await worker.scheduled({}, env, { waitUntil: (p) => tareas.push(p) });
  await Promise.all(tareas);
}
const estado = (d) => llamar(new Request('https://bot.test/estado', { method: 'POST', body: JSON.stringify(d) }));
const TEL = '593991234567';
async function despachado(id, ventanaAbierta = true) {
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, primer_nombre, telefono, ciudad, direccion, detalle, total, estado, creado_en, confirmado_en, dropi_id, guia, transportadora, ultimo_msg_cliente, ultimo_aviso)
    VALUES (?, 501, 'María José Peñafiel', 'María', ?, 'Cuenca', 'Av. Solano y Remigio Crespo', '1 cepillo', '$27.99', 'DESPACHADO', ?, ?, '90001', 'LC123', 'LAARCOURIER', ?, '')`)
    .run(id, TEL, T0 - 72 * H, T0 - 71 * H, ventanaAbierta ? T0 - H : T0 - 48 * H);
  DB.db.prepare(`INSERT INTO ajustes (clave, valor) VALUES (?, 'María José Peñafiel')`).run('dropi_nombre:' + id);
}
const fila = (id) => DB.db.prepare('SELECT * FROM pedidos WHERE id=?').get(id);
const nov = (id) => DB.db.prepare('SELECT * FROM novedades WHERE pedido_id=? ORDER BY id DESC').get(id);
const tgTextos = () => red.tg.map((x) => x.text || '').filter(Boolean);
const boton = (id) => llamar(new Request('https://bot.test/webhook/whatsapp', { method: 'POST', body: JSON.stringify({ entry: [{ changes: [{ value: { contacts: [{ wa_id: TEL, profile: { name: 'María' } }], messages: [{ from: TEL, id: 'wamid.in' + Math.random(), timestamp: String(Math.floor(reloj / 1000)), type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title: id } } }] } }] }] }) }));

test('novedad "listo en oficina": pregunta si retira o a domicilio, y deja el texto para Dropi', async () => {
  await despachado('n1');
  await estado({ id: 'n1', estado: 'NOVEDAD', motivo: 'ENVIO LISTO EN OFICINA' });
  assert.equal(fila('n1').estado, 'NOVEDAD');
  assert.equal(nov('n1').tipo, 'oficina');
  const q = red.wa.at(-1);
  assert.match(q.interactive.body.text, /oficina de Laarcourier en Cuenca/);
  assert.ok(tgTextos().some((t) => /Guardián: tienes hasta las 14:00 de Ecuador \(03:00 en China\)/.test(t)));
  await boton('NOV_RETIRA');
  const paraDropi = tgTextos().find((t) => /Para pegar en Dropi/.test(t));
  assert.ok(paraDropi, 'me deja el texto para pegar');
  assert.match(paraDropi, /Solución: <code>Cliente retira en oficina<\/code>/);
  assert.match(paraDropi, /Nombre: <code>María José Peñafiel<\/code>/);
  assert.match(paraDropi, /Celular: <code>0991234567<\/code>/);
  assert.match(red.wa.at(-1).text.body, /retiras en la oficina/);
});

test('las alertas del guardián llegan a las 2 h y a las 3 h, y se cuentan en el panel', async () => {
  await despachado('n2');
  await estado({ id: 'n2', estado: 'NOVEDAD', motivo: 'CLIENTE NO CONTESTA' });
  assert.match(red.wa.at(-1).text.body, /número donde te contesten/);
  reloj = T0 + 1.5 * H; await cron();
  assert.ok(!tgTextos().some((t) => /h sin solución/.test(t)));
  reloj = T0 + 2 * H + 5 * 60000; await cron();
  const a2 = tgTextos().filter((t) => /2 h sin solución/.test(t));
  assert.ok(a2.length >= 1);
  assert.ok(a2.some((t) => /Llámala al <code>099 123 4567<\/code>/.test(t) && /Nombre: <code>María José Peñafiel<\/code>/.test(t)));
  reloj = T0 + 2.5 * H; await cron();
  assert.equal(tgTextos().filter((t) => /2 h sin solución/.test(t)).length, a2.length, 'no repite');
  reloj = T0 + 3 * H + 60000; await cron();
  assert.ok(tgTextos().some((t) => /3 h sin solución/.test(t) && /quedan 59 min/.test(t)));
  assert.equal(DB.db.prepare(`SELECT COUNT(*) n FROM eventos WHERE tipo='alerta_guardian'`).get().n, 2);
});

test('si la marco como solucionada, el guardián deja de avisar; si después se entrega, cuenta como salvada', async () => {
  await despachado('n3');
  await estado({ id: 'n3', estado: 'NOVEDAD', motivo: 'DIRECCION INCORRECTA' });
  assert.match(red.wa.at(-1).text.body, /no encontró tu dirección/);
  const upd = { update_id: 9, callback_query: { id: 'cb1', from: { id: 111 }, data: 'nov_ok:n3', message: { message_id: 1, chat: { id: -100 } } } };
  await llamar(new Request('https://bot.test/webhook/telegram', { method: 'POST', body: JSON.stringify(upd) }));
  assert.equal(nov('n3').estado, 'resuelta');
  reloj = T0 + 3 * H; await cron();
  assert.ok(!tgTextos().some((t) => /h sin solución/.test(t)));
  await estado({ id: 'n3', estado: 'ENTREGADO' });
  assert.equal(nov('n3').estado, 'salvada');
  assert.equal(DB.db.prepare(`SELECT COUNT(*) n FROM eventos WHERE tipo='novedad_salvada'`).get().n, 1);
});

test('fuera de la ventana de 24 h usa la plantilla aprobada, no un texto libre', async () => {
  await despachado('n4', false);
  await estado({ id: 'n4', estado: 'NOVEDAD', motivo: 'CLIENTE NO CONTESTA' });
  const m = red.wa.at(-1);
  assert.equal(m.type, 'template');
  assert.equal(m.template.name, 'okaa_novedad');
});

test('si Dropi ya creó la devolución, no le insiste a ella', async () => {
  await despachado('n5');
  const antes = red.wa.length;
  await estado({ id: 'n5', estado: 'NOVEDAD', motivo: 'Existe una devolución creada' });
  assert.equal(red.wa.length, antes, 'no le escribe');
  await tablaNovedades(env);
  assert.equal(nov('n5'), undefined, 'no abre cuenta regresiva');
  assert.ok(tgTextos().some((t) => /no se puede salvar/.test(t)));
});

test('resumen de la mañana a las 8:00 de China, una vez al día, con las novedades primero', async () => {
  await despachado('n6');
  await estado({ id: 'n6', estado: 'NOVEDAD', motivo: 'RECHAZA EL PEDIDO' });
  reloj = Date.parse('2026-12-07T23:30:00Z'); await cron(); // 7:30 en China
  assert.ok(!tgTextos().some((t) => /Buenos días/.test(t)));
  reloj = Date.parse('2026-12-07T12:00:00Z'); await cron(); // 20:00 en China: fuera de la ventana de 8 a 11
  assert.ok(!tgTextos().some((t) => /Buenos días/.test(t)));
  reloj = Date.parse('2026-12-08T00:05:00Z'); await cron(); // 8:05 en China
  const r = tgTextos().filter((t) => /Buenos días/.test(t));
  assert.equal(r.length, 1);
  assert.ok(r[0].indexOf('Novedades abiertas') < r[0].indexOf('Hoy'));
  assert.match(r[0], /#501 rechaza — venció hace/);
  reloj = Date.parse('2026-12-08T03:00:00Z'); await cron();
  assert.equal(tgTextos().filter((t) => /Buenos días/.test(t)).length, 1, 'una vez al día');
});

test('novedad "no contesta": si manda otro número (con jerga), queda la solución lista sin depender de la IA', async () => {
  await despachado('n7');
  await estado({ id: 'n7', estado: 'NOVEDAD', motivo: 'CLIENTE NO CONTESTA' });
  const tareas = [];
  const body = { entry: [{ changes: [{ value: { contacts: [], messages: [{ from: TEL, id: 'in' + Math.random(), timestamp: String(reloj / 1000), type: 'text', text: { body: 'ayy perdon tenia el cel sin bateria, llamen a mi hermana 098 765 4321' } }] } }] }] };
  await worker.fetch(new Request('https://bot.test/webhook/whatsapp', { method: 'POST', body: JSON.stringify(body) }), env, { waitUntil: (p) => tareas.push(p) });
  await Promise.all(tareas);
  const sol = tgTextos().find((t) => /Respondió a la novedad con otro número/.test(t));
  assert.ok(sol);
  assert.match(sol, /Celular: <code>0987654321<\/code>/);
  assert.match(sol, /llamar al 0987654321 \(hermana\)/);
  assert.match(red.wa.at(-1).text.body, /Le pasamos el 0987654321/);
});

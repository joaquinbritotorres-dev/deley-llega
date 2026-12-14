// Pruebas del panel de impacto. Sin red: D1 en memoria y Dropi/Telegram de mentira.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { d1Falsa } from './d1.js';
import {
  asegurarTablas, claseEstado, calcular, guardarUsoIA, contar, sincronizarHistorial, ordenMinima, textoTelegram, paginaPanel, servirPanel, inicioDiaEc,
} from '../metricas.js';

const DIA = 24 * 3600 * 1000;
const t = (fecha, hora = 12) => inicioDiaEc(fecha) + hora * 3600 * 1000;

// Datos inventados: nada de esto es de una clienta real.
async function sembrar(DB) {
  await asegurarTablas({ DB });
  await DB.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('bot_desde', '2026-11-06')`).run();
  // Antes del bot (Dropi): 10 cerradas, 6 entregadas y 4 devueltas → 60 % de entrega
  const antes = [['ENTREGADO', 6], ['DEVOLUCION', 4], ['CANCELADO', 2]];
  let i = 1;
  for (const [estado, n] of antes) for (let k = 0; k < n; k++) {
    await DB.prepare('INSERT INTO dropi_hist (id, fecha, estado, total, actualizado) VALUES (?, ?, ?, ?, 0)').bind(String(1000 + i++), '2026-10-1' + (k % 9), estado, 27.99).run();
  }
  // Con el bot (Dropi): 8 entregadas, 1 devuelta, 2 en camino
  for (const [estado, n] of [['ENTREGADO', 8], ['DEVOLUCION', 1], ['GUIA_GENERADA', 2]]) for (let k = 0; k < n; k++) {
    await DB.prepare('INSERT INTO dropi_hist (id, fecha, estado, total, actualizado) VALUES (?, ?, ?, ?, 0)').bind(String(2000 + i++), '2026-11-2' + (k % 9), estado, 39.99).run();
  }
  // Pedidos del bot
  const ped = [
    ['a1', 'ENTREGADO', '901', 'ENTREGADO', 'PAGADO'],
    ['a2', 'ENTREGADO', '902', 'NOVEDAD SOLUCIONADA', ''],
    ['a3', 'ENTREGADO', '903', 'ENTREGADO', ''],
    ['a4', 'DEVUELTO', '904', 'DEVOLUCION', ''],
    ['a5', 'CANCELADO', null, null, ''],
    ['a6', 'CANCELADO', '906', 'CANCELADO', ''],
    ['a7', 'DESPACHADO', '907', 'GUIA_GENERADA', ''],
    ['a8', 'PENDIENTE', null, null, ''],
  ];
  for (const [id, estado, dropi, de, abono] of ped) {
    await DB.prepare(`INSERT INTO pedidos (id, nombre, telefono, direccion, estado, dropi_id, dropi_estado, abono, creado_en, confirmado_en) VALUES (?, 'Clienta Inventada', '0990000000', 'Calle Falsa 123', ?, ?, ?, ?, ?, ?)`)
      .bind(id, estado, dropi, de, abono, t('2026-11-20'), estado === 'PENDIENTE' ? null : t('2026-11-20', 13)).run();
  }
  await DB.prepare(`INSERT INTO pedidos (id, nombre, telefono, estado, creado_en) VALUES ('chat1', 'Otra Inventada', '0990000001', 'CHAT', ?)`).bind(t('2026-11-21')).run();
  // a5 canceló ella (mensaje de cancelado); a6 la cancelaste tú
  await DB.prepare(`INSERT INTO mensajes (pedido_id, sentido, tipo, texto, creado_en) VALUES ('a5', 'out', 'texto', 'Listo, Ana, queda cancelado y no te llegará nada.', ?)`).bind(t('2026-11-21')).run();
  // La novedad del a2 se salvó; la del a4 se perdió
  await DB.prepare(`INSERT INTO mensajes (pedido_id, sentido, tipo, texto, creado_en) VALUES ('a4', 'out', 'plantilla:novedad', '', ?)`).bind(t('2026-11-25')).run();
  await DB.prepare(`INSERT INTO mensajes (pedido_id, sentido, tipo, texto, creado_en) VALUES ('a1', 'out', 'plantilla:confirmar', '', ?)`).bind(t('2026-11-20')).run();
}

test('clasifica los estados de Dropi', () => {
  assert.equal(claseEstado('ENTREGADO'), 'entregado');
  assert.equal(claseEstado('DEVOLUCION'), 'devuelto');
  assert.equal(claseEstado('DEVOLUCIÓN EN BODEGA'), 'devuelto');
  assert.equal(claseEstado('CANCELADO'), 'cancelado');
  assert.equal(claseEstado('NOVEDAD SOLUCIONADA'), 'curso');
  assert.equal(claseEstado('ENTREGADO A TRANSPORTADORA'), 'curso');
  assert.equal(claseEstado('PARA RETIRO EN AGENCIA SERVIENTREGA'), 'curso');
  assert.equal(claseEstado(''), 'curso');
});

test('calcula el embudo, la comparación y el ahorro real', async () => {
  const DB = d1Falsa();
  const env = { DB };
  await contar(env, 'video_enviado', 'a1', 1, null, t('2026-11-20'));
  await sembrar(DB);
  const m = await calcular(env, { ahora: t('2026-12-05') });

  assert.equal(m.embudo.pedidos, 8, 'los chats sin pedido no cuentan');
  assert.equal(m.embudo.confirmados, 7);
  assert.equal(m.embudo.despachados, 6);
  assert.equal(m.embudo.entregados, 3);
  assert.equal(m.embudo.devueltos, 1);
  assert.equal(m.embudo.tasaEntrega, 0.75);
  // a5 confirmó y canceló ella antes de salir; a6 la canceló el dueño (no cuenta como a tiempo)
  assert.equal(m.embudo.cancelados_a_tiempo, 1);
  assert.equal(m.embudo.cancelados_por_mi, 1);

  // Ahorro real: 1 novedad salvada (a2) + 1 cancelación a tiempo (a5) + 0 duplicados, × $5,50
  assert.equal(m.evitadas, 2);
  assert.equal(m.ahorro, 11);
  assert.equal(m.comoSeCalcula, '(1 novedades salvadas + 1 cancelaciones a tiempo + 0 duplicados evitados) × $5,50 de flete');

  assert.deepEqual(m.novedades, { total: 2, salvadas: 1, perdidas: 1, abiertas: 0 });
  assert.equal(m.contadores.abono, 1);
  assert.equal(m.contadores.video_enviado, 1);
  assert.equal(m.costos.plantillas, 2);
});

test('el costo de la IA sale de los tokens guardados y del precio en ajustes', async () => {
  const DB = d1Falsa();
  const env = { DB };
  await sembrar(DB);
  await guardarUsoIA(env, 'qwen3.7-plus', { prompt_tokens: 1_000_000, completion_tokens: 100_000 }, t('2026-11-22'));
  await guardarUsoIA(env, 'qwen3.7-plus', { prompt_tokens: 0, completion_tokens: 0 }, t('2026-11-22'));
  await guardarUsoIA(env, 'qwen3.7-plus', null);
  let m = await calcular(env, { ahora: t('2026-12-05') });
  assert.equal(m.costos.iaLlamadas, 1, 'no guarda llamadas sin tokens');
  assert.ok(Math.abs(m.costos.ia - (0.28 + 0.11)) < 1e-9);
  await DB.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('ia_precio_entrada', '0.5')`).run();
  m = await calcular(env, { ahora: t('2026-12-05') });
  assert.ok(Math.abs(m.costos.ia - (0.5 + 0.11)) < 1e-9);
  assert.ok(m.costos.porPedido > 0);
});

test('los contadores con clave única no se cuentan dos veces', async () => {
  const DB = d1Falsa();
  const env = { DB };
  await contar(env, 'si_estoy', 'p1', 1, 'p1', t('2026-11-22'));
  await contar(env, 'si_estoy', 'p1', 1, 'p1', t('2026-11-22'));
  await contar(env, 'alerta_guardian', 'p1', 1, null, t('2026-11-22'));
  await contar(env, 'alerta_guardian', 'p1', 1, null, t('2026-11-22'));
  await DB.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('bot_desde', '2026-11-01')`).run();
  const m = await calcular(env, { ahora: t('2026-12-05') });
  assert.equal(m.contadores.si_estoy, 1);
  assert.equal(m.contadores.alerta_guardian, 2);
});

test('el rango de fechas filtra los pedidos', async () => {
  const DB = d1Falsa();
  const env = { DB };
  await sembrar(DB);
  const m = await calcular(env, { desde: '2026-11-21', hasta: '2026-12-01', ahora: t('2026-12-05') });
  assert.equal(m.embudo.pedidos, 0);
  assert.equal(m.rango.desde, '2026-11-21');
  const m2 = await calcular(env, { desde: '2026-01-01', ahora: t('2026-12-05') });
  assert.equal(m2.rango.desde, '2026-11-06', 'nunca empieza antes del bot');
});

test('ordenMinima no guarda datos de la clienta', () => {
  const o = ordenMinima({ id: 77, created_at: '2026-11-20T03:00:00Z', status: 'ENTREGADO', total_order: '27.99', name: 'Clienta', surname: 'Prueba', phone: '0990000000', dir: 'Calle Falsa' });
  assert.deepEqual(o, { id: '77', fecha: '2026-11-19', estado: 'ENTREGADO', total: 27.99 });
  assert.equal(ordenMinima({ name: 'sin id' }), null);
});

test('baja el histórico de Dropi por ventanas de 90 días y páginas de 100, y sigue donde quedó', async () => {
  const DB = d1Falsa();
  const env = { DB };
  const llamadas = [];
  // Dropi de mentira: 250 órdenes el 2026-03-01 y 3 el 2026-08-01
  const listar = async (a) => {
    llamadas.push(a);
    assert.ok(Date.parse(a.until) - Date.parse(a.from) <= 89 * DIA, 'cada ventana tiene como mucho 90 días');
    let todas = [];
    if (a.from <= '2026-03-01' && a.until >= '2026-03-01') todas = Array.from({ length: 250 }, (_, k) => ({ id: 5000 + k, created_at: '2026-03-01T15:00:00Z', status: k % 5 ? 'ENTREGADO' : 'DEVOLUCION', total_order: 27.99, name: 'X', phone: '0990000000' }));
    if (a.from <= '2026-08-01' && a.until >= '2026-08-01') todas = todas.concat([1, 2, 3].map((k) => ({ id: 9000 + k, created_at: '2026-08-01T15:00:00Z', status: 'ENTREGADO', total_order: 39.99 })));
    return { items: todas.slice(a.start, a.start + a.result_number), applied_range: { from: a.from, until: a.until } };
  };
  const r1 = await sincronizarHistorial(env, listar, { desde: '2026-01-01', hasta: '2026-12-05', maxLlamadas: 2, ahora: t('2026-12-05') });
  assert.equal(r1.hecho, false);
  assert.equal(r1.ordenes, 200);
  const r2 = await sincronizarHistorial(env, listar, { maxLlamadas: 20, ahora: t('2026-12-05') });
  assert.equal(r2.hecho, true);
  assert.equal(r2.ordenes, 253);
  const cols = DB.db.prepare('PRAGMA table_info(dropi_hist)').all().map((c) => c.name);
  assert.deepEqual(cols, ['id', 'fecha', 'estado', 'total', 'actualizado']);
  // Sin bajada pendiente no hace nada
  const r3 = await sincronizarHistorial(env, listar, { ahora: t('2026-12-05') });
  assert.equal(r3.llamadas, 0);
  // Si cambia el estado de una orden, se actualiza
  await sincronizarHistorial(env, async (a) => ({ items: a.from <= '2026-08-01' && a.until >= '2026-08-01' ? [{ id: 9001, created_at: '2026-08-01T15:00:00Z', status: 'DEVOLUCION' }] : [] }), { desde: '2026-07-01', hasta: '2026-08-30' });
  assert.equal(DB.db.prepare(`SELECT estado FROM dropi_hist WHERE id='9001'`).get().estado, 'DEVOLUCION');
});

test('el texto de Telegram y la página solo tienen números', async () => {
  const DB = d1Falsa();
  const env = { DB };
  await sembrar(DB);
  const m = await calcular(env, { ahora: t('2026-12-05') });
  const txt = textoTelegram(m);
  const html = paginaPanel(m);
  for (const s of [txt, html]) {
    assert.ok(!/Clienta|Prueba|0990000000|Calle Falsa/.test(s), 'no sale ningún dato de clienta');
  }
  assert.match(txt, /Tasa de entrega: 75 %/);
  assert.match(html, /name="viewport"/);
  assert.match(html, /Semana contra semana/);
  assert.match(html, /promedio de contraentrega sin confirmar/);
  assert.match(txt, /Confirmados por WhatsApp:<\/b> 75 %/);
});

test('/panel pide la clave y deja entrar con la correcta', async () => {
  const DB = d1Falsa();
  await sembrar(DB);
  const base = 'https://okaa.store/panel';
  assert.equal((await servirPanel(new Request(base), { DB })).status, 503, 'sin secret no abre');
  const env = { DB, PANEL_CLAVE: 'clave-de-prueba' };
  assert.equal((await servirPanel(new Request(base), env)).status, 401);
  const mala = await servirPanel(new Request(base, { method: 'POST', body: new URLSearchParams({ clave: 'otra' }) }), env);
  assert.equal(mala.status, 403);
  const buena = await servirPanel(new Request(base, { method: 'POST', body: new URLSearchParams({ clave: 'clave-de-prueba' }) }), env);
  assert.equal(buena.status, 303);
  const cookie = buena.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly; Secure; SameSite=Strict/);
  assert.ok(!cookie.includes('clave-de-prueba'), 'la cookie no lleva la clave');
  const ok = await servirPanel(new Request(base + '?desde=2026-11-06', { headers: { cookie: cookie.split(';')[0] } }), env);
  assert.equal(ok.status, 200);
  const html = await ok.text();
  assert.match(html, /Panel de impacto/);
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  const cookieFalsa = await servirPanel(new Request(base, { headers: { cookie: 'panel=' + 'a'.repeat(64) } }), env);
  assert.equal(cookieFalsa.status, 401);
});

test('compara confirmados contra sin confirmar, el promedio de contraentrega y semana contra semana', async () => {
  const DB = d1Falsa();
  const env = { DB };
  await sembrar(DB);
  // Despachados sin confirmar: 1 entregado y 2 devueltos, cerrados la semana del 22 al 28 de noviembre
  for (const [id, estado] of [['s1', 'ENTREGADO'], ['s2', 'DEVUELTO'], ['s3', 'DEVUELTO']]) {
    await DB.prepare(`INSERT INTO pedidos (id, nombre, estado, dropi_id, creado_en) VALUES (?, 'Clienta Inventada', ?, ?, ?)`).bind(id, estado, 'd' + id, t('2026-11-12')).run();
    await DB.prepare(`INSERT INTO cierres (pedido_id, estado, t) VALUES (?, ?, ?)`).bind(id, estado, t('2026-11-27')).run();
  }
  const m = await calcular(env, { ahora: t('2026-12-05') });
  assert.equal(m.confirmacion.confirmados.tasaEntrega, 0.75);
  assert.equal(m.confirmacion.confirmados.cerradas, 4);
  assert.equal(m.confirmacion.sinConfirmar.entregados, 1);
  assert.equal(m.confirmacion.sinConfirmar.cerradas, 3);
  assert.deepEqual(m.confirmacion.referencia, { min: 0.45, max: 0.65 });

  // Semanas de 7 días hacia atrás desde el 5 de diciembre. Entregas y devoluciones caen en la semana en que pasaron,
  // aunque el pedido sea de antes (los s1..s3 son del 12 de noviembre y se cerraron el 27).
  assert.equal(m.semanas[0].desde, '2026-11-29');
  assert.equal(m.semanas[0].hasta, '2026-12-05');
  assert.equal(m.semanas[1].desde, '2026-11-22');
  assert.equal(m.semanas[1].pedidos, 0);
  assert.equal(m.semanas[1].entregados, 1);
  assert.equal(m.semanas[1].devueltos, 2);
  assert.equal(m.semanas[2].pedidos, 8);
  assert.equal(m.semanas.length, 5, 'no hay semanas antes del primer pedido');
});

test('una novedad que terminó entregada cuenta como salvada aunque la hayas solucionado a mano en Dropi', async () => {
  const DB = d1Falsa();
  const env = { DB };
  await sembrar(DB);
  // a3 no tuvo mensajes de novedad del bot, pero su historial en Dropi dice que pasó por NOVEDAD
  await DB.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('tuvo_novedad:a3', '1')`).run();
  const m = await calcular(env, { ahora: t('2026-12-05') });
  assert.equal(m.novedades.salvadas, 2);
  assert.equal(m.evitadas, 3);
});

test('no cuentan los pedidos de prueba: por número, por nombre o por mi teléfono', async () => {
  const DB = d1Falsa();
  await sembrar(DB);
  const mas = [['x37', 37, 'Clienta Inventada', '0990000000'], ['x38', 38, 'Clienta Inventada', '0990000000'], ['x1', 61, 'PRUEBA bot', '0990000000'], ['x2', 62, 'Clienta Inventada', '593980000000']];
  for (const [id, num, nombre, tel] of mas) {
    await DB.prepare(`INSERT INTO pedidos (id, num, nombre, telefono, estado, confirmado_en, dropi_id, creado_en) VALUES (?, ?, ?, ?, 'ENTREGADO', ?, 'd', ?)`).bind(id, num, nombre, tel, t('2026-11-20'), t('2026-11-20')).run();
  }
  await DB.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('metricas_excluir', '37,38')`).run();
  const m = await calcular({ DB, MI_WHATSAPP: '593980000000' }, { ahora: t('2026-12-05') });
  assert.equal(m.embudo.pedidos, 8);
  assert.equal(m.embudo.entregados, 3);
});

test('las que nunca contestaron y las que frenó la huella van aparte de las cancelaciones a tiempo', async () => {
  const DB = d1Falsa();
  await asegurarTablas({ DB });
  await DB.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('bot_desde', '2026-11-06')`).run();
  const filas = [
    ['n1', 'CANCELADO', null, ''], // nunca contestó
    ['n2', 'SIN_RESPUESTA', null, ''], // nunca contestó
    ['h1', 'CANCELADO', t('2026-11-20'), 'ABONO_OBLIGATORIO:1'], // la frenó la huella
    ['c1', 'CANCELADO', t('2026-11-20'), ''], // confirmó y canceló ella
  ];
  for (const [id, estado, conf, aviso] of filas) {
    await DB.prepare(`INSERT INTO pedidos (id, nombre, estado, confirmado_en, ultimo_aviso, creado_en) VALUES (?, 'Clienta Inventada', ?, ?, ?, ?)`).bind(id, estado, conf, aviso, t('2026-11-20')).run();
  }
  await DB.prepare(`INSERT INTO mensajes (pedido_id, sentido, tipo, texto, creado_en) VALUES ('c1', 'out', 'texto', 'Listo, Ana, queda cancelado y no te llegará nada.', ?)`).bind(t('2026-11-21')).run();
  const m = await calcular({ DB }, { ahora: t('2026-12-05') });
  assert.equal(m.embudo.cancelados_a_tiempo, 1);
  assert.equal(m.embudo.nunca_contestaron, 2);
  assert.equal(m.embudo.frenados_huella, 1);
  const txt = textoTelegram(m);
  assert.match(txt, /Nunca contestaron: 2 · frenados por la huella: 1/);
});

test('si Dropi responde en un formato que no entiendo, guarda una muestra para revisar', async () => {
  const DB = d1Falsa();
  const env = { DB };
  const r = await sincronizarHistorial(env, async () => ({ texto: 'formato raro' }), { desde: '2026-11-01', hasta: '2026-11-10' });
  assert.equal(r.ordenes, 0);
  assert.match(DB.db.prepare(`SELECT valor FROM ajustes WHERE clave='hist_muestra'`).get().valor, /formato raro/);
  // Con el parser del worker (otro nombre de lista) sí las entiende
  const r2 = await sincronizarHistorial(env, async () => ({ resultado: { lista: [{ id: 1, created_at: '2026-11-05T15:00:00Z', status: 'ENTREGADO' }] } }),
    { desde: '2026-11-01', hasta: '2026-11-10', items: (x) => x.resultado.lista });
  assert.equal(r2.ordenes, 1);
});

test('lee del historial de Dropi si tuvo novedad y la fecha real de entrega', async () => {
  const { leerHistorial, sincronizarPedidos } = await import('../metricas.js');
  const orden = (estados) => ({ isSuccess: true, objects: { id: 1, name: 'X', history: estados.map(([status, created_at]) => ({ id: 9, status, created_at, user: { name: 'X' } })) } });
  const h = leerHistorial(orden([['PENDIENTE', '2026-11-18T16:26:42'], ['NOVEDAD', '2026-11-21T10:00:00'], ['NOVEDAD SOLUCIONADA', '2026-11-21T15:00:00'], ['ENTREGADO', '2026-11-23T11:30:00']]));
  assert.equal(h.tuvoNovedad, true);
  assert.equal(h.cierre.estado, 'ENTREGADO');
  assert.equal(new Date(h.cierre.t).toISOString(), '2026-11-23T16:30:00.000Z', 'hora de Ecuador');
  assert.equal(leerHistorial(orden([['PENDIENTE', '2026-11-18T16:26:42'], ['DEVOLUCION', '2026-11-30T09:00:00']])).cierre.estado, 'DEVUELTO');
  assert.equal(leerHistorial({ objects: {} }).leido, false);

  const DB = d1Falsa();
  await sembrar(DB);
  const leidas = [];
  const r = await sincronizarPedidos({ DB }, async (id) => { leidas.push(id); return id === '902' ? orden([['NOVEDAD', '2026-11-21T10:00:00'], ['ENTREGADO', '2026-11-28T11:00:00']]) : orden([['ENTREGADO', '2026-11-22T11:00:00']]); });
  assert.deepEqual(leidas.sort(), ['901', '902', '903', '904'], 'solo las cerradas');
  assert.equal(r.novedades, 1);
  assert.equal(DB.db.prepare(`SELECT valor FROM ajustes WHERE clave='tuvo_novedad:a2'`).get().valor, '1');
  assert.equal(new Date(DB.db.prepare(`SELECT t FROM cierres WHERE pedido_id='a2'`).get().t).toISOString(), '2026-11-28T16:00:00.000Z');
  const r2 = await sincronizarPedidos({ DB }, async () => { throw new Error('no debería volver a leer'); });
  assert.equal(r2.leidas, 0, 'las ya leídas no se vuelven a pedir');
});

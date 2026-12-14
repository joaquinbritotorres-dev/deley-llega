// Panel en modo video (?video=1): la historia en 5 tarjetas, REAL o ESTIMADO, sin datos de clientas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { d1Falsa } from './d1.js';
import { asegurarTablas, servirPanel } from '../metricas.js';
import { resumenVideo, paginaVideo } from '../video_panel.js';

const H = 3600e3;
const T = Date.parse('2026-11-19T12:00:00Z');

test('las 5 tarjetas en orden, con REAL o ESTIMADO y los números finales visibles sin script', () => {
  const html = paginaVideo({
    desde: '7 nov', hasta: '5 dic',
    antes: { tasa: 7 / 15, entregados: 7, devueltos: 8 },
    perdidas: { conNovedad: 8, devueltos: 8, fletes: 44 },
    estimado: { tasa: 10 / 15, tasaReal: 7 / 15, salvables: 3, devueltos: 8 },
    costo: { porPedido: 0.044 },
    funciones: [['pedidos confirmados por WhatsApp', 22], ['cancelaciones a tiempo', 2]],
  });
  const titulos = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(titulos, ['Mis pedidos antes del bot nuevo', 'Dónde se perdían', 'Si el bot nuevo hubiera estado', 'Lo que cuesta', 'Lo que hace solo']);
  const sellos = [...html.matchAll(/class="sello">(\w+)</g)].map((m) => m[1]);
  assert.deepEqual(sellos, ['REAL', 'REAL', 'ESTIMADO', 'REAL', 'REAL']);
  assert.match(html, /data-a="47"[^>]*>47 %</);
  assert.match(html, /data-a="44"[^>]*>\$44</);
  assert.match(html, /class="antes">47 %<\/span><i>→<\/i><span class="n" data-a="67"/);
  assert.match(html, /4,4 ¢/);
  assert.match(html, />22<\/span><span class="et">pedidos confirmados por WhatsApp/);
  assert.ok(!/<form|<table|<input/.test(html), 'sin formularios ni tablas');
});

test('okaa.store/panel?video=1 con datos: sin nombres, teléfonos ni direcciones', async () => {
  const DB = d1Falsa();
  await asegurarTablas({ DB });
  DB.db.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('bot_desde', '2026-11-06')`).run();
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, telefono, direccion, estado, creado_en, confirmado_en, dropi_id, dropi_check) VALUES ('a', 15, 'Ana Inventada', '593991234567', 'Av. Amazonas y Colón', 'DEVUELTO', ?, ?, 'd1', ?)`).run(T - 72 * H, T - 72 * H, T + 11 * 24 * H);
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, telefono, direccion, estado, creado_en, confirmado_en, dropi_id) VALUES ('b', 16, 'Luz Inventada', '593990000002', 'Calle Bolívar y Sucre', 'ENTREGADO', ?, ?, 'd2')`).run(T, T);
  DB.db.prepare(`INSERT INTO mensajes (pedido_id, sentido, tipo, texto, creado_en) VALUES ('a', 'out', 'plantilla:novedad', 'Hola Ana, el mensajero no pudo entregar tu paquete 😕 Nos dijeron: Destinatario no contesta. ¿Puede volver mañana?', ?), ('a', 'in', 'texto', 'El dia lunes x favor', ?)`).run(T, T + 15 * H);
  const env = { DB, PANEL_CLAVE: 'k' };
  const login = await servirPanel(new Request('https://okaa.store/panel', { method: 'POST', body: new URLSearchParams({ clave: 'k' }) }), env);
  const r = await servirPanel(new Request('https://okaa.store/panel?video=1', { headers: { cookie: login.headers.get('set-cookie').split(';')[0] } }), env);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /Si el bot nuevo hubiera estado/);
  assert.match(html, /de 1 devoluciones pasaron por una novedad/);
  assert.ok(!/Ana|Luz|99123|99000|Amazonas|Bolívar|lunes x favor/.test(html), 'no sale ningún dato de clienta');
  const sinVideo = await servirPanel(new Request('https://okaa.store/panel', { headers: { cookie: login.headers.get('set-cookie').split(';')[0] } }), env);
  assert.match(await sinVideo.text(), /<form method="get">/, 'el panel normal sigue igual');
});

test('con la fecha del bot nuevo, "antes" solo cuenta los pedidos de antes', async () => {
  const DB = d1Falsa();
  await asegurarTablas({ DB });
  DB.db.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('bot_desde', '2026-11-06'), ('bot_nuevo_desde', '2026-12-06')`).run();
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, estado, creado_en, dropi_id) VALUES ('v', 1, 'X Inventada', 'ENTREGADO', ?, 'd'), ('n', 2, 'Y Inventada', 'DEVUELTO', ?, 'd')`).run(T, Date.parse('2026-12-08T15:00:00Z'));
  const { calcular } = await import('../metricas.js');
  const m = await calcular({ DB }, { ahora: Date.parse('2026-12-14T15:00:00Z') });
  const s = resumenVideo(m);
  assert.equal(s.antes.entregados, 1);
  assert.equal(s.antes.devueltos, 0, 'el devuelto del 8 de diciembre ya es del bot nuevo');
  assert.equal(s.hasta, '6 dic');
});

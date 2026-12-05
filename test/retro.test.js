// "Si el bot nuevo hubiera estado": análisis estricto, pedido por pedido. Historias inventadas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { d1Falsa } from './d1.js';
import { analizarDevuelto, analisisRetro } from '../retro.js';
import { asegurarTablas } from '../metricas.js';

const H = 3600 * 1000;
const T = Date.parse('2026-11-19T12:00:00Z');
const nov = (t, motivo = 'Destinatario no contesta') => ({ sentido: 'out', tipo: 'plantilla:novedad', texto: `Hola Ana, el mensajero no pudo entregar tu paquete 😕 Nos dijeron: ${motivo}. ¿Puede volver mañana?`, creado_en: t });
const dice = (t, texto, tipo = 'texto') => ({ sentido: 'in', tipo, texto, creado_en: t });
const P = { num: 1, direccion: 'Av. Amazonas y Colón, frente a la farmacia' };

test('dio otro día con tiempo de sobra: se salvaba', () => {
  const r = analizarDevuelto(P, [nov(T), dice(T + 5 * H, 'Hoy no puedo', 'boton'), dice(T + 15 * H, 'El dia lunes x favor')], T + 11 * 24 * H, {});
  assert.equal(r.salvable, true);
  assert.equal(r.regla, 'respondio_a_tiempo');
  assert.match(r.motivo, /11 días antes de la devolución/);
});

test('con jerga y faltas también se entiende la salida', () => {
  for (const t of ['Me lo pude entregar el lunes', 'me lo pueden traer el sabado porfa', 'si estare en la tarde', 'a las 11 :00 horas', 'Me pueden entregar en otra direccion']) {
    assert.equal(analizarDevuelto(P, [nov(T), dice(T + H, t)], T + 48 * H, {}).salvable, true, t);
  }
});

test('respondió menos de 4 h antes de la devolución: no se cuenta', () => {
  const r = analizarDevuelto(P, [nov(T), dice(T + 100 * H, 'En que horario me entregaria')], T + 102 * H, {});
  assert.equal(r.salvable, false);
  assert.equal(r.regla, 'respondio_tarde');
});

test('dijo que ya no lo quería o no tenía la plata: no se cuenta aunque después diera un día', () => {
  for (const t of ['No muchas gracias', 'ya no lo quiero', 'no tengo la plata ahorita', 'cancelen nomas']) {
    const r = analizarDevuelto(P, [nov(T), dice(T + H, t), dice(T + 2 * H, 'bueno el lunes')], T + 72 * H, {});
    assert.equal(r.salvable, false, t);
    assert.equal(r.regla, 'no_queria', t);
  }
});

test('le llegó otro producto: no se cuenta', () => {
  const r = analizarDevuelto(P, [dice(T - H, 'No me trajeron lo que pedí'), nov(T), dice(T + H, 'cuando me llega mi pedido')], T + 72 * H, {});
  assert.equal(r.salvable, false);
  assert.equal(r.regla, 'otro_producto');
});

test('pedido repetido despachado dos veces: se salvaba', () => {
  const r = analizarDevuelto(P, [nov(T)], T + 72 * H, { repetido: true });
  assert.equal(r.salvable, true);
  assert.equal(r.regla, 'duplicado');
});

test('novedad por dirección y la dirección no tenía calle: se salvaba; si tenía calle, no', () => {
  const sinCalle = analizarDevuelto({ num: 2, direccion: 'Barrio La Floresta' }, [nov(T, 'Dirección incorrecta/incompleta')], T + 72 * H, {});
  assert.equal(sinCalle.salvable, true);
  assert.equal(sinCalle.regla, 'direccion');
  const conCalle = analizarDevuelto(P, [nov(T, 'Dirección incorrecta/incompleta')], T + 72 * H, {});
  assert.equal(conCalle.salvable, false);
});

test('nunca respondió, o no hay registro de la novedad: no se cuenta', () => {
  assert.equal(analizarDevuelto(P, [nov(T)], T + 72 * H, {}).regla, 'sin_respuesta');
  assert.equal(analizarDevuelto(P, [], T + 72 * H, {}).regla, 'sin_novedad');
  assert.equal(analizarDevuelto(P, [nov(T), dice(T + H, 'ok')], T + 72 * H, {}).regla, 'sin_salida');
  assert.equal(analizarDevuelto(P, [nov(T), dice(T + H, 'Ver mensaje', 'boton')], T + 72 * H, {}).salvable, false);
});

test('lo que respondió antes de la novedad no cuenta como salida', () => {
  const r = analizarDevuelto(P, [dice(T - 24 * H, 'el lunes estoy en casa'), nov(T)], T + 72 * H, {});
  assert.equal(r.salvable, false);
});

test('el análisis no devuelve nombres, teléfonos ni textos de la clienta', async () => {
  const DB = d1Falsa();
  await asegurarTablas({ DB });
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, telefono, direccion, estado, creado_en, dropi_id, dropi_check) VALUES ('a', 1, 'Ana Inventada', '593991234567', 'Av. Amazonas y Colón', 'DEVUELTO', ?, 'd1', ?)`).run(T - 72 * H, T + 11 * 24 * H);
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, telefono, estado, creado_en) VALUES ('b', 2, 'Luz Inventada', '593990000002', 'ENTREGADO', ?)`).run(T);
  for (const m of [nov(T), dice(T + 15 * H, 'El dia lunes x favor')]) DB.db.prepare(`INSERT INTO mensajes (pedido_id, sentido, tipo, texto, creado_en) VALUES ('a', ?, ?, ?, ?)`).run(m.sentido, m.tipo, m.texto, m.creado_en);
  const r = await analisisRetro({ DB });
  assert.equal(r.devueltos, 1);
  assert.equal(r.entregados, 1);
  assert.equal(r.salvables, 1);
  assert.equal(r.tasaReal, 0.5);
  assert.equal(r.tasaConBot, 1);
  const todo = JSON.stringify(r);
  assert.ok(!/Ana|Luz|99123|lunes x favor|Amazonas/.test(todo), todo);
});

test('preguntar cuándo llega no es dar una salida, y "no lo recibo" es un no', () => {
  assert.equal(analizarDevuelto(P, [nov(T), dice(T + H, 'cuando me llega mi pedido')], T + 72 * H, {}).salvable, false);
  assert.equal(analizarDevuelto(P, [nov(T), dice(T + H, 'no lo recibo, que lo devuelvan')], T + 72 * H, {}).regla, 'no_queria');
});

test('el panel y /metricas muestran "Si el bot nuevo hubiera estado"', async () => {
  const { calcular, textoTelegram, paginaPanel } = await import('../metricas.js');
  const DB = d1Falsa();
  await asegurarTablas({ DB });
  DB.db.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('bot_desde', '2026-11-01')`).run();
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, telefono, direccion, estado, creado_en, confirmado_en, dropi_id, dropi_check) VALUES ('a', 15, 'Ana Inventada', '593991234567', 'Av. Amazonas y Colón', 'DEVUELTO', ?, ?, 'd1', ?)`).run(T - 72 * H, T - 72 * H, T + 11 * 24 * H);
  DB.db.prepare(`INSERT INTO pedidos (id, num, nombre, telefono, estado, creado_en, confirmado_en, dropi_id) VALUES ('b', 16, 'Luz Inventada', '593990000002', 'ENTREGADO', ?, ?, 'd2')`).run(T, T);
  for (const m of [nov(T), dice(T + 15 * H, 'El dia lunes x favor')]) DB.db.prepare(`INSERT INTO mensajes (pedido_id, sentido, tipo, texto, creado_en) VALUES ('a', ?, ?, ?, ?)`).run(m.sentido, m.tipo, m.texto, m.creado_en);
  const m = await calcular({ DB }, { ahora: T + 20 * 24 * H });
  const txt = textoTelegram(m), html = paginaPanel(m);
  assert.match(txt, /1 de 1 devoluciones se salvaban → entrega 50 % → <b>100 %<\/b>/);
  assert.match(txt, /#15: sí — Dio una salida/);
  assert.match(html, /Si el bot nuevo hubiera estado/);
  assert.ok(!/Ana|Luz|lunes x favor/.test(txt + html));
});

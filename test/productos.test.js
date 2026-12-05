// /producto: sumar un producto nuevo desde Telegram con los datos de Dropi, sin tocar el código.
// Dropi es de mentira (list_products devuelve productos inventados).
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { d1Falsa } from './d1.js';
import { comandoProducto, productosActivos, productoDeDropi, olvidarCache } from '../productos.js';
import worker from '../worker.js';

const CATALOGO = {
  currency: 'USD',
  objects: [
    { id: 555001, name: 'Secador de pelo iónico 2000W', sale_price: 12.5, suggested_price: 29.99, stock: 140, variations: [] },
    { id: 555002, name: 'Secador mini de viaje', sale_price: '8.00', stock: 0, variations: [{ id: 91, attribute_values: [{ value: 'Rosado' }], sale_price: 8, stock: 10 }, { id: 92, attribute_values: [{ value: 'Negro' }], sale_price: 8, stock: 4 }] },
  ],
};
function dropiFalso() {
  const llamadas = [];
  return { llamadas, listar: async (args) => { llamadas.push(args); return args.search === 'nada' ? { currency: 'USD', objects: [] } : CATALOGO; }, items: (r) => r.objects };
}
const cmd = (env, dropi, t) => comandoProducto(env, t, dropi, ['cepillo', 'gotas'], Date.parse('2026-12-06T15:00:00Z'));

test('lee los productos de Dropi aunque cambien los nombres de los campos', () => {
  assert.deepEqual(productoDeDropi({ id: 7, name: 'X', sale_price: '10.5', stock: 3 }, 'USD'), { id: '7', nombre: 'X', precio: 10.5, sugerido: null, moneda: 'USD', stock: 3, variaciones: [] });
  assert.equal(productoDeDropi({ product_id: 8, nombre: 'Y', price: 4 }).precio, 4);
  assert.equal(productoDeDropi({ name: 'sin id' }), null);
  assert.deepEqual(productoDeDropi(CATALOGO.objects[1]).variaciones.map((v) => [v.id, v.atributos]), [[91, 'Rosado'], [92, 'Negro']]);
});

test('buscar, crear, poner precios, ficha y palabras, y activar', async () => {
  olvidarCache();
  const env = { DB: d1Falsa() };
  const dropi = dropiFalso();

  let r = await cmd(env, dropi, '/producto buscar secador');
  assert.deepEqual(dropi.llamadas[0], { search: 'secador', page_size: 8, get_stock: true });
  assert.match(r, /555001<\/code> · Secador de pelo iónico 2000W · \$12\.50 USD · stock 140/);
  assert.match(r, /variaciones: <code>91<\/code> Rosado/);

  r = await cmd(env, dropi, '/producto nuevo Secador 555001');
  assert.match(r, /secador<\/b> · borrador/);
  assert.match(r, /Proveedor: \$12\.50 USD/);
  assert.match(r, /Falta: precios, ficha, palabras/);

  r = await cmd(env, dropi, '/producto secador activar');
  assert.match(r, /Todavía falta: precios, ficha, palabras/);

  r = await cmd(env, dropi, '/producto secador precios 1=10 2=39.99');
  assert.match(r, /no cubre el precio de proveedor/, 'no deja vender a pérdida');
  r = await cmd(env, dropi, '/producto secador precios 1=29.99 2=44,99');
  assert.match(r, /1 → \$29\.99 \(te quedan \$17\.49 antes del flete\)/);
  assert.match(r, /2 → \$44\.99 \(te quedan \$19\.99 antes del flete\)/);

  r = await cmd(env, dropi, '/producto secador ficha corta');
  assert.match(r, /más detalle/);
  await cmd(env, dropi, '/producto secador ficha Secador iónico de 2000W con 3 temperaturas y aire frío. Seca en la mitad del tiempo y deja el pelo sin frizz. Garantía de 30 días.');
  r = await cmd(env, dropi, '/producto secador palabras secador, secadora, Blower!');
  assert.match(r, /Palabras: secador\|secadora\|blower/);
  r = await cmd(env, dropi, '/producto secador nombre Secador iónico okaa');
  assert.match(r, /Todo listo/);

  r = await cmd(env, dropi, '/producto secador activar');
  assert.match(r, /activo/);
  const x = await productosActivos(env);
  assert.equal(x.productos.secador.PRODUCTO, 'Secador iónico okaa');
  assert.equal(x.productos.secador.DROPI_PRODUCTO_ID, '555001');
  assert.equal(x.productos.secador.PRECIOS, '{"1":29.99,"2":44.99}');

  r = await cmd(env, dropi, '/producto');
  assert.match(r, /cepillo · en el código/);
  assert.match(r, /secador · activo/);
});

test('un producto con variaciones no se activa hasta elegir una', async () => {
  olvidarCache();
  const env = { DB: d1Falsa() };
  const dropi = dropiFalso();
  await cmd(env, dropi, '/producto buscar secador');
  let r = await cmd(env, dropi, '/producto nuevo mini 555002');
  assert.match(r, /Tiene variaciones/);
  r = await cmd(env, dropi, '/producto nuevo mini 555002 99');
  assert.match(r, /no es de ese producto/);
  r = await cmd(env, dropi, '/producto nuevo mini 555002 92');
  assert.match(r, /variación 92/);
  await cmd(env, dropi, '/producto mini precios 1=19.99');
  await cmd(env, dropi, '/producto mini ficha Secador mini de viaje, plegable, cabe en la cartera. Dos velocidades. Garantía de 30 días si llega con fallas.');
  await cmd(env, dropi, '/producto mini palabras mini, viaje');
  r = await cmd(env, dropi, '/producto mini activar');
  assert.match(r, /activo/);
});

test('no pisa los productos del código, y ofrecer cambia el que se ofrece en el chat', async () => {
  olvidarCache();
  const env = { DB: d1Falsa() };
  const dropi = dropiFalso();
  await cmd(env, dropi, '/producto buscar secador');
  assert.match(await cmd(env, dropi, '/producto nuevo cepillo 555001'), /ya existe en el código/);
  assert.match(await cmd(env, dropi, '/producto cepillo precios 1=1'), /está en el código/);
  assert.match(await cmd(env, dropi, '/producto gotas ofrecer'), /le ofrezco el de «gotas»/);
  assert.equal((await productosActivos(env)).nuevo, 'gotas');
  await cmd(env, dropi, '/producto nuevo secador 555001');
  assert.match(await cmd(env, dropi, '/producto secador ofrecer'), /Primero actívalo/);
  assert.match(await cmd(env, dropi, '/producto buscar nada'), /no encontró/);
  assert.match(await cmd(env, dropi, '/producto nuevo otro 123'), /Búscalo primero/);
});

test('un pedido de la web con el sku del producto nuevo usa sus precios y su ID de Dropi', async () => {
  olvidarCache();
  const DB = d1Falsa();
  const env = { DB, TG_TOKEN: 'tg-falso', TG_ADMIN_ID: '111', SIN_PAUSA: '1' };
  const dropi = dropiFalso();
  await cmd(env, dropi, '/producto buscar secador');
  await cmd(env, dropi, '/producto nuevo secador 555001');
  await cmd(env, dropi, '/producto secador precios 1=29.99 2=44.99');
  await cmd(env, dropi, '/producto secador ficha Secador iónico de 2000W con 3 temperaturas y aire frío. Garantía de 30 días si llega con fallas.');
  await cmd(env, dropi, '/producto secador palabras secador');
  await cmd(env, dropi, '/producto secador nombre Secador iónico okaa');
  await cmd(env, dropi, '/producto secador activar');
  olvidarCache();
  mock.method(globalThis, 'fetch', async (url) => {
    if (String(url).startsWith('https://api.telegram.org/')) return Response.json({ ok: true, result: { message_id: 1 } });
    throw new Error('red no permitida en pruebas: ' + url);
  });
  const tareas = [];
  await worker.fetch(new Request('https://bot.test/pedido', { method: 'POST', body: JSON.stringify({ id: 'w9', num: 909, sku: 'secador', nombre: 'Ana Prueba', telefono: '0991234567', ciudad: 'Quito', direccion: 'Av. Amazonas y Colón', total: '29.99', paquete: '1' }) }), env, { waitUntil: (p) => tareas.push(p) });
  await Promise.all(tareas);
  mock.restoreAll();
  const p = DB.db.prepare(`SELECT detalle FROM pedidos WHERE id='w9'`).get();
  assert.match(p.detalle, /Secador iónico okaa/);
  assert.equal(DB.db.prepare(`SELECT valor FROM ajustes WHERE clave='producto:w9'`).get().valor, 'secador');
  assert.equal(DB.db.prepare(`SELECT valor FROM ajustes WHERE clave='total_raro:w9'`).get(), undefined, 'el total cuadra con los precios del producto nuevo');
});

test('/producto por Telegram solo le responde al admin', async () => {
  olvidarCache();
  const DB = d1Falsa();
  const env = { DB, TG_TOKEN: 'tg-falso', TG_ADMIN_ID: '111', SIN_PAUSA: '1' };
  const enviados = [];
  mock.method(globalThis, 'fetch', async (url, init) => {
    if (String(url).startsWith('https://api.telegram.org/')) { enviados.push(JSON.parse(init.body)); return Response.json({ ok: true, result: { message_id: 1 } }); }
    throw new Error('red no permitida en pruebas: ' + url);
  });
  const mandar = async (from) => {
    const tareas = [];
    const upd = { update_id: 1, message: { message_id: 1, from: { id: from, is_bot: false }, chat: { id: -100, type: 'private' }, text: '/producto' } };
    await worker.fetch(new Request('https://bot.test/webhook/telegram', { method: 'POST', body: JSON.stringify(upd) }), env, { waitUntil: (p) => tareas.push(p) });
    await Promise.all(tareas);
  };
  await mandar(999);
  assert.ok(!enviados.some((x) => /Productos/.test(x.text || '')));
  await mandar(111);
  const r = enviados.find((x) => /<b>Productos<\/b>/.test(x.text || ''));
  assert.ok(r);
  assert.match(r.text, /cepillo · en el código/);
  assert.match(r.text, /gotas · en el código/);
  mock.restoreAll();
});

test('casos raros: Dropi caído, nombres con < >, comandos vacíos o mal escritos', async () => {
  olvidarCache();
  const env = { DB: d1Falsa() };
  const caido = { listar: async () => { throw new Error('Dropi MCP respondió 503: timeout'); }, items: (r) => r.objects };
  assert.match(await cmd(env, caido, '/producto buscar secador'), /No pude buscar en Dropi: Dropi MCP respondió 503/);
  const raro = { listar: async () => ({ objects: [{ id: 7, name: '<b>Secador</b> & "pro"', sale_price: 10 }] }), items: (r) => r.objects };
  const r = await cmd(env, raro, '/producto buscar secador');
  assert.ok(r.includes('&lt;b&gt;Secador&lt;/b&gt; &amp; "pro"'), 'escapa el HTML para Telegram');
  assert.match(await cmd(env, raro, '/producto buscar'), /Dime qué buscar/);
  assert.match(await cmd(env, raro, '/producto nuevo'), /Así: \/producto nuevo CLAVE ID/);
  assert.match(await cmd(env, raro, '/producto nuevo secador abc'), /Así: \/producto nuevo CLAVE ID/);
  assert.match(await cmd(env, raro, '/producto noexiste precios 1=10'), /No existe «noexiste»/);
  await cmd(env, raro, '/producto nuevo Secadór-Pro 7');
  assert.match(await cmd(env, raro, '/producto secadorpro'), /secadorpro<\/b> · borrador/, 'la clave queda sin tildes ni signos');
  assert.match(await cmd(env, raro, '/producto secadorpro precios nada'), /Así: \/producto secadorpro precios/);
  assert.match(await cmd(env, raro, '/producto secadorpro palabras , ,'), /Así: \/producto secadorpro palabras/);
  assert.match(await cmd(env, raro, '/producto secadorpro inventado'), /<b>Productos<\/b>/, 'un campo que no existe muestra la ayuda');
});

test('si el producto no está en la última búsqueda, lo trae por su ID de Dropi', async () => {
  olvidarCache();
  const env = { DB: d1Falsa() };
  const dropi = { listar: async () => ({ objects: [] }), items: (r) => r.objects, porId: async (id) => ({ id, nombre: 'Plancha mini', precio: 6, moneda: 'USD', variaciones: [] }) };
  assert.match(await cmd(env, dropi, '/producto nuevo plancha 777'), /Plancha mini/);
  const sinPorId = { listar: async () => ({ objects: [] }), items: (r) => r.objects, porId: async () => { throw new Error('404'); } };
  assert.match(await cmd(env, sinPorId, '/producto nuevo otra 778'), /Búscalo primero/);
});

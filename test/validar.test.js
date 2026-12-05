// Teléfono, duplicados, el error del #38 y la dirección. Todos los datos son inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { telefonoEc, telefonoParecido, noEsDireccion, armarDireccion, faltaDeDireccion, pedirLoQueFalta, mismoNombre, mismaDireccion, buscarDuplicado, sinCobertura } from '../validar.js';

test('normaliza el celular de Ecuador en todas sus formas', () => {
  const ok = { wa: '593991234567', local: '0991234567' };
  for (const t of ['0991234567', '991234567', '+593991234567', '593991234567', '+593 99 123 4567', '(099) 123-4567', '00593991234567', '5930991234567', '099 123 4567', ' 0991234567 ']) {
    assert.deepEqual(telefonoEc(t), ok, t);
  }
});

test('rechaza teléfonos que no son celulares válidos', () => {
  for (const t of ['0991234', '9912345', '022345678', '072845123', '09912345678', '', null, 'no tengo', '1234567890', '0891234567']) {
    assert.equal(telefonoEc(t), null, String(t));
  }
});

test('un celular cortado se reconoce contra el WhatsApp desde el que escribe', () => {
  assert.equal(telefonoParecido('0991234', '593991234567'), true);
  assert.equal(telefonoParecido('1234567', '593991234567'), true);
  assert.equal(telefonoParecido('0987654', '593991234567'), false);
  assert.equal(telefonoParecido('099', '593991234567'), false, 'muy corto, no se arriesga');
  assert.equal(telefonoParecido('0991234567', '593991234567'), false, 'si es completo no hace falta adivinar');
});

test('#38: preguntas y frases sueltas nunca se guardan como dirección', () => {
  const noSon = [
    'en cuanto tiempo me llega',
    'En cuánto tiempo me llega?',
    'cuanto se demora',
    'cuando llega',
    'y cuanto es en total',
    'como pago',
    'se puede pagar con transferencia',
    'ok gracias',
    'si',
    'listo de una',
    'me llega mañana?',
    'ya no quiero',
    'es original?',
    'todavia no me llega nada',
    'hay en otro color',
  ];
  for (const t of noSon) assert.equal(noEsDireccion(t), true, t);
});

test('las direcciones de verdad (con jerga y faltas) sí pasan', () => {
  const son = [
    'av amazonas y colon frente a la farmacia',
    'Calle Bolivar y sucre casa esquinera verde',
    'cdla los ceibos mz 12 villa 4',
    'barrio san roque junto a la iglesia',
    'N34-120 y Av. 6 de Diciembre, edificio azul piso 3',
    'via a daule km 10 coop. bastion popular',
    'la calle principal es la 10 de agosto y la secundaria rocafuerte',
    'por el parque central diagonal a la tienda de don lucho',
    'sector el batan pasaje los alamos casa 23',
  ];
  for (const t of son) assert.equal(noEsDireccion(t), false, t);
});

test('una pregunta que trae dirección no se descarta', () => {
  assert.equal(noEsDireccion('me llega a la av amazonas y colon?'), false);
});

test('arma la dirección y pide solo lo que falta', () => {
  assert.equal(armarDireccion({ principal: 'Av. Amazonas', secundaria: 'Colón', sector: 'La Mariscal', referencia: 'frente a la farmacia' }), 'Av. Amazonas y Colón, La Mariscal, ref: frente a la farmacia');
  assert.equal(armarDireccion({ principal: 'Calle 10', numero: '23' }), 'Calle 10, casa 23');
  assert.deepEqual(faltaDeDireccion({ principal: 'Av. Amazonas', referencia: 'frente al parque' }), []);
  assert.deepEqual(faltaDeDireccion({ principal: 'Av. Amazonas' }), ['calle secundaria o una referencia']);
  assert.deepEqual(faltaDeDireccion({ sector: 'La Mariscal', referencia: 'frente al parque' }), ['calle principal']);
  assert.deepEqual(faltaDeDireccion({}), ['calle principal', 'calle secundaria o una referencia']);
  assert.match(pedirLoQueFalta('Ana', ['calle principal']), /^Ana, ¿cuál es la calle principal\?/);
  assert.match(pedirLoQueFalta('', ['calle secundaria o una referencia']), /referencia/);
  assert.equal(pedirLoQueFalta('Ana', []), '');
});

test('reconoce el mismo nombre y la misma dirección aunque estén escritos distinto', () => {
  assert.equal(mismoNombre('María José Pérez', 'maria jose perez'), true);
  assert.equal(mismoNombre('María Pérez López', 'Maria Lopez'), true);
  assert.equal(mismoNombre('María Pérez', 'Mariana Pérez'), false);
  assert.equal(mismaDireccion('Av. Amazonas y Colón, frente a la farmacia', 'av amazonas y colon frente farmacia'), true);
  assert.equal(mismaDireccion('Av. Amazonas y Colón', 'Calle Bolívar y Sucre'), false);
  assert.equal(mismaDireccion('', 'Calle Bolívar y Sucre'), false);
});

test('detecta el pedido duplicado por teléfono o por nombre y dirección', () => {
  const abiertos = [
    { id: 'a', num: 40, telefono: '593991234567', nombre: 'Ana Prueba', direccion: 'Calle Falsa 123 y Otra' },
    { id: 'b', num: 41, telefono: '593990000002', nombre: 'Luisa Inventada Ruiz', direccion: 'Av. Siempre Viva y Los Pinos, casa azul' },
  ];
  assert.equal(buscarDuplicado({ id: 'n', telefono: '593991234567', nombre: 'Otra', direccion: 'x' }, abiertos).pedido.num, 40);
  const porNombre = buscarDuplicado({ id: 'n', telefono: '593990000009', nombre: 'luisa inventada ruiz', direccion: 'av siempre viva y los pinos casa azul' }, abiertos);
  assert.equal(porNombre.pedido.num, 41);
  assert.equal(porNombre.por, 'nombre y dirección');
  assert.equal(buscarDuplicado({ id: 'n', telefono: '593990000009', nombre: 'Luisa Inventada Ruiz', direccion: 'Calle Bolívar y Sucre' }, abiertos), null);
  assert.equal(buscarDuplicado({ id: 'a', telefono: '593991234567' }, abiertos), null, 'no se compara consigo mismo');
});

test('reconoce cuando Dropi dice que no hay cobertura', () => {
  assert.equal(sinCobertura('No hay cobertura para la ciudad destino'), true);
  assert.equal(sinCobertura({ message: 'Ciudad sin cobertura' }), true);
  assert.equal(sinCobertura('no hay transportadoras disponibles'), true);
  assert.equal(sinCobertura({ isSuccess: true, objects: [{ id: 1, name: 'LAARCOURIER', price: 7.99 }] }), false);
});

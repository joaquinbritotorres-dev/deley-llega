// Un pedido de punta a punta con TODAS las funciones juntas: corre la demo (el worker real, sin red)
// y revisa que cada paso haya pasado de verdad. Si algo intenta salir a internet, la demo falla.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('pedido completo con casos reales: jerga, abono con huella, calle que faltaba, video, "hoy no puedo", novedad salvada, Meta y números reales', () => {
  execFileSync(process.execPath, ['demo/simular.mjs'], { stdio: 'pipe' });
  const { guion, panel } = JSON.parse(readFileSync('demo/guion.json', 'utf8'));
  const wa = guion.filter((x) => x.canal === 'wa' && x.de === 'bot').map((x) => x.texto);
  const tg = guion.filter((x) => x.canal === 'tg').map((x) => x.texto);
  const hay = (lista, re, que) => assert.ok(lista.some((t) => re.test(t)), que);

  hay(wa, /Recibimos tu pedido: 2 unidades/, 'le pide confirmar con la plantilla');
  hay(tg, /Confirmó su pedido/, 'entiende "siii de ley lo kiero" como un sí');
  hay(tg, /Descuento por abonar: \$5\.00 \(entrega 45 % según su huella/, 'calcula el descuento con la huella de Dropi');
  hay(tg, /Cuadra el monto, la fecha y la cuenta/, 'la IA revisa el comprobante');
  hay(wa, /En la dirección tenemos «Barrio La Florida, Guayaquil»/, 'caso #8: pide la calle antes de despachar, aunque ya haya abonado');
  hay(tg, /Mandó la calle: Av\. 25 de Julio y calle 9/, 'arma la dirección completa');
  hay(tg, /Hay cobertura en Guayaquil/, 'revisa la cobertura antes de crear la orden');
  assert.ok(guion.some((x) => x.canal === 'dropi' && /creada en Dropi/.test(x.texto)), 'crea la orden en Dropi');
  assert.ok(guion.some((x) => x.canal === 'wa' && x.tipo === 'video'), 'manda el video cuando sale');
  hay(wa, /tu paquete llega hoy/, 'avisa el día de entrega');
  hay(wa, /te lo llevan el dia lunes\. Te aviso/, 'caso #15: "El dia lunes x favor" queda anotado');
  hay(tg, /Guardián: tienes hasta las/, 'arranca la cuenta regresiva de la novedad');
  hay(tg, /Celular: <code>0987654321<\/code>/, 'deja la solución lista con el número que ella mandó');
  hay(tg, /Entregado/, 'se entrega');
  assert.ok(guion.some((x) => x.canal === 'meta' && /Entregado/.test(x.texto)), 'le avisa a Meta del entregado');
  assert.ok(!tg.some((t) => /pídele abono/.test(t)), 'con el abono pagado no sugiere pedir abono otra vez');
  assert.ok(!tg.some((t) => /Error en /.test(t)), 'sin errores escondidos');
  // El final son las tarjetas con los totales reales (no un panel inventado)
  assert.match(panel, /Mis pedidos antes del bot nuevo/);
  const reales = JSON.parse(readFileSync('demo/datos-reales.json', 'utf8'));
  const tasa = Math.round(reales.antes.tasa * 100);
  assert.ok(panel.includes(`data-a="${tasa}"`) && panel.includes(`>${tasa} %<`), 'muestra la tasa real del archivo de datos reales');
  assert.match(panel, /class="sello">ESTIMADO</);
  assert.ok(!/100 %/.test(panel), 'sin el panel falso del 100 %');
  assert.ok(!/Carmen|0991234567|0987654321/.test(panel), 'sin datos de la clienta');
});

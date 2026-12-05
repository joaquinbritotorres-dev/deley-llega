// Un pedido de punta a punta con TODAS las funciones juntas: corre la demo (el worker real, sin red)
// y revisa que cada paso haya pasado de verdad. Si algo intenta salir a internet, la demo falla.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('pedido completo: confirma con jerga, abono con huella, video, día de entrega, novedad salvada, Meta y panel', () => {
  execFileSync(process.execPath, ['demo/simular.mjs'], { stdio: 'pipe' });
  const { guion, panel } = JSON.parse(readFileSync('demo/guion.json', 'utf8'));
  const wa = guion.filter((x) => x.canal === 'wa' && x.de === 'bot').map((x) => x.texto);
  const tg = guion.filter((x) => x.canal === 'tg').map((x) => x.texto);
  const hay = (lista, re, que) => assert.ok(lista.some((t) => re.test(t)), que);

  hay(wa, /Recibimos tu pedido: 2 unidades/, 'le pide confirmar con la plantilla');
  hay(tg, /Confirmó su pedido/, 'entiende "siii de ley lo kiero" como un sí');
  hay(wa, /2 a 7 días según la ciudad/, 'responde la pregunta sin prometer otro plazo');
  hay(tg, /Descuento por abonar: \$5\.00 \(entrega 45 % según su huella/, 'calcula el descuento con la huella de Dropi');
  hay(tg, /Cuadra el monto, la fecha y la cuenta/, 'la IA revisa el comprobante');
  hay(tg, /Hay cobertura en Guayaquil/, 'revisa la cobertura antes de crear la orden');
  assert.ok(guion.some((x) => x.canal === 'dropi' && /creada en Dropi/.test(x.texto)), 'crea la orden en Dropi');
  assert.ok(guion.some((x) => x.canal === 'wa' && x.tipo === 'video'), 'manda el video cuando sale');
  hay(wa, /tu paquete llega hoy/, 'avisa el día de entrega');
  hay(tg, /Guardián: tienes hasta las/, 'arranca la cuenta regresiva de la novedad');
  hay(tg, /Celular: <code>0987654321<\/code>/, 'deja la solución lista con el número que ella mandó');
  hay(tg, /Entregado/, 'se entrega');
  assert.ok(guion.some((x) => x.canal === 'meta' && /Entregado/.test(x.texto)), 'le avisa a Meta del entregado');
  assert.ok(!tg.some((t) => /pídele abono/.test(t)), 'con el abono pagado no sugiere pedir abono otra vez');
  assert.ok(!tg.some((t) => /Error en /.test(t)), 'sin errores escondidos');
  assert.match(panel, /Panel de impacto/);
  assert.match(panel, /Salvadas<\/span><b>1<\/b>/, 'la novedad cuenta como salvada');
  assert.ok(!/Carmen|0991234567|0987654321/.test(panel), 'el panel no muestra datos de la clienta');
});

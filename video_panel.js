// Panel en modo video (okaa.store/panel?video=1): una historia vertical para el celular, en 5 tarjetas
// que aparecen una por una con los números contando. Cada tarjeta dice si el número es REAL o ESTIMADO.
// Solo números: nada de nombres, teléfonos ni direcciones.

const ETIQUETAS = {
  abono: 'abonos verificados',
  cancelacion_a_tiempo: 'cancelaciones a tiempo',
  telefono_corregido: 'teléfonos corregidos',
  duplicado_evitado: 'pedidos repetidos frenados',
  direccion_completada: 'direcciones completadas',
  video_enviado: 'videos del producto enviados',
  si_estoy: '"sí, estoy" el día de entrega',
  no_estoy: 'entregas reprogramadas a tiempo',
  alerta_guardian: 'alertas de novedades',
  novedad_salvada: 'novedades salvadas',
  reenvio: 'devueltos reenviados',
  meta_entregado: 'entregas avisadas a Meta',
  nota_voz: 'notas de voz entendidas',
  foto_entendida: 'fotos entendidas',
  producto_mal: 'reclamos pasados a mí',
};

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fecha = (f) => (f && /^\d{4}-\d{2}-\d{2}$/.test(f) ? `${Number(f.slice(8))} ${MESES[Number(f.slice(5, 7)) - 1]}` : '');

// Del cálculo del panel (calcular) a lo que muestran las tarjetas
export function resumenVideo(m) {
  const r = m.retro || { entregados: m.embudo.entregados, devueltos: m.embudo.devueltos, salvables: 0, conNovedad: m.novedades.perdidas, tasaReal: m.embudo.tasaEntrega, tasaConBot: m.embudo.tasaEntrega };
  const flete = m.precios.flete_devolucion;
  const funciones = [];
  if (m.embudo.confirmados) funciones.push(['pedidos confirmados por WhatsApp', m.embudo.confirmados]);
  if (m.mensajesBot) funciones.push(['mensajes que mandó solo', m.mensajesBot]);
  for (const [k, n] of Object.entries(m.contadores || {})) if (n > 0 && ETIQUETAS[k]) funciones.push([ETIQUETAS[k], n]);
  return {
    desde: fecha(m.rango.inicioBot),
    hasta: fecha((r && r.hastaFecha) || m.rango.hoy),
    antes: { tasa: r.tasaReal, entregados: r.entregados, devueltos: r.devueltos },
    perdidas: { conNovedad: r.conNovedad, devueltos: r.devueltos, fletes: r.devueltos * flete },
    estimado: { tasa: r.tasaConBot, tasaReal: r.tasaReal, salvables: r.salvables, devueltos: r.devueltos },
    costo: { porPedido: m.costos.porPedido },
    funciones: funciones.slice(0, 6),
  };
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Número que cuenta hacia arriba: el valor final ya está escrito (se ve aunque no corra el script)
function num(valor, { pre = '', suf = '', dec = 0 } = {}) {
  if (valor == null || !isFinite(valor)) return '<span class="n">—</span>';
  const txt = pre + Number(valor).toFixed(dec).replace('.', ',') + suf;
  return `<span class="n" data-a="${Number(valor)}" data-pre="${esc(pre)}" data-suf="${esc(suf)}" data-dec="${dec}">${esc(txt)}</span>`;
}
const pct = (x) => (x == null ? null : Math.round(x * 100));
const tarjeta = (paso, tipo, titulo, cuerpo) => `<section class="tarjeta ${tipo === 'ESTIMADO' ? 'estimado' : 'real'}" data-paso="${paso}">
  <div class="arriba"><span class="sello">${tipo}</span><span class="paso">${paso} de 5</span></div>
  <h2>${titulo}</h2>
  ${cuerpo}
</section>`;

export function paginaVideo(s) {
  const centavos = s.costo.porPedido == null ? null : s.costo.porPedido * 100;
  const funciones = s.funciones.length
    ? `<div class="funciones">${s.funciones.map(([k, n]) => `<div class="f">${num(n)}<span class="et">${esc(k)}</span></div>`).join('')}</div>`
    : '<p class="detalle">Recién encendido: aquí se van sumando las cosas que hace solo.</p>';
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex"><title>De Ley Llega · números</title>
<style>
/* Una columna vertical para grabar con el celular: cada tarjeta es un capítulo de la historia */
:root { --crema: #F7F8F4; --papel: #FFFFFF; --verde: #1E6B45; --verde2: #164F33; --verdec: #E6F4EC; --tinta: #16241C; --gris: #5A6660; --borde: #DCE6DF; --oro: #F2A900; --oroc: #FDF3D6; --rojo: #D93B2B; color-scheme: light }
* { box-sizing: border-box }
body { margin: 0; background: var(--crema); color: var(--tinta); font: 16px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif }
main { max-width: 480px; margin: 0 auto; padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); padding-block: calc(20px + env(safe-area-inset-top, 0px)) calc(40px + env(safe-area-inset-bottom, 0px)); display: flex; flex-direction: column; gap: 16px }
.marca { display: flex; justify-content: space-between; align-items: baseline; gap: 8px }
.marca b { font-size: 22px; letter-spacing: -.02em; color: var(--verde2) }
.marca span { font-size: 13px; color: var(--gris); white-space: nowrap }
.tarjeta { background: var(--papel); border: 1px solid var(--borde); border-radius: 20px; padding: 22px 20px 24px; display: flex; flex-direction: column; gap: 6px; min-height: 64vh; justify-content: center; transition: opacity .5s ease, transform .5s ease }
.tarjeta.estimado { background: var(--oroc); border: 2px dashed var(--oro) }
.tarjeta.oculta { opacity: 0; transform: translateY(24px) }
.arriba { display: flex; justify-content: space-between; align-items: center }
.sello { font-size: 13px; font-weight: 800; letter-spacing: .12em; padding: 5px 12px; border-radius: 999px; background: var(--verde); color: #fff }
.estimado .sello { background: var(--oro); color: var(--tinta) }
.paso { font-size: 13px; color: var(--gris); font-variant-numeric: tabular-nums }
h2 { margin: 10px 0 6px; font-size: 21px; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.n { font-size: clamp(64px, 24vw, 104px); font-weight: 800; letter-spacing: -.04em; line-height: 1; color: var(--verde); font-variant-numeric: tabular-nums }
.estimado .n { color: var(--tinta) }
.flecha { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap }
.flecha .antes { font-size: clamp(36px, 12vw, 52px); font-weight: 800; color: var(--gris); text-decoration: line-through; text-decoration-thickness: 3px }
.flecha i { font-style: normal; font-size: 36px; color: var(--gris) }
.et { font-size: 17px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.segundo { display: flex; align-items: baseline; gap: 10px; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--borde) }
.segundo .n { font-size: clamp(40px, 13vw, 56px); color: var(--rojo) }
.detalle { margin: 8px 0 0; font-size: 14px; color: var(--gris) }
.funciones { display: grid; grid-template-columns: 1fr 1fr; gap: 16px 12px; margin-top: 6px }
.f { display: flex; flex-direction: column; min-width: 0 }
.f .n { font-size: clamp(40px, 13vw, 56px) }
.f .et { font-size: 14px; white-space: normal; color: var(--gris); font-weight: 500 }
.pie { font-size: 12px; color: var(--gris); text-align: center }
@media (prefers-reduced-motion: reduce) { .tarjeta { transition: none } }
</style></head><body><main>
<div class="marca"><b>okaa · De Ley Llega</b><span>${esc(s.desde)} – ${esc(s.hasta)}</span></div>

${tarjeta(1, 'REAL', 'Mis pedidos antes del bot nuevo', `${num(pct(s.antes.tasa), { suf: ' %' })}
  <span class="et">se entregaron</span>
  <p class="detalle">${s.antes.entregados} entregados y ${s.antes.devueltos} devueltos, contados en Dropi.</p>`)}

${tarjeta(2, 'REAL', 'Dónde se perdían', `${num(s.perdidas.conNovedad)}<span class="et">de ${s.perdidas.devueltos} devoluciones pasaron por una novedad</span>
  <div class="segundo">${num(s.perdidas.fletes, { pre: '$', dec: s.perdidas.fletes % 1 ? 2 : 0 })}<span class="et">perdidos en fletes</span></div>`)}

${tarjeta(3, 'ESTIMADO', 'Si el bot nuevo hubiera estado', `<div class="flecha"><span class="antes">${pct(s.estimado.tasaReal) ?? '—'} %</span><i>→</i>${num(pct(s.estimado.tasa), { suf: ' %' })}</div>
  <span class="et">de entrega, estimada</span>
  <p class="detalle">Se salvaban ${s.estimado.salvables} de ${s.estimado.devueltos} devoluciones. Revisé cada una con sus mensajes reales y solo conté las que tenían evidencia.</p>`)}

${tarjeta(4, 'REAL', 'Lo que cuesta', `${num(centavos, { suf: ' ¢', dec: centavos != null && centavos < 10 ? 1 : 0 })}
  <span class="et">por pedido</span>
  <p class="detalle">IA y avisos de WhatsApp, medidos llamada por llamada.</p>`)}

${tarjeta(5, 'REAL', 'Lo que hace solo', funciones)}

<p class="pie">Sin nombres ni teléfonos: solo números. REAL = contado en mis pedidos. ESTIMADO = revisión hacia atrás, pedido por pedido.</p>
</main>
<script>
(() => {
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tarjetas = [...document.querySelectorAll('.tarjeta')];
  const contar = (el) => {
    const a = Number(el.dataset.a), dec = Number(el.dataset.dec || 0), pre = el.dataset.pre || '', suf = el.dataset.suf || '';
    const t0 = performance.now(), dur = 1100;
    const paso = (t) => { const k = Math.min(1, (t - t0) / dur), v = a * (1 - Math.pow(1 - k, 3)); el.textContent = pre + v.toFixed(dec).replace('.', ',') + suf; if (k < 1) requestAnimationFrame(paso); };
    requestAnimationFrame(paso);
  };
  if (quieto) return;
  tarjetas.forEach((t) => t.classList.add('oculta'));
  tarjetas.forEach((t, i) => setTimeout(() => {
    t.classList.remove('oculta');
    t.scrollIntoView({ behavior: 'smooth', block: 'center' });
    t.querySelectorAll('.n[data-a]').forEach(contar);
  }, 500 + i * 2400));
})();
</script></body></html>`;
}

// Más IA: notas de voz (qwen3-asr-flash), fotos (Qwen 3.7 Plus con imágenes) y "me llegó otro producto".
// Aquí van las partes que no tocan la red; las llamadas viven en worker.js.

const sinTildes = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Le llegó otro producto, roto o que no funciona. Se pasa el chat a Joaquín sin que la IA responda en círculos.
// No cuenta si es una pregunta hipotética antes de comprar ("¿y si no funciona?").
const EQUIVOCADO = [
  /me (llego|trajeron|enviaron|mandaron|vino|dieron|entregaron) (otr[oa]|algo (que no|distinto)|cosas que no|lo que no|un[oa]? (que no|distint[oa]))/,
  /no (es|era) (lo|el|la) que (ped|compr|orden|quer)/,
  /no me (trajeron|llego|mandaron|enviaron) lo que (ped|compr|orden)/,
  /(llego|vino|esta|viene)( todo)? (danad|rot[oa]|quebrad|aplastad|incomplet|sin funcionar|mojad)/,
  /producto equivocado|se equivocaron (de|con|en)|equivocaron (el|de) (producto|pedido)/,
  /\bno (prende|enciende|calienta)\b/, // solo un aparato prende o calienta
];
// "no funciona / no carga / no sirve" solo si habla del producto (no del link, la página o la transferencia)
const GENERICO = /\bno (funciona|carga|sirve)\b/;
const DEL_PRODUCTO = /\b(cepillo|plancha|alisador|secador|producto|aparato|lo (cargu|prend|enchuf|use|prob)|me (llego|vino)|llego|vino)/;
export function productoEquivocado(texto) {
  const t = sinTildes(texto).replace(/[¡!.,;]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return false;
  if (/^(y )?(si|que pasa si|y que tal si) /.test(t)) return false; // hipotético: "y si no funciona?"
  if (/\?/.test(t) && /\b(si no|y si)\b/.test(t)) return false;
  if (EQUIVOCADO.some((re) => re.test(t))) return true;
  return GENERICO.test(t) && DEL_PRODUCTO.test(t);
}

// Audio de WhatsApp → Data URI para qwen3-asr-flash (acepta ogg/opus, hasta 10 MB y 5 minutos).
export function audioDataUri(bytes, mime) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  const tipo = String(mime || 'audio/ogg').split(';')[0].trim() || 'audio/ogg';
  return `data:${tipo};base64,${btoa(bin)}`;
}
export const ASR_MAX_BYTES = 7 * 1024 * 1024; // en base64 crece ~33 %; el límite del servicio es 10 MB

// Cuerpo del pedido a qwen3-asr-flash por la interfaz compatible con OpenAI (Model Studio, región Pekín)
export function cuerpoASR(modelo, dataUri) {
  return {
    model: modelo || 'qwen3-asr-flash',
    messages: [{ role: 'user', content: [{ type: 'input_audio', input_audio: { data: dataUri } }] }],
    asr_options: { language: 'es', enable_itn: false },
    stream: false,
  };
}

export function textoDeRespuesta(j) {
  const c = j && j.choices && j.choices[0] && j.choices[0].message ? j.choices[0].message.content : '';
  if (Array.isArray(c)) return c.map((x) => (x && (x.text || x.content)) || '').join(' ').trim();
  return String(c || '').trim();
}

// Segundos de audio que se cobran: los que devuelve la API, o un cálculo por el tamaño (opus de WhatsApp ≈ 2 KB/s)
export function segundosAudio(j, bytes) {
  const u = (j && j.usage) || {};
  const s = Number(u.seconds ?? u.audio_seconds ?? (u.input_tokens_details && u.input_tokens_details.audio_seconds));
  if (s > 0) return s;
  return Math.max(1, Math.round((bytes || 0) / 2000));
}

export const PROMPT_FOTO =
  'Esta foto la mandó por WhatsApp una clienta de una tienda en Ecuador que vende un cepillo alisador y rizador (y a veces aceite de batana o gotas). ' +
  'Responde SOLO un JSON con: tipo y texto. tipo es uno de: ' +
  '"direccion" (una dirección escrita: a mano, en un papel, en una captura de pantalla o un mapa con nombres de calles), ' +
  '"casa" (foto de una casa, edificio, fachada o calle, para que el mensajero la reconozca), ' +
  '"producto_mal" (el producto llegó roto, dañado, abierto con fallas, o es un producto distinto al que vende la tienda), ' +
  '"comprobante" (comprobante de transferencia o depósito), "producto" (foto del producto sin problemas o captura del anuncio), "otro". ' +
  'texto: si es direccion, la dirección copiada tal cual; si es casa, una referencia corta para el mensajero (color, pisos, portón, negocio al lado), sin nombres ni números de documentos; ' +
  'si es producto_mal, qué se ve mal en pocas palabras; en los demás casos, "". No inventes lo que no se lee.';

const TIPOS = new Set(['direccion', 'casa', 'producto_mal', 'comprobante', 'producto', 'otro']);
export function leerFoto(j) {
  if (!j || typeof j !== 'object') return null;
  const tipo = TIPOS.has(String(j.tipo || '').toLowerCase()) ? String(j.tipo).toLowerCase() : 'otro';
  const texto = String(j.texto || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if ((tipo === 'direccion' || tipo === 'casa') && texto.length < 4) return { tipo: 'otro', texto: '' };
  return { tipo, texto };
}

// Lo que se le pasa al flujo de texto, como si ella lo hubiera escrito
export function textoDeFoto(f) {
  if (!f) return null;
  if (f.tipo === 'direccion') return `Mi dirección: ${f.texto}`;
  if (f.tipo === 'casa') return `Referencia de mi casa: ${f.texto}`;
  return null;
}

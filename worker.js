import { asegurarTablas, guardarUsoIA, calcular, textoTelegram, servirPanel, sincronizarHistorial, sincronizarPedidos, registrarCierre, fechaEc, contar } from './metricas.js';
import { problema, revisarCron } from './salud.js';
import { productoEquivocado, audioDataUri, ASR_MAX_BYTES, cuerpoASR, textoDeRespuesta, segundosAudio, PROMPT_FOTO, leerFoto, textoDeFoto } from './masia.js';
import { calcularDescuento, revisarComprobante, PROMPT_COMPROBANTE, comandoAbono } from './abono.js';
import { abrirNovedad, alCambiarEstado, resolverNovedad, alertasPendientes, abiertas, preguntaPorTipo, textoParaDropi, textoAlerta, textoResumenNovedades, nombreDeOrden, tipoNovedad } from './novedades.js';
import { productosActivos, mezclarProductos, comandoProducto, productoDeDropi } from './productos.js';
import { direccionDebil, telefonoEc, telefonoParecido, noEsDireccion, armarDireccion, faltaDeDireccion, pedirLoQueFalta, buscarDuplicado, sinCobertura } from './validar.js';

const PLANTILLAS = {
  proveedor: {
    nombre: 'okaa_proveedor_despacho',
    cuerpo: (orden, guia, horas) =>
      `Hola, les escribimos de okaa (tienda en Dropi) 📦\n` +
      `La orden ${orden} con guía ${guia} lleva ${horas} horas en «Por recolectar» y todavía no la entregan a la transportadora.\n` +
      `La clienta está esperando su pedido. ¿Nos confirman hoy mismo cuándo la despachan?`,
    botones: [],
  },
  confirmar: {
    nombre: 'okaa_confirmar_pedido',
    cuerpo: (n, pedido, direccion, total) =>
      `Hola ${n}, somos okaa 💖\n` +
      `Recibimos tu pedido: ${pedido}.\n` +
      `Te lo enviamos a ${direccion} y pagas ${total} en efectivo cuando lo recibas.\n` +
      `¿Está todo correcto para enviarlo?`,
    botones: [['SI', 'Sí, todo correcto'], ['CAMBIAR', 'Quiero cambiar algo'], ['CANCELAR', 'Cancelar pedido']],
  },
  recordatorio: {
    nombre: 'okaa_recordatorio',
    cuerpo: (n, pedido, direccion) =>
      `Hola ${n}, de okaa otra vez 💖\n` +
      `Tu pedido de ${pedido} está listo para salir, solo nos falta tu confirmación.\n` +
      `Lo enviaríamos a ${direccion}.\n` +
      `¿Lo confirmamos? Toca una opción abajo.`,
    botones: [['SI', 'Sí, envíalo'], ['CAMBIAR', 'Quiero cambiar algo'], ['CANCELAR', 'Cancelar pedido']],
  },
  ultimo_aviso: {
    nombre: 'okaa_pendiente',
    cuerpo: (n, pedido) =>
      `Hola ${n}, tu pedido de ${pedido} sigue pendiente de confirmación.\n` +
      `Si no recibimos tu respuesta hoy, no podremos enviarlo. ¿Lo enviamos o lo cancelamos?`,
    botones: [['SI', 'Sí, envíenlo'], ['CANCELAR', 'Cancelar pedido']],
  },
  despachado: {
    nombre: 'okaa_despachado',
    cuerpo: (n, transportadora, guia) =>
      `Hola ${n}, tu paquete ya salió 📦\n` +
      `Lo lleva ${transportadora} y suele llegar en 1 a 3 días. Te avisamos por aquí cuando esté por llegar.\n` +
      `Guarda este número de seguimiento: ${guia}. Cualquier duda, escríbenos aquí.`,
    botones: [],
  },
  en_reparto: {
    nombre: 'okaa_en_reparto',
    cuerpo: (n, total) =>
      `Hola ${n}, tu paquete llega hoy 🚚\n` +
      `El mensajero te llamará desde un número desconocido, contéstale por favor.\n` +
      `Ten listos ${total} en efectivo. Si hoy no vas a estar, cuéntanos quién lo puede recibir.`,
    botones: [['REPARTO_SI', 'Sí, estaré'], ['REPARTO_NO', 'Hoy no puedo']],
  },
  novedad: {
    nombre: 'okaa_novedad',
    cuerpo: (n, motivo) =>
      `Hola ${n}, el mensajero no pudo entregar tu paquete 😕\n` +
      `Nos dijeron: ${motivo}.\n` +
      `¿Puede volver mañana? Si hay que corregir la dirección o el teléfono, escríbelo aquí.`,
    botones: [['NOVEDAD_SI', 'Sí, mañana'], ['NOVEDAD_CAMBIAR', 'Corregir datos']],
  },
  entregado: {
    nombre: 'okaa_entregado',
    cuerpo: (n, pedido) =>
      `Hola ${n}, ¡gracias por tu compra! 💖\n` +
      `Esperamos que disfrutes tu ${pedido}. Si tienes cualquier duda, escríbenos aquí.`,
    botones: [],
  },
  contacto: {
    nombre: 'okaa_contacto_pedido',
    cuerpo: (n, pedido) =>
      `Hola ${n}, de okaa 💖\n` +
      `Necesitamos revisar un detalle de tu pedido de ${pedido}.\n` +
      `En unos minutos te escribimos desde otro número. Cuando te llegue ese mensaje, respóndelo por favor.`,
    botones: [['CONTACTO_SI', 'Está bien']],
  },
  mensaje: {
    nombre: 'okaa_mensaje_pedido',
    cuerpo: (n, pedido) =>
      `Hola ${n}, de okaa 💖\n` +
      `Tenemos un mensaje para ti sobre tu pedido de ${pedido}.\n` +
      `Toca el botón de abajo para leerlo.`,
    botones: [['VER_MENSAJE', 'Ver mensaje']],
  },
};
const EJEMPLOS = {
  proveedor: ['8105311', 'LC56458983', '30'],
  confirmar: ['María', '1 unidad de Alisador y rizador okaa 2 en 1', 'Av. Amazonas y Naciones Unidas, Quito', '$24.99'],
  recordatorio: ['María', '1 unidad de Alisador y rizador okaa 2 en 1', 'Av. Amazonas y Naciones Unidas, Quito'],
  ultimo_aviso: ['María', '1 unidad de Alisador y rizador okaa 2 en 1'],
  despachado: ['María', 'Servientrega', '1800109280'],
  en_reparto: ['María', '$24.99'],
  novedad: ['María', 'no había nadie en la dirección'],
  entregado: ['María', 'Alisador y rizador okaa 2 en 1'],
  contacto: ['María', '1 unidad de Alisador y rizador okaa 2 en 1'],
  mensaje: ['María', '1 unidad de Alisador y rizador okaa 2 en 1'],
};

const RESPUESTAS = {
  resumen_chat: (n, detalle, dir, total) =>
    `¡Listo, ${n}! 💖 Este es tu pedido:\n` +
    `🛍️ ${detalle}\n` +
    `📍 ${dir}\n` +
    `💵 Pagas ${total} en efectivo cuando te llegue. Envío gratis.\n` +
    `🚚 Llega en 2 a 7 días según tu ciudad y el mensajero te llama antes.\n\n` +
    `¿Está todo bien?`,
  confirmado: (n, total) =>
    `¡Perfecto, ${n}! 💖 Ya mandamos a preparar tu pedido.\n` +
    `Suele llegar en 2 a 7 días según tu ciudad. El mensajero te llamará desde un número desconocido, así que contéstale aunque no lo conozcas.\n` +
    `Ten listos ${total} en efectivo para ese día. Te avisamos por aquí cuando salga.\n` +
    `Si cambias de opinión, avísame antes de que salga y no pasa nada 😊`,
  cambiar: (n) =>
    `Claro, ${n}. Cuéntanos aquí mismo qué cambiamos: la dirección, el teléfono o la cantidad. Nosotros lo corregimos.`,
  cambio_listo: (n, total) =>
    `Listo, ${n}, ya quedó corregido y tu pedido sale en camino 💖\n` +
    `Ten listos ${total} en efectivo el día que llegue.`,
  cancelado: (n) =>
    `Listo, ${n}, queda cancelado y no te llegará nada.\n` +
    `Si fue por algo que podamos arreglar, cuéntanos aquí 💖`,
  aclarar: (n) =>
    `Para estar seguros, ${n}: ¿tu pedido está bien así, quieres cambiar algo o prefieres cancelarlo?`,
  leido_pendiente: (n) =>
    `Gracias, ${n}, ya te leímos y te respondemos por aquí lo antes posible.\n` +
    `Si tu pedido está bien así, puedes confirmarlo aquí:`,
  leido: (n) =>
    `Gracias, ${n}, ya te leímos y te respondemos por aquí lo antes posible 💖`,
  comprobante_recibido: (n) =>
    `¡Gracias, ${n}! Recibimos tu comprobante 💖 Ya despachamos tu pedido con tu descuento. Te avisamos por aquí cuando salga.`,
  abono_ok: (n, abono, resto) =>
    `Listo, ${n}, tu abono de ${abono} quedó registrado 💖\n` +
    `El día que llegue tu paquete pagas solo ${resto} en efectivo.`,
  abono_malo: (n) =>
    `${n}, no pudimos ver bien el comprobante. ¿Nos lo mandas otra vez, por favor?`,
  abono_info: (n, abono, descuento, c, resto) =>
    `Vimos que quieres hacer el abono de ${abono} para tener ${descuento} de descuento.\n` +
    `Transfiere a:\n${c.BANCO} · ${c.TIPO_CUENTA}\nCuenta ${c.CUENTA}\n${c.TITULAR} · CI ${c.CEDULA}\n` +
    `Y mándanos aquí la foto del comprobante. Así, al recibir pagas solo ${resto}.`,
  reparto_si: (n) => `¡Perfecto, ${n}! Nos vemos hoy 💖`,
  reparto_no: (n) =>
    `No te preocupes, ${n}. Cuéntanos quién puede recibirlo hoy o qué día te viene mejor, y lo coordinamos.`,
  reparto_opciones: (n) =>
    `No te preocupes, ${n} 😊 ¿Qué hacemos?`,
  reparto_otra: (n) =>
    `Perfecto, ${n}. Escríbeme el nombre y el celular de quien lo va a recibir.`,
  reparto_dia: (n) =>
    `Perfecto, ${n}. ¿Qué día te viene mejor?`,
  reparto_listo: (n, que) =>
    `¡Listo, ${n}! Anotamos para la transportadora: ${que}. Te aviso por aquí cualquier cosa 💖`,
  novedad_si: (n, total) =>
    `Gracias, ${n}. Pedimos que vuelvan a intentar la entrega y te aviso por aquí cuando quede registrado.\n` +
    `Ten listos ${total} en efectivo y pendiente del teléfono 💖`,
  novedad_cambiar: (n) =>
    `Claro, ${n}. Escríbeme aquí la dirección completa (calle principal, calle secundaria y una referencia) o el teléfono correcto, y se lo pasamos a la transportadora 💖`,
  cancelar_confirmar: (n) =>
    `${n}, ¿qué hacemos con tu pedido? Toca una opción:`,
  cancelar_retener: (n) =>
    `${n}, ¿segura que quieres cancelar? 😕\n` +
    `Si es por la dirección, la fecha o la cantidad, lo arreglamos aquí mismo. Si igual prefieres cancelarlo, toca abajo.`,
  pedido_landing: (n, detalle, total) =>
    `Hola ${n}, recibimos tu pedido de ${detalle} 💖\n` +
    `Pagas ${total} en efectivo cuando lo recibas. ¿Lo confirmamos así?`,
  mantener: (n) =>
    `¡Perfecto, ${n}! Seguimos con tu pedido tal como está 💖`,
  ok: (n) => `¡Perfecto, ${n}! 💖`,
  gracias: (n) => `Gracias, ${n} 💖`,
  precio_oferta: (n, antes, nuevo) =>
    `Te entiendo, ${n} 💖 Para que te animes, te lo dejamos en ${nuevo} en vez de ${antes}, y lo pagas en efectivo cuando lo recibas.\n¿Lo dejamos así?`,
  precio_aceptado: (n, total) =>
    `¡Listo, ${n}! 💖 Te queda en ${total} y lo pagas en efectivo cuando lo recibas. Te avisamos por aquí cuando salga.`,
  revisar_cambio: (n, dir, detalle, total) =>
    `${n}, entonces te lo enviamos así:\n` +
    `📍 ${dir}\n` +
    `📦 ${detalle}\n` +
    `💵 Pagas ${total} en efectivo al recibir\n` +
    `¿Está bien así?`,
  corregir_otra_vez: (n) =>
    `Claro, ${n}. Escríbenos aquí cómo debe quedar: la dirección completa con una referencia, o el dato que cambiamos 💖`,
  cambio_hecho: (n, resumen) =>
    resumen ? `Listo, ${n}, ya quedó cambiado: ${resumen} 💖` : `Listo, ${n}, ya quedó hecho el cambio que pediste 💖`,
  cambio_registrado: (n, resumen) =>
    resumen ? `Listo, ${n}, ya le pasamos tu cambio a la transportadora: ${resumen} 💖` : `Listo, ${n}, ya se lo pasamos a la transportadora 💖`,
  cancelar_en_camino: (n) =>
    `Entendido, ${n}. Tu paquete ya va en camino, así que te escribimos por aquí para ver cómo te ayudamos 💖`,
  sin_cambio: (n) =>
    `Listo, ${n}, lo dejamos como estaba 💖`,
  provincia: (n, ciudad) =>
    `Una pregunta, ${n}: hay más de un ${ciudad} en Ecuador. ¿El tuyo es de qué provincia?`,
  total_nuevo: (n, total) =>
    `Listo, ${n}, tu pedido quedó en ${total}. Lo pagas en efectivo cuando lo recibas 💖`,
  cambio_anotado: (n) =>
    `Listo, ${n}, ya lo anotamos. Te confirmo por aquí cuando quede hecho 💖`,
  cambio_en_camino: (n) =>
    `Recibido, ${n}. Tu paquete ya va con la transportadora, así que el cambio se lo pasamos a ella y te aviso por aquí cuando quede registrado 💖`,
  fecha_en_camino: (n) =>
    `Anotado, ${n}. Se lo pasamos a la transportadora. No te puedo asegurar el día exacto, pero te aviso por aquí cuando quede registrado 💖`,
  otra_persona: (total) =>
    `Si no vas a estar, normalmente lo puede recibir otra persona en la misma dirección, con ${total} listos en efectivo.`,
  ciudad_en_camino: (n, transportadora, ciudad) =>
    `${n}, tu paquete ya va con ${transportadora}${ciudad ? ' a ' + ciudad : ''}. Cambiarlo a otra ciudad no siempre se puede: lo revisamos con la transportadora y te escribo por aquí 💖`,
  productos_en_camino: (n) =>
    `${n}, tu paquete ya salió, así que ya no podemos cambiar lo que va adentro. Te escribimos por aquí para ver cómo te ayudamos 💖`,
  productos_tambien: () =>
    `Lo de cambiar los productos ya no se puede porque el paquete ya salió; te escribimos por aquí para verlo.`,
  no_tiene_extra: (n, extra, detalle) =>
    `${n}, tu pedido no tiene ${extra}: es ${detalle}. ¿Quieres cambiar algo más?`,
  ojo_no_tiene: (extra) =>
    `Ojo: tu pedido no tiene ${extra}, así que eso no hace falta quitarlo.`,
  novedad_con_dato: (n, motivo) =>
    `Hola ${n}, el mensajero no pudo entregar tu paquete (nos dijeron: ${motivo}).\n` +
    `Ya tenemos lo que nos pasaste y se lo damos a la transportadora para el próximo intento. Te aviso por aquí cuando quede registrado 💖`,
  reprogramar_anotado: (n) =>
    `Gracias, ${n}, lo anotamos. Coordinamos la entrega y te avisamos por aquí 💖`,
  no_entiendo: (n) =>
    `Disculpa, ${n}, por aquí no puedo entender ese mensaje. ¿Me lo escribes en palabras, por favor? 💖`,
  ubicacion: (n) =>
    `¡Gracias, ${n}! 📍 Recibimos tu ubicación. Para que el mensajero llegue sin problema, escríbeme también la calle principal, la secundaria y una referencia 💖`,
  confirmado_abono: (n, abono, descuento, c, resto, total) =>
    `¡Perfecto, ${n}! 💖 Ya tenemos tu pedido.\n` +
    `Para tu descuento de ${descuento}, transfiere ${abono} a:\n${c.BANCO} · ${c.TIPO_CUENTA}\nCuenta ${c.CUENTA}\n${c.TITULAR} · CI ${c.CEDULA}\n` +
    `y mándanos aquí la foto del comprobante. Así, al recibir pagas solo ${resto}.\n` +
    `Si al final prefieres no abonar, no pasa nada: pagas ${total} en efectivo al recibir.`,
  sin_abono: (n, total) =>
    `¡Listo, ${n}! 💖 Entonces pagas ${total} en efectivo al recibir. Ya mandamos a preparar tu pedido; suele llegar en 2 a 7 días según tu ciudad y el mensajero te llama antes.`,
  abono_vencido: (n, total) =>
    `${n}, no nos llegó el comprobante del abono, así que ya despachamos tu pedido y pagas ${total} en efectivo al recibir 💖 Suele llegar en 2 a 7 días según tu ciudad.`,
  comprobante_pendiente: (n, total) =>
    `¡Gracias, ${n}! Recibimos tu comprobante 💖 Con tu abono, al recibir pagas solo ${total}. ¿Confirmamos tu pedido?`,
  abono_obligatorio: (n, abono, c, resto) =>
    `${n}, revisamos tu historial de compras y nos dimos cuenta de que la mayoría de las veces no recibiste el producto 😕\n` +
    `Por eso, para este pedido te vamos a pedir un adelanto de ${abono} por transferencia; de lo contrario, no podemos despachar tu pedido.\n\n` +
    `Transfiere a:\n${c.BANCO} · ${c.TIPO_CUENTA}\nCuenta ${c.CUENTA}\n${c.TITULAR} · CI ${c.CEDULA}\n\n` +
    `Y mándanos aquí la foto del comprobante. El adelanto se descuenta: al recibir pagas solo ${resto} 💖`,
  abono_obligatorio_no: (n, abono) =>
    `Te entiendo, ${n} 💖 Te cuento con sinceridad: por el historial de entregas de tu número, para este pedido necesitamos el abono de ${abono} antes de enviarlo. No es nada personal, el envío lo pagamos nosotros y así nos cuidamos todos. Si puedes hacer la transferencia más tarde, mándanos aquí la foto del comprobante y lo enviamos enseguida.`,
  abono_oferta: (n, abono, desc, c, resto) =>
    `${n}, para enviarte tu pedido te proponemos algo: abonas ${abono} por transferencia y te descontamos ${desc} 💖 Al recibir pagas solo ${resto}.\n\n` +
    `Transfiere a:\n${c.BANCO} · ${c.TIPO_CUENTA}\nCuenta ${c.CUENTA}\n${c.TITULAR} · CI ${c.CEDULA}\n\nY mándanos aquí la foto del comprobante.`,
  abono_si: (n) =>
    `¡Genial, ${n}! Te espero con la foto del comprobante aquí mismo 💖`,
  comprobante_en_revision: (n) =>
    `¡Gracias, ${n}! Recibimos tu comprobante 💖 Lo revisamos y, apenas se confirme, despachamos tu pedido. Te avisamos por aquí.`,
  pedir_calle: (n, dir, ciudad) =>
    `¡Gracias por confirmar, ${n}! 💖 Antes de enviarlo: en la dirección tenemos «${dir}${ciudad ? ', ' + ciudad : ''}» y para que el mensajero llegue sin problema nos falta la calle.\n` +
    `¿Me escribes la calle principal y la que cruza (o el número de casa) y una referencia? Por ejemplo: Av. Amazonas y Colón, frente a la farmacia.`,
  repedir_calle: () =>
    `Y para enviártelo, ¿me pasas la calle principal, la que cruza y una referencia?`,
  duplicado: (n, otro) =>
    `${n}, veo que ya tienes otro pedido con nosotros (${otro}) 📦 ¿Quieres recibir los dos o este fue un error?`,
  duplicado_dos: (n) =>
    `¡Perfecto, ${n}! Te enviamos los dos 💖`,
  duplicado_error: (n) =>
    `Listo, ${n}, dejamos solo el primero y este no te llega. Gracias por avisar 💖`,
  sin_cobertura: (n, ciudad) =>
    `${n}, en ${ciudad} la transportadora no hace entregas a domicilio 😕 ¿Puedes retirarlo en su oficina? Pagas al retirar, igual que en casa.`,
  oficina_si: (n) =>
    `¡Listo, ${n}! Lo enviamos a la oficina y te avisamos por aquí cuando llegue para que lo retires 💖`,
  oficina_no: (n) =>
    `Entiendo, ${n}. Déjame revisar si hay otra forma de hacértelo llegar y te escribo por aquí.`,
  nov_retira: (n) =>
    `¡Listo, ${n}! Avisamos que lo retiras en la oficina. Llévate tu cédula y el dinero en efectivo 💖`,
  nov_domicilio: (n, dir) =>
    `¡Listo, ${n}! Pedimos que te lo lleven a ${dir}. Si la dirección cambió, escríbemela aquí.`,
  reenvio_oferta: (n, detalle) =>
    `Hola ${n}, tu pedido (${detalle}) no se pudo entregar y regresó a bodega 😕 ¿Quieres que te lo volvamos a enviar? Responde *sí* y lo mandamos de nuevo; pagas al recibir.`,
  producto_mal: (n, quien) =>
    `Uy, qué pena, ${n} 😕 Ya le paso tu caso a ${quien} para que lo resuelva contigo personalmente. Si puedes, mándame una foto de lo que te llegó.`,
  calle_ok: (n) =>
    `¡Listo, ${n}! 💖 Ya lo anotamos. Despachamos tu pedido y el mensajero te llama antes de llegar.`,
  comprobante_revisar: (n) =>
    `¡Gracias, ${n}! Recibimos tu foto 💖 La revisamos y te confirmamos por aquí.`,
  foto: (n) =>
    `¡Gracias por la foto, ${n}! 💖 Si me quieres preguntar algo, escríbemelo en palabras y te respondo enseguida.`,
  no_audio: (n) =>
    `Disculpa, ${n}, por aquí no puedo escuchar audios. ¿Me lo escribes en palabras, por favor? 💖`,
};

const BOTONES_ACLARAR = [['SI', 'Sí, todo correcto'], ['CAMBIAR', 'Quiero cambiar algo'], ['CANCELAR', 'Cancelar pedido']];
const BOTONES_PENDIENTE = [['SI', 'Sí, todo correcto'], ['CAMBIAR', 'Quiero cambiar algo']];
const BOTONES_PRECIO = [['DESC_SI', 'Sí, lo quiero'], ['CANCELAR_SI', 'No, cancelar']];
const BOTONES_CANCELAR = [['MANTENER', 'Seguir con mi pedido'], ['CANCELAR_SI', 'Sí, cancelar']];
const BOTONES_REVISAR = [['CAMBIO_SI', 'Sí, así está bien'], ['CAMBIO_NO', 'No, corregir']];
const BOTONES_REVISAR_IGUAL = [['CAMBIO_SI', 'Sí, así está bien'], ['CAMBIAR', 'Quiero cambiar algo']];

const SI_CORE = new Set(['si', 'ok', 'okey', 'oka', 'okay', 'dale', 'claro', 'listo', 'correcto', 'correcta', 'confirmo', 'confirmado', 'confirmada', 'perfecto', 'va', 'vale', 'bueno', 'afirmativo', 'exacto', 'enviar', 'envialo', 'envielo', 'enviemelo', 'mandalo', 'mandelo', 'mandemelo', 'envien', 'envienlo', 'manden', 'mandenlo', 'yes', 'sip', 'ya', 'obvio', 'traigalo', 'traigamelo', 'traiganlo', 'traiganmelo', 'dele', 'confirmamos', 'confirmar', 'acepto', 'aceptado', '\u{1F44D}']);
const SI_RELLENO = new Set(['gracias', 'muchas', 'mi', 'amor', 'hija', 'mija', 'mijo', 'mijita', 'senorita', 'senora', 'sra', 'srta', 'porfavor', 'por', 'favor', 'eso', 'es', 'bien', 'asi', 'de', 'todo', 'esta', 'que', 'lo', 'quiero', 'el', 'la', 'pedido', 'envien', 'envienlo', 'mandenlo', 'nomas', 'muy', 'y', 'con', 'me', 'envie', 'mande', 'estoy', 'acuerdo', 'pues', 'pes', 'pe', 'nomas', 'senito', 'senita', 'veci', 'vecina', 'vecino', 'caserita', 'casera', 'casero', 'mamita', 'reina', 'corazon', 'linda', 'amiga', 'amigo', 'joven', 'dios', 'le', 'pague', 'bendiga', 'bendiciones', 'bendicion', 'senor', 'sr', 'don', 'dona', 'donita']);
const SI_FRASES = /\b(todo bien|todo esta bien|esta bien|asi es|de acuerdo|esta correcto|todo correcto|es correcto|me parece bien|asi esta bien|esta perfecto|todo perfecto|muy bien|de una|de ley|ya pues|como no|claro que si|por supuesto|si claro|si porfavor|si por favor|ya ya)\b/g;
const NO_CLARO = /^(nop|nel|cancel\w*|anul\w*|ya no|no quiero|no lo quiero|no gracias|no deseo|no me interesa|no lo necesito|no por ahora|ni gaver|ni a gaver|ni cagando|para nada|nones)\b/;
const NO_DUDA = /^no (estoy segur|entiendo|se\b|sea\b|hay problema|hay lio|hay drama|te preocupes|importa|pasa nada|comprendo|me |he |veo|conozco|recuerdo|pedi|hice|es |era |la |el |esta |puedo ver|tengo)/;
const NO_INICIO = /^no\b/;
const NO_CONTIENE = /\b(no (estoy|estare|puedo|podre|voy a estar|voy a poder|me encuentro|hay nadie)|nadie en casa|estoy de viaje|estoy fuera)\b/;

const DEF = {
  WA_API: 'https://graph.facebook.com/v22.0',
  YCLOUD_API: 'https://api.ycloud.com/v2',
  YCLOUD_NUMERO: '',
  TG_API: 'https://api.telegram.org',
  TIENDA: 'okaa',
  PRODUCTO: 'Alisador y rizador okaa 2 en 1',
  HORA_INICIO: '8',
  HORA_FIN: '21',
  RECORDATORIO1_H: '3',
  RECORDATORIO2_H: '24',
  SIN_RESPUESTA_H: '48',
  CONFIRMAR_ESPERA_MIN: '3',
  ABONO_ACTIVO: 'si',
  ABONO_MONTO: '5',
  ABONO_DESCUENTO: '3',
  // Datos de la cuenta para abonos: se cargan como secrets (wrangler secret put BANCO, etc.)
  BANCO: '',
  TIPO_CUENTA: '',
  CUENTA: '',
  TITULAR: '',
  CEDULA: '',
  AVISO_ENTREGADO: 'si',
  AVISOS_DM: 'si',
  MI_WHATSAPP: '',
  MI_NOMBRE: 'Joaquín',
  LLM_URL: 'https://ws-d7l3p7m9mm1n6tdx.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions',
  LLM_MODELO: 'qwen3.7-plus',
  LLM_VISION: '', // modelo para leer fotos (comprobantes); vacío = el mismo LLM_MODELO
  LLM_ASR: 'qwen3-asr-flash', // notas de voz a texto (Model Studio, $0,000032 por segundo en Pekín)
  LLM_MAX_DIA: '30',
  LLM_RESPALDO: '',
  PRODUCTO_CLAVE: 'cepillo',
  PRODUCTO_PALABRAS: 'alisador|rizador|cepillo|plancha',
  PRODUCTO_UNIDAD: 'unidad',
  PRODUCTO_NUEVO: 'cepillo',
  PRODUCTO_NUEVO_DESDE: '2026-11-22T15:00:00Z',
  PRECIOS: '{"1":27.99,"2":39.99,"3":49.99}',
  EXTRAS: '{"batana":{"id":137586,"nombre":"aceite de batana","precio":9.99}}',
  DESCUENTOS_WEB: '5',
  DESCUENTO_PRECIO: '2',
  DROPI_AUTO: 'no',
  DROPI_PRODUCTO_ID: '135524',
  DROPI_VARIACION_ID: '',
  DROPI_TRANSPORTADORA: '',
  DROPI_TRANSPORTADORA_POR_PROVINCIA: '',
  DROPI_RIESGO_MAX: '90',
  DROPI_ABONO_DESDE: '50',
  RECOLECCION_MAX_H: '24',
  DROPI_MCP: 'https://mcp.dropi.co/mcp',
  DROPI_API: 'https://api.dropi.ec/integrations/',
  DROPI_PAIS: 'EC',
  DROPI_ESTADO_INICIAL: 'PENDIENTE',
  DROPI_EMAIL: 'cliente{tel}@okaa.store',
  DROPI_ELEGIR_TRANSPORTADORA: 'no',
  DROPI_EFECTIVIDAD: '{"LAARCOURIER":86,"SERVIENTREGA":84,"GINTRACOM":73}',
  DROPI_TRANSPORTADORAS_IDS: '{"LAARCOURIER":1,"SERVIENTREGA":2,"VELOCES":3,"GINTRACOM":4}',
  DROPI_AUTH: 'https://mcp.dropi.co',
  FICHA: 'Tienda okaa, Ecuador. Vende un alisador y rizador de pelo portátil 2 en 1: cepillo térmico inalámbrico y recargable, con tapa protectora para llevarlo en el bolso. Sirve para alisar, hacer ondas o rizos y retocar el peinado fuera de casa, sin cables ni enchufe. Cómo se usa: quitas la tapa, lo enciendes, enrollas o peinas el mechón unos segundos y lo sueltas; se usa con el cabello seco. Viene el cepillo con su tapa protectora. Si preguntan algo técnico que no está aquí (temperatura exacta, duración de la batería, voltaje), di que lo consultas y le avisas, no lo inventes. Precios con envío gratis: 1 unidad $27,99; 2 unidades $39,99 (incluye protección de envío); 3 unidades $49,99 (incluye envío más rápido, protección de envío y una guía digital de peinados que se le envía por WhatsApp). Protección de envío: si el pedido se pierde o llega dañado, se le envía otro. Producto adicional opcional: aceite de batana por $9,99; unas gotas antes de peinarse dejan el cabello más suave, con brillo y con menos frizz, y nutre las puntas resecas; va en el mismo envío. No prometas que hace crecer el cabello ni que cura nada. Envío gratis a todo el país. Se paga en efectivo al recibir; no hace falta pagar nada antes (el abono por adelantado es opcional y da descuento). Entrega en 2 a 7 días según la ciudad (dilo siempre así, aunque pregunte por una ciudad en particular: nunca des otros plazos ni hables de días hábiles); el mensajero llama antes de llegar. Si llega con fallas, se lo cambiamos.',
};
const SECRETOS = ['WA_TOKEN', 'WA_PHONE_ID', 'WA_VERIFY_TOKEN', 'WA_APP_SECRET', 'TG_TOKEN', 'TG_ADMIN_ID', 'TG_SECRET', 'SHEET_URL', 'CLAVE', 'LLM_KEY', 'DROPI_TOKEN', 'YCLOUD_KEY'];

// Otros productos que vende la tienda. El de DEF (PRODUCTO, FICHA, PRECIOS...) es el de la clave PRODUCTO_CLAVE.
// PRODUCTO_NUEVO es el que se le ofrece a quien escribe sin pedido (por ejemplo, desde un anuncio).
const PRODUCTOS_MAS = {
  gotas: {
    PRODUCTO: 'Gotas de drenaje linfático Maya Verra',
    PALABRAS: 'gota|drenaje|linfatic|mayaberra|maya ?verra|aurelys',
    UNIDAD: 'frasco',
    PRECIOS: '{"1":24.99,"2":27.99,"4":35.99}',
    PRECIOS_EXTRA: '{"6":63.98,"8":71.98}',
    EXTRAS: '{"crema":{"id":108419,"nombre":"Vari Cream crema para piernas","precio":9.99}}',
    DROPI_PRODUCTO_ID: '188963',
    DROPI_VARIACION_ID: '81100',
    INTRO: 'Son las gotas de drenaje linfático Maya Verra, un suplemento de extractos herbales líquidos que te ayuda a sentirte más liviana. Se toma un cuarto de cucharadita en un vaso de agua, dos veces al día.',
    PISTA: 'Las unidades son frascos. Se venden packs de 2 ($27.99) o de 4 ($35.99), y también 6 ($63.98) u 8 ($71.98): cantidad es el número total de frascos que ella eligió (el de $27.99 es 2; el de $35.99 es 4; el pequeño o el de dos es 2; el grande o el de cuatro es 4; un pack de 4 y uno de 2 son 6; dos de 4 son 8). Si pide otra cantidad, pon la que pidió. Si solo dice un pack sin decir cuál, pon 0.',
    FICHA: 'Gotas de drenaje linfático Maya Verra. Es un suplemento alimenticio líquido a base de extractos de plantas, en frasco gotero de 60 ml. No es un medicamento: no diagnostica, trata, cura ni previene enfermedades, y los resultados cambian de una persona a otra. Sirve para acompañar una rutina saludable y sentirse más liviana: mañanas pesadas, piernas cansadas al final del día o esos días del mes en que el cuerpo se siente más pesado. Funciona mejor junto con tomar agua, caminar a diario y comer con menos sal. Cómo se toma: un cuarto de cucharadita en un vaso de agua, dos veces al día (en la mañana y en la noche); se puede mezclar con jugo o infusión. Un frasco rinde alrededor de un mes. No es para bajar de peso ni para la celulitis, y no promete desinflamar ni eliminar líquidos en un tiempo exacto: si te lo preguntan, dilo con naturalidad (por ejemplo: no es para bajar de peso, te ayuda a sentirte más liviana) y no des cifras ni plazos de resultados. No lo deben tomar sin consultar antes a su médico: embarazadas o mujeres que dan de lactar, menores de 18 años, personas con enfermedad del riñón, del hígado o del corazón, ni quienes toman diuréticos, anticoagulantes o litio. Si la hinchazón es en una sola pierna, con dolor, calor o enrojecimiento, con falta de aire, o apareció de repente, dile con cariño que vaya al médico lo antes posible. Si pregunta los ingredientes exactos, el sabor, el fabricante o cualquier otro detalle que no está aquí, no lo inventes ni lo supongas: dile que una persona del equipo le confirma por aquí. Hay garantía de 30 días: si no le gusta, una persona del equipo le explica cómo hacer la devolución por aquí; no des tú los detalles. Tiene registro sanitario; si pide el número, una persona del equipo se lo pasa. Atiendes por la tienda okaa, que vende las gotas: no eres médico, no hablas a nombre de ningún doctor y no das indicaciones médicas; si pide hablar con el doctor o hace una consulta médica, una persona del equipo le responde. Los precios de ahora son precio de oferta: si pregunta hasta cuándo, di que es el precio de oferta de ahora y que no tenemos una fecha exacta (no inventes una fecha ni digas que se acaba hoy). Precios de oferta con envío gratis a todo Ecuador: 2 frascos $27.99 (sale a $14 cada uno) o 4 frascos $35.99 (sale a $9 cada uno, para compartir con la mamá, la hermana o una amiga). También se vende 1 frasco por $24.99, pero por solo $3 más se lleva 2 (recomiéndale el de 2 o el de 4). También se puede pedir 6 frascos por $63.98 (un pack de 4 y uno de 2) u 8 frascos por $71.98 (dos packs de 4), con envío gratis. Se paga en efectivo al recibir; no se paga nada antes. Entrega en 2 a 7 días según la ciudad (dilo siempre así, aunque pregunte por una ciudad en particular: nunca des otros plazos ni hables de días hábiles); el mensajero llama antes de llegar. Al inicio del chat se le manda una imagen con toda la información (para qué sirve, ingredientes, cómo se toma y precios) y 3 reseñas con foto; si en la conversación no ves que la tienda ya le dio los precios, dáselos tú sin rodeos. Hay una página con toda la información y reseñas: https://okaa.store/gotas; mándasela solo si pide más información. Ingredientes (según la etiqueta): extractos de galio (amor del hortelano), flor de trébol rojo, raíz de stillingia y corteza de fresno espinoso; además glicerina vegetal y agua. Sabe a miel. Dosis de la etiqueta: 1 ml (15 a 20 gotas, un cuarto de cucharadita) en agua dos veces al día; el frasco trae 59 tomas. Producto adicional opcional que va en el mismo envío: Vari Cream, crema refrescante para piernas cansadas, por $9.99 (no prometas que cura várices). Si un frasco llega dañado, se lo reponemos sin costo. Vendemos por internet y lo llevamos a domicilio: no hay tienda física. Si es de Galápagos, dile que lo revisamos y le avisamos por aquí.',
  },
};
const PRUEBA_IA = { hasta: '2026-12-07T00:00:00Z', maxDia: 900 }; // la clave va en el secret PRUEBA_IA_CLAVE

const EMOJI = {
  PENDIENTE: '🟡', CONFIRMADO: '🟢', CAMBIO: '✏️', CANCELADO: '🔴', SIN_RESPUESTA: '⏳', SIN_WHATSAPP: '📵',
  DESPACHADO: '📦', EN_REPARTO: '🚚', NOVEDAD: '⚠️', ENTREGADO: '✅', DEVUELTO: '↩️', CHAT: '💬',
};
const FINALES = new Set(['CANCELADO', 'ENTREGADO', 'DEVUELTO']);
const H = 3600 * 1000;
const EC_OFFSET = -5 * H;

// Eventos del píxel de la web (API de conversiones). La página manda el mismo ID que usó fbq, así Meta junta los dos y no cuenta doble.
async function sha(v) {
  const t = String(v == null ? '' : v).trim().toLowerCase();
  if (!t) return undefined;
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function gotasEvento(req, env, ctx) {
  const ok = new Response('ok', { headers: { 'access-control-allow-origin': '*' } });
  try {
    const d = JSON.parse((await req.text()).slice(0, 4000));
    const ev = String(d.ev || '');
    if (!['PageView', 'ViewContent', 'InitiateCheckout', 'Purchase'].includes(ev)) return ok;
    const prod = d.prod === 'cepillo' ? 'cepillo' : 'gotas';
    const pixel = String(env.PIXEL_WEB_ID || '1111165481750570');
    const token = String(env.META_PIXEL_TOKEN || env.META_CAPI_TOKEN || '').trim();
    if (!token) return ok;
    const tel = String(d.tel || '').replace(/\D/g, '').slice(-9);
    const solo = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/gi, '');
    const ud = {
      client_ip_address: req.headers.get('cf-connecting-ip') || undefined,
      client_user_agent: req.headers.get('user-agent') || undefined,
      fbp: d.fbp || undefined, fbc: d.fbc || undefined,
      country: [await sha('ec')],
    };
    if (tel) { ud.ph = [await sha('593' + tel)]; ud.external_id = [await sha('593' + tel)]; }
    if (d.fn) ud.fn = [await sha(solo(d.fn))];
    if (d.ln) ud.ln = [await sha(solo(d.ln))];
    if (d.ct) ud.ct = [await sha(solo(d.ct))];
    if (d.st) ud.st = [await sha(solo(d.st))];
    const evento = { event_name: ev, event_time: Math.floor(Date.now() / 1000), event_id: String(d.id || '').slice(0, 80) || undefined, action_source: 'website', event_source_url: String(d.url || 'https://okaa.store/gotas').slice(0, 500), user_data: ud };
    if (ev !== 'PageView') evento.custom_data = { currency: 'USD', value: Number(d.value) || 0, content_type: 'product', content_ids: [prod] };
    if (ev === 'Purchase') Object.assign(evento.custom_data, { content_type: 'product', content_ids: [prod].concat(Array.isArray(d.extras) ? d.extras.map(String).slice(0, 3) : []), num_items: Number(d.num) || 1 });
    const cuerpo = { data: [evento], access_token: token };
    if (d.test) cuerpo.test_event_code = String(d.test).slice(0, 40);
    if (ev === 'Purchase' && tel && (d.fbp || d.fbc)) {
      try { await env.DB.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind('fbweb:' + tel, JSON.stringify({ fbp: d.fbp || '', fbc: d.fbc || '', prod, t: Date.now() })).run(); } catch (_) {}
    }
    const mandar = async () => {
      const r = await fetch(`https://graph.facebook.com/v22.0/${pixel}/events`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) });
      const t = await r.text();
      try { await env.DB.prepare('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)').bind('pixelweb:' + (r.ok ? 'ok' : 'error'), new Date().toISOString() + ' ' + ev + ' ' + t.slice(0, 300)).run(); } catch (_) {}
    };
    if (ctx && ctx.waitUntil) ctx.waitUntil(mandar()); else await mandar();
  } catch (_) {}
  return ok;
}

async function paginaServir(req, env, ctx, ruta) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request('https://okaa.store/__pagina' + ruta);
  let r = cache ? await cache.match(key).catch(() => null) : null;
  if (r) return r;
  const f = await env.DB.prepare('SELECT html FROM paginas WHERE ruta=?').bind(ruta).first().catch(() => null);
  if (!f || !f.html) return new Response('no', { status: 404 });
  r = new Response(f.html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } });
  if (cache && ctx && ctx.waitUntil) ctx.waitUntil(cache.put(key, r.clone()).catch(() => {}));
  return r;
}

// La landing de las gotas y sus fotos están en la tabla paginas (las fotos en base64, ruta /gotas/<nombre>.jpg).
async function gotasServir(req, env, ctx, p) {
  if (p === '/gotas') return paginaServir(req, env, ctx, '/gotas');
  const ruta = '/gotas/' + p.slice(7).replace(/\.jpg$/, '').replace(/[^a-z0-9_-]/gi, '') + '.jpg';
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request('https://okaa.store/__pagina' + ruta);
  let r = cache ? await cache.match(key).catch(() => null) : null;
  if (r) return r;
  const f = await env.DB.prepare('SELECT html FROM paginas WHERE ruta=?').bind(ruta).first().catch(() => null);
  if (!f || !f.html) return new Response('no', { status: 404 });
  const bin = Uint8Array.from(atob(f.html), (ch) => ch.charCodeAt(0));
  r = new Response(bin, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=86400' } });
  if (cache && ctx && ctx.waitUntil) ctx.waitUntil(cache.put(key, r.clone()).catch(() => {}));
  return r;
}

// Cuando toca un pack en los botones: le ofrece abonar por transferencia para tener descuento, o pagar todo al recibir.
async function ofrecerAbono(m, c, env, p, cant) {
  aplicarProducto(c, c.PRODUCTO_NUEVO);
  await registrar(env, p, 'in', 'boton', `${cant} frascos`, m.id);
  await actualizar(env, p.id, { ultimo_msg_cliente: ahora() });
  p.ultimo_msg_cliente = ahora();
  await linea(c, env, p, `👤 <b>${esc(p.primer_nombre || '')}:</b> eligió ${cant} frascos`);
  if (marcaTiempo(p, 'PAUSA')) return pausaAviso(c, env, p, `eligió ${cant} frascos`);
  const desc5 = marcaTiempo(p, 'DESC5') && ahora() - marcaTiempo(p, 'DESC5') < 36 * H;
  const precio = desc5 ? totalEsperado(c, cant, [], 5) : precios(c)[String(cant)];
  const a = Number(c.ABONO_MONTO), d = Number(c.ABONO_DESCUENTO);
  const texto = `¡Buena elección! 💖 ${cant} frascos${precio ? ' por ' + dinero(precio) : ''}, envío gratis.\n` +
    `💵 Si quieres, abonas ${dinero(a)} por transferencia y te descontamos ${dinero(d)}${precio ? ': al recibir pagas solo ' + dinero(Math.max(0, precio - a - d)) : ''}.\n` +
    `O, si prefieres, pagas todo en efectivo al recibir. ¿Cómo lo quieres?`;
  await cancelarProgramados(env, p.id, ['seguimiento']);
  const r = await waBotones(c, env, p, texto, [[`ABONO:${cant}:SI`, `Abonar y ahorrar ${dinero(d).replace('.00', '')}`], [`ABONO:${cant}:NO`, 'Pago al recibir']]);
  if (r.ok) await programarSeguimiento(env, p);
  return r;
}

// Primer contacto de alguien que escribe sin pedido: saludo, la imagen con toda la info, 3 reseñas con foto y la
// pregunta de cuántos frascos con 2 botones. Todo dentro de WhatsApp y una sola vez por chat.
const INFO_WEB = {
  gotas: {
    saludo: (n) => `Hola${n && n !== 'amiga' ? ' ' + n : ''} 💖 te paso fotos de las gotas, reseñas y toda la info 👇`,
    fotos: [
      ['https://okaa.store/gotas/info.jpg', '', '[Imagen con toda la info: para qué sirve, ingredientes, cómo se toma y precios]'],
    ],
    pregunta: '¿Te llevas 2 o 4 frascos? Envío gratis y pagas al recibir 😊',
    botones: [['PACK:2', '2 frascos $27.99'], ['PACK:4', '4 frascos $35.99']],
  },
};
async function infoWeb(c, env, p, n) {
  const info = INFO_WEB[c.PRODUCTO_NUEVO];
  if (!info) return false;
  const ya = await env.DB.prepare(`SELECT 1 FROM mensajes WHERE pedido_id=? AND tipo='info_web' AND sentido='out' LIMIT 1`).bind(p.id).first();
  if (ya) return false;
  const pausa = () => new Promise((listo) => setTimeout(listo, env.SIN_PAUSA || c.inId ? 0 : 900));
  const r = await waEnviar(c, env, p, { type: 'text', text: { body: info.saludo(n), preview_url: false } }, 'info_web', info.saludo(n));
  if (!r.ok) return false;
  let extra = [];
  try { extra = JSON.parse((await ajuste(env, 'info_web_fotos:' + c.PRODUCTO_NUEVO)) || '[]'); } catch (e) {}
  for (const [link, caption, visible] of [...info.fotos, ...extra]) {
    await pausa();
    await waEnviar(c, env, p, { type: 'image', image: caption ? { link, caption } : { link } }, 'info_web', visible || caption);
  }
  await pausa();
  await waBotones(c, env, p, info.pregunta, info.botones);
  return true;
}

// El primer mensaje es solo un saludo o pedir info/precio (como el texto del anuncio): las fotos ya lo responden.
// Si trae una pregunta concreta (salud, envío, una cantidad...), después de las fotos también le contesta la IA.
function primerMensajeGenerico(t) {
  const s = String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return true;
  if (s.length > 80 || /\d/.test(s)) return false;
  if (/(embaraz|lactan|lactar|pastilla|medicament|presion|diabet|enferm|rinon|higado|corazon|operad|alergi|tiroid|cancer|nin[oa]s?\b|bebe|envio|entrega|demora|llega|ciudad|provincia|tienda|local|como se toma|sabor|ingredient|efecto|contraindic|devoluc|garantia)/.test(s)) return false;
  return /\b(hola|ola|buenas|buenos|buen dia|saludos|info|informacion|me interesa|interesad[oa]|quiero saber|mas datos|precio|precios|cuanto cuesta|cuanto vale|cuanto es|valor|costo|gotas|producto)\b/.test(s);
}

export default {
  async fetch(req, env, ctx) {
    const c = conf(env);
    const url = new URL(req.url);
    const p = url.pathname.replace(/\/+$/, '') || '/';
    if (p === '/gotas/ev' && req.method === 'POST') return gotasEvento(req, env, ctx);
    if (p === '/gotas/pre' && req.method === 'POST') {
      try {
        const d = JSON.parse(await req.text());
        const id = String(d.id || '').trim();
        const prod = d.prod === 'cepillo' ? 'cepillo' : 'gotas';
        if (/^[a-z0-9][a-z0-9-]{5,40}$/i.test(id)) await guardarAjuste(env, 'webgotas:' + id, JSON.stringify({ extras: Array.isArray(d.extras) ? d.extras.map(String).slice(0, 5) : [], producto: prod }));
      } catch (e) {}
      return new Response('ok');
    }
    if (p === '/gotas' || p.startsWith('/gotas/')) return gotasServir(req, env, ctx, p);
    if (p === '/cepillo' && req.method === 'GET') return paginaServir(req, env, ctx, '/cepillo');
    if (p === '/panel') return servirPanel(req, env);
    await cargarProductosD1(c, env);
    if (ctx && ctx.waitUntil) ctx.waitUntil(revisarCron(env, (t) => avisarAdmin(c, t)).catch(() => {}));
    c.origen = url.origin;
    try {
      await ycCargar(c, env);
      if (p === '/webhook/ycloud' && req.method === 'POST') {
        const raw = await req.text();
        if (!c.ycloud || !(await ycFirmaOk(raw, req.headers.get('ycloud-signature'), c.ycSecreto))) return new Response('firma', { status: 403 });
        const body = ycTraducir(JSON.parse(raw));
        if (body) ctx.waitUntil(seguro(() => waWebhook(body, c, env), c, env, 'webhook ycloud'));
        return new Response('ok');
      }
      if (p === '/' || p === '/salud') return json({ ok: true, bot: c.TIENDA, hora_ecuador: fmtFecha(Date.now()), ...(p === '/salud' ? await salud(c, env) : {}) });
      if (p === '/webhook/whatsapp' && req.method === 'GET') return waVerificar(url, c);
      if (p === '/webhook/whatsapp' && req.method === 'POST') {
        const raw = await req.text();
        if (!(await firmaOk(raw, req.headers.get('x-hub-signature-256'), c.WA_APP_SECRET))) return new Response('firma', { status: 403 });
        const body = JSON.parse(raw);
        ctx.waitUntil(seguro(() => waWebhook(body, c, env), c, env, 'webhook whatsapp'));
        return new Response('ok');
      }
      if (p === '/webhook/telegram' && req.method === 'POST') {
        if (c.TG_SECRET && req.headers.get('x-telegram-bot-api-secret-token') !== c.TG_SECRET) return new Response('secreto', { status: 403 });
        const upd = await req.json();
        ctx.waitUntil(seguro(() => tgWebhook(upd, c, env), c, env, 'webhook telegram'));
        return new Response('ok');
      }
      if (p === '/pedido' && req.method === 'POST') {
        const d = await req.json();
        if (!claveOk(d, req, c)) return json({ ok: false, error: 'clave' }, 403);
        try { const { clave: _k, key: _k2, ...rest } = d; await guardarAjuste(env, 'pedido_raw', JSON.stringify(rest).slice(0, 1500)); } catch (e) {}
        return json(await nuevoPedido(d, c, env, ctx));
      }
      if (p === '/estado' && req.method === 'POST') {
        const d = await req.json();
        if (!claveOk(d, req, c)) return json({ ok: false, error: 'clave' }, 403);
        ctx.waitUntil(seguro(() => cambioEstado(d, c, env), c, env, 'estado desde la hoja'));
        return json({ ok: true, recibido: true });
      }
      if (p === '/admin/prueba-ia') {
        const cors = { 'access-control-allow-origin': 'https://dash.cloudflare.com', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type' };
        if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
        if (req.method !== 'POST') return new Response('no', { status: 405, headers: cors });
        const d = await req.json().catch(() => ({}));
        if (!env.PRUEBA_IA_CLAVE || d.k !== env.PRUEBA_IA_CLAVE || !(Date.now() < Date.parse(PRUEBA_IA.hasta))) return new Response('clave', { status: 403, headers: cors });
        if (d.estado) return new Response(JSON.stringify(await estadoWA(c)), { headers: { ...cors, 'content-type': 'application/json' } });
        if (d.plantillas) return new Response(JSON.stringify({ texto: await ycPreparar(c, env, '') }), { headers: { ...cors, 'content-type': 'application/json' } });
        if (d.capi) {
          const cfg = await capiConfig(c, env);
          const out = { token: !!cfg.token, dataset: cfg.dataset, pagina: cfg.pagina, waba: cfg.waba };
          const clics = await env.DB.prepare(`SELECT COUNT(*) n FROM ajustes WHERE clave LIKE 'ctwa:%'`).first();
          const avisos = await env.DB.prepare(`SELECT clave FROM ajustes WHERE clave LIKE 'capi:%' ORDER BY valor DESC LIMIT 10`).all();
          out.clics = clics ? clics.n : 0;
          out.avisos = (avisos.results || []).map((x) => x.clave);
          if (d.capi.prueba && cfg.token && cfg.dataset) out.prueba = await capiMandar(c, cfg, capiArmar(cfg, 'Purchase', String(d.capi.clid || 'prueba'), 1), d.capi.prueba);
          return new Response(JSON.stringify(out), { headers: { ...cors, 'content-type': 'application/json' } });
        }
        if (Array.isArray(d.avisoLote)) {
          const out = [];
          for (const it of d.avisoLote.slice(0, 30)) {
            const ped = await pedidoPorNum(env, Number(it.num));
            if (!ped || !ped.telefono || !it.texto) { out.push({ num: it.num, ok: false, motivo: 'sin pedido o texto' }); continue; }
            await usarProducto(c, env, ped);
            if (ventanaAbierta(ped)) {
              const r = await waTexto(c, env, ped, String(it.texto));
              out.push({ num: it.num, ok: r.ok, via: 'texto', motivo: r.motivo || r.detalle });
              continue;
            }
            await programar(env, ped, 'tuyo_pendiente', ahora() + 400 * 24 * H, { texto: String(it.texto), bot: true });
            const r = await waPlantilla(c, env, ped, 'mensaje', [ped.primer_nombre, ped.detalle]);
            await linea(c, env, ped, `📨 Aviso de "ya volvimos" en cola; le llega al tocar «Ver mensaje»: <i>${esc(String(it.texto).slice(0, 200))}</i>`);
            out.push({ num: it.num, ok: r.ok, via: 'plantilla', motivo: r.motivo || r.detalle });
          }
          return new Response(JSON.stringify(out), { headers: { ...cors, 'content-type': 'application/json' } });
        }
        if (d.dropiProducto) {
          let out;
          try {
            const j = await dropiRest(c, env, 'GET', 'products/v2/' + encodeURIComponent(String(d.dropiProducto).replace(/\D/g, '')));
            const o = (j && (j.objects || j.data || j)) || {};
            out = { ok: true, id: o.id, nombre: o.name, tipo: o.type, precio_proveedor: o.sale_price, sugerido: o.suggested_price, variaciones: (o.variations || []).map((v) => ({ id: v.id, precio: v.sale_price || v.price, stock: v.stock, atributos: JSON.stringify(v.attribute_values || v.attributes || v.name || '').slice(0, 120) })) };
          } catch (e) { out = { ok: false, error: String(e.message || e).slice(0, 200) }; }
          return new Response(JSON.stringify(out), { headers: { ...cors, 'content-type': 'application/json' } });
        }
        return new Response(JSON.stringify(await pruebaIA(c, env, d)), { headers: { ...cors, 'content-type': 'application/json' } });
      }
      if (p === '/admin/instalar-telegram' && req.method === 'GET') {
        if (url.searchParams.get('clave') !== c.CLAVE || !c.CLAVE) return new Response('clave incorrecta', { status: 403 });
        const r = await tg(c, 'setWebhook', { url: `${url.origin}/webhook/telegram`, secret_token: c.TG_SECRET || undefined, allowed_updates: ['message', 'callback_query'], drop_pending_updates: true });
        return json({ telegram: r, siguiente: 'Ahora escribe /vincular dentro del grupo de Telegram.' });
      }
      if (p === '/admin/dropi' && req.method === 'GET') {
        if (url.searchParams.get('clave') !== c.CLAVE || !c.CLAVE) return new Response('clave incorrecta', { status: 403 });
        return dropiIniciarLogin(c, env, url);
      }
      if (p === '/admin/dropi/callback' && req.method === 'GET') return dropiCallback(c, env, url);
      if (p === '/admin/dropi/estado' && req.method === 'GET') {
        if (url.searchParams.get('clave') !== c.CLAVE || !c.CLAVE) return new Response('clave incorrecta', { status: 403 });
        return json(await dropiEstadoAdmin(c, env));
      }
      if (p === '/admin/dropi/diagnostico' && req.method === 'GET') {
        if (url.searchParams.get('clave') !== c.CLAVE || !c.CLAVE) return new Response('clave incorrecta', { status: 403 });
        return json(await dropiDiagnostico(c, env, url));
      }
      if (p === '/admin/cron' && req.method === 'GET') {
        if (url.searchParams.get('clave') !== c.CLAVE || !c.CLAVE) return new Response('clave incorrecta', { status: 403 });
        return json(await cron(c, env));
      }
      return new Response('no encontrado', { status: 404 });
    } catch (e) {
      ctx.waitUntil(avisarAdmin(c, `⚠️ Error en el bot (${p}): ${esc(String(e && e.message || e))}`));
      return json({ ok: false, error: String(e && e.message || e) }, 500);
    }
  },
  async scheduled(ev, env, ctx) {
    const c = conf(env);
    ctx.waitUntil(seguro(async () => { await cargarProductosD1(c, env); await ycCargar(c, env); return cron(c, env); }, c, env, 'cron'));
  },
};

/* ---------- configuración ---------- */

function conf(env) {
  const c = {};
  for (const k in DEF) c[k] = env[k] !== undefined && env[k] !== '' ? String(env[k]) : DEF[k];
  for (const k of SECRETOS) c[k] = env[k] ? String(env[k]).trim() : '';
  c.abonoActivo = /^(si|sí|yes|true|1)$/i.test(c.ABONO_ACTIVO);
  c.avisoEntregado = /^(si|sí|yes|true|1)$/i.test(c.AVISO_ENTREGADO);
  c.avisosDM = /^(si|sí|yes|true|1|grupo)$/i.test(c.AVISOS_DM);
  c.ia = !!c.LLM_KEY;
  c.ycloud = !!c.YCLOUD_KEY;
  c.dropiAuto = /^(si|sí|yes|true|1)$/i.test(c.DROPI_AUTO) && !!c.DROPI_PRODUCTO_ID;
  c.red = 0;
  Object.defineProperty(c, 'env', { value: env, enumerable: false }); // para guardar el uso de la IA
  c.productos = armarProductos(c);
  aplicarProducto(c, c.PRODUCTO_NUEVO);
  return c;
}

/* ---------- productos ---------- */

// Los productos de la tabla productos (D1) se suman a los del código. Si D1 falla, el bot sigue con los del código.
async function cargarProductosD1(c, env) {
  try {
    const x = await productosActivos(env);
    mezclarProductos(c, x.productos, x.nuevo);
    aplicarProducto(c, c.PRODUCTO_NUEVO);
  } catch (_) {}
}

const CAMPOS_PRODUCTO = ['PRODUCTO', 'FICHA', 'PRECIOS', 'PRECIOS_EXTRA', 'EXTRAS', 'DROPI_PRODUCTO_ID', 'DROPI_VARIACION_ID', 'UNIDAD', 'PISTA', 'INTRO'];

function armarProductos(c) {
  const base = { PALABRAS: c.PRODUCTO_PALABRAS, UNIDAD: c.PRODUCTO_UNIDAD || 'unidad', PISTA: '', PRECIOS_EXTRA: '', INTRO: '' };
  for (const k of ['PRODUCTO', 'FICHA', 'PRECIOS', 'EXTRAS', 'DROPI_PRODUCTO_ID', 'DROPI_VARIACION_ID']) base[k] = c[k];
  const out = { [c.PRODUCTO_CLAVE]: base };
  for (const [k, x] of Object.entries(PRODUCTOS_MAS)) if (k !== c.PRODUCTO_CLAVE) out[k] = { PALABRAS: '', UNIDAD: 'unidad', PISTA: '', PRECIOS_EXTRA: '', EXTRAS: '{}', DROPI_VARIACION_ID: '', INTRO: '', ...x };
  return out;
}

function aplicarProducto(c, k) {
  const clave = c.productos[k] ? k : c.PRODUCTO_CLAVE;
  const x = c.productos[clave];
  for (const campo of CAMPOS_PRODUCTO) c[campo] = x[campo] == null ? '' : String(x[campo]);
  c.productoClave = clave;
  c.dropiAuto = /^(si|sí|yes|true|1)$/i.test(c.DROPI_AUTO) && !!c.DROPI_PRODUCTO_ID;
  return clave;
}

function productoPorTexto(c, t) {
  const s = sinAcentos(t);
  if (!s) return null;
  for (const [k, x] of Object.entries(c.productos)) if (x.PALABRAS && new RegExp(`\\b(${x.PALABRAS})`, 'i').test(s)) return k;
  return null;
}

async function productoDelPedido(c, env, p) {
  if (!p) return c.PRODUCTO_NUEVO;
  if (p._producto && c.productos[p._producto]) return p._producto;
  let k = p.id ? await ajuste(env, 'producto:' + p.id) : null;
  if (!k || !c.productos[k]) {
    const desde = Date.parse(c.PRODUCTO_NUEVO_DESDE) || 0;
    k = productoPorTexto(c, p.detalle) || (p.estado === 'CHAT' || !(Number(p.creado_en) < desde) ? c.PRODUCTO_NUEVO : c.PRODUCTO_CLAVE);
  }
  if (!c.productos[k]) k = c.PRODUCTO_CLAVE;
  p._producto = k;
  return k;
}

async function usarProducto(c, env, p) {
  const k = aplicarProducto(c, await productoDelPedido(c, env, p));
  // El descuento por abonar puede ser distinto en cada pedido (abono inteligente)
  if (c._descBase == null) c._descBase = c.ABONO_DESCUENTO;
  const d = p && p.id ? await ajuste(env, 'abono_desc:' + p.id) : null;
  c.ABONO_DESCUENTO = d != null && d !== '' ? String(d) : c._descBase;
  return k;
}

// Descuento por abonar calculado con la huella de Dropi y mis números (ver abono.js). Se guarda para el pedido.
// Si no cargué mi ganancia del producto, queda el descuento fijo de siempre (ABONO_DESCUENTO).
async function descuentoInteligente(c, env, p, huella) {
  const g = Number(await ajuste(env, 'ganancia:' + c.productoClave));
  if (!(g > 0)) return Number(c._descBase ?? c.ABONO_DESCUENTO);
  const num = async (k, def) => { const v = Number(await ajuste(env, k)); return isFinite(v) && v > 0 ? v : def; };
  const entrega = huella && !huella.error && !huella.sinDatos && huella.entrega != null ? Number(huella.entrega) / 100 : await num('entrega_base', 0.75);
  const topeCrudo = await ajuste(env, 'abono_tope');
  const r = calcularDescuento({
    entrega, ganancia: g, flete: await num('flete_devolucion', 5.5), abono: Number(c.ABONO_MONTO),
    entregaConAbono: await num('entrega_con_abono', 0.95), tope: topeCrudo != null && topeCrudo !== '' ? Number(topeCrudo) : Number(c.ABONO_MONTO),
  });
  const d = r.descuento || 0;
  await guardarAjuste(env, 'abono_desc:' + p.id, String(d));
  c.ABONO_DESCUENTO = String(d);
  await linea(c, env, p, `🧮 Descuento por abonar: ${dinero(d)} (entrega ${Math.round(entrega * 100)} %${huella && huella.entrega != null ? ' según su huella' : ' estimada'}, me ahorra hasta ${dinero(r.maximo)}).`);
  return d;
}

// De qué producto es un pedido que llega de la hoja o de la página.
async function productoDeEntrada(c, env, id, d) {
  const sku = String(d.sku || '').trim().toLowerCase();
  if (sku && c.productos[sku]) return sku;
  const web = await ajuste(env, 'webgotas:' + id);
  if (web) {
    let k = 'gotas';
    try { k = JSON.parse(web).producto || 'gotas'; } catch (e) {}
    if (c.productos[k]) return k;
  }
  if (c.productos.gotas && /okaa\.store\/gotas|maya ?verra|gotas/i.test(JSON.stringify(d || {}))) return 'gotas';
  const delChat = await ajuste(env, 'producto:' + id);
  if (delChat && c.productos[delChat] && (await ajuste(env, 'desde_chat:' + id))) return delChat;
  const porTexto = productoPorTexto(c, [d.producto, d.detalle, d.paquete].filter(Boolean).join(' '));
  if (porTexto) return porTexto;
  const guardado = await ajuste(env, 'producto:' + id);
  if (guardado && c.productos[guardado]) return guardado;
  const cant = cantidadDe(normPaquete(d.paquete));
  const total = monto(d.total);
  if (cant && total != null) {
    const calzan = Object.keys(c.productos).filter((k) => {
      aplicarProducto(c, k);
      return !!precios(c)[String(cant)] && descuentoDe(c, cant, extrasValidos(c, d.extras), total) != null;
    });
    if (calzan.length === 1) return calzan[0];
  }
  return c.PRODUCTO_NUEVO;
}

function enTitulo(s) {
  return String(s || '').toLowerCase().replace(/(^|[\s\-'])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
}

function distancia(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]; d[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
  }
  return d[b.length];
}

// El nombre del pedido tiene que salir de lo que ella escribió (no del saludo de la tienda).
function nombreDicho(nombre, filas) {
  const palabras = (t) => sinAcentos(t).replace(/[^A-ZÑ\s]/g, ' ').split(/\s+/).filter((x) => x.length >= 3);
  const suyas = palabras((filas || []).filter((m) => m.sentido === 'in').map((m) => m.texto).join(' '));
  return palabras(nombre).some((w) => suyas.some((s) => distancia(w, s) <= (w.length >= 7 ? 2 : 1)));
}

function unidadesTxt(c, k) {
  const u = c.UNIDAD || 'unidad';
  return `${k} ${Number(k) === 1 ? u : u + (/[aeiou]$/i.test(u) ? 's' : 'es')}`;
}

function listaPacks(c) {
  const l = Object.entries(precios(c, true)).map(([k, v]) => `${unidadesTxt(c, k)} por ${dinero(v)}`);
  return l.length > 1 ? l.slice(0, -1).join(', ') + ' o ' + l[l.length - 1] : l.join('');
}

function red(c, url, init) {
  c.red += /script\.google(usercontent)?\.com/.test(String(url)) ? 2 : 1;
  return fetch(url, init);
}

function claveOk(d, req, c) {
  if (!c.CLAVE) return true;
  return (d && d.clave === c.CLAVE) || req.headers.get('x-clave') === c.CLAVE;
}

async function salud(c, env) {
  const grupo = await ajuste(env, 'grupo');
  const abiertos = await env.DB.prepare(`SELECT estado, COUNT(*) n FROM pedidos WHERE cerrado=0 GROUP BY estado`).all();
  const pendientes = await env.DB.prepare(`SELECT COUNT(*) n FROM outbox`).first();
  return {
    ycloud: { clave: c.ycloud, enviando_por_ycloud: !!c.ycActivo, numero: c.ycNumero || null, cuenta: !!c.ycWaba, firma: !!c.ycSecreto },
    whatsapp: { token: !!c.WA_TOKEN, numero: !!c.WA_PHONE_ID, verificacion: !!c.WA_VERIFY_TOKEN, firma: !!c.WA_APP_SECRET },
    telegram: { token: !!c.TG_TOKEN, admin: !!c.TG_ADMIN_ID, grupo_vinculado: !!grupo },
    hoja: !!c.SHEET_URL,
    clave: !!c.CLAVE,
    abono_activo: c.abonoActivo,
    ia_conectada: c.ia,
    dropi: { conectado: !!(await ajuste(env, 'dropi_tokens')), tienda: !!c.DROPI_TOKEN, caido: !!(await ajuste(env, 'dropi_caido')), automatico: c.dropiAuto, producto: c.DROPI_PRODUCTO_ID || null, ultimo_error: (await ajuste(env, 'dropi_error')) || null },
    horario: `${c.HORA_INICIO}:00 a ${c.HORA_FIN}:00 Ecuador`,
    pedidos_abiertos: Object.fromEntries((abiertos.results || []).map((r) => [r.estado, r.n])),
    tareas_programadas: pendientes ? pendientes.n : 0,
  };
}

/* ---------- utilidades ---------- */

function json(o, status = 200) {
  return new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
}
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function ahora() { return Date.now(); }
function ecDate(ts) { return new Date(ts + EC_OFFSET); }
function horaEc(ts) { return ecDate(ts).getUTCHours(); }
function fmtHora(ts) {
  const d = ecDate(ts);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}
function fmtFecha(ts) {
  const d = ecDate(ts);
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${d.getUTCDate()} ${meses[d.getUTCMonth()]} ${fmtHora(ts)}`;
}
function dentroHorario(c, ts = ahora()) {
  const h = horaEc(ts);
  return h >= Number(c.HORA_INICIO) && h < Number(c.HORA_FIN);
}
function proximaApertura(c, ts = ahora()) {
  const d = ecDate(ts);
  const inicio = Number(c.HORA_INICIO);
  let dia = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  if (d.getUTCHours() >= inicio) dia += 24 * H;
  return dia + inicio * H - EC_OFFSET;
}
function normTel(t) {
  const x = telefonoEc(t);
  return x ? x.wa : null;
}
function telBonito(wa) {
  if (!wa || !/^593\d{9}$/.test(wa)) return wa || '';
  const n = '0' + wa.slice(3);
  return `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
}
function cap(s) {
  s = String(s || '').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '';
}
function primerNombre(nombre) {
  const partes = String(nombre || '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return 'amiga';
  const n = cap(partes[0]);
  return n.length <= 2 && partes[1] ? `${n} ${cap(partes[1])}` : n;
}
// El nombre del perfil de WhatsApp no siempre es un nombre ("Bendecida 🙏", "❤️", "Mami Lucy", "Sra. Carmen"):
// se le quitan emojis y títulos y, si lo que queda no parece un nombre, se la saluda sin nombre.
const TITULOS_PERFIL = new Set(['sra', 'sr', 'srta', 'senora', 'senor', 'senorita', 'lcda', 'lcdo', 'lic', 'licda', 'ing', 'dr', 'dra', 'doc', 'prof', 'profe', 'mami', 'mamita', 'mamy', 'tia', 'abuela', 'abue', 'dona', 'don', 'mi', 'la', 'el', 'su', 'tu', 'yo', 'soy']);
const NO_NOMBRE_PERFIL = new Set(['dios', 'bendecida', 'bendecido', 'bendecidas', 'hija', 'hijo', 'tienda', 'negocio', 'ventas', 'bazar', 'amor', 'princesa', 'reina', 'bella', 'linda', 'feliz', 'happy', 'familia', 'mama', 'papa', 'bebe', 'cliente', 'usuario', 'whatsapp', 'negra', 'negrita', 'flaca', 'flaquita', 'gorda', 'gordita', 'chiquita', 'nena', 'mona', 'morena', 'rubia', 'guerrera', 'luchadora', 'madre', 'abuelita', 'hogar', 'casa', 'fe', 'paz', 'vida', 'jesus', 'cristo', 'virgen', 'gracias', 'hola', 'nn', 'xd', 'oficial', 'store', 'shop', 'boutique']);
function nombreDePerfil(nombre) {
  const llano = (x) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const partes = String(nombre || '').normalize('NFC').replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter((x) => x.length >= 2);
  while (partes.length && TITULOS_PERFIL.has(llano(partes[0]))) partes.shift();
  if (!partes.length || NO_NOMBRE_PERFIL.has(llano(partes[0]))) return 'amiga';
  return primerNombre(partes.join(' '));
}
function nombreCorto(nombre) {
  return String(nombre || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(cap).join(' ') || 'Sin nombre';
}
function normTexto(t) {
  return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ\s👍]/g, ' ').replace(/\s+/g, ' ').trim();
}
function param(s, max = 300) {
  return String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ').trim().slice(0, max) || '-';
}
function monto(s) {
  const m = String(s || '').replace(',', '.').match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}
function dinero(n) {
  return '$' + Number(n).toFixed(2);
}
function totalPagar(c, p) {
  const t = monto(p.total);
  if (t == null) return 'el valor de tu pedido';
  if (p.abono === 'PAGADO') return dinero(Math.max(0, t - Number(c.ABONO_MONTO) - Number(c.ABONO_DESCUENTO)));
  return totalTexto(p.total);
}
function totalTexto(v) {
  const s = String(v == null ? '' : v).trim();
  const n = monto(s);
  return n != null && /^[\d\s.,]+$/.test(s) ? dinero(n) : s;
}
const ARREGLOS = { ci: 'si', zi: 'si', sy: 'si', oki: 'ok', okis: 'ok', oky: 'ok', okei: 'okey', bale: 'vale', porfabor: 'porfavor', porfa: 'porfavor', sipi: 'si', simon: 'si', sisas: 'si', cii: 'si', konfirmo: 'confirmo', comfirmo: 'confirmo', confimo: 'confirmo', confrimo: 'confirmo', confirno: 'confirmo', konfirmado: 'confirmado', comfirmado: 'confirmado', konfirmada: 'confirmada', comfirmada: 'confirmada', q: 'que', k: 'que', ke: 'que', x: 'por', xfa: 'porfavor', xfavor: 'porfavor', porfa: 'porfavor', plis: 'porfavor', pls: 'porfavor', grax: 'gracias', grasias: 'gracias', graxias: 'gracias', grs: 'gracias', bn: 'bien', tdo: 'todo', ta: 'esta', deacuerdo: 'de acuerdo', dacuerdo: 'de acuerdo', perfeto: 'perfecto', corecto: 'correcto', enbien: 'envien', emvien: 'envien', enbienlo: 'envienlo', embienlo: 'envienlo', enbielo: 'envielo', aci: 'asi', asen: 'hacen', aser: 'hacer', ase: 'hace', aora: 'ahora', kiero: 'quiero', qiero: 'quiero', quero: 'quiero', kero: 'quiero', sii: 'si', sipo: 'si', zii: 'si', okk: 'ok', okok: 'ok', okidoki: 'ok', deuna: 'de una', dele: 'dale', delen: 'dale', bno: 'bueno', wno: 'bueno', weno: 'bueno', korrecto: 'correcto', porfis: 'porfavor', porfi: 'porfavor', porfas: 'porfavor', grcs: 'gracias', gracia: 'gracias', grasia: 'gracias', xq: 'porque', xk: 'porque', pq: 'porque', porq: 'porque', tmb: 'tambien', tb: 'tambien', tbn: 'tambien', dnd: 'donde', cmo: 'como', qnto: 'cuanto', cnto: 'cuanto', hla: 'hola', ola: 'hola', holi: 'hola', ntp: 'no te preocupes', nd: 'nada', msj: 'mensaje', info: 'informacion', boy: 'voy', bamos: 'vamos', vamo: 'vamos', yega: 'llega', yegue: 'llegue', yegar: 'llegar', yego: 'llego', yeve: 'lleve', yevar: 'llevar', yamar: 'llamar', yame: 'llame', yamen: 'llamen', yamada: 'llamada', aorita: 'ahorita', orita: 'ahorita', aki: 'aqui', aqi: 'aqui', ise: 'hice', iso: 'hizo', aga: 'haga', agan: 'hagan', aver: 'a ver', ijo: 'hijo', ija: 'hija', ermana: 'hermana', ermano: 'hermano', ablar: 'hablar', vien: 'bien', enbiar: 'enviar', embiar: 'enviar', enbio: 'envio', embio: 'envio', enbie: 'envie', enbiemelo: 'enviemelo', embiemelo: 'enviemelo', resibir: 'recibir', resibo: 'recibo', resiba: 'reciba', recivir: 'recibir', recivo: 'recibo', reciva: 'reciba', direcion: 'direccion', dirrecion: 'direccion', direcsion: 'direccion' };
function escritura(n) {
  return String(n || '').replace(/([a-zñ])\1{2,}/g, '$1').replace(/([aeiou])\1+/g, '$1')
    .replace(/\b[ck]an[sz]el/g, 'cancel').replace(/\bne[sc]e[sc]it/g, 'necesit')
    .split(' ').map((t) => (Object.hasOwn(ARREGLOS, t) ? ARREGLOS[t] : t)).join(' ').replace(/\s+/g, ' ').trim();
}
function noAbona(texto) {
  const s = String(texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
  return /no (tengo|hay|puedo) (como |para |plata |dinero |con que |ahorita |ahora )*(hacer )?(la |una |el )?(transferencia|transferir|depositar|deposito|cuenta|banco|abonar|abono|adelant)/.test(s) || /\bno tengo (plata|dinero|platita)\b/.test(s) ||
    /(pago|pagare|pagar|cancelo|cancelare) (todo )?(al recibir|cuando (me )?llegue|en efectivo|contra ?entrega|al mensajero)/.test(s) ||
    /(mejor|prefiero) (pago |pagar )?(en )?efectivo/.test(s) || /no (voy a|quiero|puedo) (abonar|transferir|depositar)/.test(s);
}

async function sinAbono(c, env, p) {
  await actualizar(env, p.id, { quiere_abono: 0, abono: '' });
  p.quiere_abono = 0; p.abono = '';
  await hoja(c, env, p, { abono: '' });
  await cancelarProgramados(env, p.id, ['despachar']);
  await linea(c, env, p, `💵 Dijo que mejor paga todo al recibir: la despacho ya, sin abono.`);
  const r = await waTexto(c, env, p, RESPUESTAS.sin_abono(p.primer_nombre, totalPagar(c, p)));
  await despacharYa(c, env, p);
  return r;
}

function quiereCancelar(texto) {
  const s = String(texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s.split(' ').length > 12) return false;
  return /\b(cancel\w*|anul\w*|kancel\w*|canselar\w*)\b/.test(s) || /\bya no (lo |la |los |las )?(quiero|deseo|necesito)\b/.test(s) || /\bno (lo |la |los |las )?(quiero|deseo) (el |mi |ese |este )?pedido\b/.test(s) || /^(ya no|no lo quiero|no la quiero|no quiero nada|ya no quiero)$/.test(s);
}

function interpretar(texto) {
  let n = escritura(normTexto(texto));
  if (!n) return 'OTRO';
  if (/(aceite|batana|almohad|masaj|cojin)/.test(n)) return 'OTRO';
  if (/^(👍)+$/u.test(n.replace(/\s/g, ''))) return 'SI';
  const nt = n.split(' ').length;
  if (NO_CLARO.test(n) && nt <= 6) return 'NO';
  if (NO_CONTIENE.test(n) && nt <= 8 && !/^(si|ok\w*|dale|claro|listo|bueno|ya)\b/.test(n) && !/\bno estoy segur/.test(n)) return 'NO';
  if (NO_DUDA.test(n)) return 'OTRO';
  if (NO_INICIO.test(n) && nt <= 3) return 'NO';
  n = n.replace(SI_FRASES, 'si');
  const toks = n.split(' ');
  if (toks.length > 7) return 'OTRO';
  let core = false;
  for (const t of toks) {
    if (/^s+i+$/.test(t) || /^o+k+e*y*$/.test(t) || SI_CORE.has(t)) core = true;
    else if (!SI_RELLENO.has(t)) return 'OTRO';
  }
  return core ? 'SI' : 'OTRO';
}
async function seguro(fn, c, env, donde) {
  try { return await fn(); } catch (e) {
    try { await avisarAdmin(c, `⚠️ Error en ${esc(donde)}: ${esc(String(e && e.stack || e))}`.slice(0, 3500)); } catch (_) {}
  }
}
async function firmaOk(raw, header, secreto) {
  if (!secreto) return true;
  if (!header) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return header === 'sha256=' + hex;
}

/* ---------- base de datos ---------- */

async function ajuste(env, clave) {
  const r = await env.DB.prepare('SELECT valor FROM ajustes WHERE clave=?').bind(clave).first();
  return r ? r.valor : null;
}
async function guardarAjuste(env, clave, valor) {
  await env.DB.prepare('INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor').bind(clave, String(valor)).run();
}
async function errorDropi(env, mensaje) {
  await guardarAjuste(env, 'dropi_error', `${fmtFecha(ahora())} · ${String(mensaje || '').slice(0, 280)}`);
}
async function pedidoPorId(env, id) {
  return env.DB.prepare('SELECT * FROM pedidos WHERE id=?').bind(String(id)).first();
}
async function pedidoPorNum(env, num) {
  return env.DB.prepare('SELECT * FROM pedidos WHERE num=? ORDER BY creado_en DESC').bind(Number(num)).first();
}
async function pedidoPorTopico(env, tid) {
  return env.DB.prepare('SELECT * FROM pedidos WHERE topic_id=? ORDER BY creado_en DESC').bind(Number(tid)).first();
}
async function pedidoActivo(env, tel) {
  const abierto = await env.DB.prepare('SELECT * FROM pedidos WHERE telefono=? AND cerrado=0 ORDER BY creado_en DESC, rowid DESC').bind(tel).first();
  if (abierto) return abierto;
  return env.DB.prepare('SELECT * FROM pedidos WHERE telefono=? AND creado_en>? ORDER BY creado_en DESC').bind(tel, ahora() - 30 * 24 * H).first();
}
async function actualizar(env, id, campos) {
  const k = Object.keys(campos);
  if (!k.length) return;
  await env.DB.prepare(`UPDATE pedidos SET ${k.map((x) => `${x}=?`).join(', ')} WHERE id=?`).bind(...k.map((x) => campos[x]), id).run();
}
async function registrar(env, p, sentido, tipo, texto, waId) {
  await env.DB.prepare('INSERT INTO mensajes (pedido_id, telefono, sentido, tipo, texto, wa_id, creado_en) VALUES (?,?,?,?,?,?,?)')
    .bind(p ? p.id : null, p ? p.telefono : null, sentido, tipo, String(texto || '').slice(0, 4000), waId || null, ahora()).run();
}
async function programar(env, p, tipo, cuando, datos) {
  await env.DB.prepare('INSERT INTO outbox (pedido_id, tipo, datos, enviar_desde, creado_en) VALUES (?,?,?,?,?)')
    .bind(p.id, tipo, datos ? JSON.stringify(datos) : null, cuando, ahora()).run();
}
async function cancelarProgramados(env, id, tipos) {
  if (tipos) await env.DB.prepare(`DELETE FROM outbox WHERE pedido_id=? AND tipo IN (${tipos.map(() => '?').join(',')})`).bind(id, ...tipos).run();
  else await env.DB.prepare('DELETE FROM outbox WHERE pedido_id=?').bind(id).run();
}
function ventanaAbierta(p) {
  return !!(p.ultimo_msg_cliente && ahora() - p.ultimo_msg_cliente < 23.5 * H);
}
// Cada mensaje que llega de una clienta se anota antes de esperar su turno: así se atienden en el orden en que
// los mandó (WhatsApp manda cada uno por separado y pueden llegar casi juntos) y, si escribió varios seguidos,
// se le responde una sola vez, al último, con todo junto. Lo anotado se borra al terminar o al minuto.
let contadorLlegada = 0;
async function anotarLlegada(env, m) {
  if (!m || !m.from || !m.id) return null;
  const clave = `llega:${m.from}:${m.id}`;
  const t = ahora();
  await env.DB.prepare('INSERT OR IGNORE INTO ajustes (clave, valor) VALUES (?, ?)').bind(clave, `${t * 1000 + (contadorLlegada++ % 1000)}|${m.type || ''}|${t}`).run();
  return clave;
}
async function llegadas(env, tel) {
  const filas = (await env.DB.prepare('SELECT clave, valor FROM ajustes WHERE clave LIKE ?').bind(`llega:${tel}:%`).all()).results || [];
  return filas.map((f) => { const [orden, tipo, t] = String(f.valor).split('|'); return { clave: f.clave, orden: Number(orden) || 0, tipo, t: Number(t) || 0 }; })
    .filter((f) => ahora() - f.t < 60000);
}
async function hayAntes(env, clave) {
  const tel = String(clave).split(':')[1];
  const filas = await llegadas(env, tel);
  const mia = filas.find((f) => f.clave === clave);
  return !!mia && filas.some((f) => f.clave !== clave && f.orden < mia.orden);
}
async function llegoOtroDespues(env, tel, waId) {
  const filas = await llegadas(env, tel);
  const mia = filas.find((f) => f.clave === `llega:${tel}:${String(waId || '').replace(/:[tcaf]$/, '')}`);
  return !!mia && filas.some((f) => f.clave !== mia.clave && f.tipo === 'text' && f.orden > mia.orden);
}

async function conCandado(env, nombre, fn, turno) {
  const k = 'candado:' + nombre;
  const hasta = ahora() + 12000;
  let mio = false;
  while (!mio) {
    if (turno && ahora() <= hasta && (await hayAntes(env, turno))) { await new Promise((listo) => setTimeout(listo, 350)); continue; }
    const r = await env.DB.prepare('INSERT OR IGNORE INTO ajustes (clave, valor) VALUES (?, ?)').bind(k, String(ahora())).run();
    if (r.meta && r.meta.changes) { mio = true; break; }
    const desde = Number(await ajuste(env, k)) || 0;
    if (ahora() - desde > 30000) { await env.DB.prepare('DELETE FROM ajustes WHERE clave=? AND valor=?').bind(k, String(desde)).run(); continue; }
    if (ahora() > hasta) break;
    await new Promise((listo) => setTimeout(listo, 350));
  }
  try { return await fn(); } finally {
    if (mio) await env.DB.prepare('DELETE FROM ajustes WHERE clave=?').bind(k).run();
  }
}

/* ---------- WhatsApp ---------- */

function waVerificar(url, c) {
  const modo = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const reto = url.searchParams.get('hub.challenge');
  if (modo === 'subscribe' && token && token === c.WA_VERIFY_TOKEN) return new Response(reto || '', { status: 200 });
  return new Response('verificación incorrecta', { status: 403 });
}

const soloNum = (x) => String(x || '').replace(/\D/g, '');

async function ycCargar(c, env) {
  if (!c.ycloud) return;
  const r = await env.DB.prepare(`SELECT clave, valor FROM ajustes WHERE clave IN ('ycloud_numero','ycloud_waba','ycloud_secreto')`).all();
  const m = Object.fromEntries((r.results || []).map((x) => [x.clave, x.valor]));
  c.ycNumero = soloNum(c.YCLOUD_NUMERO || m.ycloud_numero);
  c.ycWaba = m.ycloud_waba || '';
  c.ycSecreto = m.ycloud_secreto || '';
  c.ycActivo = !!c.ycNumero;
}

async function ycApi(c, ruta, body, metodo) {
  const r = await red(c, `${c.YCLOUD_API}/${ruta}`, {
    method: metodo || (body ? 'POST' : 'GET'),
    headers: { 'X-API-Key': c.YCLOUD_KEY, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let j = {};
  try { j = await r.json(); } catch (_) {}
  if (!r.ok || j.error) {
    const e = j.error || {};
    const w = e.whatsappApiError || {};
    const detalle = (w.error_data && w.error_data.details) || w.error_user_msg || w.error_user_title || w.message || e.message || `HTTP ${r.status}`;
    const ajeno = /thread owner|controlling this thread/i.test(detalle);
    return { ok: false, codigo: w.code || e.code || r.status, detalle, motivo: w.code || ajeno ? motivoWA(w.code, { ...w, message: w.message || detalle }) : (/balance|insufficient|saldo/i.test(detalle) ? 'no hay saldo en YCloud: recarga en ycloud.com → Top up' : detalle) };
  }
  return { ok: true, ...j };
}

async function ycMensaje(c, body) {
  if (body.status === 'read') return ycApi(c, `whatsapp/inboundMessages/${encodeURIComponent(body.message_id)}/markAsRead`, {});
  if (!c.ycNumero) return { ok: false, codigo: 0, detalle: 'sin número', motivo: 'todavía no hay un número conectado en YCloud; conéctalo y escribe /ycloud' };
  const tipo = body.type;
  const r = await ycApi(c, 'whatsapp/messages/sendDirectly', { from: '+' + c.ycNumero, to: '+' + soloNum(body.to), type: tipo, [tipo]: body[tipo] });
  if (!r.ok) return r;
  return { ok: true, messages: [{ id: r.wamid || r.id }] };
}

async function ycFirmaOk(raw, header, secreto) {
  if (!secreto || !header) return false;
  const campos = Object.fromEntries(String(header).split(',').map((x) => x.trim().split('=')));
  if (!/^\d+$/.test(campos.t || '') || !/^[a-f0-9]{64}$/i.test(campos.s || '')) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(campos.t)) > 900) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${campos.t}.${raw}`));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
  let dif = 0;
  const s = campos.s.toLowerCase();
  for (let i = 0; i < hex.length; i++) dif |= hex.charCodeAt(i) ^ s.charCodeAt(i);
  return dif === 0;
}

function ycTraducir(ev) {
  if (!ev || !ev.type) return null;
  if (ev.type === 'whatsapp.inbound_message.received' && ev.whatsappInboundMessage) {
    const w = ev.whatsappInboundMessage;
    const de = soloNum(w.from);
    if (!de) return null;
    const m = { id: w.wamid || w.id, from: de, type: w.type };
    for (const k of ['text', 'button', 'interactive', 'image', 'document', 'audio', 'video', 'sticker', 'location', 'contacts', 'reaction']) if (w[k]) m[k] = w[k];
    if (w.referral) m.referral = w.referral;
    for (const k of ['image', 'document', 'audio', 'video', 'sticker']) if (m[k] && m[k].link) m[k] = { ...m[k], id: m[k].link };
    return { entry: [{ changes: [{ value: { messages: [m], contacts: [{ wa_id: de, profile: { name: (w.customerProfile && w.customerProfile.name) || '' } }] } }] }] };
  }
  if (ev.type === 'whatsapp.message.updated' && ev.whatsappMessage) {
    const w = ev.whatsappMessage;
    if (w.status !== 'failed') return null;
    const a = w.whatsappApiError || {};
    return { entry: [{ changes: [{ value: { statuses: [{ id: w.wamid || w.id, alt: w.id, status: 'failed', recipient_id: soloNum(w.to), errors: [{ code: a.code || w.errorCode, message: a.message || w.errorMessage, error_data: a.error_data }] }] } }] }] };
  }
  return null;
}

async function estadoWA(c) {
  if (!c.ycloud) return { ok: false, error: 'falta YCLOUD_KEY' };
  const [saldo, nums, tpl] = await Promise.all([
    ycApi(c, 'balance'),
    ycApi(c, 'whatsapp/phoneNumbers?limit=20'),
    ycApi(c, `whatsapp/templates?limit=100${c.ycWaba ? '&filter.wabaId=' + encodeURIComponent(c.ycWaba) : ''}`),
  ]);
  return {
    ok: true,
    saldo: saldo.ok ? { monto: saldo.amount, moneda: saldo.currency } : { error: saldo.detalle },
    numeros: (nums.items || []).map((x) => ({ numero: x.phoneNumber, estado: x.status, calidad: x.qualityRating, limite: x.messagingLimit || x.messagingLimitTier || null, nombre: x.verifiedName })),
    plantillas: (tpl.items || []).map((t) => ({ nombre: t.name, estado: t.status, categoria: t.category, calidad: t.qualityRating || null, idioma: t.language })),
  };
}

async function ycPreparar(c, env, arg) {
  if (!c.ycloud) return 'Falta la clave de YCloud. En Cloudflare → okaa-bot → Settings → Variables and Secrets agrega un secreto llamado <code>YCLOUD_KEY</code> con la clave de YCloud y vuelve a escribir /ycloud.';
  const out = [];
  if (String(arg || '').toLowerCase() === 'meta') {
    await env.DB.prepare(`DELETE FROM ajustes WHERE clave='ycloud_numero'`).run();
    return '↩️ Listo: el bot vuelve a enviar por la cuenta vieja de Meta. Para volver a YCloud escribe /ycloud NÚMERO.';
  }
  const nums = await ycApi(c, 'whatsapp/phoneNumbers?limit=100');
  if (!nums.ok) return `⛔ YCloud no aceptó la clave: ${esc(nums.detalle)}`;
  const lista = nums.items || [];
  const pedido = soloNum(arg || c.YCLOUD_NUMERO);
  const elegido = (pedido && lista.find((x) => soloNum(x.phoneNumber) === pedido)) || lista.find((x) => soloNum(x.phoneNumber).startsWith('593')) || (c.ycNumero && lista.find((x) => soloNum(x.phoneNumber) === c.ycNumero));
  let waba = c.ycWaba || (lista[0] && lista[0].wabaId) || '';
  if (elegido) {
    c.ycNumero = soloNum(elegido.phoneNumber);
    waba = elegido.wabaId || waba;
    await guardarAjuste(env, 'ycloud_numero', c.ycNumero);
    c.ycActivo = true;
    out.push(`📱 El bot ya envía por YCloud desde <code>+${c.ycNumero}</code> · estado ${esc(elegido.status || '?')} · nombre ${esc(elegido.verifiedName || elegido.requestedVerifiedName || '?')} (${esc(elegido.nameStatus || '?')}) · calidad ${esc(elegido.qualityRating || '?')}`);
    if (lista.length > 1) out.push(`Hay ${lista.length} números: ${lista.map((x) => '+' + soloNum(x.phoneNumber)).join(', ')}. Para cambiar: /ycloud NÚMERO · para volver a Meta: /ycloud meta`);
  } else if (lista.length) {
    out.push(`📱 En YCloud hay ${lista.map((x) => '+' + soloNum(x.phoneNumber)).join(', ')}, pero ninguno es de Ecuador, así que el bot sigue enviando por la cuenta vieja. Para usar uno de esos: /ycloud NÚMERO`);
  } else {
    out.push('📵 Todavía no hay ningún número conectado en YCloud. El bot sigue enviando por la cuenta vieja. Conéctalo y vuelve a escribir /ycloud.');
    if (!waba) {
      const cuentas = await ycApi(c, 'whatsapp/businessAccounts?limit=100');
      if (cuentas.ok && cuentas.items && cuentas.items[0]) waba = cuentas.items[0].id;
    }
  }
  if (waba) { c.ycWaba = waba; await guardarAjuste(env, 'ycloud_waba', waba); }

  if (!c.ycSecreto) {
    const w = await ycApi(c, 'webhookEndpoints', { url: `${c.origen}/webhook/ycloud`, enabledEvents: ['whatsapp.inbound_message.received', 'whatsapp.message.updated'], description: 'okaa-bot' });
    if (w.ok && w.secret) { c.ycSecreto = w.secret; await guardarAjuste(env, 'ycloud_secreto', w.secret); out.push('🔗 YCloud ya le avisa al bot cuando escribe una clienta.'); }
    else out.push(`⛔ No pude conectar los avisos de YCloud al bot: ${esc(w.detalle || 'sin respuesta')}`);
  } else out.push('🔗 Avisos de YCloud al bot: conectados.');

  if (!waba) { out.push('🧩 Plantillas: las creo cuando exista la cuenta de WhatsApp en YCloud.'); return out.join('\n'); }
  const hay = await ycApi(c, `whatsapp/templates?limit=100&filter.wabaId=${encodeURIComponent(waba)}`);
  const porNombre = {};
  for (const t of (hay.ok && hay.items) || []) if (!t.wabaId || t.wabaId === waba) porNombre[t.name] = t;
  const lineas = [];
  for (const clave in PLANTILLAS) {
    const t = PLANTILLAS[clave];
    const ya = porNombre[t.nombre];
    if (ya) { lineas.push(`${ya.status === 'APPROVED' ? '✅' : ya.status === 'REJECTED' ? '⛔' : '⏳'} ${t.nombre}: ${esc(ya.status || '?')}${ya.category && ya.category !== 'UTILITY' ? ' · ⚠️ ' + esc(ya.category) : ''}${ya.reason && ya.reason !== 'NONE' ? ' · ' + esc(ya.reason) : ''}`); continue; }
    const ej = EJEMPLOS[clave] || [];
    const vars = ej.map((_, i) => `{{${i + 1}}}`);
    const components = [{ type: 'BODY', text: t.cuerpo(...vars), ...(ej.length ? { example: { body_text: [ej] } } : {}) }];
    if (t.botones.length) components.push({ type: 'BUTTONS', buttons: t.botones.map((b) => ({ type: 'QUICK_REPLY', text: b[1] })) });
    const r = await ycApi(c, 'whatsapp/templates', { wabaId: waba, name: t.nombre, language: 'es', category: 'UTILITY', components });
    lineas.push(r.ok ? `🆕 ${t.nombre}: enviada a revisión (${esc(r.status || 'PENDING')})` : `⛔ ${t.nombre}: ${esc(r.detalle)}`);
  }
  out.push('🧩 Plantillas:\n' + lineas.join('\n'));
  const saldo = await ycApi(c, 'balance');
  if (saldo.ok && saldo.amount != null) out.push(`💰 Saldo en YCloud: ${esc(String(saldo.amount))} ${esc(saldo.currency || '')}`);
  return out.join('\n');
}

async function waApi(c, ruta, body, metodo = 'POST') {
  if (c.ycActivo && /\/messages$/.test(ruta)) return ycMensaje(c, body);
  const r = await red(c, `${c.WA_API}/${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${c.WA_TOKEN}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  let j = {};
  try { j = await r.json(); } catch (_) {}
  if (!r.ok || j.error) {
    const e = j.error || {};
    return { ok: false, codigo: e.code, detalle: (e.error_data && e.error_data.details) || e.message || `HTTP ${r.status}`, motivo: motivoWA(e.code, e) };
  }
  return { ok: true, ...j };
}

function motivoWA(codigo, e) {
  const d = (e && e.error_data && e.error_data.details) || '';
  if (/thread owner|controlling this thread/i.test(`${d} ${(e && e.message) || ''}`)) return 'Meta tiene este chat asignado a otra app. Revisa en Meta → Cuentas de WhatsApp → el número → Conversation routing que los mensajes estén en YCloud (los chats que ya estaban abiertos se pasan solos en unas 24 h)';
  switch (Number(codigo)) {
    case 131026: return 'el número no tiene WhatsApp';
    case 131042: return 'Meta tiene bloqueados los mensajes pagados de esta cuenta (restricción de pago), así que el bot no puede escribirle primero';
    case 131047: return 'pasaron más de 24 h desde su último mensaje; solo se le puede escribir con una plantilla';
    case 131030: return 'ese número no está en la lista de prueba de Meta (número de prueba)';
    case 132000: case 132001: return 'la plantilla no existe o no está aprobada en Meta';
    case 132012: return 'los datos de la plantilla no coinciden con lo aprobado';
    case 132015: case 132016: return 'la plantilla está pausada o deshabilitada';
    case 131049: return 'Meta limitó este envío para no molestar a la persona';
    case 130429: return 'demasiados mensajes seguidos, reintentar más tarde';
    case 190: return 'el token de WhatsApp venció o es inválido';
    case 100: return 'Meta rechazó el formato del mensaje: ' + d;
    default: return d || (e && e.message) || 'error desconocido';
  }
}

function botonWa(p, texto) {
  const t = String(texto || '').replace(/\n\[[^\]]*\]$/, '').trim().slice(0, 900);
  if (!p || !p.telefono || !t || /^\[\w+\]/.test(t)) return {};
  return { reply_markup: { inline_keyboard: [[{ text: '📲 Enviarlo yo por WhatsApp', url: `https://wa.me/${p.telefono}?text=${encodeURIComponent(t)}` }]] } };
}

async function waEnviar(c, env, p, payload, tipo, textoVisible, silencio) {
  await pausaNatural(c, env, payload, textoVisible);
  const r = await waApi(c, `${c.WA_PHONE_ID}/messages`, { messaging_product: 'whatsapp', recipient_type: 'individual', to: p.telefono, ...payload });
  if (r.ok) {
    const id = r.messages && r.messages[0] && r.messages[0].id;
    await problema(env, 'wa_token', false, { avisar: (t) => avisarAdmin(c, t), resuelto: '✅ WhatsApp volvió a enviar mensajes.' }).catch(() => {});
    if (c.ycActivo) await problema(env, 'ycloud_saldo', false, { avisar: (t) => avisarAdmin(c, t), resuelto: '✅ YCloud ya tiene saldo: los mensajes vuelven a salir.' }).catch(() => {});
    await registrar(env, p, 'out', tipo, textoVisible, id);
    await actualizar(env, p.id, { ultimo_msg_bot: ahora() });
    if (!silencio) await linea(c, env, p, `<i>okaa: ${esc(textoVisible)}</i>`);
    return { ok: true, id };
  }
  await registrar(env, p, 'error', tipo, `${textoVisible}\n[${r.codigo}] ${r.detalle}`);
  if (!silencio) await linea(c, env, p, `⛔ No se pudo enviar el WhatsApp: ${esc(r.motivo)}\n\n<i>${esc(String(textoVisible).slice(0, 500))}</i>`, botonWa(p, textoVisible));
  if (Number(r.codigo) === 131026) await marcarSinWhatsApp(c, env, p);
  if (Number(r.codigo) === 190) await problema(env, 'wa_token', true, { avisar: (t) => avisarAdmin(c, t), mensaje: '⚠️ <b>El token de WhatsApp venció.</b> Hay que poner uno nuevo en Cloudflare (WA_TOKEN). Mientras tanto no sale ningún mensaje.' }).catch(() => {});
  if (sinSaldo(r.codigo, r.detalle)) await avisoSaldo(c, env);
  return { ok: false, ...r };
}

function sinSaldo(codigo, detalle) {
  return /BALANCE_INSUFFICIENT/i.test(String(codigo || '')) || /balance is insufficient|insufficient balance/i.test(String(detalle || ''));
}

// YCloud aparta saldo antes de mandar cada mensaje (aunque al final salga gratis): con $0 no sale nada.
async function avisoSaldo(c, env) {
  await guardarAjuste(env, 'aviso_saldo', String(ahora()));
  await problema(env, 'ycloud_saldo', true, { avisar: (t) => avisarAdmin(c, t), mensaje: '⛔ <b>YCloud no tiene saldo</b>: el bot no puede mandar ningún WhatsApp (ni respuestas ni avisos) hasta que recargues.\nRecarga aquí: https://www.ycloud.com/console/#/app/billing/buyCredits' }).catch(() => {});
}

// Antes de cada respuesta a una clienta: muestra "escribiendo..." y espera un poco según lo largo del mensaje,
// para que no salgan todos de golpe. Nunca pasa de ~20 s desde que llegó su mensaje (límite de Cloudflare).
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
async function pausaNatural(c, env, payload, texto) {
  if (!c.inId || env.SIN_PAUSA || (payload && payload.type === 'template')) return;
  const pasado = ahora() - (c.inT0 || ahora());
  if (pasado > 17000) return;
  const largo = String(texto || '').length;
  let ms = payload && payload.type === 'image' ? 2200 : Math.min(5000, 2000 + 35 * largo);
  if (c.primeraPausa !== false) { ms = Math.max(ms, 3000); c.primeraPausa = false; }
  ms = Math.min(ms, 17000 - pasado);
  if (ms < 300) return;
  await waEscribiendo(c, c.inId);
  await dormir(ms);
}

// Marca su mensaje como leído y le muestra "escribiendo..." mientras la IA piensa (se quita solo al responder o a los 25 s).
async function waEscribiendo(c, id) {
  if (!id) return;
  try {
    if (c.ycActivo) await ycApi(c, `whatsapp/inboundMessages/${encodeURIComponent(id)}/typing`, {});
    else await waApi(c, `${c.WA_PHONE_ID}/messages`, { messaging_product: 'whatsapp', status: 'read', message_id: id, typing_indicator: { type: 'text' } });
  } catch (_) {}
}

// Cada aviso sale una sola vez por pedido: repetirle lo mismo hace que la gente bloquee o reporte el número,
// y eso le baja la calidad y los límites en Meta. "en_reparto" y "novedad" pueden volver a pasar con otro
// intento de entrega (máximo una vez por día y 2 en total); "mensaje" (el aviso de "Ver mensaje"), hasta 3.
const PLANTILLA_REPITE = { en_reparto: 2, novedad: 2, mensaje: 3 };
async function plantillaRepetida(env, p, clave) {
  const r = await env.DB.prepare(`SELECT COUNT(*) n, MAX(creado_en) u FROM mensajes WHERE pedido_id=? AND sentido='out' AND tipo IN (?, ?)`).bind(p.id, 'plantilla:' + clave, 'libre:' + clave).first();
  const n = Number((r || {}).n) || 0;
  if (!n) return false;
  const max = PLANTILLA_REPITE[clave];
  if (!max) return true;
  return n >= max || diaEc(Number(r.u)) === diaEc(ahora());
}

async function waPlantilla(c, env, p, clave, params, botonesPayload) {
  const t = PLANTILLAS[clave];
  const pars = params.map((x) => param(x));
  if (await plantillaRepetida(env, p, clave)) {
    await linea(c, env, p, `🔁 No le repetí el aviso «${esc(clave)}» porque ya se lo mandé antes (repetirlo hace que bloqueen o reporten el número). Si igual quieres mandárselo, hazlo tú:`, botonWa(p, t.cuerpo(...pars)));
    return { ok: true, repetida: true };
  }
  if (ventanaAbierta(p)) {
    const libre = await waSinPlantilla(c, env, p, clave, t, pars, botonesPayload);
    if (libre.ok) return libre;
  }
  const components = [];
  if (pars.length) components.push({ type: 'body', parameters: pars.map((text) => ({ type: 'text', text })) });
  (botonesPayload || t.botones).forEach(([payload], i) => {
    components.push({ type: 'button', sub_type: 'quick_reply', index: i, parameters: [{ type: 'payload', payload }] });
  });
  const payload = { type: 'template', template: { name: t.nombre, language: { code: 'es' }, components } };
  const visible = t.cuerpo(...pars) + (t.botones.length ? `\n[${t.botones.map((b) => b[1]).join(' · ')}]` : '');
  return waEnviar(c, env, p, payload, 'plantilla:' + clave, visible);
}

// Si ella escribió hace menos de 24 h, WhatsApp deja mandar texto normal con botones sin cobrar nada,
// así que el mismo aviso sale así y no gasta saldo de YCloud. Si eso falla, se usa la plantilla.
async function waSinPlantilla(c, env, p, clave, t, pars, botonesPayload) {
  const texto = t.cuerpo(...pars).slice(0, 1000);
  const botones = (botonesPayload || t.botones).slice(0, 3).map(([id], i) => [id, String((t.botones[i] || [])[1] || id).slice(0, 20)]);
  const payload = botones.length
    ? { type: 'interactive', interactive: { type: 'button', body: { text: texto }, action: { buttons: botones.map(([id, title]) => ({ type: 'reply', reply: { id, title } })) } } }
    : { type: 'text', text: { body: texto, preview_url: false } };
  const visible = texto + (botones.length ? `\n[${botones.map((b) => b[1]).join(' · ')}]` : '');
  const r = await waEnviar(c, env, p, payload, 'libre:' + clave, visible, true);
  if (r.ok) await linea(c, env, p, `<i>okaa: ${esc(visible)}</i>`);
  return r;
}

async function waTexto(c, env, p, texto) {
  return waEnviar(c, env, p, { type: 'text', text: { body: texto, preview_url: false } }, 'texto', texto);
}

async function waBotones(c, env, p, texto, botones) {
  const buttons = botones.slice(0, 3).map(([id, title]) => ({ type: 'reply', reply: { id, title: title.slice(0, 20) } }));
  const payload = { type: 'interactive', interactive: { type: 'button', body: { text: texto }, action: { buttons } } };
  return waEnviar(c, env, p, payload, 'botones', `${texto}\n[${botones.map((b) => b[1]).join(' · ')}]`);
}

async function waTextoSiPuedo(c, env, p, texto) {
  if (ventanaAbierta(p)) return waTexto(c, env, p, texto);
  await linea(c, env, p, `ℹ️ No se le envió "${esc(texto.slice(0, 60))}…" porque pasaron más de 24 h desde su último mensaje. Toca el botón y se abre tu WhatsApp con el mensaje listo.`, botonWa(p, texto));
  return { ok: false, motivo: 'ventana' };
}

function despierta(p) {
  return !!(p.ultimo_msg_cliente && ahora() - p.ultimo_msg_cliente < 30 * 60 * 1000);
}

function aDeshoras(c, p) {
  return !dentroHorario(c) && !despierta(p);
}

async function waAvisoDeTi(c, env, p, texto) {
  const cuando = proximaApertura(c);
  const alcanza = p.ultimo_msg_cliente && cuando < p.ultimo_msg_cliente + 23.5 * H;
  if (!aDeshoras(c, p) || !alcanza) return waTextoSiPuedo(c, env, p, texto);
  await programar(env, p, 'texto', cuando, { texto });
  await linea(c, env, p, `🕗 Es de noche en Ecuador, así que esto le llega a las ${fmtHora(cuando)}: <i>${esc(texto.slice(0, 160))}</i>`);
  return { ok: true, programado: true };
}

async function waLeido(c, id) {
  try { await waApi(c, `${c.WA_PHONE_ID}/messages`, { messaging_product: 'whatsapp', status: 'read', message_id: id }); } catch (_) {}
}

async function waDescargar(c, mediaId) {
  if (/^https?:/i.test(String(mediaId))) {
    const f = await red(c, mediaId, { headers: { 'X-API-Key': c.YCLOUD_KEY } });
    if (!f.ok) throw new Error('Descarga de YCloud falló: HTTP ' + f.status);
    return { bytes: await f.arrayBuffer(), mime: (f.headers.get('content-type') || 'application/octet-stream').split(';')[0] };
  }
  const r = await red(c, `${c.WA_API}/${mediaId}`, { headers: { Authorization: `Bearer ${c.WA_TOKEN}` } });
  const j = await r.json();
  if (!j.url) throw new Error('No se pudo obtener el archivo de WhatsApp: ' + JSON.stringify(j));
  const f = await red(c, j.url, { headers: { Authorization: `Bearer ${c.WA_TOKEN}`, 'User-Agent': 'curl/8.4.0' } });
  if (!f.ok) throw new Error('Descarga de WhatsApp falló: HTTP ' + f.status);
  return { bytes: await f.arrayBuffer(), mime: j.mime_type || 'application/octet-stream' };
}

async function waSubir(c, bytes, mime, nombre) {
  if (c.ycActivo) {
    const f = new FormData();
    f.append('file', new Blob([bytes], { type: mime }), nombre);
    const r = await red(c, `${c.YCLOUD_API}/whatsapp/media/${encodeURIComponent('+' + c.ycNumero)}/upload`, { method: 'POST', headers: { 'X-API-Key': c.YCLOUD_KEY }, body: f });
    const j = await r.json().catch(() => ({}));
    if (!j.id) throw new Error('No se pudo subir el archivo a YCloud: ' + JSON.stringify(j.error || j).slice(0, 200));
    return j.id;
  }
  const fd = new FormData();
  fd.append('messaging_product', 'whatsapp');
  fd.append('type', mime);
  fd.append('file', new Blob([bytes], { type: mime }), nombre);
  const r = await red(c, `${c.WA_API}/${c.WA_PHONE_ID}/media`, { method: 'POST', headers: { Authorization: `Bearer ${c.WA_TOKEN}` }, body: fd });
  const j = await r.json();
  if (!j.id) throw new Error('No se pudo subir el archivo a WhatsApp: ' + JSON.stringify(j.error || j));
  return j.id;
}

/* ---------- Telegram ---------- */

async function tg(c, metodo, params) {
  if (!c.TG_TOKEN) return { ok: false, description: 'sin token' };
  const r = await red(c, `${c.TG_API}/bot${c.TG_TOKEN}/${metodo}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(params || {}),
  });
  try { return await r.json(); } catch (_) { return { ok: false, description: 'respuesta inválida' }; }
}

async function tgArchivo(c, metodo, campo, bytes, mime, nombre, params) {
  const fd = new FormData();
  for (const k in params) if (params[k] != null) fd.append(k, typeof params[k] === 'object' ? JSON.stringify(params[k]) : String(params[k]));
  fd.append(campo, new Blob([bytes], { type: mime }), nombre);
  const r = await red(c, `${c.TG_API}/bot${c.TG_TOKEN}/${metodo}`, { method: 'POST', body: fd });
  try { return await r.json(); } catch (_) { return { ok: false }; }
}

async function tgDescargar(c, fileId) {
  const j = await tg(c, 'getFile', { file_id: fileId });
  if (!j.ok) throw new Error('Telegram no entregó el archivo');
  const r = await red(c, `${c.TG_API}/file/bot${c.TG_TOKEN}/${j.result.file_path}`);
  return { bytes: await r.arrayBuffer(), path: j.result.file_path };
}

async function avisarAdmin(c, html) {
  if (!c.TG_ADMIN_ID) return;
  await tg(c, 'sendMessage', { chat_id: c.TG_ADMIN_ID, text: html, parse_mode: 'HTML' });
}

async function destino(c, env, p) {
  const grupo = await ajuste(env, 'grupo');
  if (grupo && p.topic_id) return { chat_id: grupo, message_thread_id: p.topic_id };
  if (grupo) return { chat_id: grupo };
  return { chat_id: c.TG_ADMIN_ID };
}

function titulo(p) {
  const esperaDropi = p.estado === 'CANCELADO' && !!p.dropi_id && !p.cerrado;
  const fijo = ['SIN_WHATSAPP', 'SIN_RESPUESTA', 'NOVEDAD', 'CHAT'].includes(p.estado) || (FINALES.has(p.estado) && !esperaDropi);
  const e = p.atencion && !fijo ? '👀' : (EMOJI[p.estado] || '🟡');
  const num = p.num ? `#${p.num} ` : '';
  const ciudad = p.ciudad ? ` · ${cap(p.ciudad)}` : '';
  const pausa = marcaTiempo(p, 'PAUSA') && !FINALES.has(p.estado) ? '🤫' : '';
  return `${e}${pausa} ${num}${nombreCorto(p.nombre)}${ciudad}`.slice(0, 128);
}

function tarjeta(p, entrega) {
  if (p.estado === 'CHAT') return `<b>${esc(nombreCorto(p.nombre))}</b>\n📱 <code>${esc(telBonito(p.telefono))}</code>\n💬 Sin pedido abierto · ${fmtFecha(p.creado_en)}`;
  const abono = p.quiere_abono ? '\n💵 Quiere abonar para el descuento' : '';
  return `<b>${esc(nombreCorto(p.nombre))}</b>${p.ciudad ? ' · ' + esc(cap(p.ciudad)) : ''}\n` +
    `${esc(p.detalle || '')} · <b>${esc(p.total || 'total por confirmar')}</b>\n` +
    `📍 ${esc(p.direccion || '')}\n` +
    `📱 <code>${esc(telBonito(p.telefono) || p.telefono_original || '')}</code>${entrega ? `\n☎️ Para la entrega: <code>${esc(entrega)}</code>` : ''}${abono}\n` +
    `🕐 Pedido ${fmtFecha(p.creado_en)}`;
}

function teclado(p) {
  if (FINALES.has(p.estado)) return { inline_keyboard: [] };
  const filas = [];
  if (['PENDIENTE', 'CAMBIO', 'SIN_RESPUESTA', 'SIN_WHATSAPP'].includes(p.estado)) {
    filas.push([{ text: '✅ Confirmar', callback_data: `confirmar:${p.id}` }, { text: '❌ Cancelar', callback_data: `cancelar:${p.id}` }]);
  } else if (p.estado !== 'CHAT') {
    filas.push([{ text: '❌ Cancelar', callback_data: `cancelar:${p.id}` }]);
  }
  const fila2 = [];
  if (p.estado === 'PENDIENTE' || p.estado === 'SIN_RESPUESTA') fila2.push({ text: '🔁 Reenviar confirmación', callback_data: `recordar:${p.id}` });
  if (p.estado !== 'CHAT') fila2.push({ text: '📨 Avisarle que le escribo', callback_data: `contacto:${p.id}` });
  if (fila2.length) filas.push(fila2);
  if (p.abono === 'COMPROBANTE' || (p.quiere_abono && p.abono !== 'PAGADO')) filas.push([{ text: '💵 Abono recibido', callback_data: `abono_ok:${p.id}` }]);
  if (!p.dropi_id && ['CONFIRMADO', 'CAMBIO', 'PENDIENTE', 'SIN_RESPUESTA'].includes(p.estado) && p.telefono) filas.push([{ text: '🧾 Crear orden en Dropi', callback_data: `despachar:${p.id}` }]);
  return { inline_keyboard: filas };
}

async function crearTopico(c, env, p) {
  const grupo = await ajuste(env, 'grupo');
  if (!grupo) {
    const r = await tg(c, 'sendMessage', { chat_id: c.TG_ADMIN_ID, text: tarjeta(p), parse_mode: 'HTML', reply_markup: teclado(p) });
    await actualizar(env, p.id, { card_msg_id: r.ok ? r.result.message_id : null });
    p.card_msg_id = r.ok ? r.result.message_id : null;
    return null;
  }
  const t = await tg(c, 'createForumTopic', { chat_id: grupo, name: titulo(p), icon_color: 16766590 });
  if (!t.ok) {
    await avisarAdmin(c, `⚠️ No pude crear el tema en el grupo para ${esc(nombreCorto(p.nombre))}: ${esc(t.description || '')}. ¿El bot es administrador con permiso de gestionar temas?`);
    return null;
  }
  const tid = t.result.message_thread_id;
  const r = await tg(c, 'sendMessage', { chat_id: grupo, message_thread_id: tid, text: tarjeta(p), parse_mode: 'HTML', reply_markup: teclado(p) });
  await actualizar(env, p.id, { topic_id: tid, card_msg_id: r.ok ? r.result.message_id : null });
  p.topic_id = tid; p.card_msg_id = r.ok ? r.result.message_id : null;
  return tid;
}

async function linea(c, env, p, html, extra) {
  const d = await destino(c, env, p);
  if (!d.message_thread_id && d.chat_id === c.TG_ADMIN_ID) html = `<b>${esc(nombreCorto(p.nombre))}</b> · ${html}`;
  return tg(c, 'sendMessage', { ...d, text: html, parse_mode: 'HTML', ...(extra || {}) });
}

async function renombrar(c, env, p) {
  const grupo = await ajuste(env, 'grupo');
  if (grupo && p.topic_id) await tg(c, 'editForumTopic', { chat_id: grupo, message_thread_id: p.topic_id, name: titulo(p) });
  if (p.card_msg_id) {
    const d = await destino(c, env, p);
    await tg(c, 'editMessageReplyMarkup', { chat_id: d.chat_id, message_id: p.card_msg_id, reply_markup: teclado(p) });
  }
}

async function cerrarTopico(c, env, p) {
  await actualizar(env, p.id, { cerrado: 1, atencion: 0 });
  p.cerrado = 1; p.atencion = 0;
  await env.DB.prepare(`DELETE FROM outbox WHERE pedido_id=? AND tipo NOT IN ('texto','tuyo_pendiente') AND NOT (tipo='aviso' AND datos LIKE '%"clave":"entregado"%')`).bind(p.id).run();
  await borrarPropuesta(env, p);
  await renombrar(c, env, p);
  const grupo = await ajuste(env, 'grupo');
  if (grupo && p.topic_id) await tg(c, 'closeForumTopic', { chat_id: grupo, message_thread_id: p.topic_id });
}

async function reabrirTopico(c, env, p) {
  if (!p.cerrado) return;
  await actualizar(env, p.id, { cerrado: 0 });
  p.cerrado = 0;
  const grupo = await ajuste(env, 'grupo');
  if (grupo && p.topic_id) await tg(c, 'reopenForumTopic', { chat_id: grupo, message_thread_id: p.topic_id });
}

async function ponerEstado(c, env, p, estado, extra) {
  const antes = p.estado;
  const campos = { estado, ...(extra || {}) };
  await actualizar(env, p.id, campos);
  Object.assign(p, campos);
  await renombrar(c, env, p);
  if (estado === 'CONFIRMADO' && antes !== 'CONFIRMADO') await capiEvento(c, env, p, 'Purchase');
  if (estado !== antes && ['ENTREGADO', 'DEVUELTO'].includes(estado)) { try { await registrarCierre(env, p.id, estado, ahora()); } catch (_) {} }
  if (estado !== antes && estado !== 'NOVEDAD') {
    try {
      const fin = await alCambiarEstado(env, p.id, estado);
      if (fin === 'salvada') await contar(env, 'novedad_salvada', p.id, 1, p.id);
    } catch (_) {}
  }
}

// API de conversiones de Meta para WhatsApp: cuando una clienta que llegó por un anuncio de WhatsApp arma su pedido
// (LeadSubmitted) o lo confirma (Purchase), se le avisa a Meta con el identificador del clic (ctwa_clid) para que
// sepa qué anuncio trajo la venta y aprenda a buscar más compradoras. Solo se manda si vino de un anuncio en los
// últimos 28 días, una vez por pedido y evento. Necesita el secreto META_CAPI_TOKEN y el conjunto de datos (capi_dataset).
async function capiConfig(c, env) {
  const r = await env.DB.prepare(`SELECT clave, valor FROM ajustes WHERE clave IN ('capi_dataset','capi_pagina','ycloud_waba')`).all();
  const m = {};
  for (const f of r.results || []) m[f.clave] = f.valor;
  return { token: String(env.META_CAPI_TOKEN || '').trim(), dataset: m.capi_dataset || '', pagina: m.capi_pagina || '', waba: c.ycWaba || m.ycloud_waba || '' };
}
// Evento "Entregado" para la API de conversiones: le enseña a Meta qué anuncios traen gente que SÍ recibe.
// Una vez por pedido (event_id fijo). Si llegó por un anuncio de WhatsApp va con su ctwa_clid (como el Purchase);
// si no, al píxel de la web con su teléfono y nombre cifrados (y fbp/fbc si compró en la página).
// El Purchase de la web y de WhatsApp no cambia.
const EVENTO_ENTREGADO = 'Entregado';
async function capiEntregado(c, env, p) {
  try {
    const clave = `capi:${EVENTO_ENTREGADO}:${p.id}`;
    if (await ajuste(env, clave)) return;
    const valor = monto(p.total) || 0;
    const tel9 = soloNum(p.telefono).slice(-9);
    const eventId = 'entregado-' + p.id;
    const ct = tel9 ? JSON.parse((await ajuste(env, 'ctwa:' + tel9)) || 'null') : null;
    let r, via;
    if (ct && ct.clid && ahora() - Number(ct.t || 0) < 60 * 24 * H) {
      const cfg = await capiConfig(c, env);
      if (!cfg.token || !cfg.dataset) return;
      const ev = capiArmar(cfg, EVENTO_ENTREGADO, ct.clid, valor);
      ev.event_id = eventId;
      ev.custom_data = { currency: 'USD', value: valor, content_ids: [c.productoClave], content_type: 'product' };
      r = await capiMandar(c, cfg, ev);
      via = 'anuncio de WhatsApp';
    } else {
      const token = String(env.META_PIXEL_TOKEN || env.META_CAPI_TOKEN || '').trim();
      const pixel = String(env.PIXEL_WEB_ID || '1111165481750570');
      if (!token || !tel9) return;
      const web = JSON.parse((await ajuste(env, 'fbweb:' + tel9)) || 'null');
      const solo = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/gi, '');
      const partes = String(p.nombre || '').trim().split(/\s+/);
      const ud = { ph: [await sha('593' + tel9)], external_id: [await sha('593' + tel9)], country: [await sha('ec')] };
      if (partes[0]) ud.fn = [await sha(solo(partes[0]))];
      if (partes.length > 1) ud.ln = [await sha(solo(partes[partes.length - 1]))];
      if (p.ciudad) ud.ct = [await sha(solo(p.ciudad))];
      if (web && web.fbp) ud.fbp = web.fbp;
      if (web && web.fbc) ud.fbc = web.fbc;
      const ev = { event_name: EVENTO_ENTREGADO, event_time: Math.floor(ahora() / 1000), event_id: eventId, action_source: 'system_generated', user_data: ud,
        custom_data: { currency: 'USD', value: valor, content_ids: [c.productoClave], content_type: 'product' } };
      const res = await red(c, `${c.WA_API}/${pixel}/events`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data: [ev], access_token: token }) });
      const j = await res.json().catch(() => ({}));
      r = { ok: res.ok && !!j.events_received, j };
      via = 'píxel de la web';
    }
    if (r.ok) {
      await guardarAjuste(env, clave, String(ahora()));
      await contar(env, 'meta_entregado', p.id, 1, p.id);
      await linea(c, env, p, `📈 Le avisé a Meta que se entregó (${dinero(valor)}, por el ${via}).`);
    } else await linea(c, env, p, `📈 Meta no aceptó el evento Entregado: ${esc(JSON.stringify((r.j && r.j.error) || r.j).slice(0, 200))}`);
  } catch (_) {}
}

async function capiMandar(c, cfg, ev, prueba) {
  const cuerpo = { data: [ev], access_token: cfg.token };
  if (prueba) cuerpo.test_event_code = String(prueba);
  const r = await red(c, `${c.WA_API}/${cfg.dataset}/events`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok && !!j.events_received, j };
}
function capiArmar(cfg, evento, clid, valor) {
  const user = { ctwa_clid: clid };
  if (cfg.waba) user.whatsapp_business_account_id = String(cfg.waba);
  if (cfg.pagina) user.page_id = String(cfg.pagina);
  const ev = { event_name: evento, event_time: Math.floor(ahora() / 1000), action_source: 'business_messaging', messaging_channel: 'whatsapp', user_data: user };
  if (evento === 'Purchase') ev.custom_data = { currency: 'USD', value: Number(valor) || 0 };
  return ev;
}
async function capiEvento(c, env, p, evento) {
  try {
    const tel9 = soloNum(p.telefono).slice(-9);
    if (!tel9) return;
    const raw = await ajuste(env, 'ctwa:' + tel9);
    if (!raw) return;
    const ct = JSON.parse(raw);
    if (!ct.clid || ahora() - Number(ct.t || 0) > 28 * 24 * H) return;
    const clave = `capi:${evento}:${p.id}`;
    if (await ajuste(env, clave)) return;
    const cfg = await capiConfig(c, env);
    const nombre = evento === 'Purchase' ? `compra de ${totalTexto(p.total)}` : 'pedido armado';
    if (!cfg.token || !cfg.dataset) {
      await linea(c, env, p, `📈 Vino de un anuncio (${nombre}), pero todavía no está conectada la API de conversiones de Meta: no le avisé.`);
      return;
    }
    await guardarAjuste(env, clave, String(ahora()));
    const r = await capiMandar(c, cfg, capiArmar(cfg, evento, ct.clid, monto(p.total)));
    if (r.ok) await linea(c, env, p, `📈 Le avisé a Meta: ${nombre} que vino de un anuncio.`);
    else {
      await env.DB.prepare('DELETE FROM ajustes WHERE clave=?').bind(clave).run();
      await linea(c, env, p, `📈 Meta no aceptó el aviso (${evento}): ${esc(JSON.stringify((r.j && r.j.error) || r.j).slice(0, 240))}`);
    }
  } catch (e) {
    try { await linea(c, env, p, `📈 No pude avisarle a Meta: ${esc(String(e.message || e)).slice(0, 160)}`); } catch (_) {}
  }
}

async function atencion(c, env, p, si, motivo) {
  if (!!p.atencion === !!si) return;
  await actualizar(env, p.id, { atencion: si ? 1 : 0 });
  p.atencion = si ? 1 : 0;
  await renombrar(c, env, p);
  if (si) await alerta(c, env, p, `👀 ${esc(nombreCorto(p.nombre))}${p.num ? ' (#' + p.num + ')' : ''} necesita tu respuesta${motivo ? ': ' + esc(motivo) : '.'}`);
}

async function alerta(c, env, p, html, siempre) {
  if (!c.avisosDM || !c.TG_ADMIN_ID) return;
  if (!siempre) {
    if (p.ultima_alerta && ahora() - p.ultima_alerta < 6 * H) return;
    await actualizar(env, p.id, { ultima_alerta: ahora() });
    p.ultima_alerta = ahora();
  }
  const grupo = await ajuste(env, 'grupo');
  const extra = {};
  if (grupo && p.topic_id) extra.reply_markup = { inline_keyboard: [[{ text: 'Abrir conversación', url: `https://t.me/c/${String(grupo).replace(/^-100/, '')}/${p.topic_id}` }]] };
  const destinoAviso = /^grupo$/i.test(c.AVISOS_DM) && grupo ? grupo : c.TG_ADMIN_ID;
  await tg(c, 'sendMessage', { chat_id: destinoAviso, text: html, parse_mode: 'HTML', ...extra });
}

function botonHumano(c, p) {
  const n = p.primer_nombre;
  const txt = `Hola ${n}, soy ${c.MI_NOMBRE} de okaa 💖 Vi tu pedido de ${p.detalle} y quería confirmar contigo que todo esté bien para enviártelo. ¿Está correcto?`;
  return { reply_markup: { inline_keyboard: [[{ text: '💬 Escribirle desde mi WhatsApp', url: `https://wa.me/${p.telefono}?text=${encodeURIComponent(txt)}` }]] } };
}

async function silencio(c, env, p, horas) {
  await linea(c, env, p, ventanaAbierta(p)
    ? `⏳ ${horas} h y no confirma. Le mandé un recordatorio; si quieres, escríbele aquí o desde tu número:`
    : `⏳ ${horas} h sin responder. WhatsApp no deja escribirle libremente hasta que conteste; si quieres hablarle tú, hazlo desde tu número:`, botonHumano(c, p));
  await alerta(c, env, p, `⏳ ${esc(nombreCorto(p.nombre))}${p.num ? ' (#' + p.num + ')' : ''} lleva ${horas} h sin confirmar.`);
}

/* ---------- hoja de Google ---------- */

async function hoja(c, env, p, datos) {
  if (!c.SHEET_URL) return;
  try {
    const r = await red(c, c.SHEET_URL, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ accion: 'bot', tipo: 'bot', clave: c.CLAVE, id: p.id, num: p.num, telefono: p.telefono_original || p.telefono, ...datos }),
      redirect: 'follow',
    });
    if (!r.ok) await linea(c, env, p, `⚠️ No pude anotar en la hoja (HTTP ${r.status}).`);
  } catch (e) {
    await linea(c, env, p, `⚠️ No pude anotar en la hoja: ${esc(e.message)}`);
  }
}

/* ---------- pedido nuevo ---------- */

async function nuevoPedido(d, c, env, ctx) {
  const id = String(d.id || (d.num != null ? 'n' + d.num : '') || '').trim();
  if (!id) return { ok: false, error: 'falta id o num' };
  const tel = normTel(d.telefono);
  const clave = await productoDeEntrada(c, env, id, d);
  aplicarProducto(c, clave);
  const producto = String(c.PRODUCTO || d.producto || '').trim();
  const paquete = d.paquete != null && String(d.paquete).trim() ? normPaquete(d.paquete) : '';
  let extras = extrasValidos(c, d.extras);
  if (!extras.length) {
    const w = await ajuste(env, 'webgotas:' + id);
    if (w) { try { extras = extrasValidos(c, JSON.parse(w).extras); } catch (e) {} }
  }
  let deducidos = false;
  if (d.extras === undefined && !d.detalle) {
    const x = extrasPorTotal(c, cantidadDe(paquete), monto(d.total));
    if (x && x.length) { extras = x; deducidos = true; }
  }
  const desdeChat = await ajuste(env, 'desde_chat:' + id);
  const detalle = String((!desdeChat && d.detalle) || conExtras(c, [paquete, producto].filter(Boolean).join(' de ') || producto || 'tu pedido', extras)).trim();
  const direccion = [d.direccion, d.referencia].filter(Boolean).join(', ');
  if (!d.quiere_abono && (await ajuste(env, 'abono_chat:' + id)) === '1') d = { ...d, quiere_abono: true };
  const p = {
    id, num: d.num != null ? Number(d.num) : null,
    nombre: String(d.nombre || '').trim(), primer_nombre: primerNombre(d.nombre),
    telefono: tel || '', telefono_original: String(d.telefono || ''),
    ciudad: String(d.ciudad || '').trim(), provincia: String(d.provincia || '').trim(), direccion: direccion.trim(), detalle,
    total: totalTexto(d.total),
    quiere_abono: d.quiere_abono ? 1 : 0,
    estado: tel ? 'PENDIENTE' : 'SIN_WHATSAPP', abono: d.quiere_abono ? 'QUIERE' : '',
    guia: null, transportadora: null, topic_id: null, card_msg_id: null,
    creado_en: ahora(), confirmado_en: null, ultimo_msg_cliente: null, ultimo_msg_bot: null, ultimo_ack: null,
    recordatorios: 0, atencion: 0, cerrado: 0, ultimo_aviso: '',
  };
  const ins = await env.DB.prepare(`INSERT OR IGNORE INTO pedidos (id,num,nombre,primer_nombre,telefono,telefono_original,ciudad,provincia,direccion,detalle,total,quiere_abono,estado,abono,creado_en,recordatorios,atencion,cerrado,ultimo_aviso)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,0,0,'')`)
    .bind(p.id, p.num, p.nombre, p.primer_nombre, p.telefono, p.telefono_original, p.ciudad, p.provincia, p.direccion, p.detalle, p.total, p.quiere_abono, p.estado, p.abono, p.creado_en).run();
  if (!ins.meta || ins.meta.changes === 0) return { ok: true, repetido: true, id };
  if (tel && String(d.telefono || '').replace(/\D/g, '') !== '0' + tel.slice(3)) await contar(env, 'telefono_corregido', id, 1, id).catch(() => {});
  await guardarAjuste(env, 'producto:' + id, clave);
  p._producto = clave;
  if (extras.length) await guardarAjuste(env, 'extras:' + id, JSON.stringify(extras));
  if (deducidos) p._deducidos = extras;
  const cantP = cantidadDe(detalle), pagaba = monto(p.total);
  if (cantP && pagaba != null && precios(c)[String(cantP)] && descuentoDe(c, cantP, extras, pagaba) == null) {
    p._totalRaro = { recibido: p.total, esperado: dinero(totalEsperado(c, cantP, extras, 0)) };
    await guardarAjuste(env, 'total_raro:' + id, JSON.stringify(p._totalRaro));
  }

  const trabajo = seguro(() => avisarPedido(p, tel, c, env), c, env, 'pedido nuevo');
  if (ctx) { ctx.waitUntil(trabajo); return { ok: true, id, recibido: true }; }
  return trabajo;
}

async function avisarPedido(p, tel, c, env) {
  const id = p.id;
  const desdeChat = await ajuste(env, 'desde_chat:' + id);
  const otro = await revisarDuplicado(c, env, p);
  await crearTopico(c, env, p);
  if (tel) await juntarChats(c, env, p, tel);
  if (p._deducidos) {
    await linea(c, env, p, `🧩 La hoja no me mandó los productos extra: el Apps Script publicado es una versión vieja. Por el total (${esc(p.total)}) el pedido es: ${esc(p.detalle)}. Así se lo confirmo a ella y así irá a Dropi. Publica la versión nueva del Apps Script.`);
    await hoja(c, env, p, { paquete: paqueteHoja(c, cantidadDe(p.detalle), p._deducidos) });
  }
  if (otro) {
    await linea(c, env, p, `⚠️ Parece repetido: el pedido #${otro.pedido.num || '?'} (${esc(otro.pedido.estado.toLowerCase())}) tiene el mismo ${esc(otro.por)}. No creo la orden en Dropi hasta que ella me diga si quiere los dos o fue un error.`);
    await urgente(c, env, p, 'posible pedido duplicado');
  }
  if (p._totalRaro) await linea(c, env, p, `⚠️ El total de este pedido (${esc(p._totalRaro.recibido)}) no coincide con tus precios (${esc(p._totalRaro.esperado)} sin descuentos). No crearé la orden en Dropi sola: revísalo. Si está bien, toca 🧾 Crear orden en Dropi; si no, escribe /total VALOR.`);

  if (!tel) {
    await linea(c, env, p, `📵 El celular "${esc(p.telefono_original)}" no parece un número ecuatoriano válido. No se le puede escribir y no creo la orden en Dropi con ese número. Si ella escribe por WhatsApp desde un número que coincide, lo uno solo; si no, llámala o revisa el pedido.`);
    await urgente(c, env, p, 'el celular del pedido no es válido');
    return { ok: true, id, whatsapp: false };
  }

  if (desdeChat) {
    const dir = [p.direccion, p.ciudad].filter(Boolean).join(', ');
    await linea(c, env, p, `💬 Este pedido lo armé con lo que dijo en el chat de WhatsApp. Le mandé el resumen para que lo confirme con un botón.`);
    const decidio = await ajuste(env, 'abono_chat:' + id);
    let ofrecer = c.abonoActivo && !p.quiere_abono && !decidio;
    if (ofrecer && (await ajuste(env, 'ganancia:' + c.productoClave))) ofrecer = (await descuentoInteligente(c, env, p, null)) >= 1;
    const resumen = RESPUESTAS.resumen_chat(p.primer_nombre, p.detalle, dir, totalPagar(c, p)) + (ofrecer ? `\n\n💵 Si quieres, abonas ${dinero(Number(c.ABONO_MONTO))} por transferencia y te descontamos ${dinero(Number(c.ABONO_DESCUENTO))}.` : '');
    await waBotones(c, env, p, resumen, ofrecer ? [...BOTONES_PENDIENTE, ['ABONAR', `Abonar y ahorrar ${dinero(Number(c.ABONO_DESCUENTO)).replace('.00', '')}`]] : BOTONES_PENDIENTE);
    await capiEvento(c, env, p, 'LeadSubmitted');
    const t0 = p.creado_en;
    await programar(env, p, 'recordatorio1', t0 + Number(c.RECORDATORIO1_H) * H);
    await programar(env, p, 'recordatorio2', t0 + Number(c.RECORDATORIO2_H) * H);
    await programar(env, p, 'sin_respuesta', t0 + Number(c.SIN_RESPUESTA_H) * H);
    return { ok: true, id, whatsapp: 'resumen' };
  }

  await programar(env, p, 'confirmar', p.creado_en + Number(c.CONFIRMAR_ESPERA_MIN) * 60 * 1000);
  return { ok: true, id, whatsapp: 'programado' };
}

// Si la clienta ya venía escribiendo sin pedido (tema "💬 chat"), ese chat pasa al pedido nuevo:
// se traen sus mensajes (para que la IA tenga el contexto), la hora de su último mensaje (ventana de 24 h)
// y se cierra el tema del chat para que no queden dos conversaciones abiertas con la misma persona.
async function juntarChats(c, env, p, tel) {
  const r = await env.DB.prepare(`SELECT * FROM pedidos WHERE telefono=? AND id<>? AND estado='CHAT' AND cerrado=0`).bind(tel, p.id).all();
  const chats = r.results || [];
  if (!chats.length) return;
  let ultimo = p.ultimo_msg_cliente || 0;
  for (const ch of chats) {
    if (ch.ultimo_msg_cliente && ch.ultimo_msg_cliente > ultimo) ultimo = ch.ultimo_msg_cliente;
    await env.DB.prepare('UPDATE mensajes SET pedido_id=? WHERE pedido_id=?').bind(p.id, ch.id).run();
    await cancelarProgramados(env, ch.id);
    await linea(c, env, ch, `➡️ Ya tiene el pedido #${p.num || '?'}: la conversación sigue en ese tema.`);
    await actualizar(env, ch.id, { cerrado: 1, atencion: 0 });
    await cerrarTopico(c, env, ch);
  }
  if (ultimo && ultimo !== p.ultimo_msg_cliente) {
    await actualizar(env, p.id, { ultimo_msg_cliente: ultimo });
    p.ultimo_msg_cliente = ultimo;
  }
  await linea(c, env, p, `💬 Ya venía escribiendo por WhatsApp antes de este pedido; junté esa conversación aquí.`);
}

// Una clienta sin pedido abierto que da todos sus datos por chat: se arma el pedido como si hubiera pedido en la página
// (fila en la hoja, aviso en Telegram, orden en el bot) y se le manda el resumen para que lo confirme con un botón.
// ventaChat prepara la conversación; la IA saca los datos en paralelo con la respuesta, y pedidoDesdeChat arma el pedido.
// Si deja de responder a mitad de la compra, se le escribe como mucho 2 veces y solo dentro de las 24 h desde su
// último mensaje (texto normal, sin plantilla): la primera 2 h después y la segunda cerca de las 21 h.
// La IA decide si conviene (no se le escribe si dijo que no, se molestó o es un tema de salud) y qué decirle.
// Si ella vuelve a escribir, se empieza de nuevo.
async function programarSeguimiento(env, p) {
  await cancelarProgramados(env, p.id, ['seguimiento']);
  const desde = Number(p.ultimo_msg_cliente) || ahora();
  await programar(env, p, 'seguimiento', horaDeDia(desde + 1.5 * H), { n: 1, desde });
}

// Seguimientos cada 1 h 30 mientras siga abierta la ventana de 24 h, solo de 8:00 a 22:00 de Ecuador, máximo 6.
const MAX_SEGUIMIENTOS = 6;
function horaDeDia(t) {
  const ec = new Date(t - 5 * H);
  const h = ec.getUTCHours() + ec.getUTCMinutes() / 60;
  if (h >= 8 && h < 22) return t;
  const dia = Date.UTC(ec.getUTCFullYear(), ec.getUTCMonth(), ec.getUTCDate()) + 5 * H;
  return (h < 8 ? dia : dia + 24 * H) + 8 * H + Math.floor(Math.random() * 20) * 60 * 1000;
}

function horaSegundoSeguimiento(c, desde) {
  for (let t = desde + 21 * H; t >= desde + 12 * H; t -= 30 * 60 * 1000) if (dentroHorario(c, t)) return t;
  return null;
}

async function seguimientoVenta(c, env, p, d) {
  const n = Number(d.n) || 1;
  const desde = Number(d.desde) || 0;
  if (p.estado !== 'CHAT' || p.cerrado || !c.ia) return;
  if (Number(p.ultimo_msg_cliente || 0) > desde + 1000) return;
  if (marcaTiempo(p, 'PAUSA') || !ventanaAbierta(p)) return;
  if (await ajuste(env, 'chat_pedido:' + p.id)) return;
  const venta = await ventaChat(c, env, p);
  if (!venta || !venta.filas.length) return;
  const ultimo = venta.filas[venta.filas.length - 1];
  if (ultimo.sentido === 'in') return;
  let r;
  try {
    r = await seguimientoIA(c, venta.filas, n);
  } catch (e) {
    await linea(c, env, p, `🔁 No pude preparar el seguimiento (${esc(String(e.message || e)).slice(0, 120)}).`);
    return;
  }
  if (!r.enviar || !r.mensaje) {
    await linea(c, env, p, `🔁 No le escribí de nuevo: ${esc(r.motivo || 'no conviene insistir')}.`);
    return;
  }
  const env1 = await waEnviar(c, env, p, { type: 'text', text: { body: r.mensaje, preview_url: false } }, 'seguimiento:' + n, r.mensaje);
  if (env1.ok && n === 3) await guardarMarca(env, p, 'DESC5:' + ahora());
  if (!env1.ok || n >= MAX_SEGUIMIENTOS) return;
  const t2 = horaDeDia(ahora() + 1.5 * H);
  if (t2 < desde + 23.5 * H) await programar(env, p, 'seguimiento', t2, { n: n + 1, desde });
}

async function seguimientoIA(c, filas, n) {
  const charla = filas.map((m) => `${m.sentido === 'in' ? 'CLIENTA' : 'TIENDA'}: ${String(m.texto).replace(/\n\[[^\]]*\]$/, '').replace(/\s+/g, ' ').slice(0, 400)}`).join('\n');
  const sistema =
    `Revisas una conversación de WhatsApp de okaa, una tienda de Ecuador que vende "${c.PRODUCTO}" (${listaPacks(c)}), con envío gratis y pago en efectivo al recibir. ` +
    `La clienta dejó de responder a mitad de la conversación y no ha hecho su pedido. Decide si conviene escribirle un mensaje de seguimiento y, si conviene, escríbelo.\n` +
    `No le escribas (enviar en false) si: dijo que no le interesa, que no quiere, que no le escriban o se despidió; se molestó o se quejó; contó un tema de salud, embarazo, lactancia o medicamentos; pidió hablar con una persona o con el doctor; la tienda le dijo que una persona del equipo le iba a responder; o ya está claro que no va a comprar.\n` +
    `Si conviene: UN mensaje de máximo 2 líneas, cálido y sin presión, en español sencillo de Ecuador, tratándola de tú (o de usted si ella escribe de usted). Retoma algo concreto donde quedó la conversación (la duda que tenía, el pack que eligió o el dato que falta para enviárselo) y termina con una sola pregunta fácil de contestar. ` +
    `No repitas los precios si ya se los dieron, salvo que sea justo lo que falta. No inventes descuentos, regalos, urgencia ni existencias, y no digas que le guardamos o reservamos nada. A lo mucho un emoji 💖. Sin listas ni negritas.\n` +
    (n >= 4 ? `Ya le escribiste ${n - 1} veces sin respuesta y ya le ofreciste un 5% de descuento por pedir hoy. Escribe algo distinto a los mensajes anteriores (no repitas frases ni la misma pregunta): por ejemplo una duda común que resuelves en una línea, cómo se toma, que el envío es gratis y se paga al recibir, o que el 5% sigue en pie hoy. ${n >= MAX_SEGUIMIENTOS ? 'Es el último mensaje: despídete con cariño y dile que cuando quiera nos escribe.' : ''} Si ella ya mostró que no le interesa, no le escribas.\n` : n === 3 ? `Ofrécele de verdad un 5% de descuento si hace su pedido hoy (${Object.keys(precios(c)).filter((k) => !/^[68]$/.test(k)).map((k) => `${unidadesTxt(c, k)} a ${dinero(totalEsperado(c, k, [], 5))}`).join(' o ')}), con envío gratis y pago al recibir, y pregúntale con cariño si se lo enviamos. Esta regla vale por encima de la de no inventar descuentos.\n` : n === 2 ? `Es el segundo seguimiento: no repitas lo del primero; cuéntale algo útil en una línea (cómo se toma o que se paga al recibir) y una pregunta fácil.\n` : `Es el primer seguimiento: suena natural, como quien retoma la conversación.\n`) +
    `Si lo último que le mandó la tienda fueron las fotos, las reseñas y la pregunta de cuántos frascos y ella no contestó, pregúntale con cariño qué le parecieron las fotos y las reseñas y si se anima con 2 o 4 frascos.\n` +
    `Responde SOLO con un JSON así: {"enviar": true o false, "motivo": "por qué, en pocas palabras", "mensaje": "texto para la clienta"}.`;
  const j = await llamarLLM(c, { model: c.LLM_MODELO, temperature: 0.3, max_tokens: 400, messages: [{ role: 'system', content: sistema }, { role: 'user', content: charla }] }, { limite: 15000, respaldo: 8000 });
  const crudo = (((j.choices || [])[0] || {}).message || {}).content || '';
  const mm = crudo.match(/\{[\s\S]*\}/);
  if (!mm) throw new Error('la IA no devolvió el seguimiento');
  const out = JSON.parse(mm[0]);
  const enviar = out.enviar === true || out.enviar === 'true';
  return { enviar, motivo: String(out.motivo || '').slice(0, 200), mensaje: enviar ? String(out.mensaje || '').replace(/\*\*/g, '').trim().slice(0, 400) : '' };
}

async function ventaChat(c, env, p) {
  if (!c.ia || !p.telefono) return null;
  if (p.estado !== 'CHAT' && !FINALES.has(p.estado)) return null;
  if (await ajuste(env, 'chat_pedido:' + p.id)) return null;
  aplicarProducto(c, c.PRODUCTO_NUEVO);
  const previo = await env.DB.prepare(`SELECT creado_en FROM pedidos WHERE telefono=? AND id<>? AND estado NOT IN ('CHAT','CANCELADO') ORDER BY creado_en DESC`).bind(p.telefono, p.id).first();
  let desde = Number((previo || {}).creado_en) || 0;
  if (p.estado !== 'CHAT') desde = Math.max(desde, ahora() - 24 * H);
  const hist = await env.DB.prepare(`SELECT sentido, tipo, texto FROM mensajes WHERE pedido_id=? AND tipo<>'ia' AND creado_en>? ORDER BY creado_en DESC, id DESC LIMIT 30`).bind(p.id, desde).all();
  const filas = (hist.results || []).reverse().filter((m) => m.texto && m.tipo !== 'error' && m.sentido !== 'sys');
  const suyo = filas.filter((m) => m.sentido === 'in').map((m) => m.texto).join(' ');
  return { filas, ya: suyo.replace(/\s+/g, '').length >= 12 };
}

function extraerSeguro(c, filas) {
  return extraerPedidoIA(c, filas).then((out) => ({ out }), (e) => ({ error: e }));
}

// Devuelve true si armó el pedido, { faltan } si quiere comprar pero falta algo, { humano } si lo debe ver una persona,
// { error } si la IA falló, o false.
async function pedidoDesdeChat(c, env, p, ia, venta, ext) {
  if (!venta) return false;
  aplicarProducto(c, c.PRODUCTO_NUEVO);
  if (!ext) {
    if (!(ia && ia.listo)) return false;
    ext = await extraerSeguro(c, venta.filas);
  }
  if (ext.error) {
    await linea(c, env, p, `🛒 No pude revisar si ya dio todo para el pedido (${esc(String(ext.error.message || ext.error)).slice(0, 120)}).`);
    return { error: true };
  }
  const v = validarPedido(c, ext.out, venta.filas);
  if (!v.ok) return v.quiere ? { faltan: v.faltan } : false;
  const { cant, nombre, ciudad, provincia, direccion, referencia, telDado, extras } = v;
  const desc5 = marcaTiempo(p, 'DESC5') && ahora() - marcaTiempo(p, 'DESC5') < 36 * H;
  const total = desc5 ? totalEsperado(c, cant, extras, 5) || v.total : v.total;
  const refs = [referencia, telDado && telDado !== p.telefono ? `tel. de entrega ${telBonito(telDado)}` : ''].filter(Boolean).join(' · ');
  const dirFinal = refs ? `${direccion} — Ref: ${refs}` : direccion;
  const resumenTg = `${esc(unidadesTxt(c, cant))} de ${esc(c.PRODUCTO)}${extras.length ? ' + ' + esc(textoExtras(c, extras)) : ''} · ${esc(nombre)} · ${esc(dirFinal)}, ${esc(ciudad)} · ${esc(dinero(total))}`;
  if (ia && ia.necesita_humano) {
    await linea(c, env, p, `🛒 Dio sus datos para un pedido (${resumenTg}), pero la IA pidió que la atiendas tú, así que no lo armé solo.`);
    return { humano: true };
  }
  const eid = ('wa-' + p.id.replace(/^chat-/, '')).slice(0, 60);
  const reclamo = await env.DB.prepare('INSERT OR IGNORE INTO ajustes (clave, valor) VALUES (?, ?)').bind('chat_pedido:' + p.id, eid).run();
  if (!reclamo.meta || !reclamo.meta.changes) return false;
  await guardarAjuste(env, 'desde_chat:' + eid, p.id);
  const abonoDecidido = await ajuste(env, 'abono_chat:' + p.id);
  if (abonoDecidido) await guardarAjuste(env, 'abono_chat:' + eid, abonoDecidido);
  await guardarAjuste(env, 'producto:' + eid, c.productoClave);
  await linea(c, env, p, `🛒 Ya dio todo para un pedido: ${resumenTg}. Lo anoto en la hoja y le mando el resumen para que lo confirme.`);
  if (p.estado !== 'CHAT') {
    await linea(c, env, p, `➡️ Hizo un pedido nuevo: la conversación sigue en el tema de ese pedido.`);
    await cerrarTopico(c, env, p);
  }
  const datos = {
    nombre, telefono: '0' + p.telefono.slice(3), ciudad, provincia, direccion: dirFinal,
    paquete: String(cant), total: String(total), extras, eid, producto: c.PRODUCTO, sku: c.productoClave, origen: { canal: 'whatsapp' },
  };
  let enHoja = false;
  if (c.SHEET_URL) {
    try {
      const r = await red(c, c.SHEET_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ accion: 'pedido', ...datos }), redirect: 'follow' });
      const j = await r.json().catch(() => ({}));
      enHoja = !!(r.ok && j && j.ok);
    } catch (_) {}
  }
  if (!enHoja) {
    await linea(c, env, p, `⚠️ La hoja no recibió el pedido; lo creo solo en el bot (revisa la hoja después).`);
    await nuevoPedido({ id: eid, nombre, telefono: datos.telefono, ciudad, provincia, direccion: dirFinal, paquete: String(cant), extras, total: dinero(total), producto: c.PRODUCTO, sku: c.productoClave }, c, env, null);
  }
  return true;
}

// La IA lee la conversación y saca los datos del pedido (sin tocar la base de datos).
async function extraerPedidoIA(c, filas) {
  const charla = filas.map((m) => `${m.sentido === 'in' ? 'CLIENTA' : 'TIENDA'}: ${String(m.texto).replace(/\n\[[^\]]*\]$/, '').replace(/\s+/g, ' ').slice(0, 400)}`).join('\n');
  const cat = catalogoExtras(c);
  const lista = Object.entries(precios(c)).map(([k, v]) => `${unidadesTxt(c, k)} ${dinero(v)}`).join(', ');
  const extrasTxt = Object.entries(cat).map(([k, x]) => `"${k}" (${x.nombre}, ${dinero(x.precio)})`).join(', ');
  const sistema =
    `Lees una conversación de WhatsApp entre okaa, una tienda de Ecuador que vende "${c.PRODUCTO}" (${lista}${extrasTxt ? '; productos extra: ' + extrasTxt : ''}), y una clienta. ` +
    `Decide si ella ya dejó un pedido completo. Responde SOLO con un JSON así: {"quiere_comprar": false, "cantidad": 0, "extras": [], "nombre": "", "telefono": "", "ciudad": "", "provincia": "", "direccion": "", "referencia": "", "falta": ""}.\n` +
    `Reglas: quiere_comprar es true solo si ella dijo claramente que quiere comprar, aunque todavía le falte dar algún dato. cantidad es el número de unidades del producto principal que pidió ella (no lo que ofreció la tienda); si cambió de idea, la última que dijo. ${c.PISTA ? c.PISTA + ' ' : ''}` +
    `extras: claves de los productos extra que pidió${extrasTxt ? '' : ' (no hay, déjalo vacío)'}. nombre: el nombre y apellido de quien recibe, tal como ella lo escribió en sus mensajes; nunca uses el nombre con el que la tienda la saluda. telefono: el número que dio para la entrega, si dio uno. ` +
    `ciudad: la ciudad o cantón de Ecuador, bien escrito aunque ella lo escriba mal (kito es Quito, guayakil es Guayaquil). provincia: solo si se sabe. direccion: la calle o el lugar de entrega, bien escrito. referencia: la referencia que dio (frente a, junto a, color de la casa...), sin repetirla dentro de direccion. ` +
    `Nunca inventes ni completes con suposiciones: deja vacío lo que no dijo. Ella puede escribir con faltas y con palabras de Ecuador: "regáleme", "deme" o "véndame" es comprar (no gratis); "un par" es 2; "lo do" es "los dos". Las direcciones se dan como cruce de calles con referencias ("Av. X y calle Y, frente a...", "diagonal a...", "a lado de..."); en la Costa usan Cdla., Coop., Urb., Mz (manzana), Sl (solar), V. (villa) y Bloque: cópialas tal cual, arreglando solo la ortografía. El celular es 09 y 8 números. falta: qué dato falta, o vacío si está todo.`;
  const j = await llamarLLM(c, { model: c.LLM_MODELO, temperature: 0, max_tokens: 500, messages: [{ role: 'system', content: sistema }, { role: 'user', content: charla }] }, { limite: 15000, respaldo: 8000 });
  const crudo = (((j.choices || [])[0] || {}).message || {}).content || '';
  const mm = crudo.match(/\{[\s\S]*\}/);
  if (!mm) throw new Error('la IA no devolvió los datos');
  return JSON.parse(mm[0]);
}

function validarPedido(c, out, filas) {
  const o = out && typeof out === 'object' ? out : {};
  const limpio = (v, max = 200) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').slice(0, max);
  const cant = Number(o.cantidad);
  let nombre = limpio(o.nombre, 80);
  if (nombre && filas && !nombreDicho(nombre, filas)) nombre = '';
  nombre = enTitulo(nombre);
  const ciudad = enTitulo(limpio(o.ciudad, 60)), provincia = enTitulo(limpio(o.provincia, 60)), direccion = limpio(o.direccion, 200);
  let referencia = limpio(o.referencia, 150);
  if (referencia && sinAcentos(direccion).includes(sinAcentos(referencia))) referencia = '';
  const extras = extrasValidos(c, Array.isArray(o.extras) ? o.extras : []);
  const faltan = [];
  if (!precios(c)[String(cant)]) faltan.push('pack');
  if (!ciudad) faltan.push('ciudad');
  if (direccion.length < 5) faltan.push('direccion');
  if (!nombre) faltan.push('nombre');
  const quiere = o.quiere_comprar === true || o.quiere_comprar === 'true';
  const total = faltan.length ? null : totalEsperado(c, cant, extras, 0);
  return { ok: quiere && !faltan.length && !!total, quiere, faltan, cant, nombre, ciudad, provincia, direccion, referencia, extras, total, telDado: normTel(limpio(o.telefono, 20)) };
}

// Si la IA cree que ya tiene todo pero no se pudo armar el pedido, se le pregunta lo que falta (o lo ve una persona).
function ajustarVenta(c, n, ia, v) {
  if (!ia || !ia.listo || v === true || (v && v.humano)) return null;
  const falta = v && v.faltan && v.faltan[0];
  if (falta) return { respuesta: preguntaFalta(c, n, falta), humano: false };
  return { respuesta: `Gracias, ${n} 💖 En un momento te confirmamos tu pedido por aquí.`, humano: true };
}

// Ajustes que la IA a veces se salta: (1) cuando elige el pack más pequeño, ofrecerle una sola vez el más grande;
// (2) no repetirle los precios si la tienda ya se los dijo y ella no los está preguntando.
const NUM_LETRAS = { 1: 'una?|uno', 2: 'dos', 3: 'tres', 4: 'cuatro', 5: 'cinco', 6: 'seis', 8: 'ocho' };
function plata(n) {
  const r = Math.round(Number(n) * 100) / 100;
  return Number.isInteger(r) ? '$' + r : dinero(r);
}
function pulirVenta(c, respuesta, texto, filas, ext, yaOfrecido) {
  const llano = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const packs = Object.entries(precios(c, true)).map(([k, v]) => [Number(k), v]).sort((a, b) => a[0] - b[0]);
  let out = String(respuesta || ''), ofrecio = false;
  if (packs.length >= 2) {
    const [k1, v1] = packs[0], [k2, v2] = packs[packs.length - 1];
    const o = (ext && ext.out) || {};
    const quiere = o.quiere_comprar === true || o.quiere_comprar === 'true';
    const suyos = llano(filas.filter((m) => m.sentido === 'in').map((m) => m.texto).join(' '));
    const pesa = /(caro|alcanza|plata|dinero|chiro|economic|barat|presupuesto|solo puedo|no tengo)/.test(suyos);
    const eligeAhora = new RegExp(`\\b(${k1}|${NUM_LETRAS[k1] || k1})\\b|pequen|chiquit|chico|primer`).test(llano(texto));
    if (!yaOfrecido && !pesa && quiere && Number(o.cantidad) === k1) {
      if (new RegExp(`\\b${k2}\\b`).test(out) && /\?/.test(out)) ofrecio = true;
      else if (eligeAhora && String(texto).length <= 60) {
        out = `¡Buena elección! 💖 Un dato: por ${plata(v2 - v1)} más te llevas ${unidadesTxt(c, k2)} y cada uno te sale a ${plata(v2 / k2)}. ¿Te quedas con ${k1} o te lo cambio a ${k2}?`;
        ofrecio = true;
      }
    }
  }
  if (!ofrecio && packs.length) {
    const montos = packs.map(([, v]) => dinero(v));
    const dichos = filas.some((m) => m.sentido !== 'in' && montos.some((x) => String(m.texto).includes(x)));
    const pregunta = /(precio|cuanto|cuesta|valor|a como|costo|vale|caro|alcanza|barat|descuento|rebaja|oferta|promo)/.test(llano(texto));
    if (dichos && !pregunta) {
      const re = new RegExp(`\\s+(?:por|a|en)\\s+(?:${montos.map((x) => x.replace(/[$.]/g, '\\$&')).join('|')})`, 'g');
      out = out.replace(re, '');
    }
  }
  return { respuesta: out, ofrecio };
}

function preciosDichos(c, filas) {
  const montos = Object.values(precios(c, true)).map((v) => dinero(v));
  return (filas || []).some((m) => m.sentido !== 'in' && montos.some((x) => String(m.texto).includes(x)));
}

function introVenta(c, n) {
  return `Hola${n && n !== 'amiga' ? ' ' + n : ''} 💖 ${c.INTRO}\nTenemos ${listaPacks(c)}, con envío gratis y pagas en efectivo al recibir. ¿Cuál prefieres?`;
}

function preguntaFalta(c, n, falta) {
  if (falta === 'pack') return `${n}, ¿cuál prefieres: ${listaPacks(c)}?`;
  if (falta === 'ciudad') return `${n}, ¿a qué ciudad te lo enviamos?`;
  if (falta === 'direccion') return `${n}, ¿me das la dirección? La calle principal y la secundaria (y una referencia si tienes).`;
  return `${n}, ¿a nombre de quién lo enviamos? Nombre y apellido, por favor.`;
}

async function enviarConfirmacion(c, env, p) {
  if (p.estado !== 'PENDIENTE') return;
  const escribio = !!(p.ultimo_msg_cliente && p.ultimo_msg_cliente >= p.creado_en);
  let ok = escribio;
  if (escribio) await linea(c, env, p, `✅ Escribió por WhatsApp antes de ${c.CONFIRMAR_ESPERA_MIN} min, así que no le mandé el mensaje de confirmación.`);
  else ok = (await waPlantilla(c, env, p, 'confirmar', [p.primer_nombre, p.detalle, [p.direccion, p.ciudad].filter(Boolean).join(', '), totalPagar(c, p)])).ok;
  if (!ok) return;
  const t0 = p.creado_en;
  await programar(env, p, 'recordatorio1', t0 + Number(c.RECORDATORIO1_H) * H);
  await programar(env, p, 'recordatorio2', t0 + Number(c.RECORDATORIO2_H) * H);
  await programar(env, p, 'sin_respuesta', t0 + Number(c.SIN_RESPUESTA_H) * H);
}

/* ---------- mensajes que llegan de WhatsApp ---------- */

async function waWebhook(body, c, env) {
  for (const entry of body.entry || []) {
    for (const ch of entry.changes || []) {
      const v = ch.value || {};
      for (const m of v.messages || []) {
        let turno = null;
        try { turno = await anotarLlegada(env, m); } catch (_) {}
        await seguro(() => conCandado(env, 'wa:' + m.from, () => mensajeCliente(m, v.contacts || [], c, env), turno), c, env, 'mensaje de clienta');
        if (turno) try { await env.DB.prepare('DELETE FROM ajustes WHERE clave=?').bind(turno).run(); } catch (_) {}
      }
      for (const s of v.statuses || []) await seguro(() => estadoMensaje(s, c, env), c, env, 'estado de mensaje');
    }
  }
}

async function mensajeCliente(m, contactos, c, env) {
  const botonId = m && m.type === 'interactive' && m.interactive && m.interactive.type === 'button_reply' ? String(m.interactive.button_reply.id || '') : '';
  const packBoton = botonId.match(/^PACK:(\d+)$/);
  const abonoBoton = botonId.match(/^ABONO:(\d+):(SI|NO)$/);
  if (packBoton || abonoBoton) {
    const visto0 = await env.DB.prepare('INSERT OR IGNORE INTO vistos (wa_id, creado_en) VALUES (?, ?)').bind(m.id, ahora()).run();
    if (!visto0.meta || visto0.meta.changes === 0) return;
    const pv = await pedidoActivo(env, m.from);
    const vendible = !!pv && (pv.estado === 'CHAT' || FINALES.has(pv.estado));
    if (packBoton && c.abonoActivo && vendible) return ofrecerAbono(m, c, env, pv, Number(packBoton[1]));
    if (abonoBoton && vendible) await guardarAjuste(env, 'abono_chat:' + pv.id, abonoBoton[2] === 'SI' ? '1' : '0');
    const cant = packBoton ? packBoton[1] : abonoBoton[1];
    const extraTxt = abonoBoton ? (abonoBoton[2] === 'SI' ? ' y quiero abonar para tener el descuento' : ', pago todo al recibir') : '';
    m = { ...m, id: m.id + ':t', type: 'text', text: { body: `Quiero ${cant} frascos${extraTxt}` } };
  }
  const visto = await env.DB.prepare('INSERT OR IGNORE INTO vistos (wa_id, creado_en) VALUES (?, ?)').bind(m.id, ahora()).run();
  if (!visto.meta || visto.meta.changes === 0) return;
  const tel = m.from;
  const perfil = (contactos.find((x) => x.wa_id === tel) || {}).profile || {};
  await waLeido(c, String(m.id).replace(/:[tcaf]$/, ''));
  c.inId = String(m.id).replace(/:[tcaf]$/, ''); c.inT0 = ahora(); c.primeraPausa = true;
  const reenvioNum = await ajuste(env, 'reenvio:' + tel);
  const tocoVerMensaje = (m.type === 'button' && m.button && /VER_MENSAJE/i.test(m.button.payload || '')) || (m.type === 'interactive' && m.interactive && m.interactive.button_reply && m.interactive.button_reply.id === 'VER_MENSAJE');
  if (reenvioNum && !tocoVerMensaje) { const q = await pedidoPorNum(env, Number(reenvioNum)); if (q) return respuestaReenvio(m, c, env, q, tel); }

  let p = await pedidoActivo(env, tel);
  if (!p) p = await unirTelefonoMalo(c, env, tel);
  if (!p) p = await chatSuelto(c, env, tel, perfil.name);
  await usarProducto(c, env, p);
  // Si quedó pendiente el video de lo que le va a llegar (salió con la ventana de 24 h cerrada), ahora que escribió se lo mando
  if (marcaTiempo(p, 'VIDEO_PEND') && enCamino(p) && !yaAvisado(p, 'VIDEO')) await mandarVideo(c, env, p, true);
  if (m.referral) {
    const clid = m.referral.ctwa_clid || m.referral.ctwaClid || '';
    if (clid) await guardarAjuste(env, 'ctwa:' + soloNum(tel).slice(-9), JSON.stringify({ clid, t: ahora(), ad: String(m.referral.source_id || m.referral.sourceId || '') }));
    await linea(c, env, p, `📣 Llegó desde un anuncio${m.referral.headline || m.referral.body ? ': ' + esc(String(m.referral.headline || m.referral.body).slice(0, 120)) : ''}`);
    const anuncio = String(m.referral.headline || m.referral.body || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    if (anuncio) await guardarAjuste(env, 'anuncio:' + p.id, anuncio);
  }
  await reabrirTopico(c, env, p);
  const n = p.primer_nombre || nombreDePerfil(perfil.name);
  await actualizar(env, p.id, { ultimo_msg_cliente: ahora() });
  p.ultimo_msg_cliente = ahora();
  if (await entregarPendientes(c, env, p)) p = (await pedidoPorId(env, p.id)) || p;
  const enPausa = !!marcaTiempo(p, 'PAUSA');

  const tipo = m.type;
  if (tipo === 'button' || (tipo === 'interactive' && m.interactive && m.interactive.type === 'button_reply')) {
    const boton = tipo === 'button' ? m.button : m.interactive.button_reply;
    const payload = tipo === 'button' ? (boton.payload || boton.text) : boton.id;
    const textoBoton = tipo === 'button' ? boton.text : boton.title;
    if (['CAMBIO_SI', 'CAMBIO_NO'].includes(String(payload || '').toUpperCase()) && p.estado !== 'CAMBIO') {
      const q = await env.DB.prepare(`SELECT * FROM pedidos WHERE telefono=? AND id<>? AND cerrado=0 AND estado='CAMBIO' ORDER BY creado_en DESC`).bind(tel, p.id).first();
      if (q) {
        p = q;
        await usarProducto(c, env, p);
        await actualizar(env, p.id, { ultimo_msg_cliente: ahora() });
        p.ultimo_msg_cliente = ahora();
      }
    }
    await registrar(env, p, 'in', 'boton', textoBoton, m.id);
    await linea(c, env, p, `👤 <b>${esc(n)}:</b> ${esc(textoBoton)}`);
    if (enPausa) return pausaAviso(c, env, p, `tocó «${textoBoton}»`);
    return accionCliente(payload, c, env, p);
  }
  if (tipo === 'text') {
    const texto = (m.text && m.text.body) || '';
    await registrar(env, p, 'in', 'texto', texto, m.id);
    await linea(c, env, p, `👤 <b>${esc(n)}:</b> ${esc(texto)}`);
    if (enPausa) return pausaAviso(c, env, p, texto);
    if (productoEquivocado(texto) && (enCamino(p) || FINALES.has(p.estado) || p.estado === 'CHAT')) return pasarProductoMal(c, env, p, texto);
    const provEscrita = await provinciaEscrita(env, p, texto);
    if (provEscrita) return accionCliente('PROV:' + provEscrita, c, env, p);
    if (/acabo de pedir en okaa/i.test(texto) && p.estado !== 'CHAT') return mensajeLanding(c, env, p, texto);
    const que = interpretar(texto);
    const pendiente = p.estado === 'PENDIENTE' || p.estado === 'SIN_RESPUESTA';
    if (['PENDIENTE', 'SIN_RESPUESTA', 'CAMBIO', 'CONFIRMADO'].includes(p.estado) && quiereCancelar(texto)) return accionCliente('CANCELAR', c, env, p);
    if (esperaCalle(p) && !noEsDireccion(texto)) {
      const r = await recibirDireccion(c, env, p, texto);
      if (r !== null) return r;
    }
    if (p.estado === 'CONFIRMADO' && p.quiere_abono && p.abono === 'QUIERE' && !p.dropi_id && noAbona(texto)) {
      if (marcaTiempo(p, 'ABONO_OBLIGATORIO')) {
        await urgente(c, env, p, 'dice que no puede hacer el adelanto obligatorio');
        return waTexto(c, env, p, RESPUESTAS.abono_obligatorio_no(n, dinero(Number(c.ABONO_MONTO))));
      }
      return sinAbono(c, env, p);
    }
    if (pendiente) {
      if (que === 'SI') return accionCliente('SI', c, env, p);
      if (que === 'NO') return waBotones(c, env, p, RESPUESTAS.aclarar(n), BOTONES_ACLARAR);
    }
    if (p.estado === 'CAMBIO' && (que === 'SI' || que === 'NO')) {
      const x = await propuestaGuardada(env, p);
      if (que === 'SI') return accionCliente(x ? 'CAMBIO_SI' : 'SI', c, env, p);
      if (!x) return waBotones(c, env, p, RESPUESTAS.aclarar(n), BOTONES_ACLARAR);
      if (!x.otro && !x.sin_precio) return accionCliente('CAMBIO_NO', c, env, p);
    }
    if (enCamino(p) && marcaTiempo(p, 'REP_PIDE') && ahora() - marcaTiempo(p, 'REP_PIDE') < 12 * H) {
      const r = await respuestaReparto(c, env, p, texto);
      if (r !== null) return r;
    }
    if (p.estado === 'NOVEDAD') {
      const r = await numeroParaNovedad(c, env, p, texto);
      if (r !== null) return r;
    }
    if (p.estado === 'EN_REPARTO' && que === 'SI') return accionCliente('REPARTO_SI', c, env, p);
    if (p.estado === 'EN_REPARTO' && que === 'NO') return accionCliente('REPARTO_NO', c, env, p);
    if (p.estado === 'NOVEDAD' && que === 'SI') return accionCliente('NOVEDAD_SI', c, env, p);

    if (await llegoOtroDespues(env, tel, m.id)) return;
    const escribiendo = c.ia ? waEscribiendo(c, String(m.id).replace(/:[tcaf]$/, '')) : null;
    let venta = p.estado === 'CHAT' || FINALES.has(p.estado) ? await ventaChat(c, env, p) : null;
    if (venta && (p.estado === 'CHAT' || (FINALES.has(p.estado) && primerMensajeGenerico(texto))) && (await infoWeb(c, env, p, n))) {
      if (primerMensajeGenerico(texto)) {
        if (escribiendo) await escribiendo;
        await programarSeguimiento(env, p);
        return;
      }
      venta = await ventaChat(c, env, p);
    }
    const extraccion = venta && venta.ya ? extraerSeguro(c, venta.filas) : null;
    const ia = await razonarConIA(c, env, p, texto, m.id);
    if (escribiendo) await escribiendo;
    if (await llegoOtroDespues(env, tel, m.id)) {
      await linea(c, env, p, `⏩ Escribió otro mensaje enseguida: le respondo a ese, con todo junto.`);
      return;
    }
    if (venta) {
      const ext = extraccion ? await extraccion : null;
      const v = await pedidoDesdeChat(c, env, p, ia, venta, ext);
      if (v === true) return;
      const aj = ajustarVenta(c, n, ia, v);
      if (aj) {
        await linea(c, env, p, `🛒 La IA creyó que ya dio todo, pero ${v && v.faltan ? 'falta: ' + esc(v.faltan.join(', ')) : 'no pude armar el pedido'}. Le escribo: ${esc(aj.respuesta)}`);
        ia.respuesta = aj.respuesta;
        if (aj.humano) ia.necesita_humano = true;
      } else if (ia && ia.respuesta && !ia.necesita_humano) {
        const pul = pulirVenta(c, ia.respuesta, texto, venta.filas, ext, true);
        if (pul.ofrecio) await guardarMarca(env, p, 'UPSELL:' + ahora());
        if (pul.respuesta !== ia.respuesta) {
          await linea(c, env, p, pul.ofrecio ? `🛒 Eligió el pack pequeño: le ofrecí una vez el grande.` : `✂️ Le quité los precios repetidos a la respuesta.`);
          ia.respuesta = pul.respuesta;
        }
      }
      if (v && v.error && ia && ia.listo && !marcaTiempo(p, 'PAUSA')) {
        await programar(env, p, 'armar_pedido', ahora() + 60 * 1000);
        await linea(c, env, p, `🛒 Lo vuelvo a intentar en un minuto.`);
      }
    }
    if (ia) {
      const conPedido = p.estado !== 'CHAT' && !FINALES.has(p.estado);
      if (ia.intencion === 'confirmar' && conPedido) {
        if (p.estado === 'CAMBIO') return accionCliente((await propuestaGuardada(env, p)) ? 'CAMBIO_SI' : 'SI', c, env, p);
        if (['PENDIENTE', 'SIN_RESPUESTA'].includes(p.estado)) return accionCliente('SI', c, env, p);
        if (p.estado === 'EN_REPARTO') return accionCliente('REPARTO_SI', c, env, p);
        if (p.estado === 'NOVEDAD') return accionCliente('NOVEDAD_SI', c, env, p);
      }
      if (ia.intencion === 'cancelar' && conPedido) {
        await linea(c, env, p, `🤖 Entendí que quiere cancelar; le pedí que lo confirme con un botón.`);
        return waBotones(c, env, p, RESPUESTAS.cancelar_confirmar(n), BOTONES_CANCELAR);
      }
      if (ia.intencion === 'precio' && conPedido) return ofrecerDescuento(c, env, p, texto);
      if (ia.intencion === 'cambiar' && conPedido) {
        const otroPedido = await pedidoDelExtra(c, env, p, ia, texto);
        if (otroPedido === 'listo') return;
        return cambioDeCliente(c, env, otroPedido || p, ia, texto);
      }
      if (ia.intencion === 'reprogramar' && conPedido && enCamino(p)) return reprogramarEnCamino(c, env, p, ia, texto);
      if (ia.intencion === 'reprogramar' && conPedido) {
        const cuando = ia.fecha || texto;
        await atencion(c, env, p, true, `reprogramar: ${cuando}`);
        await hoja(c, env, p, { nota: `Reprogramar: ${cuando}` });
        return waTexto(c, env, p, ia.respuesta || RESPUESTAS.reprogramar_anotado(n));
      }
      if (conPedido) await hoja(c, env, p, { nota: texto });
      if (!ia.respuesta) {
        if (ia.intencion === 'confirmar' && ['CONFIRMADO', 'DESPACHADO'].includes(p.estado) && !ia.necesita_humano) return waTexto(c, env, p, RESPUESTAS.ok(n));
        await atencion(c, env, p, true, texto);
        return waTexto(c, env, p, RESPUESTAS.leido(n));
      }
      if (ia.necesita_humano) await atencion(c, env, p, true, texto);
      if (pendiente) return waBotones(c, env, p, `${ia.respuesta}\n\nSi tu pedido está bien así, confírmalo aquí:`, BOTONES_PENDIENTE);
      // Si estaba esperando la calle y preguntó otra cosa, le responde y le vuelve a pedir la calle en el mismo mensaje
      const enviado = await waTexto(c, env, p, esperaCalle(p) ? `${ia.respuesta}\n\n${RESPUESTAS.repedir_calle()}` : ia.respuesta);
      if (venta && p.estado === 'CHAT') {
        if (enviado.ok && !ia.necesita_humano) await programarSeguimiento(env, p);
        else await cancelarProgramados(env, p.id, ['seguimiento']);
      }
      return enviado;
    }

    if (!ia && venta && p.estado === 'CHAT' && c.INTRO && !preciosDichos(c, venta.filas)) {
      await linea(c, env, p, `🤖 La IA no respondió a tiempo, así que le mandé la presentación fija con los precios.`);
      const r = await waTexto(c, env, p, introVenta(c, n));
      if (r.ok) await programarSeguimiento(env, p);
      return r;
    }
    if (p.estado !== 'CHAT') await hoja(c, env, p, { nota: texto });
    await atencion(c, env, p, true, texto);
    if (pendiente) return waBotones(c, env, p, RESPUESTAS.leido_pendiente(n), BOTONES_PENDIENTE);
    if (!p.ultimo_ack || ahora() - p.ultimo_ack > 12 * H) {
      await actualizar(env, p.id, { ultimo_ack: ahora() });
      await waTexto(c, env, p, RESPUESTAS.leido(n));
    }
    return;
  }
  if (tipo === 'image' || tipo === 'document') {
    const media = m[tipo];
    await registrar(env, p, 'in', tipo, media.caption || '', m.id);
    const d = await destino(c, env, p);
    let subido = false, bajadaFoto = null;
    try {
      const f = await waDescargar(c, media.id);
      if (tipo === 'image') bajadaFoto = f;
      const esFoto = tipo === 'image';
      const r = await tgArchivo(c, esFoto ? 'sendPhoto' : 'sendDocument', esFoto ? 'photo' : 'document', f.bytes, f.mime,
        media.filename || (esFoto ? 'foto.jpg' : 'archivo'), { ...d, caption: `👤 ${n}${media.caption ? ': ' + media.caption : ''}`.slice(0, 1000) });
      subido = !!r.ok;
    } catch (e) {
      await linea(c, env, p, `👤 <b>${esc(n)}</b> mandó ${tipo === 'image' ? 'una foto' : 'un archivo'} que no pude traer: ${esc(e.message)}`);
    }
    if (!subido) await linea(c, env, p, `👤 <b>${esc(n)}</b> mandó ${tipo === 'image' ? 'una foto' : 'un archivo'}.`);
    if (enPausa) return pausaAviso(c, env, p, tipo === 'image' ? 'mandó una foto' : 'mandó un archivo');
    const leyenda = tipo === 'image' ? String(media.caption || '').trim() : '';
    // Qué es la foto (dirección escrita, su casa, producto dañado). null si no se entendió: sigue como antes.
    const entenderFoto = async () => {
      if (tipo !== 'image' || !bajadaFoto) return null;
      const foto = await leerFotoIA(c, env, p, bajadaFoto);
      if (foto && foto.tipo === 'producto_mal') return pasarProductoMal(c, env, p, `[foto] ${foto.texto}`);
      const comoTexto = textoDeFoto(foto);
      if (!comoTexto) return null;
      await linea(c, env, p, `🖼 En la foto ${foto.tipo === 'direccion' ? 'hay una dirección' : 'se ve su casa'}: <i>${esc(foto.texto)}</i>`);
      await contar(env, 'foto_entendida', p.id, 1);
      return mensajeCliente({ ...m, id: m.id + ':f', type: 'text', text: { body: comoTexto } }, contactos, c, env);
    };
    const quizaAbono = (c.abonoActivo || p.quiere_abono) && p.estado !== 'CHAT' && p.abono !== 'PAGADO' && !FINALES.has(p.estado);
    if (leyenda && !quizaAbono) {
      await env.DB.prepare(`UPDATE mensajes SET texto='[Mandó una foto]' WHERE wa_id=? AND sentido='in'`).bind(m.id).run();
      return mensajeCliente({ ...m, id: m.id + ':c', type: 'text', text: { body: leyenda } }, contactos, c, env);
    }
    if (p.estado === 'CHAT' && (await infoWeb(c, env, p, n))) {
      await programarSeguimiento(env, p);
      return;
    }
    const puedeSerAbono = (c.abonoActivo || p.quiere_abono) && p.estado !== 'CHAT' && p.abono !== 'PAGADO' && !FINALES.has(p.estado);
    if (puedeSerAbono) {
      const yaTenia = p.abono === 'COMPROBANTE';
      await actualizar(env, p.id, { abono: 'COMPROBANTE' });
      p.abono = 'COMPROBANTE';
      await renombrar(c, env, p);
      await linea(c, env, p, `💵 ¿Es el comprobante del abono? Revisa tu cuenta y confirma:`, {
        reply_markup: { inline_keyboard: [[{ text: '💵 Abono recibido', callback_data: `abono_ok:${p.id}` }, { text: '🚫 No sirve', callback_data: `abono_malo:${p.id}` }]] },
      });
      await hoja(c, env, p, { abono: 'COMPROBANTE' });
      const conDescuento = !!p.quiere_abono;
      const obligatorio = !!marcaTiempo(p, 'ABONO_OBLIGATORIO');
      const rev = await revisarComprobanteIA(c, env, p, m, bajadaFoto);
      if (rev && rev.noEs) {
        await actualizar(env, p.id, { abono: yaTenia ? 'COMPROBANTE' : (p.quiere_abono ? 'QUIERE' : '') }); p.abono = yaTenia ? 'COMPROBANTE' : (p.quiere_abono ? 'QUIERE' : '');
        await linea(c, env, p, `🤖 La IA dice que la foto no es un comprobante de transferencia. No la tomé como abono.`);
        const r = await entenderFoto();
        if (r !== null) return r;
        await atencion(c, env, p, true);
        return pedirTexto(c, env, p, 'imagen');
      }
      if (rev && rev.ok) {
        await actualizar(env, p.id, { abono: 'PAGADO' }); p.abono = 'PAGADO';
        await renombrar(c, env, p);
        await contar(env, 'abono', p.id, 1, p.id);
        await hoja(c, env, p, { abono: 'PAGADO' });
        await linea(c, env, p, `🤖 La IA revisó el comprobante: ${dinero(rev.monto)}, fecha ${esc(rev.leido.fecha)}, cuenta ${esc(rev.leido.cuenta_destino)}. Cuadra el monto, la fecha y la cuenta, así que lo di por pagado. Igual revisa tu cuenta: si no llegó, toca 🚫 No sirve.`);
        if (p.estado === 'CONFIRMADO' && !p.dropi_id) {
          await cancelarProgramados(env, p.id, ['despachar', 'abono_obligatorio']);
          if (await pedirCalle(c, env, p)) return;
          const rr = await waTexto(c, env, p, RESPUESTAS.comprobante_recibido(n));
          await despacharYa(c, env, p);
          return rr;
        }
      } else if (rev) {
        await linea(c, env, p, `🤖 La IA revisó la foto y algo no cuadra: ${esc(rev.problemas.join('; '))}. No la doy por pagada ni bajo el precio: revísala tú.`);
      }
      // Sin verificar, una foto nunca baja el precio ni despacha con descuento: espera tu revisión
      const listaParaDespachar = false;
      if (!obligatorio && conDescuento && p.estado === 'CONFIRMADO' && !p.dropi_id && p.abono !== 'PAGADO') {
        await urgente(c, env, p, 'mandó una foto del abono que no pude verificar: revísala y toca 💵 Abono recibido');
        return waTexto(c, env, p, RESPUESTAS.comprobante_en_revision(n));
      }
      if (obligatorio && p.estado === 'CONFIRMADO' && !p.dropi_id) {
        await urgente(c, env, p, 'mandó el comprobante del adelanto obligatorio: revisa tu cuenta y toca 💵 Abono recibido para despacharla');
        return waTexto(c, env, p, RESPUESTAS.comprobante_en_revision(n));
      }
      if (!yaTenia) await alerta(c, env, p, `💵 ${esc(nombreCorto(p.nombre))}${p.num ? ' (#' + p.num + ')' : ''} mandó una foto que puede ser el comprobante del abono.${listaParaDespachar ? ' La despacho ya con el descuento;' : ''} Revisa tu cuenta y toca 💵 o 🚫 en su tema.`, true);
      if (listaParaDespachar) {
        await cancelarProgramados(env, p.id, ['despachar']);
        const rr = await waTexto(c, env, p, RESPUESTAS.comprobante_recibido(n));
        await despacharYa(c, env, p);
        return rr;
      }
      if (conDescuento && ['PENDIENTE', 'SIN_RESPUESTA'].includes(p.estado)) return waBotones(c, env, p, RESPUESTAS.comprobante_pendiente(n, totalPagar(c, p)), BOTONES_PENDIENTE);
      if (p.dropi_id && !['creada', 'creando'].includes(p.dropi_id)) await urgente(c, env, p, `mandó un comprobante de abono, pero la orden ${p.dropi_id} ya estaba creada: si el pago llegó, ajusta en Dropi lo que se cobra`);
      return waTexto(c, env, p, RESPUESTAS.comprobante_revisar(n));
    }
    const entendida = await entenderFoto();
    if (entendida !== null) return entendida;
    await atencion(c, env, p, true);
    return pedirTexto(c, env, p, 'imagen');
  }
  if (tipo === 'audio' || tipo === 'video' || tipo === 'sticker') {
    await registrar(env, p, 'in', tipo, '', m.id);
    const d = await destino(c, env, p);
    let ok = false, bajadaAudio = null;
    if (tipo !== 'sticker') {
      try {
        const f = await waDescargar(c, m[tipo].id);
        if (tipo === 'audio') bajadaAudio = f;
        const voz = tipo === 'audio';
        const r = await tgArchivo(c, voz ? 'sendVoice' : 'sendVideo', voz ? 'voice' : 'video', f.bytes, f.mime, voz ? 'nota.ogg' : 'video.mp4', { ...d, caption: `👤 ${n}` });
        ok = !!r.ok;
      } catch (_) {}
    }
    if (!ok) await linea(c, env, p, `👤 <b>${esc(n)}</b> mandó ${tipo === 'audio' ? 'una nota de voz' : tipo === 'video' ? 'un video o GIF' : 'un sticker'}.`);
    if (enPausa) return pausaAviso(c, env, p, tipo === 'audio' ? 'mandó una nota de voz' : tipo === 'video' ? 'mandó un video' : 'mandó un sticker');
    if (tipo === 'audio' && bajadaAudio) {
      const dicho = await transcribirAudio(c, env, p, bajadaAudio);
      if (dicho) {
        await env.DB.prepare(`UPDATE mensajes SET texto=? WHERE wa_id=? AND sentido='in'`).bind(`[nota de voz] ${dicho}`.slice(0, 1000), m.id).run();
        await linea(c, env, p, `🎤 Dijo: <i>${esc(dicho.slice(0, 600))}</i>`);
        return mensajeCliente({ ...m, id: m.id + ':a', type: 'text', text: { body: dicho } }, contactos, c, env);
      }
    }
    if (p.estado === 'CHAT' && (await infoWeb(c, env, p, n))) {
      if (tipo === 'audio') await atencion(c, env, p, true);
      await programarSeguimiento(env, p);
      return;
    }
    const pendienteMedia = p.estado === 'PENDIENTE' || p.estado === 'SIN_RESPUESTA';
    if (tipo === 'audio' || (tipo === 'video' && !pendienteMedia)) await atencion(c, env, p, true);
    if (tipo === 'sticker' && !pendienteMedia) return;
    return pedirTexto(c, env, p, tipo === 'audio' ? 'audio' : 'otro');
  }
  if (tipo === 'location') {
    const l = m.location || {};
    await registrar(env, p, 'in', 'ubicacion', `[Mandó su ubicación de Google Maps${l.address ? ': ' + String(l.address).slice(0, 150) : ''}]`, m.id);
    const d = await destino(c, env, p);
    await linea(c, env, p, `👤 <b>${esc(n)}</b> mandó su ubicación${l.address ? ': ' + esc(l.address) : ''}`);
    await tg(c, 'sendLocation', { ...d, latitude: l.latitude, longitude: l.longitude });
    await hoja(c, env, p, { nota: `Ubicación: https://maps.google.com/?q=${l.latitude},${l.longitude}` });
    await atencion(c, env, p, true);
    if (enPausa) return;
    return waTexto(c, env, p, RESPUESTAS.ubicacion(n));
  }
  if (tipo === 'reaction') {
    const emoji = (m.reaction && m.reaction.emoji) || '';
    await registrar(env, p, 'in', 'reaccion', emoji, m.id);
    await linea(c, env, p, `👤 <b>${esc(n)}</b> reaccionó con ${esc(emoji || '(nada)')}`);
    if (enPausa) return;
    const positiva = ['👍', '👍🏻', '👍🏼', '👍🏽', '👍🏾', '👍🏿', '👌', '✅', '🙏', '❤️', '❤'].includes(emoji);
    if (positiva && (p.estado === 'PENDIENTE' || p.estado === 'SIN_RESPUESTA')) return accionCliente('SI', c, env, p);
    if (positiva && p.estado === 'CAMBIO') return accionCliente((await propuestaGuardada(env, p)) ? 'CAMBIO_SI' : 'SI', c, env, p);
    return;
  }
  await registrar(env, p, 'in', tipo || 'otro', '', m.id);
  await linea(c, env, p, `👤 <b>${esc(n)}</b> mandó algo que no sé mostrar (${esc(tipo)}).`);
  if (enPausa) return pausaAviso(c, env, p, 'mandó algo');
  await atencion(c, env, p, true);
  return pedirTexto(c, env, p, 'otro');
}

async function ofrecerDescuento(c, env, p, texto) {
  const n = p.primer_nombre;
  const t = monto(p.total), d = Number(c.DESCUENTO_PRECIO) || 0;
  if (enCamino(p) || !(t > d) || !(d > 0) || marcaTiempo(p, 'DESC_OFRECIDO')) {
    await atencion(c, env, p, true, `le parece caro: ${texto}`);
    await linea(c, env, p, `💸 Le parece caro${marcaTiempo(p, 'DESC_OFRECIDO') ? ' (ya le ofrecí el descuento una vez)' : ''}. Háblale tú.`);
    return waTexto(c, env, p, RESPUESTAS.leido(n));
  }
  const nuevo = dinero(Math.round((t - d) * 100) / 100);
  await guardarMarca(env, p, 'DESC_OFRECIDO:' + ahora());
  await guardarAjuste(env, 'desc_precio:' + p.id, nuevo);
  await cancelarProgramados(env, p.id, ['recordatorio1', 'recordatorio2', 'sin_respuesta']);
  await linea(c, env, p, `💸 Le pareció caro. Le ofrecí dejarlo en ${esc(nuevo)} (antes ${esc(p.total)}).`);
  return waBotones(c, env, p, RESPUESTAS.precio_oferta(n, totalTexto(p.total), nuevo), BOTONES_PRECIO);
}

async function mensajeLanding(c, env, p, texto) {
  const n = p.primer_nombre;
  const pendiente = ['PENDIENTE', 'SIN_RESPUESTA'].includes(p.estado);
  if (FINALES.has(p.estado)) {
    await atencion(c, env, p, true, texto);
    return waTexto(c, env, p, RESPUESTAS.leido(n));
  }
  if (/abono/i.test(texto) && c.abonoActivo && p.abono !== 'PAGADO') {
    if (!p.quiere_abono || !p.abono) {
      const nuevo = p.abono === 'COMPROBANTE' ? 'COMPROBANTE' : 'QUIERE';
      await actualizar(env, p.id, { quiere_abono: 1, abono: nuevo });
      p.quiere_abono = 1; p.abono = nuevo;
      await renombrar(c, env, p);
      await hoja(c, env, p, { abono: nuevo });
    }
    const t = monto(p.total), a = Number(c.ABONO_MONTO), d = Number(c.ABONO_DESCUENTO);
    const resto = t != null ? dinero(Math.max(0, t - a - d)) : 'el resto';
    await linea(c, env, p, `💵 Escribió desde la página que quiere abonar. Le mandé los datos de la cuenta (no pasó por la IA).`);
    const info = `Hola ${n} 💖 ` + RESPUESTAS.abono_info(n, dinero(a), dinero(d), c, resto);
    if (pendiente) return waBotones(c, env, p, `${info}\n\n¿Confirmamos tu pedido de ${p.detalle}?`, BOTONES_PENDIENTE);
    return waTexto(c, env, p, info);
  }
  await linea(c, env, p, `📝 Escribió el mensaje automático de la página. Le respondí sin pasar por la IA.`);
  if (pendiente) return waBotones(c, env, p, RESPUESTAS.pedido_landing(n, p.detalle, totalPagar(c, p)), BOTONES_PENDIENTE);
  return waTexto(c, env, p, RESPUESTAS.ok(n));
}

async function pausaAviso(c, env, p, que) {
  await atencion(c, env, p, true, que);
}

// Reenvío de un pedido devuelto: si responde un sí claro, se confirma y se crea la orden nueva en Dropi;
// si responde otra cosa, el bot se calla y avisa a Joaquín.
async function respuestaReenvio(m, c, env, q, tel) {
  await usarProducto(c, env, q);
  const tipo = m.type;
  let texto = '';
  if (tipo === 'text') texto = (m.text && m.text.body) || '';
  else if (tipo === 'button') texto = (m.button && (m.button.text || m.button.payload)) || '';
  else if (tipo === 'interactive' && m.interactive && m.interactive.button_reply) texto = m.interactive.button_reply.title || '';
  await actualizar(env, q.id, { ultimo_msg_cliente: ahora() });
  q.ultimo_msg_cliente = ahora();
  await reabrirTopico(c, env, q);
  await registrar(env, q, 'in', tipo === 'text' ? 'texto' : tipo, texto, m.id);
  await linea(c, env, q, `👤 <b>${esc(q.primer_nombre || '')}:</b> ${esc(texto || '[' + tipo + ']')}`);
  await env.DB.prepare('DELETE FROM ajustes WHERE clave=?').bind('reenvio:' + tel).run();
  if (texto && siClaroReenvio(texto)) {
    await env.DB.prepare(`UPDATE pedidos SET dropi_id=NULL, guia=NULL, dropi_estado=NULL, dropi_check=NULL, ultimo_aviso='', cerrado=0, atencion=0 WHERE id=?`).bind(q.id).run();
    let r = (await pedidoPorId(env, q.id)) || q;
    await ponerEstado(c, env, r, 'CONFIRMADO', { confirmado_en: ahora(), atencion: 0 });
    r = (await pedidoPorId(env, q.id)) || r;
    await contar(env, 'reenvio', q.id, 1, q.id);
    if (await exigirAbono(c, env, r)) {
      await linea(c, env, r, '🔁 Aceptó el reenvío, pero su huella tiene muchas devoluciones: le pedí el abono antes de crear la orden.');
      return;
    }
    await linea(c, env, r, '🔁 Aceptó que le reenviemos el pedido: creo la orden nueva en Dropi.');
    await waTexto(c, env, r, RESPUESTAS.confirmado(r.primer_nombre, totalPagar(c, r)));
    await dropiDespachar(c, env, (await pedidoPorId(env, q.id)) || r, true);
    return;
  }
  await guardarMarca(env, q, 'PAUSA:' + ahora());
  await actualizar(env, q.id, { atencion: 1 });
  await urgente(c, env, q, 'respondió al reenvío y no fue un sí claro: te toca responderle');
}

// Un "sí" claro al reenvío: lo que el bot ya entiende como sí, o algo que empieza con sí y no trae pregunta ni condiciones.
function siClaroReenvio(texto) {
  if (interpretar(texto) === 'SI') return true;
  const t = String(texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  if (t.length > 80 || /[?¿]/.test(t)) return false;
  if (!/^(s+i+|claro|dale|de una|de ley|ok|bueno|listo|por favor|porfa)\b/.test(t)) return false;
  return !/\b(no|pero|cuando|cuanto|cambi|otra direccion|otro dia|despues|luego|mejor)\b/.test(t);
}

// Pedido devuelto: se le ofrece reenviarlo, una sola vez por número. Con la ventana de 24 h cerrada va con la
// plantilla aprobada "Ver mensaje" y el texto le llega cuando la toca. Su respuesta la toma respuestaReenvio.
async function ofrecerReenvio(c, env, p) {
  if (p.estado !== 'DEVUELTO' || !p.telefono || !telefonoEc(p.telefono) || p.num == null) return;
  if (/prueba|test/i.test(p.nombre || '') || (c.MI_WHATSAPP && soloNum(p.telefono) === soloNum(c.MI_WHATSAPP))) return;
  const yaOfrecido = 'reenvio_ofrecido:' + p.telefono;
  if (await ajuste(env, yaOfrecido)) return;
  const otro = await env.DB.prepare(`SELECT 1 FROM pedidos WHERE telefono=? AND id<>? AND estado NOT IN ('CHAT','CANCELADO','ENTREGADO','DEVUELTO') LIMIT 1`).bind(p.telefono, p.id).first();
  if (otro) return; // ya tiene otro pedido en curso
  const texto = RESPUESTAS.reenvio_oferta(p.primer_nombre, p.detalle);
  let r;
  if (ventanaAbierta(p)) r = await waTexto(c, env, p, texto);
  else {
    await programar(env, p, 'tuyo_pendiente', ahora() + 400 * 24 * H, { texto, bot: true });
    r = await waPlantilla(c, env, p, 'mensaje', [p.primer_nombre, p.detalle]);
  }
  if (!r || !r.ok) return;
  await guardarAjuste(env, yaOfrecido, String(ahora()));
  await guardarAjuste(env, 'reenvio:' + p.telefono, String(p.num));
  await linea(c, env, p, `🔁 Le ofrecí reenviarle el pedido (una sola vez). Si dice que sí, creo la orden nueva; si responde otra cosa, me callo y te aviso.`);
}

async function pausar(c, env, p, aMano) {
  await guardarMarca(env, p, 'PAUSA:' + ahora());
  await renombrar(c, env, p);
  await linea(c, env, p, `🤫 ${aMano ? 'Listo, el bot' : 'Le escribiste tú, así que el bot'} se calla en esta conversación: no le responde nada ni toca el pedido hasta que escribas /bot aquí o toques el botón. Los mensajes de ella te siguen llegando aquí.`, { reply_markup: { inline_keyboard: [[{ text: '▶️ Que el bot vuelva a responder', callback_data: `bot_on:${p.id}` }]] } });
}

async function despausar(c, env, p) {
  await quitarMarca(env, p, 'PAUSA');
  await renombrar(c, env, p);
  await linea(c, env, p, '▶️ El bot vuelve a responder en esta conversación.');
}

async function pedirTexto(c, env, p, variante) {
  if (p.ultimo_ack && ahora() - p.ultimo_ack < 5 * 60 * 1000) return;
  await actualizar(env, p.id, { ultimo_ack: ahora() });
  p.ultimo_ack = ahora();
  const n = p.primer_nombre;
  const texto = variante === 'audio' ? RESPUESTAS.no_audio(n) : variante === 'imagen' ? RESPUESTAS.foto(n) : RESPUESTAS.no_entiendo(n);
  if (p.estado === 'PENDIENTE' || p.estado === 'SIN_RESPUESTA') return waBotones(c, env, p, `${texto}\n\nSi tu pedido está bien así, confírmalo aquí:`, BOTONES_PENDIENTE);
  return waTexto(c, env, p, texto);
}

// Un pedido de la web llegó con el celular mal escrito (por ejemplo, cortado a 7 dígitos) y ella escribe por WhatsApp
// desde un número que coincide: se une el pedido a ese número y sigue la confirmación normal.
async function unirTelefonoMalo(c, env, tel) {
  const r = await env.DB.prepare(`SELECT * FROM pedidos WHERE estado='SIN_WHATSAPP' AND cerrado=0 AND creado_en>=? ORDER BY creado_en DESC LIMIT 50`).bind(ahora() - 72 * H).all();
  const candidatos = (r.results || []).filter((x) => telefonoParecido(x.telefono_original, tel));
  if (candidatos.length !== 1) return null;
  const p = candidatos[0];
  await actualizar(env, p.id, { telefono: tel, estado: 'PENDIENTE' });
  p.telefono = tel; p.estado = 'PENDIENTE';
  await contar(env, 'telefono_corregido', p.id, 1, p.id);
  await linea(c, env, p, `📱 Escribió por WhatsApp desde ${esc(telBonito(tel))}, que coincide con el celular mal escrito del pedido («${esc(p.telefono_original)}»). Uní el pedido a este número.`);
  await hoja(c, env, p, { telefono: '0' + tel.slice(3) });
  await programar(env, p, 'confirmar', ahora() + 60 * 1000);
  return p;
}

async function chatSuelto(c, env, tel, nombrePerfil) {
  const p = {
    id: `chat-${tel}-${ahora()}`, num: null, nombre: nombrePerfil || telBonito(tel), primer_nombre: nombreDePerfil(nombrePerfil || ''),
    telefono: tel, telefono_original: telBonito(tel), ciudad: '', direccion: '', detalle: 'sin pedido', total: '',
    quiere_abono: 0, estado: 'CHAT', abono: '', topic_id: null, card_msg_id: null, creado_en: ahora(), atencion: 1, cerrado: 0,
  };
  if (!nombrePerfil) p.primer_nombre = 'amiga';
  await env.DB.prepare(`INSERT INTO pedidos (id,num,nombre,primer_nombre,telefono,telefono_original,ciudad,direccion,detalle,total,quiere_abono,estado,abono,creado_en,recordatorios,atencion,cerrado,ultimo_aviso)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,1,0,'')`)
    .bind(p.id, null, p.nombre, p.primer_nombre, p.telefono, p.telefono_original, '', '', p.detalle, '', 0, 'CHAT', '', p.creado_en).run();
  await crearTopico(c, env, p);
  await linea(c, env, p, `💬 Escribió alguien sin pedido abierto (${esc(telBonito(tel))}). Lo que escribas aquí se le manda por WhatsApp.`);
  return p;
}

async function accionCliente(payload, c, env, p) {
  await usarProducto(c, env, p);
  const n = p.primer_nombre;
  if (/^PROV:/i.test(String(payload || ''))) return elegirProvincia(c, env, p, String(payload).slice(5));
  switch (String(payload || '').toUpperCase()) {
    case 'SI':
      if (p.estado === 'CAMBIO') return revisarCambio(c, env, p);
      if (['PENDIENTE', 'SIN_RESPUESTA'].includes(p.estado) && marcaTiempo(p, 'DUP') && !marcaTiempo(p, 'DUP_OK')) return preguntarDuplicado(c, env, p);
      if (['PENDIENTE', 'SIN_RESPUESTA'].includes(p.estado)) return confirmarPedido(c, env, p);
      await linea(c, env, p, `ℹ️ Tocó "Sí" pero el pedido ya estaba ${esc(p.estado.toLowerCase())}.`);
      return;
    case 'CAMBIO_SI': {
      if (p.estado !== 'CAMBIO') {
        await linea(c, env, p, `ℹ️ Tocó "Sí, así está bien" pero el pedido ya estaba ${esc(p.estado.toLowerCase())}.`);
        return waTexto(c, env, p, RESPUESTAS.gracias(n));
      }
      const x = await propuestaGuardada(env, p);
      if (x && (x.otro || x.sin_precio)) return revisarCambio(c, env, p);
      if (x) await aplicarPropuesta(c, env, p, x, false);
      return confirmarPedido(c, env, p);
    }
    case 'CAMBIO_NO':
      if (FINALES.has(p.estado)) {
        await linea(c, env, p, `ℹ️ Tocó «No, corregir» de un mensaje anterior, pero el pedido ya está ${esc(p.estado.toLowerCase())}.`);
        return;
      }
      if (cambioLoHagoYo(p)) {
        await borrarPropuesta(env, p);
        await linea(c, env, p, `✏️ Dijo que así no está bien. Le pedí que escriba cómo debe quedar.`);
      } else {
        await linea(c, env, p, `✏️ Tocó «No, corregir» de un mensaje anterior. Le pedí que escriba cómo debe quedar.`);
      }
      await esperarCambio(env, p);
      return waTexto(c, env, p, RESPUESTAS.corregir_otra_vez(n));
    case 'CAMBIAR':
    case 'NOVEDAD_CAMBIAR':
      if (FINALES.has(p.estado)) {
        await atencion(c, env, p, true, `quiere cambiar algo y el pedido ya está ${p.estado.toLowerCase()}`);
        return waTexto(c, env, p, RESPUESTAS.leido(n));
      }
      await cancelarProgramados(env, p.id, ['recordatorio1', 'recordatorio2', 'sin_respuesta']);
      if (cambioLoHagoYo(p)) {
        if (p.estado !== 'CAMBIO') await ponerEstado(c, env, p, 'CAMBIO');
        await hoja(c, env, p, { estado: 'CAMBIO' });
        await linea(c, env, p, `✏️ Quiere cambiar algo. Espero a que diga qué; si es la dirección, la ciudad, el teléfono o la cantidad, lo arreglo yo.`);
      } else {
        await linea(c, env, p, `✏️ Quiere cambiar algo. Espero a que diga qué y te paso exactamente qué cambiar en Dropi.`);
      }
      await esperarCambio(env, p);
      return waTexto(c, env, p, payload === 'CAMBIAR' && !enCamino(p) ? RESPUESTAS.cambiar(n) : RESPUESTAS.novedad_cambiar(n));
    case 'CANCELAR':
      if (FINALES.has(p.estado)) return;
      if (!enCamino(p)) {
        await linea(c, env, p, `🟠 Tocó «Cancelar». Le pregunté si está segura y le ofrecí arreglar lo que necesite.`);
        return waBotones(c, env, p, RESPUESTAS.cancelar_retener(n), BOTONES_CANCELAR);
      }
    // falls through
    case 'DUP_DOS':
      if (!['PENDIENTE', 'SIN_RESPUESTA'].includes(p.estado)) return;
      await quitarMarca(env, p, 'DUP');
      await guardarMarca(env, p, 'DUP_OK:' + ahora());
      await linea(c, env, p, `👍 Dice que quiere los dos pedidos.`);
      await waTexto(c, env, p, RESPUESTAS.duplicado_dos(n));
      return confirmarPedido(c, env, p);
    case 'DUP_ERROR':
      if (FINALES.has(p.estado) || enCamino(p) || (p.dropi_id && !['creada', 'creando'].includes(p.dropi_id))) return;
      await cancelarProgramados(env, p.id);
      await ponerEstado(c, env, p, 'CANCELADO', { atencion: 0 });
      await contar(env, 'duplicado_evitado', p.id, 1, p.id);
      await linea(c, env, p, `🔴 Dijo que este pedido fue un error (repetido). Lo cancelé; el otro sigue normal.`);
      await hoja(c, env, p, { estado: 'CANCELADO', nota: 'Pedido repetido' });
      await waTexto(c, env, p, RESPUESTAS.duplicado_error(n));
      return cerrarTopico(c, env, p);
    case 'OFICINA_SI':
      if (FINALES.has(p.estado) || p.dropi_id) return;
      await guardarMarca(env, p, 'OFICINA:' + ahora());
      await hoja(c, env, p, { nota: 'Retira en oficina (sin cobertura a domicilio)' });
      await linea(c, env, p, `🏢 Acepta retirar en la oficina de la transportadora. Dropi no deja elegir retiro en oficina por API: créala tú en Dropi con entrega en oficina y escribe aquí /orden NÚMERO.`);
      await urgente(c, env, p, 'crear la orden con retiro en oficina');
      return waTexto(c, env, p, RESPUESTAS.oficina_si(n));
    case 'OFICINA_NO':
      if (FINALES.has(p.estado) || p.dropi_id) return;
      await atencion(c, env, p, true, 'no hay cobertura a domicilio y no puede retirar en oficina');
      await linea(c, env, p, `🏢 No puede retirar en oficina y en su ciudad no hay entrega a domicilio. Decide tú: llamarla o cancelar.`);
      return waTexto(c, env, p, RESPUESTAS.oficina_no(n));
    case 'ABONAR_SI':
      await linea(c, env, p, `💵 Aceptó abonar. Espero el comprobante.`);
      return waTexto(c, env, p, RESPUESTAS.abono_si(n));
    case 'NO_ABONO':
      if (marcaTiempo(p, 'ABONO_OBLIGATORIO') && !p.dropi_id) {
        await urgente(c, env, p, 'no quiere hacer el adelanto obligatorio');
        return waTexto(c, env, p, RESPUESTAS.abono_obligatorio_no(n, dinero(Number(c.ABONO_MONTO))));
      }
      return sinAbono(c, env, p);
    case 'CANCELAR_SI':
      if (FINALES.has(p.estado)) return;
      if (enCamino(p)) {
        const ya = await env.DB.prepare(`SELECT COUNT(*) n FROM mensajes WHERE pedido_id=? AND sentido='out' AND texto=? AND creado_en>?`).bind(p.id, RESPUESTAS.cancelar_en_camino(n), ahora() - 12 * H).first();
        if (ya && ya.n) return;
        await guardarMarca(env, p, 'CANCELAR_EN_CAMINO');
        await linea(c, env, p, `🔴 Quiere cancelar, pero el paquete ya salió${p.guia ? ' (guía ' + esc(p.guia) + ')' : ''}. Háblale para intentar salvar la venta; si insiste, pide la devolución en Dropi.`);
        await hoja(c, env, p, { nota: 'Quiere cancelar, pero el paquete ya salió' });
        await urgente(c, env, p, 'quiere cancelar y el paquete ya salió');
        return waTexto(c, env, p, RESPUESTAS.cancelar_en_camino(n));
      }
      await cancelarProgramados(env, p.id);
      await ponerEstado(c, env, p, 'CANCELADO', { atencion: 0 });
      await linea(c, env, p, `🔴 Canceló su pedido · ${fmtHora(ahora())}`);
      // Antes de que salga: es un flete de devolución que no se pierde
      if (!p.guia && (p.confirmado_en || p.dropi_id)) await contar(env, 'cancelacion_a_tiempo', p.id, 1, p.id);
      await hoja(c, env, p, { estado: 'CANCELADO' });
      await waTexto(c, env, p, RESPUESTAS.cancelado(n));
      if (p.dropi_id) return avisoDropiCancelar(c, env, p);
      return cerrarTopico(c, env, p);
    case 'REPARTO_SI':
      if (p.estado !== 'EN_REPARTO') {
        await linea(c, env, p, `ℹ️ Tocó «Sí, estaré» de un aviso anterior; el pedido está ${esc(p.estado.toLowerCase())}.`);
        return waTexto(c, env, p, RESPUESTAS.gracias(n));
      }
      await linea(c, env, p, `🏠 Dice que sí estará en casa.`);
      await contar(env, 'si_estoy', p.id, 1, p.id + ':' + diaEc(ahora()));
      return waTexto(c, env, p, RESPUESTAS.reparto_si(n));
    case 'REPARTO_NO':
      if (!enCamino(p)) {
        await linea(c, env, p, `ℹ️ Tocó «Hoy no puedo» de un aviso anterior; el pedido está ${esc(p.estado.toLowerCase())}.`);
        return waTexto(c, env, p, RESPUESTAS.gracias(n));
      }
      await linea(c, env, p, `🚫 Hoy no puede recibir. Le ofrecí: otra persona, otro día o retirar en oficina.`);
      await hoja(c, env, p, { nota: 'Hoy no puede recibir' });
      await urgente(c, env, p, 'hoy no puede recibir el paquete');
      return waBotones(c, env, p, RESPUESTAS.reparto_opciones(n), [['REP_OTRA', 'Recibe otra persona'], ['REP_DIA', 'Otro día'], ['REP_OFICINA', 'Lo retiro en oficina']]);
    case 'REP_OTRA':
    case 'REP_DIA':
      if (!enCamino(p)) return waTexto(c, env, p, RESPUESTAS.gracias(n));
      await guardarMarca(env, p, 'REP_PIDE:' + ahora());
      await guardarAjuste(env, 'rep_pide:' + p.id, String(payload).toUpperCase() === 'REP_OTRA' ? 'otra' : 'dia');
      return waTexto(c, env, p, String(payload).toUpperCase() === 'REP_OTRA' ? RESPUESTAS.reparto_otra(n) : RESPUESTAS.reparto_dia(n));
    case 'REP_OFICINA': {
      if (!enCamino(p)) return waTexto(c, env, p, RESPUESTAS.gracias(n));
      const previa = sinProductos(await propuestaGuardada(env, p)) || {};
      await avisarCambioDropi(c, env, p, { ...previa, otro: 'Cliente retira en oficina' }, `🏢 Hoy no puede recibir y prefiere retirar en la oficina{guia}. Pásalo antes de que salga el motorizado{orden}:`);
      await contar(env, 'no_estoy', p.id, 1, p.id);
      return waTexto(c, env, p, RESPUESTAS.nov_retira(n));
    }
    case 'NOV_RETIRA':
    case 'NOV_DOMICILIO':
    case 'NOV_OTRO_DIA': {
      if (p.estado !== 'NOVEDAD') return waTexto(c, env, p, RESPUESTAS.gracias(n));
      const tipoBoton = String(payload).toUpperCase();
      if (tipoBoton === 'NOV_OTRO_DIA') {
        await pedirReintento(c, env, p);
        await urgente(c, env, p, 'puede recibir otro día: soluciona la novedad en Dropi');
        return waTexto(c, env, p, RESPUESTAS.novedad_si(n, totalPagar(c, p)));
      }
      const previa = sinProductos(await propuestaGuardada(env, p)) || {};
      const x = tipoBoton === 'NOV_RETIRA'
        ? { ...previa, otro: 'Cliente retira en oficina' }
        : { ...previa, direccion: previa.direccion || p.direccion, otro: 'Entregar a domicilio' };
      await avisarCambioDropi(c, env, p, x, tipoBoton === 'NOV_RETIRA' ? `🏢 Dice que lo retira en la oficina{guia}. Soluciona la novedad en Dropi{orden}:` : `🏠 Quiere que se lo lleven a la casa{guia}. Soluciona la novedad en Dropi{orden}:`);
      await urgente(c, env, p, 'respondió a la novedad: soluciónala en Dropi');
      return waTexto(c, env, p, tipoBoton === 'NOV_RETIRA' ? RESPUESTAS.nov_retira(n) : RESPUESTAS.nov_domicilio(n, x.direccion || 'tu dirección'));
    }
    case 'NOVEDAD_SI':
      if (p.estado !== 'NOVEDAD') {
        await linea(c, env, p, `ℹ️ Tocó «Sí, mañana» de un aviso anterior; el pedido está ${esc(p.estado.toLowerCase())}.`);
        return waTexto(c, env, p, RESPUESTAS.gracias(n));
      }
      await hoja(c, env, p, { nota: 'Pide nuevo intento' });
      await pedirReintento(c, env, p);
      await urgente(c, env, p, 'puede recibir: soluciona la novedad en Dropi pidiendo otro intento');
      return waTexto(c, env, p, RESPUESTAS.novedad_si(n, totalPagar(c, p)));
    case 'VER_MENSAJE':
      return;
    case 'CONTACTO_SI':
      await atencion(c, env, p, true);
      await linea(c, env, p, `🟢 Respondió: ya puedes escribirle lo que necesites aquí.`);
      return;
    case 'DESC_SI': {
      const nuevo = await ajuste(env, 'desc_precio:' + p.id);
      if (!nuevo || FINALES.has(p.estado) || enCamino(p)) {
        await linea(c, env, p, `ℹ️ Tocó «Sí, lo quiero» del descuento, pero el pedido está ${esc(p.estado.toLowerCase())}.`);
        return waTexto(c, env, p, RESPUESTAS.gracias(n));
      }
      if (p.total !== nuevo) {
        const antes = p.total;
        await actualizar(env, p.id, { total: nuevo });
        p.total = nuevo;
        await env.DB.prepare('DELETE FROM ajustes WHERE clave=?').bind('total_raro:' + p.id).run();
        await hoja(c, env, p, { total: nuevo, nota: `Descuento por precio: ${antes} → ${nuevo}` });
        await refrescarTarjeta(c, env, p);
        await linea(c, env, p, `💸 Aceptó el descuento: ahora paga ${esc(nuevo)} (antes ${esc(antes)}).`);
        if (p.dropi_id && !['creada', 'creando'].includes(p.dropi_id)) await urgente(c, env, p, `aceptó el descuento: cambia el total en Dropi (orden ${p.dropi_id}) a ${nuevo}`);
      }
      if (['PENDIENTE', 'SIN_RESPUESTA'].includes(p.estado)) return confirmarPedido(c, env, p);
      if (p.estado === 'CAMBIO') return revisarCambio(c, env, p);
      return waTexto(c, env, p, RESPUESTAS.precio_aceptado(n, totalPagar(c, p)));
    }
    case 'ABONAR':
      if (!['PENDIENTE', 'SIN_RESPUESTA'].includes(p.estado)) {
        await linea(c, env, p, `ℹ️ Tocó «Abonar» de un mensaje anterior; el pedido está ${esc(p.estado.toLowerCase())}.`);
        return waTexto(c, env, p, RESPUESTAS.gracias(n));
      }
      await actualizar(env, p.id, { quiere_abono: 1, abono: p.abono === 'COMPROBANTE' ? 'COMPROBANTE' : 'QUIERE' });
      p.quiere_abono = 1; p.abono = p.abono === 'COMPROBANTE' ? 'COMPROBANTE' : 'QUIERE';
      await hoja(c, env, p, { abono: p.abono });
      return confirmarPedido(c, env, p);
    case 'MANTENER':
      if (['PENDIENTE', 'SIN_RESPUESTA'].includes(p.estado)) return confirmarPedido(c, env, p);
      if (p.estado === 'CAMBIO') return revisarCambio(c, env, p);
      await linea(c, env, p, `🟢 Decidió mantener el pedido.`);
      return waTexto(c, env, p, RESPUESTAS.mantener(n));
    default:
      await atencion(c, env, p, true);
      await linea(c, env, p, `❓ Tocó un botón que no reconozco (${esc(payload)}).`);
  }
}

async function elegirProvincia(c, env, p, dep) {
  const provincia = String(dep || '').trim().slice(0, 60);
  const espera = await env.DB.prepare(`SELECT id FROM outbox WHERE pedido_id=? AND tipo='provincia_espera'`).bind(p.id).first();
  if (!provincia || p.dropi_id || FINALES.has(p.estado) || enCamino(p) || (!espera && p.estado !== 'CONFIRMADO')) {
    await linea(c, env, p, `ℹ️ Dijo que es de ${esc(cap(provincia))}, pero la orden ya no estaba esperando eso.`);
    return waTexto(c, env, p, RESPUESTAS.ok(p.primer_nombre));
  }
  await actualizar(env, p.id, { provincia }); p.provincia = provincia;
  await cancelarProgramados(env, p.id, ['provincia_espera', 'provincia_pregunta']);
  await hoja(c, env, p, { provincia });
  await linea(c, env, p, `📍 Dijo que es de ${esc(cap(provincia))}. Creo la orden.`);
  await prepararDespacho(c, env, p, true);
  await seguro(() => dropiDespachar(c, env, p, true), c, env, 'despacho en Dropi');
  const confirmo = p.dropi_id && p.dropi_id !== 'creando' ? await confirmarTrasOrden(c, env, p, '') : false;
  if (!confirmo) await waTexto(c, env, p, RESPUESTAS.ok(p.primer_nombre));
}

async function provinciaEscrita(env, p, texto) {
  if (p.dropi_id) return null;
  const espera = await env.DB.prepare(`SELECT datos FROM outbox WHERE pedido_id=? AND tipo='provincia_espera'`).bind(p.id).first();
  if (!espera) return null;
  let provincias = [];
  try { provincias = JSON.parse(espera.datos || '{}').provincias || []; } catch (_) {}
  const t = ' ' + sinAcentos(texto).replace(/[^A-Z ]+/g, ' ') + ' ';
  const coincide = (x) => {
    const nombre = sinAcentos(x).replace(/[^A-Z ]+/g, ' ').trim();
    if (t.includes(' ' + nombre + ' ')) return true;
    return nombre.split(/\s+/).some((w) => w.length >= 5 && t.includes(' ' + w + ' ') && provincias.filter((y) => sinAcentos(y).includes(w)).length === 1);
  };
  const hay = provincias.filter(coincide);
  return hay.length === 1 ? hay[0] : null;
}

async function estadoMensaje(s, c, env) {
  if (s.status !== 'failed') return;
  const tel = s.recipient_id;
  const err = (s.errors && s.errors[0]) || {};
  const fila = s.id ? await env.DB.prepare('SELECT texto, pedido_id FROM mensajes WHERE wa_id IN (?, ?) ORDER BY creado_en DESC').bind(s.id, s.alt || s.id).first() : null;
  const p = (fila && fila.pedido_id ? await pedidoPorId(env, fila.pedido_id) : null) || (tel ? await pedidoActivo(env, tel) : null);
  if (!p) return;
  const motivo = motivoWA(err.code, err);
  const perdido = fila && fila.texto ? String(fila.texto).replace(/\n\[[^\]]*\]$/, '') : '';
  await linea(c, env, p, `⛔ WhatsApp no pudo entregar el mensaje: ${esc(motivo)}${perdido ? `\n\n<i>${esc(perdido.slice(0, 500))}</i>\n\nToca el botón y se abre tu WhatsApp con el mensaje listo.` : ''}`, botonWa(p, perdido));
  if (Number(err.code) === 131026) await marcarSinWhatsApp(c, env, p);
  if (sinSaldo(err.code, err.message)) await avisoSaldo(c, env);
}

async function marcarSinWhatsApp(c, env, p) {
  if (p.estado !== 'PENDIENTE') return;
  await cancelarProgramados(env, p.id, ['recordatorio1', 'recordatorio2', 'sin_respuesta']);
  await ponerEstado(c, env, p, 'SIN_WHATSAPP', { atencion: 1 });
  await hoja(c, env, p, { estado: 'SIN_WHATSAPP' });
  await linea(c, env, p, `📵 Este número no tiene WhatsApp. Hay que confirmar por llamada.`);
}

function enCamino(p) {
  return ['DESPACHADO', 'EN_REPARTO', 'NOVEDAD'].includes(p.estado);
}

function cambioLoHagoYo(p) {
  return !p.dropi_id && ['PENDIENTE', 'SIN_RESPUESTA', 'CAMBIO', 'SIN_WHATSAPP'].includes(p.estado);
}

async function avisoDropiCancelar(c, env, p) {
  const num = p.dropi_id && p.dropi_id !== 'creada' ? ` (${esc(p.dropi_id)})` : '';
  await linea(c, env, p, `🧾 Ojo: la orden sigue creada en Dropi${num} y todavía no tiene guía. Dropi no deja cancelar por API, así que cancélala tú allá antes de que la despachen. Cuando Dropi la marque cancelada cierro este tema solo; si no, escribe /cerrar.`);
  await urgente(c, env, p, `canceló y la orden${num} sigue en Dropi: cancélala allá`);
}

function precios(c, soloPacks) {
  const out = {};
  for (const fuente of soloPacks ? [c.PRECIOS] : [c.PRECIOS, c.PRECIOS_EXTRA]) {
    try {
      const j = JSON.parse(fuente || '{}');
      for (const k of Object.keys(j)) { const v = Number(j[k]); if (v > 0 && !out[String(Number(k))]) out[String(Number(k))] = v; }
    } catch (_) {}
  }
  return out;
}

function catalogoExtras(c) {
  try {
    const j = JSON.parse(c.EXTRAS || '{}');
    const out = {};
    for (const [k, v] of Object.entries(j || {})) {
      const precio = Number(v && v.precio);
      if (precio > 0) out[String(k).toLowerCase()] = { id: Number(v.id) || null, nombre: String(v.nombre || k), precio };
    }
    return out;
  } catch (_) { return {}; }
}

function extrasValidos(c, lista) {
  const cat = catalogoExtras(c), vistos = new Set();
  return (Array.isArray(lista) ? lista : [])
    .map((x) => String(x && typeof x === 'object' ? x.clave : x || '').trim().toLowerCase())
    .filter((k) => cat[k] && !vistos.has(k) && vistos.add(k));
}

async function extrasDe(env, p) {
  try { const j = JSON.parse((await ajuste(env, 'extras:' + p.id)) || '[]'); return Array.isArray(j) ? j : []; } catch (_) { return []; }
}

function textoExtras(c, extras) {
  const cat = catalogoExtras(c);
  return (extras || []).filter((k) => cat[k]).map((k) => cat[k].nombre).join(' + ');
}

function conExtras(c, base, extras) {
  const t = textoExtras(c, extras);
  return t ? `${base} + ${t}` : base;
}

function extrasMencionados(c, texto, actuales) {
  const t = sinAcentos(texto);
  if (!t) return [];
  const cat = catalogoExtras(c);
  return (actuales || []).filter((k) => cat[k] && [k, cat[k].nombre.split(' ')[0]].some((palabra) => t.includes(sinAcentos(palabra).slice(0, 6))));
}

function extrasDeTexto(c, texto) {
  const t = String(texto == null ? '' : texto).trim();
  if (!/^\d+\s*(unidad|unidades)?(\s*\+.*)?$/i.test(t)) return null;
  const cat = catalogoExtras(c), out = [];
  for (const parte of t.split('+').slice(1)) for (const k of extrasMencionados(c, parte, Object.keys(cat))) if (!out.includes(k)) out.push(k);
  return out;
}

function productoBase(detalle) {
  return productoDe(detalle).split(' + ')[0].trim();
}

function paqueteHoja(c, cant, extras) {
  return conExtras(c, nombrePaquete(cant), extras);
}

function extrasPorTotal(c, cant, total) {
  if (!cant || total == null || !precios(c)[String(cant)]) return null;
  if (descuentoDe(c, cant, [], total) != null) return null;
  const claves = Object.keys(catalogoExtras(c));
  const hallados = [];
  for (let m = 1; m < 1 << claves.length; m++) {
    const sub = claves.filter((_, i) => m & (1 << i));
    if (descuentoDe(c, cant, sub, total) != null) hallados.push(sub);
  }
  return hallados.length === 1 ? hallados[0] : null;
}

function porcentajesValidos(c) {
  const web = String(c.DESCUENTOS_WEB || '').split(/[,\s]+/).map(Number).filter((n) => n > 0 && n < 100);
  return [0, ...new Set([...web, 5, 10])];
}

function totalEsperado(c, cant, extras, pct) {
  const base = precios(c)[String(cant)];
  if (!base) return null;
  const cat = catalogoExtras(c);
  const sub = base + (extras || []).reduce((s, k) => s + (cat[k] ? cat[k].precio : 0), 0);
  return Math.round((sub * (100 - (Number(pct) || 0)) / 100 + 1e-8) * 100) / 100;
}

function descuentoDe(c, cant, extras, pagaba) {
  if (pagaba == null) return null;
  for (const pct of porcentajesValidos(c)) {
    const t = totalEsperado(c, cant, extras, pct);
    if (t != null && Math.abs(t - pagaba) < 0.011) return pct;
  }
  return null;
}

function repartirTotal(c, total, cant, extras) {
  const cat = catalogoExtras(c);
  const lineas = [{ id: Number(c.DROPI_PRODUCTO_ID), cantidad: cant, valor: precios(c)[String(cant)] || null, variacion: c.DROPI_VARIACION_ID }];
  for (const k of extras || []) if (cat[k] && cat[k].id) lineas.push({ id: cat[k].id, cantidad: 1, valor: cat[k].precio });
  const piso = (v) => Math.floor(v * 100 + 1e-6) / 100;
  const armar = (l, precio) => {
    const o = { id: l.id, price: precio, quantity: l.cantidad };
    if (l.variacion) o.variation_id = Number(l.variacion);
    return o;
  };
  if (lineas.length === 1) return [armar(lineas[0], piso(total / cant))];
  const valorExtras = lineas.slice(1).reduce((s, l) => s + l.valor, 0);
  let factor = 1;
  if (lineas[0].valor) {
    const pct = descuentoDe(c, cant, extras, total);
    factor = pct != null ? (100 - pct) / 100 : total / (lineas[0].valor + valorExtras);
  } else {
    lineas[0].valor = total - valorExtras;
    if (!(lineas[0].valor > 0)) return null;
  }
  const unitarios = lineas.map((l) => piso((l.valor * factor) / l.cantidad));
  const resto = Math.round((total - lineas.reduce((s, l, i) => s + unitarios[i] * l.cantidad, 0)) * 100);
  if (resto !== 0) {
    const i = lineas.map((l) => l.cantidad).lastIndexOf(1);
    if (i >= 0 && unitarios[i] * 100 + resto > 0) unitarios[i] = Math.round(unitarios[i] * 100 + resto) / 100;
    else if (resto < 0) return null;
  }
  return lineas.map((l, i) => armar(l, unitarios[i]));
}

function nombrePaquete(k) {
  return `${k} ${k === 1 ? 'unidad' : 'unidades'}`;
}

function productoDe(detalle) {
  const t = String(detalle || '').trim();
  const sin = t.replace(/^\s*\d+\s+unidad(es)?\s+de\s+/i, '').trim();
  return sin && sin !== t ? sin : '';
}

function cantidadDe(detalle) {
  return Number((String(detalle || '').match(/(\d+)\s*unidad/i) || [])[1] || 0);
}

function totalNuevo(c, p, cant, extrasNuevos) {
  const actuales = p._extras || [];
  const cantAct = cantidadDe(p.detalle);
  if (!cantAct) return null;
  const pct = descuentoDe(c, cantAct, actuales, monto(p.total));
  if (pct == null) return null;
  const t = totalEsperado(c, cant, extrasNuevos || actuales, pct);
  return t != null ? dinero(t) : null;
}

function telActual(p) {
  return (p._entrega && normTel(p._entrega)) || p.telefono;
}

function propuestaDe(c, p, ia) {
  const x = {}, aparte = [];
  const dir = String(ia.direccion || '').trim();
  if (dir.length >= 6 && /[a-záéíóúñ]/i.test(dir)) { if (dir !== p.direccion) x.direccion = dir.slice(0, 250); }
  else if (dir) aparte.push(`dirección: ${dir}`);
  const ciudad = String(ia.ciudad || '').trim();
  if (ciudad.length >= 3 && sinAcentos(ciudad) !== sinAcentos(p.ciudad)) x.ciudad = ciudad.slice(0, 80);
  const telTexto = String(ia.telefono || '').trim();
  const tel = normTel(telTexto);
  if (tel) { if (tel !== telActual(p)) x.telefono = '0' + tel.slice(3); }
  else if (/\d{6,}/.test(telTexto.replace(/\D/g, ''))) aparte.push(`teléfono: ${telTexto}`);
  const actuales = p._extras || [];
  const quitar = extrasMencionados(c, ia.quitar, actuales);
  if (String(ia.quitar || '').trim() && !quitar.length) aparte.push(`quitar: ${String(ia.quitar).trim()}`);
  const restantes = actuales.filter((k) => !quitar.includes(k));
  const cant = parseInt(String(ia.cantidad || '').replace(/\D/g, ''), 10);
  if (cant >= 1 && cant <= 20 && cant !== cantidadDe(p.detalle)) {
    const total = totalNuevo(c, p, cant, restantes);
    if (total) { x.cantidad = cant; x.total = total; } else x.sin_precio = cant;
  }
  if (quitar.length) {
    x.quitar = quitar;
    x.quitar_txt = textoExtras(c, quitar);
    if (!x.cantidad && !x.sin_precio) {
      const total = totalNuevo(c, p, cantidadDe(p.detalle), restantes);
      if (total) x.total = total; else x.sin_precio = cantidadDe(p.detalle) || 1;
    }
  }
  const otro = [String(ia.otro || '').trim(), ...aparte].filter(Boolean).join(' · ');
  if (otro) x.otro = otro.slice(0, 200);
  return x;
}

function datosDe(x) {
  return !!(x && (x.direccion || x.ciudad || x.telefono || x.cantidad || x.sin_precio || x.otro || (Array.isArray(x.quitar) && x.quitar.length)));
}

function juntarPropuestas(p, ia, previa, nueva) {
  const x = { ...(previa || {}), ...nueva };
  if (previa && Array.isArray(previa.quitar) && Array.isArray(nueva.quitar)) x.quitar = [...new Set([...previa.quitar, ...nueva.quitar])];
  const revertidos = [];
  if (previa && previa.otro && nueva.otro && previa.otro !== nueva.otro) x.otro = `${previa.otro} · ${nueva.otro}`.slice(0, 300);
  const dir = String(ia.direccion || '').trim();
  if (dir && dir === String(p.direccion || '').trim() && x.direccion) { delete x.direccion; revertidos.push('dirección'); }
  if (ia.ciudad && sinAcentos(ia.ciudad) === sinAcentos(p.ciudad) && x.ciudad) { delete x.ciudad; revertidos.push('ciudad'); }
  const tel = normTel(ia.telefono);
  if (tel && tel === telActual(p) && x.telefono) { delete x.telefono; revertidos.push('teléfono'); }
  const cant = parseInt(String(ia.cantidad || '').replace(/\D/g, ''), 10);
  if (cant && cant === cantidadDe(p.detalle) && (x.cantidad || x.sin_precio)) { delete x.cantidad; delete x.total; delete x.sin_precio; revertidos.push('cantidad'); }
  if (nueva.cantidad) delete x.sin_precio;
  if (nueva.sin_precio) { delete x.cantidad; delete x.total; }
  return { x, revertidos };
}

function resumenPropuesta(x, paraElla) {
  const partes = [];
  if (x.direccion) partes.push(`dirección: ${x.direccion}`);
  if (x.ciudad) partes.push(`ciudad: ${x.ciudad}`);
  if (x.telefono) partes.push(`teléfono para la entrega: ${x.telefono}`);
  if (x.cantidad) partes.push(x.total ? `${nombrePaquete(x.cantidad)} por ${x.total}` : paraElla ? nombrePaquete(x.cantidad) : `${nombrePaquete(x.cantidad)} (total por confirmar)`);
  if (x.sin_precio) partes.push(x.quitar_txt ? `${nombrePaquete(x.sin_precio)} sin ${x.quitar_txt} (total por confirmar)` : `${nombrePaquete(x.sin_precio)} (no tengo ese precio)`);
  if (x.quitar_txt && !x.sin_precio) partes.push(x.cantidad || !x.total ? `sin ${x.quitar_txt}` : `sin ${x.quitar_txt} · total ${x.total}`);
  if (x.otro) partes.push(x.otro);
  return partes.join(' · ');
}

function copiable(x) {
  const l = [];
  if (x.direccion) l.push(`📍 Dirección: <code>${esc(x.direccion)}</code>`);
  if (x.ciudad) l.push(`🏙 Ciudad: <code>${esc(x.ciudad)}</code>`);
  if (x.telefono) l.push(`☎️ Teléfono para la entrega: <code>${esc(x.telefono)}</code>`);
  if (x.cantidad) l.push(`📦 Cantidad: ${esc(nombrePaquete(x.cantidad))} · total ${esc(x.total || 'por confirmar')}`);
  if (x.sin_precio) l.push(x.quitar_txt ? `📦 ${esc(nombrePaquete(x.sin_precio))} sin ${esc(x.quitar_txt)} · total por confirmar` : `📦 Cantidad: ${esc(nombrePaquete(x.sin_precio))} (no tengo ese precio en PRECIOS)`);
  if (x.quitar_txt && !x.sin_precio) l.push(`🗑 Quitar de la orden: ${esc(x.quitar_txt)}${x.cantidad ? '' : ' · total ' + esc(x.total || 'por confirmar')}`);
  if (x.otro) l.push(`📝 ${esc(x.otro)}`);
  return l.join('\n');
}

async function propuestaGuardada(env, p) {
  try { return JSON.parse((await ajuste(env, 'cambio:' + p.id)) || 'null'); } catch (_) { return null; }
}
async function guardarPropuesta(env, p, x) {
  await guardarAjuste(env, 'cambio:' + p.id, JSON.stringify(x));
}
async function borrarPropuesta(env, p) {
  await env.DB.prepare('DELETE FROM ajustes WHERE clave=?').bind('cambio:' + p.id).run();
}

async function refrescarTarjeta(c, env, p) {
  const grupo = await ajuste(env, 'grupo');
  if (grupo && p.topic_id) await tg(c, 'editForumTopic', { chat_id: grupo, message_thread_id: p.topic_id, name: titulo(p) });
  if (p.card_msg_id) {
    const d = await destino(c, env, p);
    await tg(c, 'editMessageText', { chat_id: d.chat_id, message_id: p.card_msg_id, text: tarjeta(p, await ajuste(env, 'entrega:' + p.id)), parse_mode: 'HTML', reply_markup: teclado(p) });
  }
}

async function aplicarPropuesta(c, env, p, x, enDropi) {
  const cambios = {}, hojaDatos = {};
  if (x.direccion) { cambios.direccion = x.direccion; hojaDatos.direccion = x.direccion; }
  if (x.ciudad) { cambios.ciudad = x.ciudad; cambios.provincia = ''; hojaDatos.ciudad = x.ciudad; hojaDatos.provincia = ''; }
  const quitar = Array.isArray(x.quitar) ? x.quitar : [];
  if ((x.cantidad || quitar.length) && !x.sin_precio) {
    const restantes = (await extrasDe(env, p)).filter((k) => !quitar.includes(k));
    const cant = x.cantidad || cantidadDe(p.detalle) || 1;
    const base = productoBase(p.detalle);
    cambios.detalle = conExtras(c, base ? `${nombrePaquete(cant)} de ${base}` : nombrePaquete(cant), restantes);
    cambios.total = x.total || (x.cantidad ? '' : p.total);
    hojaDatos.paquete = paqueteHoja(c, cant, restantes);
    hojaDatos.total = x.total || (x.cantidad ? 'por confirmar' : p.total);
    if (quitar.length) await guardarAjuste(env, 'extras:' + p.id, JSON.stringify(restantes));
  }
  const resumen = resumenPropuesta({ ...x, sin_precio: undefined, otro: undefined, quitar_txt: x.sin_precio ? undefined : x.quitar_txt });
  if (!resumen) { await borrarPropuesta(env, p); return ''; }
  if (Object.keys(cambios).length) { await actualizar(env, p.id, cambios); Object.assign(p, cambios); }
  if (x.telefono) await guardarAjuste(env, 'entrega:' + p.id, x.telefono);
  hojaDatos.nota = `${enDropi ? 'Cambiado en Dropi' : 'Corregido'}: ${resumen}`;
  await hoja(c, env, p, hojaDatos);
  await borrarPropuesta(env, p);
  await linea(c, env, p, `✏️ ${enDropi ? 'Cambio hecho en Dropi' : 'Datos corregidos'}: ${esc(resumen)}`);
  await refrescarTarjeta(c, env, p);
  return resumen;
}

async function revisarCambio(c, env, p) {
  const x = await propuestaGuardada(env, p);
  if (x && (x.otro || x.sin_precio)) {
    if (!p.atencion) await urgente(c, env, p, `dice que sí, pero pidió un cambio que tienes que ver tú: ${resumenPropuesta(x)}`);
    return waTexto(c, env, p, RESPUESTAS.leido(p.primer_nombre));
  }
  const dir = [x && x.direccion ? x.direccion : p.direccion, x && x.ciudad ? x.ciudad : p.ciudad].filter(Boolean).join(', ');
  const quitar = x && Array.isArray(x.quitar) ? x.quitar : [];
  let detalle = p.detalle;
  if (x && (x.cantidad || quitar.length)) {
    const restantes = (await extrasDe(env, p)).filter((k) => !quitar.includes(k));
    const cantR = x.cantidad || cantidadDe(p.detalle) || 1;
    const baseR = productoBase(p.detalle);
    detalle = conExtras(c, baseR ? `${nombrePaquete(cantR)} de ${baseR}` : nombrePaquete(cantR), restantes);
  }
  const total = x && x.total ? x.total : p.total;
  const totalVer = totalPagar(c, { ...p, total });
  let texto = RESPUESTAS.revisar_cambio(p.primer_nombre, dir, detalle, totalVer);
  if (x && x.telefono) texto += `\n☎️ El mensajero llamará al ${x.telefono}`;
  return waBotones(c, env, p, texto, x ? BOTONES_REVISAR : BOTONES_REVISAR_IGUAL);
}

async function confirmarPedido(c, env, p) {
  const n = p.primer_nombre;
  await cancelarProgramados(env, p.id, ['recordatorio1', 'recordatorio2', 'sin_respuesta', 'cambio_espera']);
  await prepararDespacho(c, env, p);
  await ponerEstado(c, env, p, 'CONFIRMADO', { confirmado_en: ahora(), atencion: 0 });
  await linea(c, env, p, `✅ Confirmó su pedido · ${fmtHora(ahora())}`);
  await hoja(c, env, p, { estado: 'CONFIRMADO' });
  if (await exigirAbono(c, env, p)) return;
  if (c.abonoActivo && p.quiere_abono && !['PAGADO', 'COMPROBANTE'].includes(p.abono)) {
    const t = monto(p.total), a = Number(c.ABONO_MONTO), d = Number(c.ABONO_DESCUENTO);
    const resto = t != null ? dinero(Math.max(0, t - a - d)) : 'el resto';
    await waTexto(c, env, p, RESPUESTAS.confirmado_abono(n, dinero(a), dinero(d), c, resto, totalTexto(p.total)));
    await cancelarProgramados(env, p.id, ['despachar']);
    await programar(env, p, 'despachar', ahora() + 3 * H);
    await linea(c, env, p, `💵 Quiere abonar: espero su comprobante hasta las ${fmtHora(ahora() + 3 * H)}. Si no llega, la despacho igual y paga todo al recibir.`);
    return;
  }
  if (await pedirCalle(c, env, p)) return;
  await waTexto(c, env, p, RESPUESTAS.confirmado(n, totalPagar(c, p)));
  await despacharYa(c, env, p);
}

// Si la huella de Dropi dice que la mayoría de sus pedidos se devolvieron, no se despacha sin un adelanto.
// Baja la foto de WhatsApp y le pide a la IA que lea el comprobante. null si no hay IA o algo falla (queda para revisión manual).
async function revisarComprobanteIA(c, env, p, m, yaBajada) {
  if (!c.ia || !m || !m.image) return null;
  try {
    const fuente = m.image.link || m.image.id;
    if (!fuente && !yaBajada) return null;
    const bajada = yaBajada || (await waDescargar(c, fuente));
    const bytes = new Uint8Array(bajada.bytes);
    if (bytes.length > 4.5e6) return null;
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    const tipo = m.image.mime_type || bajada.mime || 'image/jpeg';
    const j = await llamarLLM(c, { model: c.LLM_VISION || c.LLM_MODELO, temperature: 0, max_tokens: 250, messages: [{ role: 'user', content: [
      { type: 'image_url', image_url: { url: `data:${tipo};base64,${btoa(bin)}` } },
      { type: 'text', text: PROMPT_COMPROBANTE },
    ] }] }, { limite: 25000 });
    const leido = jsonDeTexto(((j.choices || [])[0] || {}).message ? j.choices[0].message.content : '');
    if (!leido || typeof leido !== 'object') return null;
    const r = revisarComprobante(leido, { monto: Number(c.ABONO_MONTO), cuenta: c.CUENTA, desde: Number(p.creado_en) || ahora(), hasta: ahora() });
    await guardarAjuste(env, 'comprobante:' + p.id, JSON.stringify({ leido, ...r, t: ahora() }).slice(0, 1500));
    return { ...r, leido, noEs: leido.es_comprobante === false };
  } catch (e) {
    return null;
  }
}

// Nota de voz → texto con qwen3-asr-flash (misma cuenta y URL de Model Studio). null si no se puede.
async function transcribirAudio(c, env, p, bajada) {
  if (!c.ia || !bajada || !bajada.bytes) return null;
  const n = bajada.bytes.byteLength || bajada.bytes.length || 0;
  if (!n || n > ASR_MAX_BYTES) return null;
  try {
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), 20000);
    let r;
    try {
      r = await red(c, c.LLM_URL, { method: 'POST', headers: { Authorization: `Bearer ${c.LLM_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(cuerpoASR(c.LLM_ASR, audioDataUri(bajada.bytes, bajada.mime))), signal: corte.signal });
    } finally { clearTimeout(reloj); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { await saludIA(c, true, new Error(`voz HTTP ${r.status}: ${JSON.stringify(j.error || j).slice(0, 120)}`)); return null; }
    await saludIA(c, false);
    const texto = textoDeRespuesta(j);
    await contar(env, 'nota_voz', p.id, segundosAudio(j, n));
    return texto && texto.length > 1 ? texto.slice(0, 1500) : null;
  } catch (e) {
    return null;
  }
}

// Foto de la clienta → qué es (dirección escrita, su casa, producto dañado...). null si no hay IA o falla.
async function leerFotoIA(c, env, p, bajada) {
  if (!c.ia || !bajada || !bajada.bytes) return null;
  const u8 = new Uint8Array(bajada.bytes);
  if (!u8.length || u8.length > 4.5e6) return null;
  try {
    let bin = '';
    for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    const j = await llamarLLM(c, { model: c.LLM_VISION || c.LLM_MODELO, temperature: 0, max_tokens: 200, messages: [{ role: 'user', content: [
      { type: 'image_url', image_url: { url: `data:${String(bajada.mime || 'image/jpeg').split(';')[0]};base64,${btoa(bin)}` } },
      { type: 'text', text: PROMPT_FOTO },
    ] }] }, { limite: 20000 });
    return leerFoto(jsonDeTexto(textoDeRespuesta(j)));
  } catch (e) {
    return null;
  }
}

// Le llegó otro producto o dañado: una sola respuesta, el bot se calla y te pasa el chat
async function pasarProductoMal(c, env, p, texto) {
  if (marcaTiempo(p, 'PROD_MAL')) { await atencion(c, env, p, true, texto); return; }
  await guardarMarca(env, p, 'PROD_MAL:' + ahora());
  await contar(env, 'producto_mal', p.id, 1, p.id);
  await linea(c, env, p, `📦❗ Dice que le llegó otro producto o que llegó mal: <i>${esc(String(texto).slice(0, 300))}</i>. El bot se calla en esta conversación: te toca a ti.`);
  await urgente(c, env, p, 'le llegó otro producto o llegó dañado');
  await waTexto(c, env, p, RESPUESTAS.producto_mal(p.primer_nombre, c.MI_NOMBRE || 'la persona encargada'));
  return pausar(c, env, p, true);
}

async function exigirAbono(c, env, p) {
  if (!c.dropiAuto || !p.telefono || (p.dropi_id && p.dropi_id !== '') || ['PAGADO', 'COMPROBANTE'].includes(p.abono)) return false;
  if (marcaTiempo(p, 'ABONO_OBLIGATORIO')) { await cancelarProgramados(env, p.id, ['despachar']); return true; }
  const h = await dropiHuella(c, env, p.telefono);
  if (!h || h.error || h.sinDatos || !(Number(h.devolucion) > Number(c.DROPI_ABONO_DESDE || 50))) return false;
  await cancelarProgramados(env, p.id, ['despachar']);
  await actualizar(env, p.id, { quiere_abono: 1, abono: 'QUIERE' });
  p.quiere_abono = 1; p.abono = 'QUIERE';
  await guardarMarca(env, p, 'ABONO_OBLIGATORIO:' + ahora());
  const a = Number(c.ABONO_MONTO), d = await descuentoInteligente(c, env, p, h), t = monto(p.total);
  const resto = t != null ? dinero(Math.max(0, t - a - d)) : 'el resto';
  if (d >= 1) await waBotones(c, env, p, RESPUESTAS.abono_oferta(p.primer_nombre, dinero(a), dinero(d), c, resto), [['ABONAR_SI', 'Sí, abono'], ['NO_ABONO', 'Prefiero pagar al recibir']]);
  else await waTexto(c, env, p, RESPUESTAS.abono_obligatorio(p.primer_nombre, dinero(a), c, resto));
  await programar(env, p, 'abono_obligatorio', ahora() + 24 * H);
  await hoja(c, env, p, { abono: 'QUIERE', nota: 'Adelanto obligatorio por huella' });
  await linea(c, env, p, `⚠️ Huella del comprador: ${esc(h.tipo || '-')} · ${esc(h.riesgo || '-')} · entrega ${h.entrega}% · devolución ${h.devolucion}%. Le pedí un adelanto de ${dinero(a)}: no la despacho hasta que confirmes el comprobante con 💵 Abono recibido.`, { reply_markup: { inline_keyboard: [[{ text: '🧾 Crear orden igual', callback_data: `despachar:${p.id}` }]] } });
  return true;
}

// La dirección no tiene calle: se la pide antes de crear la orden (sin calle, Laar la manda a oficina o la devuelve).
async function pedirCalle(c, env, p) {
  if (!p.telefono || marcaTiempo(p, 'PIDE_CALLE')) return false;
  // La IA separa la dirección en partes; si no responde, se usa la revisión de siempre
  const partes = await leerDireccionIA(c, env, p, p.direccion);
  let falta;
  if (partes && partes.es_direccion !== false) {
    falta = faltaDeDireccion(partes);
    if (!falta.length) return false;
    await guardarAjuste(env, 'dir_partes:' + p.id, JSON.stringify(partes));
  } else if (!direccionDebil(p.direccion)) return false;
  await cancelarProgramados(env, p.id, ['despachar']);
  await guardarMarca(env, p, 'PIDE_CALLE:' + ahora());
  const texto = falta && p.direccion
    ? `¡Gracias por confirmar, ${p.primer_nombre}! 💖 En la dirección tenemos «${p.direccion}${p.ciudad ? ', ' + p.ciudad : ''}». ${pedirLoQueFalta('', falta).replace(/^./, (x) => x.toUpperCase())}`
    : RESPUESTAS.pedir_calle(p.primer_nombre, p.direccion, p.ciudad);
  const r = await waTexto(c, env, p, texto);
  if (!r.ok) { await quitarMarca(env, p, 'PIDE_CALLE'); return false; }
  await programar(env, p, 'despachar', ahora() + 3 * H);
  await linea(c, env, p, `📍 La dirección no tiene calle («${esc(p.direccion)}»). Le pedí la calle y una referencia antes de crear la orden. Si no responde en 3 h, la despacho igual.`);
  return true;
}
function esperaCalle(p) {
  return p.estado === 'CONFIRMADO' && !p.dropi_id && marcaTiempo(p, 'PIDE_CALLE') && !marcaTiempo(p, 'CALLE_OK') && ahora() - marcaTiempo(p, 'PIDE_CALLE') < 24 * H;
}

// La IA separa la dirección en ciudad, sector, calle principal, secundaria, número y referencia.
// Devuelve null si no hay IA o no respondió (y entonces se sigue como antes).
async function leerDireccionIA(c, env, p, texto) {
  if (!c.ia || !String(texto || '').trim()) return null;
  const sistema = 'Lees direcciones de Ecuador escritas por clientas (con faltas, sin tildes, con jerga). Responde SOLO un JSON con: ' +
    'es_direccion (false si el texto es una pregunta, un saludo o cualquier cosa que no sirva para encontrar la casa), ciudad, sector (barrio, ciudadela, cooperativa), ' +
    'principal (calle principal), secundaria (calle que cruza), numero (casa, villa, manzana, lote o numeración), referencia (algo que se vea: un local, un parque, el color de la casa). ' +
    'Copia lo que ella escribió, corrigiendo solo nombres conocidos de calles o ciudades. Nunca inventes: si no lo dijo, deja "". Un barrio solo no es calle principal.';
  try {
    const j = await llamarLLM(c, { model: c.LLM_MODELO, temperature: 0, max_tokens: 200, messages: [{ role: 'system', content: sistema }, { role: 'user', content: `Ciudad del pedido: ${p.ciudad || 'no dice'}\nTexto: ${String(texto).slice(0, 400)}` }] }, { limite: 9000 });
    const d = jsonDeTexto(((j.choices || [])[0] || {}).message ? j.choices[0].message.content : '');
    if (!d || typeof d !== 'object') return null;
    const limpio = (v) => String(v == null ? '' : v).trim().slice(0, 120);
    return { es_direccion: d.es_direccion !== false, ciudad: limpio(d.ciudad), sector: limpio(d.sector), principal: limpio(d.principal), secundaria: limpio(d.secundaria), numero: limpio(d.numero), referencia: limpio(d.referencia) };
  } catch (e) {
    return null;
  }
}

// Llegó la respuesta a "¿me pasas la calle?". Devuelve null si al final no era una dirección (sigue el flujo normal).
async function recibirDireccion(c, env, p, texto) {
  const nueva = await leerDireccionIA(c, env, p, texto);
  if (nueva && !nueva.es_direccion) return null;
  if (!nueva) return completarCalle(c, env, p, texto);
  const antes = JSON.parse((await ajuste(env, 'dir_partes:' + p.id)) || '{}');
  const junta = { ...antes };
  for (const [k, v] of Object.entries(nueva)) if (v && k !== 'es_direccion') junta[k] = v;
  const falta = faltaDeDireccion(junta);
  if (falta.length && !marcaTiempo(p, 'PIDE_FALTA')) {
    await guardarAjuste(env, 'dir_partes:' + p.id, JSON.stringify(junta));
    await guardarMarca(env, p, 'PIDE_FALTA:' + ahora());
    await linea(c, env, p, `📍 Mandó parte de la dirección (${esc(armarDireccion(junta))}). Le pedí solo lo que falta: ${esc(falta.join(' y '))}.`);
    return waTexto(c, env, p, pedirLoQueFalta(p.primer_nombre, falta));
  }
  await contar(env, 'direccion_completada', p.id, 1, p.id);
  return completarCalle(c, env, p, armarDireccion(junta) || texto);
}

function pareceDireccion(t) {
  const s = String(t || '').trim();
  if (s.length < 8 || /\?/.test(s)) return false;
  return !/^(ok|okay|si|sí|ya|listo|gracias|bueno|dale|perfecto|vale|claro)\b[\s!.👍💖]*$/i.test(s);
}
// Pedidos abiertos de los últimos 7 días con el mismo teléfono, o con el mismo nombre y dirección.
async function revisarDuplicado(c, env, p) {
  const r = await env.DB.prepare(`SELECT id, num, estado, telefono, nombre, direccion, detalle, total FROM pedidos
      WHERE id<>? AND creado_en>=? AND estado NOT IN ('CHAT','CANCELADO','ENTREGADO','DEVUELTO') ORDER BY creado_en DESC LIMIT 200`).bind(p.id, ahora() - 7 * 24 * H).all();
  const dup = buscarDuplicado(p, r.results || []);
  if (dup) {
    await guardarMarca(env, p, 'DUP:' + ahora());
    await guardarAjuste(env, 'dup:' + p.id, JSON.stringify({ num: dup.pedido.num, detalle: dup.pedido.detalle, total: dup.pedido.total, por: dup.por }));
  }
  return dup;
}

async function preguntarDuplicado(c, env, p) {
  const d = JSON.parse((await ajuste(env, 'dup:' + p.id)) || '{}');
  const otro = [d.detalle, d.total].filter(Boolean).join(', ') || (d.num ? '#' + d.num : 'otro pedido');
  await linea(c, env, p, `⚠️ Confirmó, pero ya tiene otro pedido (${esc(otro)}). Le pregunté si quiere los dos o fue un error.`);
  return waBotones(c, env, p, RESPUESTAS.duplicado(p.primer_nombre, otro), [['DUP_DOS', 'Quiero los dos'], ['DUP_ERROR', 'Fue un error']]);
}

async function completarCalle(c, env, p, texto) {
  const nueva = `${String(texto).trim().slice(0, 200)} (antes: ${p.direccion})`.slice(0, 300);
  await actualizar(env, p.id, { direccion: nueva });
  p.direccion = nueva;
  await guardarMarca(env, p, 'CALLE_OK:' + ahora());
  await cancelarProgramados(env, p.id, ['despachar']);
  await hoja(c, env, p, { direccion: nueva });
  await linea(c, env, p, `📍 Mandó la calle: ${esc(texto)}. La despacho con esa dirección.`);
  const r = await waTexto(c, env, p, RESPUESTAS.calle_ok(p.primer_nombre));
  await despacharYa(c, env, p);
  return r;
}

// Una guía que pasa demasiado tiempo en «Por recolectar»: se le escribe al proveedor desde el WhatsApp de la tienda.
const ESTADOS_POR_RECOGER = ['GUIA_GENERADA', 'GENERADA', 'GENERADO', 'GENERADO_CLIENTE_CORPORATIVO', 'ASIGNADO', 'POR_RECOLECTAR', 'PREPARADO_PARA_TRANSPORTADORA'];
function estadoCrudo(e) { return String(e || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z]+/g, '_').replace(/^_|_$/g, ''); }
async function revisarRecoleccion(c, env, p, estadoD) {
  if (!ESTADOS_POR_RECOGER.includes(estadoCrudo(estadoD))) return;
  if (await ajuste(env, 'no_reclamar:' + p.id)) return;
  const desde = marcaTiempo(p, 'RECOLECTAR') || p.confirmado_en || p.creado_en;
  if (!desde) return;
  const horas = Math.floor((ahora() - desde) / H);
  if (horas < (Number(c.RECOLECCION_MAX_H) || 24)) return;
  const ult = marcaTiempo(p, 'RECLAMO_PROV');
  if (ult && ahora() - ult < 24 * H) return;
  const veces = Number((await ajuste(env, 'reclamos:' + p.id)) || 0);
  if (veces >= 3) return;
  await guardarAjuste(env, 'reclamos:' + p.id, String(veces + 1));
  await guardarMarca(env, p, 'RECLAMO_PROV:' + ahora());
  const r = await reclamarProveedor(c, env, p, horas);
  await linea(c, env, p, `📦 La orden <code>${esc(p.dropi_id)}</code> lleva ${horas} h en «${esc(estadoD)}»: el proveedor no la entrega a la transportadora. ${r.ok ? 'Le escribí al proveedor por WhatsApp para que la despache hoy.' : 'No pude escribirle al proveedor: ' + esc(r.motivo || 'error') + '.'}`);
  await urgente(c, env, p, `orden ${p.dropi_id} con ${horas} h sin recoger`);
}
async function reclamarProveedor(c, env, p, horas) {
  const clave = await productoDelPedido(c, env, p);
  const tel = soloNum((await ajuste(env, 'proveedor_wa:' + clave)) || (await ajuste(env, 'proveedor_wa')) || '');
  if (!/^593\d{9}$/.test(tel)) return { ok: false, motivo: 'no tengo el WhatsApp del proveedor de este producto' };
  const pars = [String(p.dropi_id), String(p.guia || 'sin guía'), String(horas)];
  const texto = PLANTILLAS.proveedor.cuerpo(...pars);
  let r = await waApi(c, `${c.WA_PHONE_ID}/messages`, { messaging_product: 'whatsapp', to: tel, type: 'text', text: { body: texto, preview_url: false } });
  if (!r.ok) r = await waApi(c, `${c.WA_PHONE_ID}/messages`, { messaging_product: 'whatsapp', to: tel, type: 'template', template: { name: PLANTILLAS.proveedor.nombre, language: { code: 'es' }, components: [{ type: 'body', parameters: pars.map((text) => ({ type: 'text', text })) }] } });
  return r.ok ? { ok: true } : { ok: false, motivo: r.motivo || r.detalle };
}

async function confirmarTrasOrden(c, env, p, corregido) {
  if (!['PENDIENTE', 'SIN_RESPUESTA', 'CAMBIO', 'SIN_WHATSAPP'].includes(p.estado)) return false;
  const venia = p.estado;
  await cancelarProgramados(env, p.id, ['recordatorio1', 'recordatorio2', 'sin_respuesta', 'cambio_espera']);
  await ponerEstado(c, env, p, 'CONFIRMADO', { confirmado_en: ahora(), ...(['SIN_RESPUESTA', 'SIN_WHATSAPP'].includes(venia) || corregido ? { atencion: 0 } : {}) });
  await hoja(c, env, p, { estado: 'CONFIRMADO' });
  if (ventanaAbierta(p)) await waAvisoDeTi(c, env, p, corregido ? RESPUESTAS.cambio_listo(p.primer_nombre, totalPagar(c, p)) : RESPUESTAS.confirmado(p.primer_nombre, totalPagar(c, p)));
  return true;
}

async function esperarCambio(env, p) {
  await cancelarProgramados(env, p.id, ['cambio_espera']);
  await programar(env, p, 'cambio_espera', ahora() + 2 * H, { desde: ahora() });
}

async function cambioDeCliente(c, env, p, ia, texto) {
  const n = p.primer_nombre;
  p._entrega = await ajuste(env, 'entrega:' + p.id);
  p._extras = await extrasDe(env, p);
  const previa = await propuestaGuardada(env, p);
  const nueva = propuestaDe(c, p, ia);
  const { x, revertidos } = juntarPropuestas(p, ia, previa, nueva);
  if (Array.isArray(x.quitar) && x.quitar.length) {
    x.quitar_txt = textoExtras(c, x.quitar);
    const cantFinal = x.cantidad || x.sin_precio || cantidadDe(p.detalle);
    const t = cantFinal ? totalNuevo(c, p, cantFinal, p._extras.filter((k) => !x.quitar.includes(k))) : null;
    if (t) {
      x.total = t;
      if (x.sin_precio) { x.cantidad = x.sin_precio; delete x.sin_precio; }
    } else {
      delete x.total;
      if (x.cantidad) { x.sin_precio = x.cantidad; delete x.cantidad; }
      else if (!x.sin_precio) x.sin_precio = cantidadDe(p.detalle) || 1;
    }
  }
  const yo = cambioLoHagoYo(p);
  await cancelarProgramados(env, p.id, ['recordatorio1', 'recordatorio2', 'sin_respuesta']);
  if (yo && p.estado !== 'CAMBIO') {
    await ponerEstado(c, env, p, 'CAMBIO');
    await hoja(c, env, p, { estado: 'CAMBIO' });
  }
  if (revertidos.length) {
    const dejar = revertidos.join(', ');
    if (yo) {
      if (datosDe(x)) await guardarPropuesta(env, p, x); else await borrarPropuesta(env, p);
      await linea(c, env, p, `↩️ Ya no quiere cambiar: ${esc(dejar)}.`);
      if (x.otro || x.sin_precio) return waTexto(c, env, p, ia.respuesta || RESPUESTAS.cambio_anotado(n));
      await esperarCambio(env, p);
      return revisarCambio(c, env, p);
    }
    await linea(c, env, p, `↩️ Ya no quiere cambiar: ${esc(dejar)}. Si ya lo cambiaste en Dropi, déjalo como estaba:\n${copiable(actualDe(p, revertidos))}`);
    await hoja(c, env, p, { nota: `Ya no quiere cambiar: ${dejar}` });
    if (datosDe(x)) await avisarCambioDropi(c, env, p, x);
    else await soltarCambioDropi(c, env, p, previa);
    await urgente(c, env, p, `ya no quiere cambiar: ${dejar}`);
    return waTexto(c, env, p, ia.respuesta || RESPUESTAS.sin_cambio(n));
  }
  if (!datosDe(nueva)) {
    await esperarCambio(env, p);
    return waTexto(c, env, p, ia.respuesta || (enCamino(p) ? RESPUESTAS.novedad_cambiar(n) : RESPUESTAS.cambiar(n)));
  }
  const resumen = resumenPropuesta(x) || resumenCambio(ia) || texto;
  if (yo) {
    await guardarPropuesta(env, p, x);
    if (x.otro || x.sin_precio) {
      await cancelarProgramados(env, p.id, ['cambio_espera']);
      await hoja(c, env, p, { estado: 'CAMBIO', nota: `Pidió cambiar: ${resumen}` });
      const pasos = [];
      if (x.sin_precio) pasos.push(x.quitar_txt ? `No pude calcular el total de ${esc(nombrePaquete(x.sin_precio))} sin ${esc(x.quitar_txt)}: escribe aquí <code>/total VALOR</code> con lo que pagaría en total y yo sigo con ella.` : `No tengo el precio para ${esc(nombrePaquete(x.sin_precio))}: escribe aquí <code>/total VALOR</code> con lo que pagaría en total y yo sigo con ella.`);
      if (x.otro) pasos.push(`Esto no lo puedo hacer solo: «${esc(x.otro)}». Respóndele tú aquí. Después, o tocas ✅ Confirmar en la tarjeta y creo la orden con lo que sí entendí, o la creas tú en Dropi y escribes aquí /orden NÚMERO para que yo la siga.`);
      await linea(c, env, p, `✏️ Pidió cambiar: ${esc(resumen)}\n${pasos.join('\n')}`);
      await urgente(c, env, p, `pidió un cambio que no puedo hacer solo: ${resumen}`);
      return waTexto(c, env, p, ia.respuesta || RESPUESTAS.cambio_anotado(n));
    }
    await hoja(c, env, p, { estado: 'CAMBIO', nota: `Pidió cambiar: ${resumen}` });
    await linea(c, env, p, `✏️ Pidió cambiar: ${esc(resumen)}. Le pedí que lo confirme; si dice que sí, lo corrijo y creo la orden solo.`);
    await esperarCambio(env, p);
    return revisarCambio(c, env, p);
  }
  await hoja(c, env, p, { nota: `Pidió cambiar: ${resumen}` });
  await cancelarProgramados(env, p.id, ['cambio_espera']);
  if (enCamino(p)) return cambioEnCamino(c, env, p, ia, x);
  await avisarCambioDropi(c, env, p, x);
  await urgente(c, env, p, `cambiar en Dropi: ${resumen}`);
  return waTexto(c, env, p, ia.respuesta || RESPUESTAS.cambio_anotado(n));
}

function respuestaSegura(t) {
  const s = String(t || '').trim();
  if (!s) return '';
  return /(ya (qued[oó]|est[aá])( todo)? (cambiad|corregid|list|hech|registrad|actualizad)|ya (lo |la |te lo |se lo )?(cambi|correg|hic|registr|actualiz)(amos|imos|é|e)(?![a-zñáéíóú])|en un momento|enseguida|de inmediato|ahorita|al instante|en unos minutos)/i.test(s) ? '' : s;
}

function otraPersona(t) {
  return /(otra persona|lo recibe|la recibe|lo va a recibir|recibir[aá]\b|\breciba\b|\brecoja\b|\brecoge\b|\bmi (herman|hij|espos|marid|mam|pap|vecin|suegr|prim|t[ií][ao]|novi|amig|cuñad|nuer|yern|abuel|sobrin))/i.test(String(t || ''));
}

function sumarNota(previa, nota, prefijo) {
  const partes = String((previa && previa.otro) || '').split(' · ').map((x) => x.trim()).filter((x) => x && x !== nota && !(prefijo && x.startsWith(prefijo)));
  return [...partes, nota].join(' · ').slice(0, 300);
}

function sinProductos(x) {
  if (!x) return null;
  const y = { ...x };
  for (const k of ['cantidad', 'sin_precio', 'quitar', 'quitar_txt', 'total']) delete y[k];
  return y;
}

function esServientrega(p) {
  return sinAcentos(p.transportadora).replace(/[^A-Z]/g, '').startsWith('SERVIENTREGA');
}

async function cambioEnCamino(c, env, p, ia, x) {
  const n = p.primer_nombre;
  const productos = !!(x.cantidad || x.sin_precio || (Array.isArray(x.quitar) && x.quitar.length));
  const y = sinProductos(x);
  const conDatos = datosDe(y);
  const otraCiudad = conDatos && !!y.ciudad && !esServientrega(p);
  const nombre = nombreTransportadora(p.transportadora);
  const partes = [], motivos = [];
  if (conDatos) {
    await avisarCambioDropi(c, env, p, y, otraCiudad
      ? `🏙 Quiere mandarlo a otra ciudad y el paquete ya salió{guia}. ${esc(nombre.charAt(0).toUpperCase() + nombre.slice(1))} normalmente solo cambia la dirección dentro de la misma ciudad: pregunta en Dropi{orden} si se puede; si no se puede, coordina con ella (devolución y pedido nuevo). Esto es lo que pidió:`
      : undefined);
    motivos.push(otraCiudad ? 'quiere mandarlo a otra ciudad y el paquete ya salió' : `pásalo en Dropi: ${resumenPropuesta(y)}`);
    partes.push(otraCiudad ? RESPUESTAS.ciudad_en_camino(n, nombre, cap(p.ciudad)) : (!productos && respuestaSegura(ia.respuesta)) || RESPUESTAS.cambio_en_camino(n));
    if (!otraCiudad && otraPersona(`${ia.otro || ''} ${ia.fecha || ''}`)) partes.push(RESPUESTAS.otra_persona(totalPagar(c, p)));
  } else {
    await soltarCambioDropi(c, env, p, x);
  }
  if (productos) {
    await linea(c, env, p, `📦 Pidió cambiar productos (${esc(resumenPropuesta({ cantidad: x.cantidad, sin_precio: x.sin_precio, quitar_txt: x.quitar_txt, total: x.total }))}), pero el paquete ya salió: eso ya no se cambia en Dropi. Háblale tú.`);
    motivos.push('pidió cambiar productos y el paquete ya salió');
    partes.push(conDatos ? RESPUESTAS.productos_tambien() : RESPUESTAS.productos_en_camino(n));
  }
  await urgente(c, env, p, motivos.join(' · '));
  const texto = partes.join('\n');
  return waTexto(c, env, p, texto);
}

async function reprogramarEnCamino(c, env, p, ia, texto) {
  const n = p.primer_nombre;
  const que = [ia.fecha, ia.otro].map((v) => String(v || '').trim()).filter(Boolean).join(' · ') || String(texto || '').trim().slice(0, 160);
  const previa = await propuestaGuardada(env, p);
  const x = { ...(sinProductos(previa) || {}), otro: sumarNota(previa, `Entrega: ${que}`.slice(0, 200), 'Entrega:') };
  await hoja(c, env, p, { nota: `Reprogramar: ${que}` });
  await cancelarProgramados(env, p.id, ['cambio_espera']);
  await avisarCambioDropi(c, env, p, x);
  await urgente(c, env, p, `entrega: ${que}`);
  const partes = [respuestaSegura(ia.respuesta) || RESPUESTAS.fecha_en_camino(n)];
  if (otraPersona(`${texto} ${que}`)) partes.push(RESPUESTAS.otra_persona(totalPagar(c, p)));
  return waTexto(c, env, p, partes.join('\n'));
}

// Día de entrega: respondió quién recibe (nombre y celular) o qué día le viene mejor. Deja la solución lista para Dropi.
async function respuestaReparto(c, env, p, texto) {
  const pide = await ajuste(env, 'rep_pide:' + p.id);
  const t = String(texto || '').trim();
  if (!pide || t.length < 3) return null;
  const previa = sinProductos(await propuestaGuardada(env, p)) || {};
  let x, que;
  if (pide === 'otra') {
    const tel = telefonoEc((t.match(/(\+?593|0)?\s*9[\d\s-]{8,12}/) || [''])[0]);
    const nombre = t.replace(/(\+?593|0)?\s*9[\d\s-]{8,12}/, '').replace(/[,.;:-]+/g, ' ').replace(/\b(se llama|es|mi|celular|cel|numero|número|telefono|teléfono|y su|su)\b/gi, ' ').replace(/\s+/g, ' ').trim();
    if (!tel) {
      if (nombre) await guardarAjuste(env, 'rep_nombre:' + p.id, nombre.slice(0, 60));
      if (marcaTiempo(p, 'REP_PIDE_TEL')) return null;
      await guardarMarca(env, p, 'REP_PIDE_TEL:' + ahora());
      return waTexto(c, env, p, `Gracias, ${p.primer_nombre}. ¿Me pasas también el celular de esa persona? Así el mensajero la llama.`);
    }
    const quien = nombre || (await ajuste(env, 'rep_nombre:' + p.id)) || 'otra persona';
    x = { ...previa, telefono: tel.local, otro: `Recibe ${quien} (${tel.local})` };
    que = `lo recibe ${quien}, al ${tel.local}`;
  } else {
    x = { ...previa, otro: sumarNota(previa, `Entrega: ${t.slice(0, 120)}`, 'Entrega:') };
    const dia = t.replace(/\b(x ?favor|por ?fa(vor)?|porfis|xfa|plis|please|gracias)\b/gi, ' ').replace(/[!.,]+$/g, '').replace(/\s+/g, ' ').trim() || t;
    que = `te lo llevan ${dia.charAt(0).toLowerCase() + dia.slice(1)}`.slice(0, 100);
  }
  await quitarMarca(env, p, 'REP_PIDE');
  await quitarMarca(env, p, 'REP_PIDE_TEL');
  await env.DB.prepare('DELETE FROM ajustes WHERE clave=?').bind('rep_pide:' + p.id).run();
  await hoja(c, env, p, { nota: `Día de entrega: ${que}` });
  await avisarCambioDropi(c, env, p, x, `🚚 Hoy no puede recibir{guia}. Pásalo antes de que salga el motorizado{orden}:`);
  await contar(env, 'no_estoy', p.id, 1, p.id);
  return waTexto(c, env, p, RESPUESTAS.reparto_listo(p.primer_nombre, que));
}

// Novedad "no contesta": si en su mensaje viene otro celular, queda la solución lista para Dropi con ese número
async function numeroParaNovedad(c, env, p, texto) {
  const nov = await env.DB.prepare(`SELECT tipo FROM novedades WHERE pedido_id=? AND estado='abierta' ORDER BY inicio DESC LIMIT 1`).bind(p.id).first().catch(() => null);
  if (!nov || !['no_contesta', 'ausente', 'otro'].includes(nov.tipo)) return null;
  const crudo = (String(texto).match(/(\+?593|0)?[\s-]*9[\d\s-]{8,12}/) || [''])[0];
  const tel = telefonoEc(crudo);
  if (!tel || tel.wa === p.telefono) return null;
  const quien = /herman|mam|mami|pap|espos|marido|hij|vecin|amig|prim|ti[oa]\b|suegr/i.test(texto) ? (String(texto).match(/\b(mi )?(herman[oa]|mam[aá]|mami|pap[aá]|espos[oa]|marido|hij[oa]|vecin[oa]|amig[oa]|prim[oa]|t[ií][oa]|suegr[oa])\b/i) || [''])[0].replace(/^mi /i, '') : '';
  const previa = sinProductos(await propuestaGuardada(env, p)) || {};
  const x = { ...previa, telefono: tel.local, otro: `Volver a intentar; llamar al ${tel.local}${quien ? ' (' + quien + ')' : ''}` };
  await avisarCambioDropi(c, env, p, x, `📱 Respondió a la novedad con otro número{guia}. Soluciónala en Dropi{orden}:`);
  await urgente(c, env, p, 'respondió a la novedad con otro número: soluciónala en Dropi');
  return waTexto(c, env, p, `¡Gracias, ${p.primer_nombre}! Anotamos el ${tel.local} para que la transportadora vuelva a intentar la entrega. Te aviso por aquí cuando quede registrado 💖`);
}

async function pedirReintento(c, env, p) {
  const previa = await propuestaGuardada(env, p);
  const x = { ...(sinProductos(previa) || {}), otro: sumarNota(previa, 'Volver a intentar la entrega', 'Volver a intentar') };
  await avisarCambioDropi(c, env, p, x, `🔁 Dice que puede recibirlo{guia}. Soluciona la novedad en Dropi{orden} pidiendo otro intento:`);
}

async function pedidoDelExtra(c, env, p, ia, texto) {
  const pide = extrasMencionados(c, ia.quitar, Object.keys(catalogoExtras(c)));
  if (!pide.length) return null;
  const tiene = await extrasDe(env, p);
  const faltan = pide.filter((k) => !tiene.includes(k));
  if (!faltan.length) return null;
  const enEste = pide.filter((k) => tiene.includes(k));
  const nombre = textoExtras(c, faltan);
  if (!enEste.length && p.telefono) {
    const otros = await env.DB.prepare(`SELECT * FROM pedidos WHERE telefono=? AND id<>? AND cerrado=0 AND estado NOT IN ('CHAT', 'CANCELADO', 'ENTREGADO', 'DEVUELTO') ORDER BY creado_en DESC`).bind(p.telefono, p.id).all();
    for (const q of otros.results || []) {
      const suyos = await extrasDe(env, q);
      if (!faltan.every((k) => suyos.includes(k))) continue;
      await linea(c, env, p, `↪️ Pidió quitar ${esc(nombre)}, pero este pedido no lo tiene. Lo tiene su pedido #${esc(q.num || '?')}: sigo allá.`);
      await actualizar(env, q.id, { ultimo_msg_cliente: ahora() });
      q.ultimo_msg_cliente = ahora();
      await linea(c, env, q, `👤 <b>${esc(q.primer_nombre)}:</b> ${esc(texto)}\n<i>(me llegó en el tema del #${esc(p.num || '?')})</i>`);
      return q;
    }
  }
  const hayMas = enEste.length > 0 || [ia.direccion, ia.ciudad, ia.telefono, ia.cantidad, ia.otro].some((v) => String(v || '').trim());
  if (!hayMas) {
    await linea(c, env, p, `ℹ️ Pidió quitar ${esc(nombre)}, pero su pedido no lo tiene. Se lo expliqué.`);
    await waTexto(c, env, p, RESPUESTAS.no_tiene_extra(p.primer_nombre, nombre, p.detalle));
    return 'listo';
  }
  await linea(c, env, p, `ℹ️ Pidió quitar ${esc(nombre)}, pero su pedido no lo tiene. Sigo con lo demás que pidió.`);
  await waTexto(c, env, p, RESPUESTAS.ojo_no_tiene(nombre));
  ia.quitar = enEste.length ? textoExtras(c, enEste) : '';
  ia.respuesta = '';
  return null;
}

function actualDe(p, campos) {
  const x = {};
  if (campos.includes('dirección')) x.direccion = p.direccion;
  if (campos.includes('ciudad')) x.ciudad = p.ciudad;
  if (campos.includes('teléfono')) x.telefono = p._entrega || telBonito(p.telefono).replace(/\s/g, '');
  if (campos.includes('cantidad')) x.otro = `cantidad: ${p.detalle} por ${p.total}`;
  return x;
}

async function quitarBotonCambio(c, env, p, x) {
  if (!x || !x._msg) return;
  const d = await destino(c, env, p);
  try { await tg(c, 'editMessageReplyMarkup', { chat_id: d.chat_id, message_id: x._msg, reply_markup: { inline_keyboard: [] } }); } catch (_) {}
}

async function soltarCambioDropi(c, env, p, previa) {
  await quitarBotonCambio(c, env, p, previa);
  await borrarPropuesta(env, p);
}

// Solución, nombre exacto de la orden (con tildes), dirección y celular, listos para pegar en Dropi
async function bloqueDropiNovedad(env, p, x) {
  const nov = await env.DB.prepare(`SELECT tipo FROM novedades WHERE pedido_id=? ORDER BY inicio DESC LIMIT 1`).bind(p.id).first().catch(() => null);
  const tel = (x && x.telefono && telefonoEc(x.telefono)) || telefonoEc(p.telefono);
  return textoParaDropi({
    solucion: x && x.otro, tipo: nov && nov.tipo,
    nombre: (await ajuste(env, 'dropi_nombre:' + p.id)) || p.nombre,
    direccion: (x && x.direccion) || p.direccion, ciudad: (x && x.ciudad) || p.ciudad,
    celular: tel ? tel.local : '',
  });
}

async function avisarCambioDropi(c, env, p, x, titulo) {
  await quitarBotonCambio(c, env, p, x);
  x._v = Math.max(Number(x._v) || 0, Number(await ajuste(env, 'cambio_v:' + p.id)) || 0) + 1;
  await guardarAjuste(env, 'cambio_v:' + p.id, x._v);
  const orden = p.dropi_id && !['creada', 'creando'].includes(p.dropi_id) ? ` (orden <code>${esc(p.dropi_id)}</code>)` : '';
  const guia = p.guia ? ` (guía <code>${esc(p.guia)}</code>)` : '';
  const que = titulo
    ? titulo.split('{orden}').join(orden).split('{guia}').join(guia)
    : p.estado === 'NOVEDAD'
    ? `✏️ Respondió a la novedad${guia}. Soluciónala en Dropi${orden} con esto:`
    : enCamino(p)
    ? `✏️ Pidió un cambio y el paquete ya salió${guia}. Pásalo en Dropi${orden}: si ya tiene novedad, con Solucionar; si no, por el chat de soporte de Dropi. Esto es lo que pidió:`
    : p.dropi_id
      ? `✏️ Pidió un cambio. Cámbialo en Dropi${orden}:`
      : `✏️ Pidió un cambio y su pedido ya estaba confirmado. Si ya creaste la orden en Dropi, cámbiala allá. Si todavía no, ${x.otro ? 'créala tú en Dropi con el cambio y escribe aquí /orden NÚMERO' : x.sin_precio ? 'escribe aquí /total VALOR y después toca 🧾 Crear orden en Dropi' : 'toca 🧾 Crear orden en Dropi en la tarjeta y la creo con lo nuevo'}:`;
  const pie = [
    x._v > 1 ? '(Este mensaje reemplaza al anterior.)' : '',
    x.sin_precio && p.dropi_id ? `Como cambia la cantidad, cuando lo hagas escribe aquí <code>/total VALOR</code> con el total del pedido.` : '',
    'Cuando esté hecho, toca el botón y yo le aviso a ella.',
  ].filter(Boolean).join('\n');
  const paraDropi = ['NOVEDAD', 'EN_REPARTO'].includes(p.estado) ? '\n\n' + (await bloqueDropiNovedad(env, p, x)) : '';
  const r = await linea(c, env, p, `${que}\n${copiable(x)}${paraDropi}\n${pie}`, {
    reply_markup: { inline_keyboard: [[{ text: '✅ Ya lo cambié en Dropi', callback_data: `cambio_hecho:${p.id}:${x._v}` }]] },
  });
  x._msg = r && r.ok && r.result ? r.result.message_id : null;
  await guardarPropuesta(env, p, x);
}

async function vincularOrden(c, env, p, args, m) {
  const id = String(args[0] || '').replace(/[^\w-]/g, '').slice(0, 40);
  const valor = monto(args[1]);
  const decir = (t) => tg(c, 'sendMessage', { chat_id: m.chat.id, message_thread_id: m.message_thread_id, text: t });
  if (!id) return decir('Escríbelo así: /orden 123456 (el número de la orden en Dropi). Si cambió el total: /orden 123456 120');
  if (p.estado === 'CHAT') return decir('Este tema es de un chat sin pedido, no le puedo vincular una orden.');
  if (FINALES.has(p.estado) && !(p.estado === 'CANCELADO' && !p.cerrado)) return decir('Este pedido ya está cerrado.');
  const otra = await env.DB.prepare('SELECT num FROM pedidos WHERE dropi_id=? AND id<>?').bind(id, p.id).first();
  if (otra) return decir(`Esa orden ya está vinculada al pedido #${otra.num || '?'}. Revisa el número.`);
  const venia = p.estado;
  const anterior = p.dropi_id && !['creada', 'creando'].includes(p.dropi_id) && p.dropi_id !== id && venia !== 'CANCELADO' ? p.dropi_id : '';
  const antesEnFlujoA = cambioLoHagoYo(p);
  await actualizar(env, p.id, { dropi_id: id, dropi_estado: '', dropi_check: null });
  p.dropi_id = id; p.dropi_estado = ''; p.dropi_check = null;
  await cancelarProgramados(env, p.id, ['despachar', 'provincia_espera', 'provincia_pregunta']);
  if (venia === 'CANCELADO') {
    await cancelarProgramados(env, p.id, ['texto', 'aviso']);
    for (const t of ['DESPACHADO', 'EN_REPARTO', 'NOVEDAD', 'NOVEDAD_ESPERA', 'ENTREGADO', 'CAMBIO_SALIO', 'ANULADA', 'CANCELAR_EN_CAMINO']) await quitarMarca(env, p, t);
  }
  let falta = '', usado = false;
  const propuesta = await propuestaGuardada(env, p);
  if (antesEnFlujoA && propuesta) {
    const x = { ...propuesta };
    if (x.sin_precio && valor) { x.cantidad = x.sin_precio; x.total = dinero(valor); delete x.sin_precio; usado = true; }
    else if (x.sin_precio) { x.cantidad = x.sin_precio; x.total = ''; falta = nombrePaquete(x.sin_precio); delete x.sin_precio; }
    await aplicarPropuesta(c, env, p, x, true);
  } else if (propuesta && propuesta.sin_precio && valor) {
    const x = { ...propuesta, cantidad: propuesta.sin_precio, total: dinero(valor) };
    delete x.sin_precio;
    await guardarPropuesta(env, p, x);
    usado = true;
  }
  if (valor && !usado) await ponerTotal(c, env, p, valor);
  const sinTotal = monto(p.total) == null;
  if (['PENDIENTE', 'SIN_RESPUESTA', 'CAMBIO', 'SIN_WHATSAPP', 'CANCELADO'].includes(venia)) {
    await cancelarProgramados(env, p.id, ['recordatorio1', 'recordatorio2', 'sin_respuesta', 'cambio_espera']);
    await ponerEstado(c, env, p, 'CONFIRMADO', { confirmado_en: ahora(), atencion: sinTotal ? 1 : 0 });
    await hoja(c, env, p, { estado: 'CONFIRMADO', nota: `Orden Dropi ${id}` });
    if (venia !== 'CANCELADO' && ventanaAbierta(p)) await waAvisoDeTi(c, env, p, RESPUESTAS.confirmado(p.primer_nombre, totalPagar(c, p)));
  } else {
    if (p.atencion && !(await pendienteTuyo(env, p))) await atencion(c, env, p, false);
    await hoja(c, env, p, { nota: `Orden Dropi ${id}` });
    await renombrar(c, env, p);
    if (valor && !usado && ventanaAbierta(p)) await waAvisoDeTi(c, env, p, RESPUESTAS.total_nuevo(p.primer_nombre, totalPagar(c, p)));
  }
  const avisos = [
    falta ? `💵 Falta el total de ${esc(falta)}: escribe aquí <code>/total VALOR</code>.` : '',
    anterior ? `⚠️ Ojo: antes estaba vinculada la orden <code>${esc(anterior)}</code>. Si en Dropi quedaron dos, cancela la que sobra para que no salgan dos paquetes.` : '',
  ].filter(Boolean).join('\n');
  await linea(c, env, p, `🧾 Orden de Dropi <code>${esc(id)}</code> vinculada. Desde ahora la sigo yo y le aviso a ella de cada paso.${avisos ? '\n' + avisos : ''}`);
}

async function ponerTotal(c, env, p, valor) {
  const total = dinero(valor);
  await env.DB.prepare('DELETE FROM ajustes WHERE clave=?').bind('total_raro:' + p.id).run();
  await actualizar(env, p.id, { total });
  p.total = total;
  await hoja(c, env, p, { total, nota: `Total: ${total}` });
  await refrescarTarjeta(c, env, p);
  return total;
}

async function comandoTotal(c, env, p, args, m) {
  const decir = (t) => tg(c, 'sendMessage', { chat_id: m.chat.id, message_thread_id: m.message_thread_id, text: t, parse_mode: 'HTML' });
  const valor = monto(args[0]);
  if (!(valor > 0)) return decir('Escríbelo así: /total 120 (el total del pedido).');
  if (p.estado === 'CHAT' || FINALES.has(p.estado)) return decir('Este pedido ya está cerrado.');
  await env.DB.prepare('DELETE FROM ajustes WHERE clave=?').bind('total_raro:' + p.id).run();
  p._entrega = await ajuste(env, 'entrega:' + p.id);
  const x = await propuestaGuardada(env, p);
  if (x && x.sin_precio) {
    const completa = { ...x, cantidad: x.sin_precio, total: dinero(valor) };
    delete completa.sin_precio;
    if (cambioLoHagoYo(p)) {
      await guardarPropuesta(env, p, completa);
      await linea(c, env, p, `💵 Listo: ${esc(nombrePaquete(completa.cantidad))} por ${esc(completa.total)}. Se lo muestro a ella para que lo confirme.`);
      if (completa.otro) return decir('Ojo: también pidió algo que no puedo hacer solo; cuando lo resuelvas toca ✅ Confirmar.');
      if (p.atencion && !(await pendienteTuyo(env, p))) await atencion(c, env, p, false);
      if (aDeshoras(c, p)) {
        await cancelarProgramados(env, p.id, ['revisar']);
        await programar(env, p, 'revisar', proximaApertura(c));
        return linea(c, env, p, `🕗 Es de noche en Ecuador, así que se lo muestro a las ${fmtHora(proximaApertura(c))}.`);
      }
      await esperarCambio(env, p);
      return revisarCambio(c, env, p);
    }
    if (!p.dropi_id) return avisarCambioDropi(c, env, p, completa);
    const resumen = await aplicarPropuesta(c, env, p, completa, true);
    await quitarBotonCambio(c, env, p, x);
    await waAvisoDeTi(c, env, p, RESPUESTAS.cambio_hecho(p.primer_nombre, resumen ? resumenPropuesta({ ...completa, otro: undefined }, true) : ''));
    if (p.atencion && !(await pendienteTuyo(env, p))) await atencion(c, env, p, false);
    return;
  }
  const total = await ponerTotal(c, env, p, valor);
  await linea(c, env, p, `💵 Total actualizado: ${esc(total)}.`);
  if (p.atencion && !(await pendienteTuyo(env, p))) await atencion(c, env, p, false);
  if (['PENDIENTE', 'SIN_RESPUESTA', 'CAMBIO'].includes(p.estado)) return;
  if (ventanaAbierta(p)) await waAvisoDeTi(c, env, p, RESPUESTAS.total_nuevo(p.primer_nombre, totalPagar(c, p)));
}

async function pendienteTuyo(env, p) {
  const x = await propuestaGuardada(env, p);
  if (x && datosDe(x) && (!cambioLoHagoYo(p) || x.otro || x.sin_precio)) return { cambio: x };
  if (yaAvisado(p, 'CANCELAR_EN_CAMINO')) return { cancelar: true };
  if (p.estado !== 'CHAT' && !FINALES.has(p.estado) && monto(p.total) == null) return { total: true };
  return null;
}

async function canalNovedades(c, env, p, motivo) { try { const grupo = await ajuste(env, 'grupo'); if (!grupo) return; let tid = await ajuste(env, 'topico_novedades'); const fila = (x, m) => `⚠️ <b>#${x.num || ''} ${esc(nombreCorto(x.nombre))}</b> · ${esc(x.ciudad || '')}${m ? ' — ' + esc(m) : ''}${x.guia ? ' · guía ' + esc(x.guia) : ''}${x.topic_id ? ' · <a href="https://t.me/c/' + String(grupo).replace(/^-100/, '') + '/' + x.topic_id + '">abrir</a>' : ''}`; if (!tid) { const t = await tg(c, 'createForumTopic', { chat_id: grupo, name: '\u{1F6A8} Novedades', icon_color: 16478047 }); if (!t || !t.ok) return; tid = String(t.result.message_thread_id); await guardarAjuste(env, 'topico_novedades', tid); } if (!p) { const ab = await env.DB.prepare(`SELECT * FROM pedidos WHERE estado='NOVEDAD' AND cerrado=0 ORDER BY creado_en`).all(); const lista = (ab.results || []).map((x) => fila(x, '')); await tg(c, 'sendMessage', { chat_id: grupo, message_thread_id: Number(tid), text: '\u{1F6A8} <b>Novedades de entrega</b>\nAquí te aviso cada vez que la transportadora reporte una novedad.' + (lista.length ? '\n\nAbiertas ahora:\n' + lista.join('\n') : '\n\nAhora no hay novedades abiertas.'), parse_mode: 'HTML', disable_web_page_preview: true }); return; } await tg(c, 'sendMessage', { chat_id: grupo, message_thread_id: Number(tid), text: fila(p, motivo), parse_mode: 'HTML', disable_web_page_preview: true }); } catch (e) {} } async function urgente(c, env, p, motivo) {
  if (!p.atencion) {
    await actualizar(env, p.id, { atencion: 1 });
    p.atencion = 1;
    await renombrar(c, env, p);
  }
  await alerta(c, env, p, `👀 ${esc(nombreCorto(p.nombre))}${p.num ? ' (#' + p.num + ')' : ''} necesita tu respuesta: ${esc(motivo)}`, true);
}

/* ---------- Telegram: lo que escribes tú ---------- */

async function tgWebhook(upd, c, env) {
  if (upd.callback_query) return tgCallback(upd.callback_query, c, env);
  const m = upd.message;
  if (!m || !m.from || m.from.is_bot) return;
  const texto = (m.text || m.caption || '').trim();
  const esAdmin = String(m.from.id) === String(c.TG_ADMIN_ID);
  const grupo = await ajuste(env, 'grupo');
  const cmd = texto.split(/\s+/)[0].replace(/@\w+$/, '').toLowerCase();

  if (cmd === '/id') return tg(c, 'sendMessage', { chat_id: m.chat.id, message_thread_id: m.message_thread_id, text: `Este chat: <code>${m.chat.id}</code>\nTu usuario: <code>${m.from.id}</code>`, parse_mode: 'HTML' });
  if (cmd === '/vincular') {
    if (!esAdmin) return;
    if (m.chat.type !== 'supergroup' || !m.chat.is_forum) {
      return tg(c, 'sendMessage', { chat_id: m.chat.id, text: 'Esto va en un grupo con Temas activados. Crea el grupo, activa Temas en sus ajustes, agrégame como administrador y escribe /vincular ahí.' });
    }
    await guardarAjuste(env, 'grupo', m.chat.id);
    return tg(c, 'sendMessage', { chat_id: m.chat.id, text: '✅ Listo. Cada pedido tendrá su propio tema aquí. Lo que escribas dentro de un tema se le manda a la clienta por WhatsApp.' });
  }
  if (cmd === '/ycloud' && esAdmin) return tg(c, 'sendMessage', { chat_id: m.chat.id, message_thread_id: m.message_thread_id, text: await ycPreparar(c, env, texto.split(/\s+/)[1]), parse_mode: 'HTML' });
  if (cmd === '/novedades' && esAdmin) return canalNovedades(c, env, null, ''); if (cmd === '/resumen' && esAdmin) return tg(c, 'sendMessage', { chat_id: m.chat.id, message_thread_id: m.message_thread_id, text: await resumen(env), parse_mode: 'HTML' });
  if (cmd === '/producto' && esAdmin) {
    const dropi = {
      listar: (args) => dropiTool(c, env, 'list_products', args),
      items: listaDe,
      porId: c.DROPI_TOKEN ? async (id) => productoDeDropi(await dropiProductoPorId(c, env, id)) : null,
    };
    const enCodigo = [...new Set([c.PRODUCTO_CLAVE, ...Object.keys(PRODUCTOS_MAS)])];
    return tg(c, 'sendMessage', { chat_id: m.chat.id, message_thread_id: m.message_thread_id, text: (await comandoProducto(env, texto, dropi, enCodigo)).slice(0, 4000), parse_mode: 'HTML' });
  }
  if (cmd === '/abono' && esAdmin) return tg(c, 'sendMessage', { chat_id: m.chat.id, message_thread_id: m.message_thread_id, text: await comandoAbono(env, texto, { monto: Number(c.ABONO_MONTO), productos: Object.keys(c.productos) }), parse_mode: 'HTML' });
  if (cmd === '/video' && esAdmin) return tg(c, 'sendMessage', { chat_id: m.chat.id, message_thread_id: m.message_thread_id, reply_to_message_id: m.message_id, text: await comandoVideo(c, env, m, texto), parse_mode: 'HTML' });
  if (cmd === '/metricas' && esAdmin) return tg(c, 'sendMessage', { chat_id: m.chat.id, message_thread_id: m.message_thread_id, text: await comandoMetricas(c, env, texto), parse_mode: 'HTML' });
  if (cmd === '/dropi' && esAdmin) return tg(c, 'sendMessage', { chat_id: m.chat.id, message_thread_id: m.message_thread_id, text: await dropiResumenTexto(c, env), parse_mode: 'HTML' });
  if (cmd === '/cerrar' && esAdmin && m.message_thread_id) {
    const p = await pedidoPorTopico(env, m.message_thread_id);
    if (p) { await cerrarTopico(c, env, p); }
    return;
  }

  if (!grupo || String(m.chat.id) !== String(grupo) || !m.message_thread_id) {
    if (esAdmin && m.chat.type === 'private' && texto && !texto.startsWith('/')) {
      return tg(c, 'sendMessage', { chat_id: m.chat.id, text: 'Para escribirle a una clienta, hazlo dentro de su tema en el grupo. Comandos: /resumen, /metricas, /id, /vincular (en el grupo).' });
    }
    return;
  }
  if (!esAdmin) return;
  const p0 = await pedidoPorTopico(env, m.message_thread_id);
  if (!p0) return;
  return conCandado(env, 'wa:' + (p0.telefono || p0.id), async () => {
    const p = await pedidoPorTopico(env, m.message_thread_id);
    return temaTuyo(c, env, m, p, texto, cmd);
  });
}

async function temaTuyo(c, env, m, p, texto, cmd) {
  if (p) await usarProducto(c, env, p);
  const decir = (t) => tg(c, 'sendMessage', { chat_id: m.chat.id, message_thread_id: m.message_thread_id, text: t });
  if (texto.startsWith('/')) {
    if (cmd === '/orden') return vincularOrden(c, env, p, texto.split(/\s+/).slice(1), m);
    if (cmd === '/total') return comandoTotal(c, env, p, texto.split(/\s+/).slice(1), m);
    if (cmd === '/listo') {
      await quitarMarca(env, p, 'CANCELAR_EN_CAMINO');
      if (p.atencion) await atencion(c, env, p, false);
      return decir('✅ Listo, quité el 👀 de este tema.');
    }
    if (cmd === '/bot') {
      if (!marcaTiempo(p, 'PAUSA')) return decir('El bot ya está respondiendo en esta conversación.');
      return despausar(c, env, p);
    }
    if (cmd === '/pausa') {
      if (marcaTiempo(p, 'PAUSA')) return decir('El bot ya está callado en esta conversación. Escribe /bot para que vuelva a responder.');
      return pausar(c, env, p, true);
    }
    return decir('Ese comando no lo conozco. Lo que empieza con / no se le manda a la clienta. Dentro de un tema puedes usar: /orden NÚMERO (para vincular una orden que creaste tú en Dropi), /total VALOR (si cambió el total), /listo (quita el 👀), /pausa (calla al bot en esta conversación), /bot (el bot vuelve a responder) y /cerrar.');
  }
  if (!p.telefono) return decir('📵 Este pedido no tiene un número válido de WhatsApp.');

  let r;
  if (m.photo || m.document || m.voice || m.audio || m.video) {
    if (!ventanaAbierta(p)) r = { ok: false, motivo: 'pasaron más de 24 h desde su último mensaje; toca 📨 Avisarle que le escribo y háblale desde tu WhatsApp, o espera a que responda' };
    else {
      try {
        const f = m.photo ? m.photo[m.photo.length - 1] : (m.document || m.voice || m.audio || m.video);
        const bajada = await tgDescargar(c, f.file_id);
        const mime = m.photo ? 'image/jpeg' : (f.mime_type || 'application/octet-stream');
        const nombre = f.file_name || bajada.path.split('/').pop();
        const mediaId = await waSubir(c, bajada.bytes, mime, nombre);
        const tipoWA = m.photo ? 'image' : m.voice || m.audio ? 'audio' : m.video ? 'video' : 'document';
        const obj = { id: mediaId };
        if (m.caption && tipoWA !== 'audio') obj.caption = m.caption;
        if (tipoWA === 'document') obj.filename = nombre;
        r = await waEnviar(c, env, p, { type: tipoWA, [tipoWA]: obj }, 'tu:' + tipoWA, m.caption ? `[${tipoWA}] ${m.caption}` : `[${tipoWA}]`, true);
      } catch (e) { r = { ok: false, motivo: e.message }; }
    }
  } else if (texto) {
    if (!ventanaAbierta(p)) return guardarPendiente(c, env, m, p, texto);
    else r = await waEnviarRelay(c, env, p, texto);
  } else return;

  if (r.ok) {
    await quitarMarca(env, p, 'CANCELAR_EN_CAMINO');
    if (!(await pendienteTuyo(env, p))) await atencion(c, env, p, false);
    await quitarMarca(env, p, 'NOVEDAD_ESPERA');
    await tg(c, 'setMessageReaction', { chat_id: m.chat.id, message_id: m.message_id, reaction: [{ type: 'emoji', emoji: '👍' }] });
    if (!marcaTiempo(p, 'PAUSA')) await pausar(c, env, p);
  } else {
    await tg(c, 'sendMessage', { chat_id: m.chat.id, message_thread_id: m.message_thread_id, reply_to_message_id: m.message_id, text: `⛔ No se envió: ${r.motivo || r.detalle || 'error'}`, ...(texto ? botonWa(p, texto) : {}) });
  }
}

async function guardarPendiente(c, env, m, p, texto) {
  const hay = await env.DB.prepare(`SELECT COUNT(*) n, MAX(creado_en) u FROM outbox WHERE pedido_id=? AND tipo='tuyo_pendiente'`).bind(p.id).first();
  await programar(env, p, 'tuyo_pendiente', ahora() + 400 * 24 * H, { texto });
  const decir = (t, extra) => tg(c, 'sendMessage', { chat_id: m.chat.id, message_thread_id: m.message_thread_id, reply_to_message_id: m.message_id, text: t, ...(extra || {}) });
  if (hay && hay.n > 0 && ahora() - hay.u < 20 * H) return decir('📥 Guardado junto al anterior. Le llegan todos cuando toque el botón del aviso o escriba.');
  const r = await waPlantilla(c, env, p, 'mensaje', [p.primer_nombre, p.detalle]);
  if (r.ok) return decir('📨 Pasaron más de 24 h, así que le mandé un aviso con el botón «Ver mensaje». Apenas lo toque o responda, le llega esto solo. No tienes que hacer nada más.');
  return decir('📥 Tu mensaje quedó guardado y le llega solo cuando ella escriba. El aviso no salió (mira el motivo arriba).', botonWa(p, texto));
}

async function entregarPendientes(c, env, p) {
  const filas = await env.DB.prepare(`SELECT id, datos FROM outbox WHERE pedido_id=? AND tipo='tuyo_pendiente' ORDER BY creado_en`).bind(p.id).all();
  let n = 0, tuyos = 0;
  for (const o of filas.results || []) {
    let texto = '', delBot = false;
    try { const dd = JSON.parse(o.datos || '{}'); texto = dd.texto || ''; delBot = !!dd.bot; } catch (_) {}
    if (texto) {
      const r = await waEnviarRelay(c, env, p, texto);
      if (!r.ok) { await linea(c, env, p, `⛔ No pude entregarle tu mensaje guardado: ${esc(r.motivo || r.detalle || 'error')}`, botonWa(p, texto)); continue; }
      await linea(c, env, p, `📬 Ya le llegó tu mensaje guardado: <i>${esc(texto.slice(0, 300))}</i>`);
      n++;
      if (!delBot) tuyos++;
    }
    await env.DB.prepare('DELETE FROM outbox WHERE id=?').bind(o.id).run();
  }
  if (tuyos && !marcaTiempo(p, 'PAUSA')) await pausar(c, env, p);
  return n;
}

async function waEnviarRelay(c, env, p, texto) {
  const r = await waApi(c, `${c.WA_PHONE_ID}/messages`, { messaging_product: 'whatsapp', to: p.telefono, type: 'text', text: { body: texto, preview_url: false } });
  if (r.ok) {
    await registrar(env, p, 'out', 'tu', texto, r.messages && r.messages[0] && r.messages[0].id);
    await actualizar(env, p.id, { ultimo_msg_bot: ahora() });
    return { ok: true };
  }
  await registrar(env, p, 'error', 'tu', `${texto}\n[${r.codigo}] ${r.detalle}`);
  return r;
}

async function tgCallback(q, c, env) {
  const [accion, id, version] = String(q.data || '').split(':');
  const responder = (texto) => tg(c, 'answerCallbackQuery', { callback_query_id: q.id, text: texto || '', show_alert: false });
  if (String(q.from.id) !== String(c.TG_ADMIN_ID)) return responder('Solo el administrador.');
  const p0 = await pedidoPorId(env, id);
  if (!p0) return responder('No encuentro ese pedido.');
  return conCandado(env, 'wa:' + (p0.telefono || p0.id), async () => {
    const p = await pedidoPorId(env, id);
    return tgAccion(q, c, env, accion, version, p, responder);
  });
}

async function tgAccion(q, c, env, accion, version, p, responder) {
  if (p) await usarProducto(c, env, p);
  const n = p.primer_nombre;
  const quitarBotones = async () => { try { await tg(c, 'editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch (_) {} };
  switch (accion) {
    case 'nov_ok': {
      await quitarBotones();
      const hecho = await resolverNovedad(env, p.id);
      await cancelarProgramados(env, p.id, ['novedad_recordar']);
      if (hecho) await linea(c, env, p, `✅ Marcaste la novedad como solucionada en Dropi. El guardián deja de avisar.`);
      return responder(hecho ? 'Listo, novedad solucionada.' : 'Esa novedad ya no estaba abierta.');
    }
    case 'bot_on': {
      await quitarBotones();
      if (!marcaTiempo(p, 'PAUSA')) return responder('El bot ya estaba respondiendo.');
      await despausar(c, env, p);
      return responder('Listo, el bot vuelve a responder.');
    }
    case 'confirmar': {
      if (FINALES.has(p.estado)) return responder('Ya está cerrado.');
      if (enCamino(p)) return responder('Ya salió, no hace falta confirmar.');
      if (p.estado === 'CONFIRMADO' || p.estado === 'CHAT') return responder('No hay nada que confirmar.');
      const venia = p.estado;
      const propuesta = await propuestaGuardada(env, p);
      if (propuesta && propuesta.sin_precio) {
        await linea(c, env, p, `💵 Pidió ${esc(nombrePaquete(propuesta.sin_precio))} y no tengo ese precio. Escribe aquí <code>/total VALOR</code> (el total del pedido) y yo sigo con ella.`);
        return responder('Falta el total.');
      }
      const corregido = propuesta && !p.dropi_id ? await aplicarPropuesta(c, env, p, propuesta, false) : '';
      await cancelarProgramados(env, p.id, ['recordatorio1', 'recordatorio2', 'sin_respuesta', 'cambio_espera']);
      await prepararDespacho(c, env, p);
      await ponerEstado(c, env, p, 'CONFIRMADO', { confirmado_en: ahora(), atencion: 0 });
      await linea(c, env, p, `✅ Confirmado por ti · ${fmtHora(ahora())}`);
      await hoja(c, env, p, { estado: 'CONFIRMADO' });
      const listo = corregido || (venia === 'CAMBIO' && !propuesta);
      if (ventanaAbierta(p)) await waAvisoDeTi(c, env, p, listo ? RESPUESTAS.cambio_listo(n, totalPagar(c, p)) : RESPUESTAS.confirmado(n, totalPagar(c, p)));
      await despacharYa(c, env, p);
      return responder('Confirmado.');
    }
    case 'cancelar': {
      if (FINALES.has(p.estado)) return responder('Ya está cerrado.');
      const salio = enCamino(p);
      await cancelarProgramados(env, p.id);
      await ponerEstado(c, env, p, 'CANCELADO', { atencion: 0 });
      await linea(c, env, p, `🔴 Cancelado por ti · ${fmtHora(ahora())}`);
      await hoja(c, env, p, { estado: 'CANCELADO' });
      if (ventanaAbierta(p) && !salio) await waAvisoDeTi(c, env, p, RESPUESTAS.cancelado(n));
      if (p.dropi_id) await avisoDropiCancelar(c, env, p);
      else await cerrarTopico(c, env, p);
      return responder('Cancelado.');
    }
    case 'recordar': {
      if (!['PENDIENTE', 'SIN_RESPUESTA'].includes(p.estado)) return responder('Ya no está pendiente.');
      if (aDeshoras(c, p)) {
        await cancelarProgramados(env, p.id, ['recordar']);
        await programar(env, p, 'recordar', proximaApertura(c));
        await linea(c, env, p, `🕗 Es de noche en Ecuador, así que el recordatorio le llega a las ${fmtHora(proximaApertura(c))}.`);
        return responder('Se lo mando a las 8.');
      }
      await waPlantilla(c, env, p, 'recordatorio', [n, p.detalle, [p.direccion, p.ciudad].filter(Boolean).join(', ')]);
      return responder('Enviado.');
    }
    case 'contacto': {
      await waPlantilla(c, env, p, 'contacto', [n, p.detalle]);
      await linea(c, env, p, `📨 Le avisaste que le vas a escribir desde otro número. Ahora hazlo desde tu WhatsApp:`, botonHumano(c, p));
      return responder('Enviado.');
    }
    case 'abono_ok': {
      if (p.abono === 'PAGADO') return responder('Ya estaba registrado.');
      await actualizar(env, p.id, { abono: 'PAGADO' }); p.abono = 'PAGADO';
      await renombrar(c, env, p);
      await linea(c, env, p, `💵 Abono registrado · ${fmtHora(ahora())}`);
      await contar(env, 'abono', p.id, 1, p.id);
      await hoja(c, env, p, { abono: 'PAGADO' });
      const t = monto(p.total), a = Number(c.ABONO_MONTO), d = Number(c.ABONO_DESCUENTO);
      const resto = t != null ? dinero(Math.max(0, t - a - d)) : 'el resto';
      if (ventanaAbierta(p)) await waAvisoDeTi(c, env, p, RESPUESTAS.abono_ok(n, dinero(a), resto));
      await quitarBotones();
      if (marcaTiempo(p, 'ABONO_OBLIGATORIO') && p.estado === 'CONFIRMADO' && !p.dropi_id) {
        await cancelarProgramados(env, p.id, ['abono_obligatorio']);
        if (await pedirCalle(c, env, p)) return responder('Abono registrado. Le pedí la calle antes de crear la orden.');
        await despacharYa(c, env, p);
        return responder('Abono registrado. Creando la orden en Dropi.');
      }
      return responder('Abono registrado.');
    }
    case 'despachar': {
      if (FINALES.has(p.estado)) return responder('Ya está cerrado.');
      if (p.dropi_id) return responder('Ya tiene orden en Dropi: ' + p.dropi_id);
      const propuesta = await propuestaGuardada(env, p);
      if (propuesta && propuesta.sin_precio && !enCamino(p)) {
        await linea(c, env, p, `💵 Pidió ${esc(nombrePaquete(propuesta.sin_precio))} y no tengo ese precio. Escribe aquí <code>/total VALOR</code> (el total del pedido) y después toca 🧾 otra vez.`);
        return responder('Falta el total.');
      }
      await responder('Creando la orden en Dropi…');
      const fallo = marcaTiempo(p, 'NO_DESPACHO');
      const corregido = propuesta && !enCamino(p) ? await aplicarPropuesta(c, env, p, propuesta, false) : '';
      if (propuesta) await quitarBotonCambio(c, env, p, propuesta);
      await prepararDespacho(c, env, p, true);
      await dropiDespachar(c, env, p, true);
      if (!p.dropi_id || p.dropi_id === 'creando') return;
      await quitarMarca(env, p, 'NO_DESPACHO');
      const confirmo = await confirmarTrasOrden(c, env, p, corregido);
      if (!confirmo && corregido) await waAvisoDeTi(c, env, p, RESPUESTAS.cambio_hecho(n, corregido));
      if (propuesta && propuesta.otro) {
        await avisarCambioDropi(c, env, p, { otro: propuesta.otro });
        return urgente(c, env, p, `falta en Dropi: ${propuesta.otro}`);
      }
      const resuelto = corregido || (fallo && !(p.ultimo_msg_cliente > fallo));
      if (p.atencion && resuelto && !p._revisar && !(await pendienteTuyo(env, p))) await atencion(c, env, p, false);
      return;
    }
    case 'cambio_hecho': {
      const x = await propuestaGuardada(env, p);
      await quitarBotones();
      if (!x) return responder('Ese cambio ya estaba aplicado.');
      const viejo = version ? !!x._v && String(x._v) !== version : Number(x._v) > 1;
      if (viejo) return responder('Ese mensaje quedó viejo. Usa el botón del último mensaje.');
      const hecho = { ...x };
      if (hecho.sin_precio) { hecho.cantidad = hecho.sin_precio; hecho.total = ''; delete hecho.sin_precio; }
      const resumen = await aplicarPropuesta(c, env, p, hecho, true);
      if (!resumen && x.otro) {
        await linea(c, env, p, `✏️ Cambio hecho en Dropi: ${esc(x.otro)}`);
        await hoja(c, env, p, { nota: `Cambiado en Dropi: ${x.otro}` });
      }
      const paraElla = resumenPropuesta({ ...hecho, otro: undefined }, true);
      if (p.estado === 'NOVEDAD') { await cancelarProgramados(env, p.id, ['novedad_recordar']); await resolverNovedad(env, p.id); }
      await waAvisoDeTi(c, env, p, enCamino(p) ? RESPUESTAS.cambio_registrado(n, paraElla) : RESPUESTAS.cambio_hecho(n, paraElla));
      if (x.sin_precio) {
        await linea(c, env, p, `💵 Falta el total: escribe aquí <code>/total VALOR</code> con lo que ella paga ahora por ${esc(nombrePaquete(x.sin_precio))} (por ejemplo /total 120) y yo le aviso.`);
        return responder('Falta el total.');
      }
      if (p.atencion && !(await pendienteTuyo(env, p))) await atencion(c, env, p, false);
      return responder('Listo, le avisé.');
    }
    case 'abono_malo': {
      await actualizar(env, p.id, { abono: p.quiere_abono ? 'QUIERE' : '' }); p.abono = p.quiere_abono ? 'QUIERE' : '';
      await renombrar(c, env, p);
      await hoja(c, env, p, { abono: p.abono });
      if (ventanaAbierta(p)) await waAvisoDeTi(c, env, p, RESPUESTAS.abono_malo(n));
      await quitarBotones();
      return responder('Le pedí que lo mande de nuevo.');
    }
    default:
      return responder('Acción desconocida.');
  }
}

async function resumen(env) {
  const hoy = ahora() - (ahora() + EC_OFFSET) % (24 * H);
  const r = await env.DB.prepare('SELECT estado, COUNT(*) n FROM pedidos WHERE creado_en>=? AND estado<>? GROUP BY estado').bind(hoy, 'CHAT').all();
  const ab = await env.DB.prepare('SELECT COUNT(*) n FROM pedidos WHERE cerrado=0 AND estado<>?').bind('CHAT').first();
  const at = await env.DB.prepare('SELECT COUNT(*) n FROM pedidos WHERE atencion=1 AND cerrado=0').first();
  const partes = (r.results || []).map((x) => `${EMOJI[x.estado] || ''} ${x.estado.toLowerCase().replace('_', ' ')}: ${x.n}`);
  return `<b>Hoy</b> (Ecuador)\n${partes.join('\n') || 'sin pedidos todavía'}\n\nAbiertos en total: ${ab ? ab.n : 0}\n👀 Esperan tu respuesta: ${at ? at.n : 0}`;
}


/* ---------- respuesta con IA (opcional) ---------- */

function estadoHumano(e) {
  return ({ PENDIENTE: 'pedido recibido, falta que confirme', SIN_RESPUESTA: 'pedido recibido, no ha confirmado', CONFIRMADO: 'confirmado, en preparación',
    CAMBIO: 'pidió cambiar datos', DESPACHADO: 'ya salió con la transportadora', EN_REPARTO: 'sale a entrega hoy', NOVEDAD: 'la transportadora no pudo entregar',
    ENTREGADO: 'entregado', CANCELADO: 'cancelado', DEVUELTO: 'devuelto', SIN_WHATSAPP: 'pedido recibido', CHAT: 'sin pedido abierto' })[e] || e;
}

async function saludIA(c, falla, e) {
  try {
    await problema(c.env, 'ia', falla, {
      umbral: 3, avisar: (t) => avisarAdmin(c, t), resuelto: '✅ La IA volvió a responder.',
      mensaje: `⚠️ <b>La IA no responde</b> (${esc(String((e && e.message) || e || '').slice(0, 150))}). Mientras tanto el bot usa sus respuestas fijas y te pasa los chats que no entiende. Revisa el saldo y la clave en Alibaba Model Studio.`,
    });
  } catch (_) {}
}

async function llamarLLM(c, cuerpo, op = {}) {
  const base = { ...cuerpo };
  if (/googleapis\.com/i.test(c.LLM_URL)) base.extra_body = { google: { thinking_config: { thinking_budget: 0 } } };
  if (/aliyuncs\.com/i.test(c.LLM_URL)) base.enable_thinking = false;
  const limite = op.limite || 15000;
  const intento = async (b) => {
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), limite);
    try {
      const r = await red(c, c.LLM_URL, { method: 'POST', headers: { Authorization: `Bearer ${c.LLM_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(b), signal: corte.signal });
      const texto = await r.text();
      let j = {};
      try { j = JSON.parse(texto); } catch (_) {}
      if (r.ok && j.usage) await guardarUsoIA(c.env, j.model || b.model, j.usage).catch(() => {});
      return { ok: r.ok, status: r.status, j, texto };
    } catch (e) {
      throw new Error(corte.signal.aborted ? `tardó más de ${Math.round(limite / 1000)} segundos` : (e && e.message) || String(e));
    } finally {
      clearTimeout(reloj);
    }
  };
  const pedirCrudo = async () => {
    let r = await intento({ ...base, response_format: { type: 'json_object' } });
    if (!r.ok && r.status === 400) r = await intento(base);
    const sinAcceso = (x) => !x.ok && (x.status === 403 || x.status === 401) && /denied|eligible|quota|arrearage|overdue/i.test(x.texto || '');
    for (const otro of String(c.LLM_RESPALDO || '').split(',').map((x) => x.trim()).filter((x) => x && x !== base.model)) {
      if (!sinAcceso(r)) break;
      r = await intento({ ...base, model: otro, response_format: { type: 'json_object' } });
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}: ${(r.j.error && r.j.error.message) || r.texto.replace(/\s+/g, ' ').slice(0, 160)}`);
    return r.j;
  };
  const pedir = async () => {
    try {
      const j = await pedirCrudo();
      await saludIA(c, false);
      return j;
    } catch (e) {
      await saludIA(c, true, e);
      throw e;
    }
  };
  if (!op.respaldo) return pedir();
  // Si la primera no contesta a tiempo (o falla), se lanza otra igual y se usa la que llegue primero.
  // Si una falla rápido, se reintenta (hasta 3 en total).
  return new Promise((resolve, reject) => {
    let vivos = 0, intentos = 0, listo = false, reloj = null;
    const t0 = Date.now();
    const lanzar = () => {
      intentos++; vivos++;
      pedir().then((j) => { if (!listo) { listo = true; clearTimeout(reloj); resolve(j); } }, (e) => {
        vivos--;
        if (listo) return;
        if (intentos < 3 && Date.now() - t0 < op.respaldo * 1.5) { clearTimeout(reloj); lanzar(); return; }
        if (vivos === 0) { listo = true; clearTimeout(reloj); reject(e); }
      });
    };
    reloj = setTimeout(() => { if (!listo && intentos < 2) lanzar(); }, op.respaldo);
    lanzar();
  });
}

function resumenCambio(ia) {
  const partes = [];
  if (ia.direccion) partes.push(`dirección → ${ia.direccion}`);
  if (ia.ciudad) partes.push(`ciudad → ${ia.ciudad}`);
  if (ia.telefono) partes.push(`teléfono → ${ia.telefono}`);
  if (ia.cantidad) partes.push(`cantidad → ${ia.cantidad}`);
  if (ia.quitar) partes.push(`quitar → ${ia.quitar}`);
  if (ia.otro) partes.push(ia.otro);
  return partes.join(' · ');
}

async function razonarConIA(c, env, p, texto, waId) {
  if (!c.ia) return null;
  const hoy = ahora() - (ahora() + EC_OFFSET) % (24 * H);
  const usados = await env.DB.prepare(`SELECT COUNT(*) n FROM mensajes WHERE pedido_id=? AND tipo='ia' AND creado_en>=?`).bind(p.id, hoy).first();
  if (usados && usados.n >= Number(c.LLM_MAX_DIA)) {
    await problema(env, `ia_limite:${p.id}:${diaEc(ahora())}`, true, { avisar: (t) => alerta(c, env, p, t, true),
      mensaje: `🤖 La conversación de ${esc(nombreCorto(p.nombre))}${p.num ? ' (#' + p.num + ')' : ''} llegó al límite de ${esc(c.LLM_MAX_DIA)} respuestas de IA de hoy (LLM_MAX_DIA). Hasta mañana no le responde la IA: escríbele tú.` }).catch(() => {});
    return null;
  }
  const hist = await env.DB.prepare(`SELECT sentido, tipo, texto FROM mensajes WHERE pedido_id=? AND tipo<>'ia' AND tipo<>'error' AND (wa_id IS NULL OR wa_id<>?) ORDER BY creado_en DESC, id DESC LIMIT ${p.estado === 'CHAT' ? 16 : 8}`).bind(p.id, waId || '').all();
  const previos = (hist.results || []).reverse().filter((m) => m.texto && m.tipo !== 'error').map((m) => ({ role: m.sentido === 'in' ? 'user' : 'assistant', content: String(m.texto).replace(/\n\[[^\]]*\]$/, '').slice(0, 600) }));
  const conPedido = p.estado !== 'CHAT' && !FINALES.has(p.estado);
  const esperaCambio = conPedido ? await env.DB.prepare(`SELECT id FROM outbox WHERE pedido_id=? AND tipo='cambio_espera'`).bind(p.id).first() : null;
  const pendiente = conPedido ? await propuestaGuardada(env, p) : null;
  try {
    const anuncio = conPedido ? null : await ajuste(env, 'anuncio:' + p.id);
    const { salida, lectura } = await pensarIA(c, p, previos, texto, { esperaCambio: !!esperaCambio, pendiente, anuncio });
    await registrar(env, p, 'sys', 'ia', `[${salida.intencion}] ${salida.respuesta}`);
    await linea(c, env, p, `🤖 ${lectura ? 'Leí: «' + esc(lectura) + '» → ' : ''}${esc(salida.intencion)}${salida.listo ? ' (ya dio todo)' : ''}${salida.respuesta ? ': ' + esc(salida.respuesta) : ''}`);
    return salida;
  } catch (e) {
    await linea(c, env, p, `🤖 La IA no respondió (${esc(e.message).slice(0, 120)}); sigo con la respuesta fija.`);
    return null;
  }
}

async function pensarIA(c, p, previos, texto, ctx) {
  const conPedido = p.estado !== 'CHAT' && !FINALES.has(p.estado);
  const esperaCambio = !!(ctx && ctx.esperaCambio);
  const pendiente = (ctx && ctx.pendiente) || null;
  const nuevo = c.productos[c.PRODUCTO_NUEVO] || null;
  const venta = conPedido ? null : nuevo || c.productos[c.PRODUCTO_CLAVE];
  const ficha = venta ? venta.FICHA : c.FICHA;
  const otroProducto = conPedido && nuevo && c.productoClave !== c.PRODUCTO_NUEVO ? nuevo : null;
  const ejemploExtra = (Object.values(catalogoExtras(c))[0] || {}).nombre || '';
  const datos = [
    `nombre: ${p.primer_nombre}`,
    conPedido ? `pedido: ${p.detalle}` : p.detalle && p.detalle !== 'sin pedido' ? `no tiene un pedido abierto (su último pedido fue ${p.detalle}, ${estadoHumano(p.estado)})` : 'no tiene pedido abierto',
    conPedido && p.total ? `total a pagar en efectivo al recibir: ${totalPagar(c, p)}` : '',
    p.direccion ? `${conPedido ? 'dirección de entrega registrada' : 'dirección de su pedido anterior'}: ${p.direccion}${p.ciudad ? ', ' + p.ciudad : ''}` : '',
    p.telefono ? `teléfono registrado: ${telBonito(p.telefono)}` : '',
    conPedido ? `estado del pedido: ${estadoHumano(p.estado)}` : '',
    conPedido && p.transportadora ? `lo lleva: ${nombreTransportadora(p.transportadora)}` : '',
    conPedido && p.guia ? `número de guía: ${p.guia}` : '',
    enCamino(p) ? 'el paquete ya salió: cualquier cambio se le pasa a la transportadora y no es inmediato' : '',
    conPedido && p.abono === 'PAGADO' ? `ya hizo un abono de ${dinero(Number(c.ABONO_MONTO))}` : '',
    esperaCambio ? 'hace poco dijo que quiere cambiar algo del pedido: si ahora manda un dato (una dirección, un teléfono, una cantidad), la intención es cambiar' : '',
    datosDe(pendiente) ? `cambio que ya pidió y todavía no se aplica: ${resumenPropuesta(pendiente)}` : '',
    !conPedido && ctx && ctx.anuncio ? `llegó desde un anuncio que dice: "${String(ctx.anuncio).slice(0, 160)}"` : '',
  ].filter(Boolean).join('\n');
  const sistema =
    `Atiendes el WhatsApp de okaa, una tienda de Ecuador que vende por internet y cobra en efectivo al entregar. Hablas con clientas mayores que escriben con faltas de ortografía, sin tildes, con abreviaturas o mal el teclado: entiende lo que quieren decir aunque esté mal escrito. Escriben como suena: confunden s, c y z (canselar es cancelar, nesesito es necesito), b y v, ll e y, y se comen la h (asen es hacen, aser es hacer, ay es hay); usan q o k por "que", x por "por" y ci por "sí". Casi nunca ponen comas, puntos ni signos de pregunta, así que no decidas por la puntuación: decide por el sentido y por lo que se venía hablando en la conversación. Si lo que quiso decir depende de una coma que no puso (por ejemplo "no lo quiero" o "no canselo el pedido") y la conversación no lo aclara, elige "otro" y pregúntale con palabras sencillas cuál de las dos quiso decir (si ya se lo preguntaste y sigue sin estar claro, pon necesita_humano en true). Si el último mensaje de la tienda fue una pregunta, lee lo que ella escribe como la respuesta a esa pregunta: un "no" o un "si" al inicio contesta la pregunta y lo que viene después es lo que ella quiere (si le preguntaron "¿desea que se envíe a una agencia?" y contesta "no canselo el pedido", quiere decir "no, cancelo el pedido"). Si pide perdón o se disculpa sin decir nada más, no le repitas la pregunta: dile que no pasa nada y que toque uno de los botones de arriba. Respondes con frases cortas y palabras sencillas, una sola idea o una sola pregunta por mensaje, cálidas y claras, en español neutro de Ecuador. Trátala de "tú"; si ella te escribe de "usted", respóndele de "usted". No uses jerga ni modismos aunque ella los use (no digas ñaña, veci, pana, mi reina ni chévere); sí puedes decir "con gusto", "claro" o "listo". Nunca le corrijas la ortografía ni le hagas notar cómo escribe. Mayúsculas, letras repetidas (siii, holaaa) o signos repetidos (???, !!!) no son enojo: así escribe mucha gente. Máximo 3 líneas. A lo mucho un emoji 💖. Sin listas ni negritas.\n\n` +
    `CÓMO ESCRIBEN (léelo así):\n- Escriben como suena: confunden s, c y z (canselar es cancelar, nesesito es necesito, sensillo es sencillo), b y v (boy es voy, enbiar es enviar, biene es viene), ll e y (yega es llega, yamar es llamar), g y j (jente es gente), y ponen o se comen la h (ola es hola, ablar es hablar, ijo es hijo, ubiese es hubiese, hera es era).\n- Confunden palabras que suenan igual: hay, ahí y ay; a ver y haber (aver); echo y hecho; vaya y valla; ves y vez; a y ha; si y sí; mas y más. Decide por el sentido, nunca por cómo está escrita.\n- Abrevian: q, k o ke es "que"; x es "por" (xfa es por favor); xq o pq es "porque" o "por qué"; tmb o tb es "también"; dnd es "dónde"; bn es "bien"; ntp es "no te preocupes"; msj es "mensaje"; info es "información"; d es "de"; ci o zi es "sí".\n- En la Costa a veces se comen la s del final (lo do es "los dos", vamo es "vamos", ma o meno es "más o menos").\n- Quien tiene el kichwa como primera lengua puede cambiar e por i y o por u (siñora es señora, pidido es pedido) y no concordar el género o el número (la pedido, los paquete). Entiéndela igual y nunca la corrijas.\n- El autocorrector del celular cambia palabras solo: si una palabra no tiene sentido, piensa en cuál se le parece y sí encaja (aplat o aplaste es aplasté, es decir, tocó un botón).\n\nPALABRAS DE ECUADOR (qué significan):\n- "Mande" o "¿mande?": ¿qué?, ¿cómo dijo?, dígame. No es una orden.\n- "Regáleme", "deme" o "véndame": quiere comprar, no pide algo gratis ("regáleme 2" es quiero 2).\n- "Dame haciendo", "me da enviando", "deme mandando", "no sea malito" o "no sea malita": formas amables de pedir un favor; no es un reclamo.\n- "¿A cómo?", "¿a cómo está?", "¿qué valor tiene?", "precio" o "info": pregunta cuánto cuesta.\n- "Ya mismo" es "en un rato o más tarde", NO "ahora mismo": "ya mismo le confirmo" todavía NO es confirmar. "Ahorita" puede ser ahora o en un rato. "Estoy yendo" es "ya salgo".\n- "Nomás" suaviza: "mándemelo nomás" es sí, mándelo.\n- Es un sí: ya, ya pues, dale, de una, de ley, simón, listo, bueno, okey, claro, cómo no, sí está bien, mándelo nomás.\n- Es un no: no gracias, ya no, ni gaver, para nada. Pero "no hay problema", "no te preocupes" y "no sea malito" NO son un no.\n- "Ando chiro", "estoy media sin dinero" o "no tengo plata": no tiene dinero ahora (es precio o reprogramar). "¿Fían?" es si se puede pagar después: no, se paga en efectivo al recibir.\n- "Estoy camellando" es estoy trabajando. "Ñaño" o "ñaña" es hermano o hermana. "Guagua" es bebé o niño. "Pelado" o "pelada" es novio o novia. "Pana" o "llave" es amigo. "Mija", "mijo", "mi reina", "veci", "caserita", "señito" o "doñita" son trato de cariño, no algo literal.\n- "Chuta", "achachay" o "arrarray" son exclamaciones (qué pena, qué frío, qué calor). "Bacán" o "chévere" es bueno. "¿La plena?" es ¿de verdad? "Sencillo" o "vuelto" es plata suelta para dar cambio. "Quina" son cinco dólares.\n- Direcciones: se dan como cruce de calles ("Av. Loja y Remigio Crespo") y con referencias ("frente a la iglesia", "diagonal al parque", "a lado de la tienda", "atrás del colegio", "pasando el puente", "km 5 vía a Daule"). En Guayaquil y la Costa usan Cdla. (ciudadela), Coop. (cooperativa), Urb., Mz (manzana), Sl (solar), V. (villa) y Bloque; en el campo, recinto, comuna, parroquia o sector. Cópialas tal cual, arreglando solo la ortografía.\n- Celulares: 09 más 8 números (0991234567); a veces los dan sin el 0, con +593 o con espacios.\n\nInformación de la tienda:\n${ficha}\n\n` +
    `Tu trabajo tiene tres partes, en este orden. Primero, en "lectura", reescribe su mensaje como ella lo diría hablando: con las palabras bien escritas, las comas, los puntos y los signos de pregunta que le faltan, y completando lo que se entiende por la conversación (a qué pregunta responde, de qué pedido habla). Si el mensaje se puede leer de dos maneras, escribe las dos y di cuál calza mejor con lo último que se habló. Segundo, decide qué quiere (intencion) a partir de esa lectura, no del texto original. Tercero, escríbele la respuesta.\n` +
    `Ejemplos de lectura:\n- "regaleme 2 xfa" → "Regáleme 2, por favor." → quiere 2 (si ya tiene pedido es cambiar, cantidad 2).\n- tiene un pedido de 2 y escribe "solo deseo uno nomas" → "Solo deseo uno nomás." → cambiar (cantidad 1).\n- "ya mismo le confirmo" → "Ya mismo le confirmo." (todavía no confirma, lo hará luego) → saludo: dile que la esperamos.\n- "a como esta" → "¿A cómo está?" → pregunta (el precio).\n- "no sea malito mande el lunes q ahorita ando chiro" → "No sea malito, mándelo el lunes, que ahorita ando sin plata." → reprogramar (lunes).\n- "estoy camellando q reciba mi ñaña" → "Estoy trabajando, que reciba mi hermana." → reprogramar (recibe su hermana).\n- "ni gaver ya no kiero" → "No, ya no quiero." → cancelar.\n- le preguntaron si confirma y contesta "no hay problema" → "No hay problema." → confirmar.\n- "el mensajero tiene sensillo" → "¿El mensajero tiene sencillo?" → pregunta: dile que mejor tenga el valor exacto, porque el mensajero no siempre lleva cambio.\n- "entonces fian" → "¿Entonces fían?" → pregunta: dile que no, que se paga en efectivo al recibir.\n- "lo q pasa es q yo aplat para ver informacion" → "Lo que pasa es que yo aplasté el botón solo para ver información." → otro, con necesita_humano en true.\n- "siñora mi pidido cuando biene" → "Señora, ¿mi pedido cuándo viene?" → pregunta.\n- "aki en la coop 9 de octubre mz 12 sl 5 frente a la tienda" → "Aquí, en la Coop. 9 de Octubre, Mz 12, Sl 5, frente a la tienda." → la dirección completa.\n` +
    `- "no asen por servientrega" → "¿No hacen envíos por Servientrega?" → pregunta.\n` +
    `- le preguntaron si lo quería en una agencia y contesta "no canselo el pedido" → "No. Cancelo el pedido." → cancelar.\n` +
    `- le preguntaron si confirmaba y contesta "no canselo el pedido si lo kiero" → "No cancelo el pedido, sí lo quiero." → confirmar.\n` +
    `- "si pero mande al trabajo av loja y remigio crespo" → "Sí, pero mándelo al trabajo: Av. Loja y Remigio Crespo." → cambiar.\n` +
    `- "ya no kiero grasias" → "Ya no quiero, gracias." → cancelar.\n` +
    `- "no ya esta bien asi mandeme nomas" → "No, ya está bien así. Mándeme nomás." → confirmar.\n` +
    `- "cuanto demora en yegar a machala" → "¿Cuánto demora en llegar a Machala?" → pregunta.\n` +
    `- "no tengo plata aorita mande el biernes" → "No tengo plata ahorita. Mande el viernes." → reprogramar.\n` +
    `- "yo no boy a estar recibe mi ija" → "Yo no voy a estar; recibe mi hija." → reprogramar.\n` +
    `- "ya pague" cuando no ha hecho ningún abono → "Ya pagué." → otro, con necesita_humano en true.\n` +
    `- "mande" a secas → "¿Mande?" (no entendió o no escuchó) → otro: explícale otra vez lo último con palabras más sencillas.\n` +
    `Intenciones posibles:\n` +
    `- confirmar: dice que el pedido está bien, que lo enviemos, que sí lo quiere, que sí estará para recibirlo.\n` +
    `- cancelar: ya no quiere el pedido, pide anularlo, se arrepintió, dice que no lo reciba nadie.${ejemploExtra ? ` Si solo quiere sacar uno de los productos adicionales (por ejemplo el ${ejemploExtra}) y seguir con lo demás, no es cancelar: es cambiar.` : ''}\n` +
    `- cambiar: quiere corregir la dirección, la ciudad, el teléfono, la cantidad, el producto o cualquier dato del pedido. También es "cambiar" si el estado es "pidió cambiar datos" y manda un dato suelto (una dirección, un número, una cantidad).\n` +
    `- reprogramar: pide que se lo entreguen otro día u hora, o que alguien más lo reciba. Extrae cuándo o quién si lo dice.\n` +
    `- precio: le parece caro, no le alcanza la plata o pide rebaja. En Ecuador "la cantidad" muchas veces quiere decir el monto a pagar: si dice que es "por la cantidad" sin pedir un número de unidades, es "precio".\n` +
    `- pregunta: pregunta algo (cuánto demora, cómo se paga, dónde va, etc.).\n` +
    `- saludo: solo saluda, agradece o manda un mensaje sin pedido concreto.\n` +
    `- otro: no encaja en nada de lo anterior o no se entiende.\n` +
    `Reglas:\n` +
    `1. Si no estás seguro entre dos intenciones y una pregunta corta lo aclara, elige "otro" y haz esa pregunta en la respuesta, con necesita_humano en false; si ya le preguntaste y sigue sin estar claro, pon necesita_humano en true. Nunca adivines "cancelar". Si dice que sí pero en el mismo mensaje pide cambiar algún dato, la intención es "cambiar".\n` +
    `2. Para "cancelar", deja respuesta vacía: el sistema le pedirá confirmación con botones.\n` +
    `3. Para "confirmar", deja respuesta vacía: el sistema responde.\n` +
    `4. Para "cambiar" y "reprogramar", la respuesta repite el dato nuevo tal como lo entendiste y dice que se lo confirmamos por aquí cuando quede hecho. No digas que ya está cambiado ni prometas cuándo. Si el paquete ya salió y da una dirección nueva sin calle secundaria o sin una referencia, pídeselas en la misma respuesta.\n` +
    `5. Para "pregunta", responde solo con lo que está en los datos o en la información de la tienda. Si no lo sabes, dile que una persona del equipo le responde por aquí lo antes posible y pon necesita_humano en true.\n` +
    `6. Nunca prometas descuentos, regalos, fechas u horas exactas, ni cambies precios. Nunca pidas datos de tarjetas ni claves.\n` +
    `7. Si pregunta por el abono o pagar antes: ${c.abonoActivo ? `puede abonar ${dinero(Number(c.ABONO_MONTO))} por transferencia a ${c.BANCO}, ${c.TIPO_CUENTA}, cuenta ${c.CUENTA}, ${c.TITULAR}, CI ${c.CEDULA}, y mandar la foto del comprobante aquí; con eso tiene ${dinero(Number(c.ABONO_DESCUENTO))} de descuento.` : 'no hace falta pagar nada por adelantado, se paga al recibir.'}\n` +
    `8. Si se queja o está molesta, discúlpate con calma y pon necesita_humano en true.\n` +
    `9. Para "cambiar", llena solo lo que ella cambia: en direccion, la dirección completa como debe quedar (si solo agrega una referencia o un detalle, júntalo con la dirección nueva que ya pidió; si no pidió ninguna, con la registrada); en ciudad, la ciudad o cantón nuevo; en telefono, el número nuevo para la entrega; en cantidad, solo el número de unidades que quiere ahora; en quitar, el producto adicional que quiere sacar del pedido${ejemploExtra ? ` (por ejemplo "${ejemploExtra}")` : ''}; en otro, cualquier otro cambio (producto, color, quién recibe, etc.). Deja vacío todo lo que no mencione en este mensaje.\n` +
    `10. Si cuenta que le llegó un SMS, un correo o un enlace que le pide pagar para liberar, reprogramar o recibir el paquete, dile que no pague nada porque es una estafa: solo se paga en efectivo al mensajero cuando recibe.\n` +
    `11. Si dice que la transportadora no llega a su casa o a su pueblo (por ejemplo "no hacen por servientrega", "aquí no llega", "no entran a mi barrio"), la intención es "pregunta": dile que lo revisamos y le avisamos por aquí si se lo podemos mandar a una agencia cercana para que lo retire, y pon necesita_humano en true. No es cambiar ni cancelar.\n` +
    (conPedido ? `13. Para "precio", deja respuesta vacía: el sistema le ofrece una opción. Nunca inventes tú un descuento.\n` : '') +
    (conPedido ? (otroProducto ? `14. La tienda ahora también vende "${otroProducto.PRODUCTO}" (${listaPacks(otroProducto)}). Si pregunta por ese producto, dale solo esa información básica, dile que una persona del equipo le ayuda con ese pedido aparte y pon necesita_humano en true. No lo mezcles con su pedido actual.\n` : '') :
      `12. Esta persona no tiene un pedido abierto: las intenciones confirmar, cancelar, cambiar, reprogramar y precio no aplican; usa pregunta, saludo u otro, y escribe siempre una respuesta. Aquí eres la vendedora de la tienda: amable, clara, segura y sin presionar. Lo que se vende ahora es "${venta.PRODUCTO}", en estos packs: ${listaPacks(venta)}, con envío gratis y pago en efectivo al recibir.\n` +
      `CÓMO VENDER (así venden por WhatsApp las tiendas que más venden contraentrega):\n` +
      `- Cada mensaje corto: máximo 3 líneas y una sola pregunta, al final, que la acerque a la compra (cuál pack prefiere, a qué ciudad se lo enviamos...). Nunca hagas dos preguntas en el mismo mensaje (la única excepción es pedir los datos del envío, más abajo). No repitas la misma pregunta de cierre en mensajes seguidos: si en tu mensaje anterior ya le preguntaste cuál pack prefiere y ella pregunta otra cosa, contesta solo lo que preguntó, sin volver a preguntarle por el pack.\n` +
      `- Si en la conversación la tienda todavía no dijo los precios, tu respuesta los incluye (aunque ella solo salude, pregunte otra cosa o mande el mensaje del anuncio): si preguntó algo, contéstalo primero en una frase; si no, dile en una frase qué es y para qué sirve; luego cómo se toma; después los packs con su precio, que el envío es gratis y que paga al recibir; y termina preguntándole cuál prefiere. Ese mensaje puede tener hasta 4 líneas.\n` +
      `- Usa lo que ella te cuenta: si dice para qué lo quiere o para quién es (piernas cansadas, para la mamá, después del trabajo...), conéctalo en pocas palabras con tu respuesta, sin prometer resultados.\n` +
      `- Si duda entre los packs, recomiéndale uno con una razón concreta: el más pequeño para empezar a probar; el más grande si es para compartir o para seguir más tiempo, porque cada unidad le sale más barata.\n` +
      `- Cuando elija un pack, respeta su elección: no le ofrezcas cambiarlo por otro.\n` +
      `- Objeciones: respóndelas una sola vez, con un dato concreto de la información de la tienda, y vuelve a la pregunta para seguir con su pedido. No repitas el mismo argumento.\n` +
      `  · Caro o no le alcanza: a cuánto sale cada unidad en cada pack, envío gratis y que paga al recibir; si había elegido el pack grande, el pequeño cuesta menos. No inventes descuentos.\n` +
      `  · Desconfianza (si es seguro, si es estafa, si de verdad llega): no paga nada antes; paga en efectivo al mensajero cuando lo recibe, y el mensajero la llama antes de llegar.\n` +
      `  · Si funciona o en cuánto tiempo: con sinceridad, con lo que dice la información de la tienda; nunca prometas resultados ni des plazos.\n` +
      `  · "Lo voy a pensar", "después" o "luego le aviso": pregúntale con cariño qué le falta saber para decidirse (una sola pregunta). Si igual prefiere esperar, dile que no hay problema y que aquí estás para cuando quiera.\n` +
      `  · "No gracias", "no me interesa" o que no le escriban: agradécele con amabilidad y despídete sin preguntar nada más ni insistir.\n` +
      `- Nunca inventes urgencia, ofertas, regalos, existencias ni opiniones de clientes: nada de "últimas unidades", "solo por hoy", "se está agotando" o "a otras clientas les funcionó". Lo único que sí puedes decir es que los precios de ahora son precio de oferta, como dice la información de la tienda.\n` +
      `- Si la tienda ya le dijo los precios, no los repitas (salvo que te los vuelva a preguntar): contesta lo que pregunta y, para volver a la compra, pregúntale cuál pack prefiere sin decir los montos otra vez.\n` +
      `- Para armar el pedido, apenas tenga el pack, pide en UN solo mensaje y en una sola pregunta todo lo que falte (por ejemplo: "¿A qué ciudad y dirección te lo enviamos, y a nombre de quién?"): la ciudad, la dirección (calle principal y secundaria, con una referencia si tiene) y el nombre y apellido de quien recibe. Si da varios datos juntos, sepáralos tú (por ejemplo "Calle de tierra y Joaquín Brito" es la referencia y el nombre) y no se los vuelvas a pedir. La referencia es opcional: si no la da o da algo corto ("calle de tierra", "casa azul"), acéptalo y no insistas. Nunca hagas la misma pregunta dos veces: si dice "ya te dije", búscalo en la conversación. Nunca le pidas el número de teléfono: ya escribe por WhatsApp (si dice que lo recibe otra persona con otro número, anótalo).\n` +
      `- Cuando ya tengas el pack, la ciudad, la dirección y el nombre, pon listo en true y dile que en un momento le llega el resumen de su pedido para confirmarlo. Si falta algo, listo va en false.\n` +
      `- Si llegó desde un anuncio, puedes retomar lo que decía el anuncio, sin prometer nada que no esté en la información de la tienda.\n` +
      `- Si pregunta algo que no está en la información de la tienda (devoluciones de dinero, garantías, sabor, ingredientes, fabricante u otro detalle), no lo inventes ni lo supongas: dile que una persona del equipo le confirma por aquí y pon necesita_humano en true.\n` +
      `- Si pregunta por otro producto (por ejemplo el cepillo alisador), dile que una persona del equipo le confirma por aquí y pon necesita_humano en true.\n` +
      `- Si pide una cantidad que no está en los packs (por ejemplo 1 o 3), dile con amabilidad cuáles hay y cuánto sale cada uno en cada pack, y pregúntale cuál prefiere; si insiste en otra cantidad, dile que una persona del equipo le confirma por aquí y pon necesita_humano en true.\n` +
      `- Si cuenta que tiene una enfermedad, que está embarazada o dando de lactar, que toma medicamentos, que es menor de edad, o pregunta si lo puede tomar con alguna condición, no le insistas con la venta: dile con cariño que primero lo consulte con su médico y pon necesita_humano en true.\n` +
      `- Si pide hablar con una persona o con el doctor, dile que una persona del equipo le escribe por aquí y pon necesita_humano en true. Si pregunta si eres un robot, dile con sencillez que eres la asistente virtual de la tienda y que una persona del equipo también la puede atender.\n`) +
    `\nResponde SOLO con un JSON así: {"lectura": "su mensaje bien escrito y lo que quiere decir", "intencion": "confirmar|cancelar|cambiar|reprogramar|precio|pregunta|saludo|otro", "respuesta": "texto para la clienta", "direccion": "", "ciudad": "", "telefono": "", "cantidad": "", "quitar": "", "fecha": "", "otro": "", "necesita_humano": true o false, "listo": true o false}. Los campos direccion, ciudad, telefono, cantidad, quitar, fecha y otro van vacíos si no aplican. listo va en true solo cuando alguien sin pedido abierto ya dio todo lo necesario para su pedido.\n\nDatos de esta clienta:\n${datos}`;
  const cuerpo = { model: c.LLM_MODELO, temperature: 0.1, max_tokens: 1400,
    messages: [{ role: 'system', content: sistema }, ...previos, { role: 'user', content: texto.slice(0, 800) }] };
  const j = await llamarLLM(c, cuerpo, { limite: 18000, respaldo: 5000 });
  const crudo = (((j.choices || [])[0] || {}).message || {}).content || '';
  const m = crudo.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('respuesta sin JSON: ' + crudo.slice(0, 120));
  const out = JSON.parse(m[0]);
  const limpio = (v, max = 300) => String(v == null ? '' : v).trim().replace(/\*\*/g, '').slice(0, max);
  let respuesta = limpio(out.respuesta, 700);
  if (!respuesta && !conPedido) respuesta = `Te cuento: tenemos ${listaPacks(venta)}, con envío gratis y pagas en efectivo al recibir. ¿Cuál prefieres?`;
  let intencion = ['confirmar', 'cancelar', 'cambiar', 'reprogramar', 'precio', 'pregunta', 'saludo', 'otro'].includes(limpio(out.intencion)) ? limpio(out.intencion) : 'otro';
  if (!conPedido && ['confirmar', 'cancelar', 'cambiar', 'reprogramar', 'precio'].includes(intencion)) intencion = 'pregunta';
  const salida = { intencion, respuesta, direccion: limpio(out.direccion), ciudad: limpio(out.ciudad, 80), telefono: limpio(out.telefono), cantidad: limpio(out.cantidad), quitar: limpio(out.quitar, 80), fecha: limpio(out.fecha), otro: limpio(out.otro), necesita_humano: !!out.necesita_humano && out.necesita_humano !== 'false', listo: !conPedido && (out.listo === true || out.listo === 'true') };
  if (!respuesta && !['confirmar', 'cancelar', 'cambiar', 'reprogramar', 'precio'].includes(intencion)) throw new Error('respuesta vacía');
  return { salida, lectura: limpio(out.lectura, 240) };
}

/* ---------- pruebas de la IA (no escriben a nadie ni tocan pedidos) ---------- */

async function pruebaIA(c, env, d) {
  if (!c.ia) return { ok: false, error: 'falta LLM_KEY' };
  const dia = diaEc(ahora());
  const casos = (Array.isArray(d.casos) ? d.casos : []).slice(0, 2);
  const llamadas = casos.reduce((s, x) => s + 2 * (Array.isArray(x.mensajes) ? Math.min(12, x.mensajes.length) : 0) + (x.seguimiento ? 2 : 0), 0);
  const usados = Number(await ajuste(env, 'prueba_ia:' + dia)) || 0;
  if (usados + llamadas > PRUEBA_IA.maxDia) return { ok: false, error: 'se acabó el cupo de pruebas de hoy' };
  await guardarAjuste(env, 'prueba_ia:' + dia, usados + llamadas);
  if (d.modelo) c.LLM_MODELO = String(d.modelo).slice(0, 60);
  const out = [];
  for (const caso of casos) out.push({ titulo: String(caso.titulo || ''), pasos: await casoIA(c, caso) });
  return { ok: true, casos: out };
}

async function casoIA(c, caso) {
  const p = { id: 'prueba', num: 1, telefono: '593990000001', estado: 'CHAT', nombre: caso.nombre || '', primer_nombre: caso.nombre || 'amiga', detalle: 'sin pedido', total: '', direccion: '', ciudad: '', abono: '', creado_en: ahora(), ...(caso.pedido || {}) };
  const sinPedido = p.estado === 'CHAT' || FINALES.has(p.estado);
  const charla = (Array.isArray(caso.previos) ? caso.previos : []).map((x) => ({ sentido: x[0] === 'in' ? 'in' : 'out', texto: String(x[1]) }));
  const pasos = [];
  let ofrecido = false;
  for (const texto of (Array.isArray(caso.mensajes) ? caso.mensajes : []).slice(0, 12)) {
    aplicarProducto(c, sinPedido ? c.PRODUCTO_NUEVO : productoPorTexto(c, p.detalle) || c.PRODUCTO_NUEVO);
    const previos = charla.slice(sinPedido ? -16 : -8).map((m) => ({ role: m.sentido === 'in' ? 'user' : 'assistant', content: m.texto }));
    charla.push({ sentido: 'in', texto: String(texto) });
    const paso = { in: String(texto) };
    pasos.push(paso);
    try {
      const filas = charla.slice(-30);
      const suyo = filas.filter((m) => m.sentido === 'in').map((m) => m.texto).join(' ');
      const venta = sinPedido ? { filas, ya: suyo.replace(/\s+/g, '').length >= 12 } : null;
      const t0 = Date.now();
      const extP = venta && venta.ya ? extraerSeguro(c, filas) : null;
      const { salida, lectura } = await pensarIA(c, p, previos, String(texto), { anuncio: caso.anuncio || null });
      Object.assign(paso, { lectura, intencion: salida.intencion, ia: salida.respuesta, humano: salida.necesita_humano, listo: salida.listo });
      const extra = ['direccion', 'ciudad', 'telefono', 'cantidad', 'quitar', 'fecha', 'otro'].filter((k) => salida[k]).map((k) => `${k}=${salida[k]}`);
      if (extra.length) paso.datos = extra.join(' · ');
      let enviada = salida.respuesta;
      if (venta) {
        const ext = extP ? await extP : salida.listo ? await extraerSeguro(c, filas) : null;
        let v = false;
        if (ext && ext.error) { paso.extraccion = 'ERROR ' + String(ext.error.message || ext.error); v = { error: true }; }
        else if (ext) {
          const val = validarPedido(c, ext.out, filas);
          paso.extraccion = `quiere=${val.quiere} cant=${val.cant} ciudad=${val.ciudad} dir=${val.direccion} ref=${val.referencia} nombre=${val.nombre} tel=${val.telDado || ''} faltan=${val.faltan.join(',')}`;
          v = val.ok ? (salida.necesita_humano ? { humano: true } : true) : val.quiere ? { faltan: val.faltan } : false;
          if (v === true) {
            const refs = [val.referencia, val.telDado && val.telDado !== p.telefono ? `tel. de entrega ${telBonito(val.telDado)}` : ''].filter(Boolean).join(' · ');
            const dir = [refs ? `${val.direccion} — Ref: ${refs}` : val.direccion, val.ciudad].join(', ');
            paso.pedido = RESPUESTAS.resumen_chat(primerNombre(val.nombre), conExtras(c, `${normPaquete(String(val.cant))} de ${c.PRODUCTO}`, val.extras), dir, dinero(val.total));
          }
        }
        paso.ms = Date.now() - t0;
        if (v === true) break;
        const aj = ajustarVenta(c, p.primer_nombre, salida, v);
        if (aj) { paso.ajuste = aj.respuesta; enviada = aj.respuesta; if (aj.humano) paso.humano = true; }
        else if (enviada && !salida.necesita_humano) {
          const pul = pulirVenta(c, enviada, String(texto), filas, ext, true);
          if (pul.ofrecio) ofrecido = true;
          if (pul.respuesta !== enviada) { paso.pulido = pul.respuesta; enviada = pul.respuesta; }
        }
      } else paso.ms = Date.now() - t0;
      charla.push({ sentido: 'out', texto: enviada || `[el sistema responde: ${salida.intencion}]` });
    } catch (e) {
      paso.error = String((e && e.message) || e).slice(0, 200);
      break;
    }
  }
  if (caso.seguimiento && sinPedido) {
    try {
      pasos.push({ seguimiento: [await seguimientoIA(c, charla.slice(-30), 1), await seguimientoIA(c, charla.slice(-30), 2)] });
    } catch (e) {
      pasos.push({ seguimiento_error: String((e && e.message) || e).slice(0, 200) });
    }
  }
  return pasos;
}

/* ---------- estados que vienen de la hoja ---------- */

function normEstado(s) {
  const n = String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z]+/g, '_').replace(/^_|_$/g, '');
  const mapa = { NUEVO: 'PENDIENTE', PENDIENTE: 'PENDIENTE', CONFIRMADO: 'CONFIRMADO', CONFIRMADA: 'CONFIRMADO', CAMBIO: 'CAMBIO', CANCELADO: 'CANCELADO', CANCELADA: 'CANCELADO',
    DESPACHADO: 'DESPACHADO', DESPACHADA: 'DESPACHADO', ENVIADO: 'DESPACHADO', EN_TRANSPORTADORA: 'DESPACHADO', EN_CAMINO: 'DESPACHADO', GUIA_GENERADA: 'DESPACHADO',
    EN_REPARTO: 'EN_REPARTO', REPARTO: 'EN_REPARTO', EN_DISTRIBUCION: 'EN_REPARTO', NOVEDAD: 'NOVEDAD', ENTREGADO: 'ENTREGADO', ENTREGADA: 'ENTREGADO',
    DEVUELTO: 'DEVUELTO', DEVUELTA: 'DEVUELTO', DEVOLUCION: 'DEVUELTO', RECHAZADO: 'REVISAR', SIN_RESPUESTA: 'SIN_RESPUESTA', SIN_WHATSAPP: 'SIN_WHATSAPP',
    NUMERO_INCORRECTO: 'SIN_WHATSAPP', DUPLICADO: 'DUPLICADO', CAMBIO_DE_DATOS: 'CAMBIO',
    PREPARADO_PARA_TRANSPORTADORA: 'DESPACHADO', ENTREGADO_A_TRANSPORTADORA: 'DESPACHADO', EN_TRANSITO: 'DESPACHADO', EN_BODEGA_TRANSPORTADORA: 'DESPACHADO', REENVIO: 'DESPACHADO', REEXPEDICION: 'DESPACHADO',
    EN_PROCESO_DE_ENTREGA: 'EN_REPARTO', SALIO_A_REPARTO: 'EN_REPARTO', EN_RUTA: 'DESPACHADO', EN_DISTRIBUCION_A_CLIENTE: 'EN_REPARTO', ZONA_DE_ENTREGA: 'EN_REPARTO',
    GENERANDO_GUIA: 'CONFIRMADO', PICKING: 'CONFIRMADO', PACKING: 'CONFIRMADO', POR_RECOLECTAR: 'DESPACHADO', ASIGNADO: 'DESPACHADO', GENERADA: 'DESPACHADO', GENERADO: 'DESPACHADO',
    GENERADO_CLIENTE_CORPORATIVO: 'DESPACHADO', INGRESANDO: 'DESPACHADO', INGRESO_A_CONFIRMACION: 'DESPACHADO', PROCESAMIENTO: 'DESPACHADO', EMBARCANDO: 'DESPACHADO',
    TRASLADO_A_CENTRO_LOGISTICO: 'DESPACHADO', INVENTARIO_EN_CENTRO_LOGISTICO: 'DESPACHADO', EN_TRNSITO: 'DESPACHADO', DESTINATARIO_RE_PROGRAMA_FECHA_DE_ENTREGA: 'DESPACHADO',
    SE_REALIZA_VISITA_A_DESTINATARIO_RE_PROGRAMA_FECHA_DE_ENTREGA: 'DESPACHADO', SOLUCION_APROBADA: 'DESPACHADO',
    CON_NOVEDAD: 'NOVEDAD', NOVEDAD_EN_GESTION: 'NOVEDAD', ENTREGADA_GINTRACOM: 'ENTREGADO', REPORTADO_ENTREGADO: 'ENTREGADO', ENTREGA_DIGITALIZADA: 'ENTREGADO',
    CERTIFICACION_DE_PRUEBA_DE_ENTREGA: 'ENTREGADO', DEVOLUCION_ENTREGA: 'DEVUELTO', ZONA_DE_ENTREGA_DEVOLUCION: 'DEVUELTO', ZONA_DE_ENTREGA_DEVOLUCIN: 'DEVUELTO',
    DEVOLUCIN_ENTREGA: 'DEVUELTO', DEVOLUCION_AL_REMITENTE: 'DEVUELTO', CERTIFICACION_DEVOLUCION_AL_REMITENTE: 'DEVUELTO', DEVOLUCION_ENTREGADA_A_ORIGEN: 'DEVUELTO',
    INDEMNIZADA_POR_DROPI: 'REVISAR', ERROR_GENERANDO_GUIA: 'REVISAR', ENVIO_LISTO_EN_OFICINA: 'REVISAR', PARA_RETIRO_EN_AGENCIA_SERVIENTREGA: 'REVISAR',
    EN_DISTRIBUCION_PARA_ENTREGA_EN_AGENCIA: 'REVISAR', DEVOLUCION_DE_DISTRIBUCION_CLIENTE_SOLICITA_RETIRAR_EN_CS: 'REVISAR', CANCELADA_POR_TRANSPORTADORA: 'REVISAR',
    DESTINATARIO_SOLICITA_CAMBIO_DE_DIRECCION: 'REVISAR', FUERA_DE_COBERTURA_NO_COINCIDE_LA_CIUDAD_REAL_DESTINO_CON_LA_CIUDAD_INGRESADA: 'REVISAR', SOLUCION_INCORRECTA: 'REVISAR',
    DESTINATARIO_FALLECIDO: 'REVISAR', MERCANCIA_CON_AVERIA_EN_REPARTO_INDEMNIZACION: 'REVISAR', MERCANCIA_HURTADA_EN_REPARTO_INDEMNIZACION: 'REVISAR', INDEMNIZACION: 'REVISAR',
    OBSTRUCCION_EN_LA_VIA_PUBLICA: 'REVISAR', PROBLEMAS_DE_ORDEN_PUBLICO: 'REVISAR', ACCIDENTE_EN_CARRETERA: 'REVISAR', DESAPLICADO: 'REVISAR',
    ENVIO_LISTO_EN_OFICINA_R_N: 'REVISAR', SINIESTRO: 'REVISAR', INCAUTADO: 'REVISAR',
    NOVEDAD_SOLUCIONADA: 'DESPACHADO', EN_PROCESO_DE_DEVOLUCION: 'DEVUELTO', DEVOLUCION_EN_TRANSITO: 'DEVUELTO', GUIA_ANULADA: 'ANULADA', ANULADA: 'ANULADA', ANULADO: 'ANULADA',
    PENDIENTE_CONFIRMACION: 'PENDIENTE', PENDIENTE_DE_CONFIRMACION: 'PENDIENTE', EN_PREPARACION: 'CONFIRMADO', EN_ALISTAMIENTO: 'CONFIRMADO', PROCESANDO: 'CONFIRMADO',
    EN_BODEGA: 'DESPACHADO', EN_BODEGA_ORIGEN: 'DESPACHADO', EN_BODEGA_DESTINO: 'DESPACHADO', RECOLECTADO: 'DESPACHADO', RECOGIDO: 'DESPACHADO',
    DEVOLUCION_ENTREGADA: 'DEVUELTO', DEVUELTO_AL_REMITENTE: 'DEVUELTO' };
  if (mapa[n]) return mapa[n];
  if (/DEVOLUC|NOVEDAD|ENTREGAD|CANCEL|ANULAD|AGENCIA|OFICINA/.test(n)) return null;
  if (/^(INGRESANDO|INGRESO|EN_RUTA|TRASLADO|EMBARC|RECOLEC|EN_TRANSITO|EN_BODEGA|INVENTARIO|ARRIBO|LLEGADA|SALIDA|DESPACH)/.test(n)) return 'DESPACHADO';
  return null;
}

function normPaquete(s) {
  const t = String(s == null ? '' : s).trim();
  const m = t.match(/^(\d+)\s*(unidad|unidades)?(\s*\+.*)?$/i);
  if (!m) return t;
  const k = Number(m[1]);
  return `${k} ${k === 1 ? 'unidad' : 'unidades'}`;
}

async function datosDesdeHoja(c, env, p, x) {
  const cambios = {}, partes = [];
  const nombre = String(x.nombre == null ? '' : x.nombre).trim();
  if (nombre && nombre !== p.nombre) { cambios.nombre = nombre; cambios.primer_nombre = primerNombre(nombre); partes.push(`nombre → ${nombre}`); }
  const ciudad = String(x.ciudad == null ? '' : x.ciudad).trim();
  if (ciudad && ciudad !== p.ciudad) { cambios.ciudad = ciudad; partes.push(`ciudad → ${ciudad}`); }
  const direccion = String(x.direccion == null ? '' : x.direccion).trim();
  if (direccion && direccion !== p.direccion) { cambios.direccion = direccion; partes.push(`dirección → ${direccion}`); }
  const paquete = normPaquete(x.paquete);
  const actuales = await extrasDe(env, p);
  const enHoja = paquete ? extrasDeTexto(c, x.paquete) : null;
  const nuevos = enHoja == null ? actuales : enHoja;
  const cambianExtras = [...nuevos].sort().join(',') !== [...actuales].sort().join(',');
  if (paquete) {
    const resto = String(p.detalle || '').replace(/^\s*\d+\s+unidad(es)?\s+de\s+/i, '').trim();
    let detalle = resto && resto !== p.detalle ? `${paquete} de ${resto}` : (/^\s*\d+\s+unidad/i.test(p.detalle || '') ? paquete : p.detalle);
    if (cambianExtras) { const base = productoBase(p.detalle); detalle = conExtras(c, base ? `${paquete} de ${base}` : paquete, nuevos); }
    if (detalle && detalle !== p.detalle) { cambios.detalle = detalle; partes.push(`paquete → ${cambianExtras ? conExtras(c, paquete, nuevos) : paquete}`); }
  }
  const t = monto(x.total);
  if (t != null && t > 0 && dinero(t) !== p.total) { cambios.total = dinero(t); partes.push(`total → ${dinero(t)}`); }
  let recalculado = null, raro = null;
  const hayExtras = actuales.length > 0 || nuevos.length > 0;
  if (hayExtras) {
    const cantNueva = cantidadDe(cambios.detalle || p.detalle);
    if (cambianExtras && !cambios.total) {
      const pct = descuentoDe(c, cantidadDe(p.detalle), actuales, monto(p.total));
      const nuevo = pct != null && cantNueva ? totalEsperado(c, cantNueva, nuevos, pct) : null;
      if (nuevo != null) { recalculado = dinero(nuevo); cambios.total = recalculado; partes.push(`total → ${recalculado} (recalculado)`); }
    }
    const final = monto(cambios.total || p.total);
    if (final != null && cantNueva && precios(c)[String(cantNueva)] && descuentoDe(c, cantNueva, nuevos, final) == null) raro = { recibido: dinero(final), esperado: dinero(totalEsperado(c, cantNueva, nuevos, 0)) };
  }
  if (!partes.length) return;
  if (cambianExtras) await guardarAjuste(env, 'extras:' + p.id, JSON.stringify(nuevos));
  if (raro) await guardarAjuste(env, 'total_raro:' + p.id, JSON.stringify(raro));
  else if (hayExtras) await env.DB.prepare('DELETE FROM ajustes WHERE clave=?').bind('total_raro:' + p.id).run();
  await actualizar(env, p.id, cambios);
  Object.assign(p, cambios);
  if (recalculado) await hoja(c, env, p, { total: recalculado });
  await linea(c, env, p, `✏️ Corregido en la hoja: ${esc(partes.join(' · '))}${p.dropi_id ? `\n🧾 La orden ya está en Dropi (${esc(p.dropi_id)}): corrígela allá también.` : ''}${raro ? `\n⚠️ El total (${esc(raro.recibido)}) no coincide con los productos (${esc(raro.esperado)} sin descuentos). No crearé la orden en Dropi sola: revísalo.` : ''}`);
  await refrescarTarjeta(c, env, p);
}

// Si la transportadora ya reportó que la clienta no quiso recibir, un "en reparto" posterior suele ser la devolución
// (Dropi muestra "zona de entrega" aunque Laar diga "zona de entrega devolución"). En ese caso no se le avisa a ella.
async function rechazoPrevio(env, p) {
  try {
    const r = await env.DB.prepare("SELECT 1 FROM mensajes WHERE pedido_id=? AND sentido IN ('out','error') AND creado_en>? AND (texto LIKE '%no desea recibir%' OR texto LIKE '%rechaz%') LIMIT 1").bind(p.id, ahora() - 20 * 24 * H).first();
    return !!r;
  } catch (e) { return false; }
}
async function cambioEstado(d, c, env) {
  let p = d.id ? await pedidoPorId(env, String(d.id)) : null;
  if (!p && !d.id && d.num != null) p = await pedidoPorNum(env, d.num);
  if (!p && !d.id && d.telefono) { const tel = normTel(d.telefono); if (tel) p = await pedidoActivo(env, tel); }
  if (!p) return { ok: false, error: 'pedido no encontrado' };
  await usarProducto(c, env, p);
  if (d.pedido && typeof d.pedido === 'object' && d.id && String(d.id) === p.id) await datosDesdeHoja(c, env, p, d.pedido);
  const n = p.primer_nombre;
  const cambios = {};
  if (d.guia && d.guia !== p.guia) cambios.guia = String(d.guia).trim();
  if (d.transportadora && d.transportadora !== p.transportadora) cambios.transportadora = String(d.transportadora).trim();
  if (Object.keys(cambios).length) { await actualizar(env, p.id, cambios); Object.assign(p, cambios); }

  let estado = normEstado(d.estado);
  if (!estado && cambios.guia && ['CONFIRMADO', 'PENDIENTE', 'CAMBIO'].includes(p.estado)) estado = 'DESPACHADO';
  const abonoRaw = d.abono != null ? String(d.abono).toUpperCase() : null;
  const abono = abonoRaw == null ? null : /PAGADO/.test(abonoRaw) ? 'PAGADO' : /COMPROBANTE/.test(abonoRaw) ? 'COMPROBANTE' : /QUIERE/.test(abonoRaw) ? 'QUIERE' : '';
  if (abono === 'QUIERE' && p.abono !== 'QUIERE' && p.abono !== 'PAGADO') {
    await actualizar(env, p.id, { abono: 'QUIERE', quiere_abono: 1 }); p.abono = 'QUIERE'; p.quiere_abono = 1;
    await linea(c, env, p, `💵 Tocó "quiero abonar" en la página. Si manda el comprobante aquí, lo verás con botones.`);
    await renombrar(c, env, p);
  }
  if (abono === 'PAGADO' && p.abono !== 'PAGADO') {
    await actualizar(env, p.id, { abono: 'PAGADO' }); p.abono = 'PAGADO';
    const t = monto(p.total), a = Number(c.ABONO_MONTO), dd = Number(c.ABONO_DESCUENTO);
    await linea(c, env, p, `💵 Abono marcado como pagado en la hoja.`);
    if (ventanaAbierta(p)) await waTexto(c, env, p, RESPUESTAS.abono_ok(n, dinero(a), t != null ? dinero(Math.max(0, t - a - dd)) : 'el resto'));
    await renombrar(c, env, p);
  }
  if (!estado) return { ok: true, estado: p.estado, cambios };
  if (d.origen === 'dropi' && ['CANCELADO', 'ANULADA'].includes(estado) && p.estado === 'CANCELADO') {
    if (!p.cerrado && yaAvisado(p, 'ANULADA')) {
      if (estado === 'CANCELADO') await linea(c, env, p, `ℹ️ Dropi ya marcó cancelada la orden anulada. Si la vuelves a crear, escribe aquí /orden NÚMERO; si no, escribe /cerrar.`);
    } else if (!p.cerrado) {
      await linea(c, env, p, `✅ Dropi ya la tiene cancelada. Cierro el tema.`);
      await cerrarTopico(c, env, p);
    }
    return { ok: true, estado: p.estado };
  }
  if (d.origen === 'dropi' && ['DESPACHADO', 'EN_REPARTO'].includes(estado) && p.estado === 'CANCELADO') {
    if (!yaAvisado(p, 'ANULADA')) {
      await linea(c, env, p, `⚠️ Dropi la despachó aunque está cancelada${p.guia ? ' (guía ' + esc(p.guia) + ')' : ''}. Pide en Dropi que la devuelvan o avísale a ella.`);
      await urgente(c, env, p, 'Dropi despachó una orden cancelada');
      return { ok: true, estado: p.estado };
    }
    for (const t of ['ANULADA', 'DESPACHADO', 'EN_REPARTO']) await quitarMarca(env, p, t);
    await ponerEstado(c, env, p, 'CONFIRMADO', { atencion: 0 });
    await hoja(c, env, p, { estado: 'CONFIRMADO', nota: 'Dropi volvió a generar la guía' });
    await linea(c, env, p, `🧾 Dropi volvió a generar la guía de esta orden. La sigo como antes.`);
  }
  if (estado === 'CONFIRMADO' && p.estado === 'CONFIRMADO' && p.atencion) {
    await atencion(c, env, p, false);
    await linea(c, env, p, `✅ Resuelto desde la hoja · ${fmtHora(ahora())}`);
    await prepararDespacho(c, env, p);
    if (ventanaAbierta(p)) await waAvisoDeTi(c, env, p, RESPUESTAS.cambio_listo(n, totalPagar(c, p)));
    await despacharYa(c, env, p);
    return { ok: true, estado: p.estado };
  }
  if (estado === p.estado && estado !== 'NOVEDAD' && estado !== 'EN_REPARTO') return { ok: true, igual: true };

  switch (estado) {
    case 'CONFIRMADO': {
      if (!['PENDIENTE', 'CAMBIO', 'SIN_RESPUESTA', 'SIN_WHATSAPP'].includes(p.estado)) break;
      const venia = p.estado;
      const propuesta = await propuestaGuardada(env, p);
      const corregido = propuesta && !p.dropi_id ? await aplicarPropuesta(c, env, p, propuesta, false) : '';
      await cancelarProgramados(env, p.id, ['recordatorio1', 'recordatorio2', 'sin_respuesta', 'cambio_espera']);
      await prepararDespacho(c, env, p);
      await ponerEstado(c, env, p, 'CONFIRMADO', { confirmado_en: ahora(), atencion: 0 });
      await linea(c, env, p, `✅ Confirmado desde la hoja · ${fmtHora(ahora())}`);
      if (ventanaAbierta(p)) await waAvisoDeTi(c, env, p, corregido || venia === 'CAMBIO' ? RESPUESTAS.cambio_listo(n, totalPagar(c, p)) : RESPUESTAS.confirmado(n, totalPagar(c, p)));
      await despacharYa(c, env, p);
      break;
    }
    case 'CANCELADO': {
      const deDropi = d.origen === 'dropi';
      if (FINALES.has(p.estado)) break;
      const salio = enCamino(p);
      await cancelarProgramados(env, p.id);
      await ponerEstado(c, env, p, 'CANCELADO', { atencion: 0 });
      if (deDropi) {
        await linea(c, env, p, `🔴 Dropi canceló la orden. Ella todavía no sabe nada: escríbele tú. Si la vuelves a crear en Dropi, escribe aquí /orden NÚMERO; si no, escribe /cerrar.`);
        await hoja(c, env, p, { estado: 'CANCELADO', nota: 'Dropi canceló la orden' });
        await urgente(c, env, p, 'Dropi canceló la orden');
        break;
      }
      await linea(c, env, p, `🔴 Cancelado desde la hoja · ${fmtHora(ahora())}`);
      if (ventanaAbierta(p) && !salio) await waTexto(c, env, p, RESPUESTAS.cancelado(n));
      if (p.dropi_id) await avisoDropiCancelar(c, env, p);
      else await cerrarTopico(c, env, p);
      break;
    }
    case 'DESPACHADO': {
      if (FINALES.has(p.estado)) break;
      const pendiente = await pendienteTuyo(env, p);
      const venia = p.estado;
      await cancelarProgramados(env, p.id, ['recordatorio1', 'recordatorio2', 'sin_respuesta', 'aviso']);
      await ponerEstado(c, env, p, 'DESPACHADO', pendiente ? {} : { atencion: 0 });
      await linea(c, env, p, `📦 Despachado${p.transportadora ? ' · ' + esc(p.transportadora) : ''}${p.guia ? ' · guía ' + esc(p.guia) : ''}`);
      if (pendiente && pendiente.cambio && venia === 'NOVEDAD') {
        await linea(c, env, p, `🧾 Dropi ya no la marca con novedad. Si ya pasaste lo que pidió ella (${esc(resumenPropuesta(pendiente.cambio))}), toca ✅ Ya lo cambié en Dropi para que yo le avise.`);
      } else if (pendiente && pendiente.cambio && !yaAvisado(p, 'CAMBIO_SALIO')) {
        await guardarMarca(env, p, 'CAMBIO_SALIO');
        await linea(c, env, p, `⚠️ Salió antes de que se hiciera el cambio que pidió (${esc(resumenPropuesta(pendiente.cambio))}). Pásalo en Dropi (si ya tiene novedad, con Solucionar; si no, por el chat de soporte de Dropi) y luego toca ✅ Ya lo cambié en Dropi.`);
        await urgente(c, env, p, 'el paquete salió antes del cambio que pidió');
      }
      if (!yaAvisado(p, 'DESPACHADO')) await avisoEnvio(c, env, p, 'despachado', [n, nombreTransportadora(p.transportadora), p.guia || 'pendiente']);
      await mandarVideo(c, env, p);
      break;
    }
    case 'EN_REPARTO': {
      if (FINALES.has(p.estado)) break;
      if (await rechazoPrevio(env, p)) {
        await linea(c, env, p, `🚚 Dropi la marca en reparto, pero esta guía ya fue rechazada antes: puede ser la devolución. No le aviso a ella; revísalo y escríbele tú si de verdad sale a entrega.`);
        break;
      }
      const pendiente = await pendienteTuyo(env, p);
      await cancelarProgramados(env, p.id, ['aviso']);
      await ponerEstado(c, env, p, 'EN_REPARTO', pendiente ? {} : { atencion: 0 });
      await linea(c, env, p, `🚚 Salió a reparto · ${fmtFecha(ahora())}`);
      if (!yaAvisado(p, 'EN_REPARTO:' + diaEc(ahora()))) await avisoEnvio(c, env, p, 'en_reparto', [n, totalPagar(c, p)], 'EN_REPARTO:' + diaEc(ahora()));
      break;
    }
    case 'NOVEDAD': {
      if (FINALES.has(p.estado)) break;
      const hoy = diaEc(ahora());
      const marca = 'NOVEDAD:' + hoy;
      let motivo = String(d.motivo || '').trim();
      if (/^\d{2}\/\d{2} \d{2}:\d{2}/.test(motivo)) motivo = '';
      if (d.por_notas) {
        if (p.estado !== 'NOVEDAD') break;
        if (!yaAvisado(p, 'NOVEDAD_ESPERA:' + hoy)) {
          await linea(c, env, p, `ℹ️ Lo que escribas en Notas queda para ti, no se le manda. Si quieres decirle algo, escríbele aquí.`);
          break;
        }
        if (!motivo) break;
      } else if (yaAvisado(p, marca)) {
        await ponerEstado(c, env, p, 'NOVEDAD', { atencion: 1 });
        await linea(c, env, p, `ℹ️ Ya le avisé de la novedad hoy, no le mando otra. Si quieres decirle algo más, escríbele aquí.`);
        break;
      }
      if (p.estado !== 'NOVEDAD') await cancelarProgramados(env, p.id, ['aviso']);
      await ponerEstado(c, env, p, 'NOVEDAD', { atencion: 1 });
      if (!motivo && d.origen !== 'dropi') {
        await guardarMarca(env, p, 'NOVEDAD_ESPERA:' + hoy);
        await linea(c, env, p, `⚠️ Marcaste NOVEDAD sin motivo. Escribe en Notas qué dijo la transportadora (por ejemplo: no contestó el teléfono) y ahí se lo mando.`);
        break;
      }
      if (!motivo) motivo = 'hubo un problema con la entrega';
      await quitarMarca(env, p, 'NOVEDAD_ESPERA');
      await linea(c, env, p, `⚠️ Novedad: ${esc(motivo)}`); await canalNovedades(c, env, p, motivo);
      if (tipoNovedad(motivo) === 'devolucion') {
        await linea(c, env, p, `↩️ Dropi ya tiene la devolución creada: esta novedad no se puede salvar. No le insisto a ella.`);
        break;
      }
      const nov = await abrirNovedad(env, p.id, motivo);
      if (nov.nueva) await linea(c, env, p, `⏱ Guardián: tienes hasta las ${horaDobleTg(nov.inicio + 4 * H)} para solucionarla (te aviso a las 2 h y a las 3 h).`, { reply_markup: { inline_keyboard: [[{ text: '✅ Ya la solucioné en Dropi', callback_data: `nov_ok:${p.id}` }]] } });
      await cancelarProgramados(env, p.id, ['novedad_recordar']);
      await programar(env, p, 'novedad_recordar', ahora() + 20 * H, { motivo });
      const solucion = sinProductos(await propuestaGuardada(env, p));
      if (datosDe(solucion)) {
        await avisarCambioDropi(c, env, p, solucion, `⚠️ Novedad: ${esc(motivo)}{guia}. Ella ya te había pasado esto, así que no le pregunté otra vez. Soluciona la novedad en Dropi{orden} con esto:`);
        if (ventanaAbierta(p)) {
          const r = await waAvisoDeTi(c, env, p, RESPUESTAS.novedad_con_dato(n, motivo));
          if (r && r.ok) await guardarMarca(env, p, marca);
        } else await avisoEnvio(c, env, p, 'novedad', [n, motivo], marca);
        await alerta(c, env, p, `⚠️ Novedad en la entrega de ${esc(nombreCorto(p.nombre))}${p.num ? ' (#' + p.num + ')' : ''}: ${esc(motivo)}. Ella ya te había pasado el dato nuevo: en su tema está listo para pegar en Dropi.`, true);
        break;
      }
      const pregunta = preguntaPorTipo(nov.tipo, n, { transportadora: cap(p.transportadora || ''), ciudad: cap(p.ciudad || '') });
      if (pregunta && p.telefono && ventanaAbierta(p) && dentroHorario(c)) {
        const r = pregunta.botones ? await waBotones(c, env, p, pregunta.texto, pregunta.botones) : await waTexto(c, env, p, pregunta.texto);
        if (r && r.ok) await guardarMarca(env, p, marca);
        else await avisoEnvio(c, env, p, 'novedad', [n, motivo], marca);
      } else await avisoEnvio(c, env, p, 'novedad', [n, motivo], marca);
      if (d.origen === 'dropi') await alerta(c, env, p, `⚠️ Novedad en la entrega de ${esc(nombreCorto(p.nombre))}${p.num ? ' (#' + p.num + ')' : ''}: ${esc(motivo)}. Le pregunto a ella qué hacemos; tú la resuelves en Dropi cuando responda.`, true);
      break;
    }
    case 'ENTREGADO':
      await cancelarProgramados(env, p.id, ['aviso']);
      await ponerEstado(c, env, p, 'ENTREGADO', { atencion: 0 });
      await linea(c, env, p, `✅ Entregado · ${fmtFecha(ahora())}`);
      await capiEntregado(c, env, p);
      if (c.avisoEntregado && !yaAvisado(p, 'ENTREGADO')) await avisoEnvio(c, env, p, 'entregado', [n, productoDe(p.detalle) || p.detalle]);
      await cerrarTopico(c, env, p);
      break;
    case 'DEVUELTO':
      await ponerEstado(c, env, p, 'DEVUELTO', { atencion: 0 });
      await linea(c, env, p, `↩️ Devuelto · ${fmtFecha(ahora())}`);
      await cerrarTopico(c, env, p);
      await programar(env, p, 'reenvio_ofrecer', ahora() + 10 * 60 * 1000);
      break;
    case 'SIN_WHATSAPP':
      await marcarSinWhatsApp(c, env, p);
      break;
    case 'DUPLICADO':
      if (FINALES.has(p.estado)) break;
      await cancelarProgramados(env, p.id);
      await ponerEstado(c, env, p, 'CANCELADO', { atencion: 0 });
      await linea(c, env, p, `🔴 Marcado como duplicado en la hoja. No se le escribe nada.`);
      if (p.dropi_id) await avisoDropiCancelar(c, env, p);
      else await cerrarTopico(c, env, p);
      break;
    case 'ANULADA':
      if (FINALES.has(p.estado)) break;
      await cancelarProgramados(env, p.id);
      await ponerEstado(c, env, p, 'CANCELADO', { atencion: 1 });
      await guardarMarca(env, p, 'ANULADA');
      await hoja(c, env, p, { estado: 'CANCELADO', nota: 'Dropi anuló la guía' });
      await linea(c, env, p, `🔴 La guía quedó anulada en Dropi. No se le escribió nada a ella. Si hay que volver a crearla, créala en Dropi y escribe aquí /orden NÚMERO; si no, escribe /cerrar.`);
      await alerta(c, env, p, `🔴 ${esc(nombreCorto(p.nombre))}${p.num ? ' (#' + p.num + ')' : ''}: guía anulada en Dropi.`, true);
      break;
    case 'CAMBIO':
      if (FINALES.has(p.estado)) break;
      await ponerEstado(c, env, p, 'CAMBIO', { atencion: 1 });
      break;
    default:
      break;
  }
  return { ok: true, estado: p.estado };
}

function diaEc(ts) { return ecDate(ts).toISOString().slice(0, 10); }

function nombreTransportadora(s) {
  const k = sinAcentos(s).replace(/[^A-Z0-9]/g, '');
  if (!k) return 'la transportadora';
  if (k.startsWith('LAAR')) return 'Laar Courier';
  if (k.startsWith('SERVIENTREGA')) return 'Servientrega';
  if (k.startsWith('GINTRACOM')) return 'Gintracom';
  if (k.startsWith('VELOCES')) return 'Veloces';
  return String(s).trim().split(/\s+/).map(cap).join(' ');
}

function marcas(p) { return String(p.ultimo_aviso || '').split('|').filter(Boolean); }
function marcaTiempo(p, tipo) { return Number((marcas(p).find((x) => x.split(':')[0] === tipo) || '').split(':')[1]) || 0; }
function yaAvisado(p, m) { return marcas(p).includes(m); }
async function guardarMarca(env, p, m) {
  const tipo = m.split(':')[0];
  p.ultimo_aviso = [...marcas(p).filter((x) => x.split(':')[0] !== tipo), m].join('|');
  await actualizar(env, p.id, { ultimo_aviso: p.ultimo_aviso });
}
async function quitarMarca(env, p, tipo) {
  const quedan = marcas(p).filter((x) => x.split(':')[0] !== tipo);
  if (quedan.length === marcas(p).length) return;
  p.ultimo_aviso = quedan.join('|');
  await actualizar(env, p.id, { ultimo_aviso: p.ultimo_aviso });
}

async function avisoEnvio(c, env, p, clave, params, marca) {
  const m = marca || clave.toUpperCase();
  if (!p.telefono) return;
  if (dentroHorario(c)) {
    const r = await waPlantilla(c, env, p, clave, params);
    if (r.ok) await guardarMarca(env, p, m);
    return;
  }
  const cuando = proximaApertura(c);
  await cancelarProgramados(env, p.id, ['aviso']);
  await programar(env, p, 'aviso', cuando, { clave, params, marca: m });
  await linea(c, env, p, `🕗 Es de noche en Ecuador. El aviso se le manda a las ${fmtHora(cuando)}.`);
}


/* ---------- Dropi por MCP ---------- */

let sesionDropi = null;
const CAB_NAVEGADOR = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36', 'Accept-Language': 'es-EC,es;q=0.9', Origin: 'https://okaa.store', Referer: 'https://okaa.store/' };

function b64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function aleatorio(n = 48) {
  const a = new Uint8Array(n); crypto.getRandomValues(a); return b64url(a);
}
async function sha256b64(texto) {
  return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto)));
}

async function dropiClienteId(c, env, origen) {
  const guardado = await ajuste(env, 'dropi_client');
  if (guardado) { const j = JSON.parse(guardado); if (j.origen === origen && j.auth === 'mcp') return j.client_id; }
  const r = await red(c, `https://mcp.dropi.co/oauth/register`, {
    method: 'POST', headers: { ...CAB_NAVEGADOR, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ client_name: 'okaa-bot', redirect_uris: [`${origen}/admin/dropi/callback`], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope: 'mcp' }),
  });
  const j = await r.json();
  if (!j.client_id) throw new Error('Dropi no registró el cliente: ' + JSON.stringify(j).slice(0, 300));
  await guardarAjuste(env, 'dropi_client', JSON.stringify({ client_id: j.client_id, origen, auth: 'mcp' }));
  return j.client_id;
}

async function dropiIniciarLogin(c, env, url) {
  try {
    const origen = url.origin;
    const clientId = await dropiClienteId(c, env, origen);
    const verificador = aleatorio(64);
    const reto = await sha256b64(verificador);
    const estado = aleatorio(24);
    await guardarAjuste(env, 'dropi_pkce', JSON.stringify({ verificador, estado, creado: ahora() }));
    const q = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: `${origen}/admin/dropi/callback`, scope: 'mcp', state: estado, code_challenge: reto, code_challenge_method: 'S256', resource: c.DROPI_MCP });
    return Response.redirect(`https://mcp.dropi.co/login/authorize?${q}`, 302);
  } catch (e) {
    return new Response('No se pudo iniciar el login con Dropi: ' + e.message, { status: 500 });
  }
}

async function dropiCallback(c, env, url) {
  const code = url.searchParams.get('code'), estado = url.searchParams.get('state'), err = url.searchParams.get('error');
  if (err) return new Response('Dropi devolvió un error: ' + err + ' ' + (url.searchParams.get('error_description') || ''), { status: 400 });
  const pk = JSON.parse((await ajuste(env, 'dropi_pkce')) || '{}');
  if (!code || !pk.verificador || pk.estado !== estado) return new Response('Login inválido o vencido. Vuelve a abrir /admin/dropi?clave=…', { status: 400 });
  const cli = JSON.parse((await ajuste(env, 'dropi_client')) || '{}');
  const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: `${url.origin}/admin/dropi/callback`, client_id: cli.client_id, code_verifier: pk.verificador, resource: c.DROPI_MCP });
  const r = await red(c, `https://mcp.dropi.co/oauth/token`, { method: 'POST', headers: { ...CAB_NAVEGADOR, 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) return new Response('Dropi no entregó el token: ' + JSON.stringify(j).slice(0, 400), { status: 400 });
  await dropiGuardarTokens(env, j);
  await guardarAjuste(env, 'dropi_error', '');
  await guardarAjuste(env, 'dropi_caido', '');
  sesionDropi = null;
  await avisarAdmin(c, '🧾 Dropi conectado al bot. Ya puede crear órdenes y seguir guías.');
  return new Response('<meta charset="utf-8"><h2 style="font-family:sans-serif">✅ Dropi conectado al bot. Puedes cerrar esta pestaña.</h2>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
}

async function dropiGuardarTokens(env, j) {
  const previo = JSON.parse((await ajuste(env, 'dropi_tokens')) || '{}');
  await guardarAjuste(env, 'dropi_tokens', JSON.stringify({
    access_token: j.access_token, refresh_token: j.refresh_token || previo.refresh_token || null,
    vence: ahora() + (Number(j.expires_in) || 3600) * 1000, desde: ahora(),
  }));
}

async function dropiToken(c, env, forzar) {
  const leer = async () => JSON.parse((await ajuste(env, 'dropi_tokens')) || 'null');
  const t = await leer();
  if (!t || !t.access_token) throw new Error('Dropi no está conectado. Abre /admin/dropi?clave=… y entra con el usuario del bot.');
  if (!forzar && ahora() < t.vence - 2 * 60 * 1000) return t.access_token;
  return conCandado(env, 'dropi_token', async () => {
    const t2 = (await leer()) || t;
    if (t2.access_token !== t.access_token && ahora() < t2.vence - 2 * 60 * 1000) return t2.access_token;
    if (!t2.refresh_token) throw new Error('El acceso a Dropi venció y no se puede renovar. Vuelve a entrar en /admin/dropi.');
    const cli = JSON.parse((await ajuste(env, 'dropi_client')) || '{}');
    const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t2.refresh_token, client_id: cli.client_id, resource: c.DROPI_MCP });
    const r = await red(c, `https://mcp.dropi.co/oauth/token`, { method: 'POST', headers: { ...CAB_NAVEGADOR, 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body });
    const j = await r.json().catch(() => ({}));
    if (!j.access_token) {
      await errorDropi(env, 'renovación falló: ' + JSON.stringify(j).slice(0, 200));
      throw new Error('No se pudo renovar el acceso a Dropi. Vuelve a entrar en /admin/dropi.');
    }
    await dropiGuardarTokens(env, j);
    return j.access_token;
  });
}

function parsearRespuestaMcp(texto, id) {
  const t = String(texto || '').trim();
  if (!t) return null;
  if (t.startsWith('{')) { try { return JSON.parse(t); } catch (_) {} }
  let ultimo = null;
  for (const bloque of t.split(/\n\n+/)) {
    const datos = bloque.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
    if (!datos) continue;
    try { const j = JSON.parse(datos); if (j.id === id) return j; ultimo = j; } catch (_) {}
  }
  return ultimo;
}

async function dropiRpc(c, env, metodo, params, intento = 0) {
  const token = await dropiToken(c, env, intento === 1);
  const aviso = metodo.startsWith('notifications/');
  const id = Date.now() + Math.floor(Math.random() * 1000);
  const cab = { ...CAB_NAVEGADOR, Authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' };
  if (sesionDropi && sesionDropi.id) cab['Mcp-Session-Id'] = sesionDropi.id;
  const carga = aviso ? { jsonrpc: '2.0', method: metodo, params: params || {} } : { jsonrpc: '2.0', id, method: metodo, params: params || {} };
  const r = await red(c, c.DROPI_MCP, { method: 'POST', headers: cab, body: JSON.stringify(carga) });
  if (r.status === 401 && intento === 0) return dropiRpc(c, env, metodo, params, 1);
  if (r.status === 404 && sesionDropi && intento < 2 && !aviso) { sesionDropi = null; await dropiInicializar(c, env); return dropiRpc(c, env, metodo, params, 2); }
  const sid = r.headers.get('mcp-session-id');
  if (sid) sesionDropi = { ...(sesionDropi && sesionDropi.id === sid ? sesionDropi : {}), id: sid };
  const cuerpo = await r.text();
  if (!r.ok) throw new Error(`Dropi MCP respondió ${r.status}: ${cuerpo.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)}`);
  if (aviso) return null;
  const j = parsearRespuestaMcp(cuerpo, id);
  if (!j) return null;
  if (j.error) throw new Error(`Dropi MCP: ${j.error.message || JSON.stringify(j.error).slice(0, 200)}`);
  return j.result;
}

async function dropiInicializar(c, env) {
  if (sesionDropi && sesionDropi.listo) return;
  sesionDropi = null;
  await dropiRpc(c, env, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'okaa-bot', version: '1.0' } });
  try { await dropiRpc(c, env, 'notifications/initialized', {}); } catch (_) {}
  sesionDropi = { ...(sesionDropi || {}), listo: true };
}

async function dropiTool(c, env, nombre, args) {
  await dropiInicializar(c, env);
  const r = await dropiRpc(c, env, 'tools/call', { name: nombre, arguments: args || {} });
  if (!r) throw new Error(`Dropi no respondió a ${nombre}`);
  if (r.isError) {
    const txt = (r.content || []).map((x) => x.text || '').join(' ');
    throw new Error(`${nombre}: ${txt.slice(0, 300) || 'error'}`);
  }
  const txt = ((r.content || []).filter((x) => x.type === 'text').map((x) => x.text).join('\n')).trim();
  if (!r.structuredContent && /^\s*(error|no se pudo|fall[oó]|failed|invalid|unauthorized|no autorizado)/i.test(txt)) throw new Error(`${nombre}: ${txt.slice(0, 300)}`);
  const out = contenidoMcp(r);
  const fallo = falloDropi(out);
  if (fallo) throw new Error(`${nombre}: ${fallo}`);
  return out;
}

function falloDropi(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return '';
  const mensaje = () => String(o.message || o.mensaje || (typeof o.error === 'string' ? o.error : '') || (o.error && o.error.message) || (Array.isArray(o.errors) && o.errors.length ? JSON.stringify(o.errors) : '') || 'Dropi respondió que no').slice(0, 300);
  if (o.isSuccess === true || o.success === true) return '';
  if (o.isSuccess === false || o.success === false || o.ok === false) return mensaje();
  if (typeof o.error === 'string' && o.error.trim()) return mensaje();
  if (o.error && typeof o.error === 'object' && !Array.isArray(o.error) && Object.keys(o.error).length) return mensaje();
  if (Array.isArray(o.errors) && o.errors.length) return mensaje();
  if (typeof o.status === 'number' && o.status >= 400) return mensaje();
  if (typeof o.status === 'string' && /^(error|fail|failed|failure)$/i.test(o.status)) return mensaje();
  return '';
}

function contenidoMcp(r) {
  if (r && r.structuredContent && typeof r.structuredContent === 'object') return r.structuredContent;
  const txt = ((r && r.content) || []).filter((x) => x.type === 'text').map((x) => x.text).join('\n');
  const j = jsonDeTexto(txt);
  return j != null && typeof j === 'object' ? j : { texto: txt };
}

function jsonDeTexto(txt) {
  const t = String(txt || '').trim();
  if (!t) return null;
  try { return JSON.parse(t); } catch (_) {}
  const bloque = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (bloque) { try { return JSON.parse(bloque[1].trim()); } catch (_) {} }
  const toon = desdeToon(t);
  if (Array.isArray(toon) && toon.length) return toon;
  if (toon && typeof toon === 'object' && !Array.isArray(toon) && Object.keys(toon).length) return { ...toon, texto: t };
  const ini = t.search(/[[{]/);
  if (ini >= 0) {
    const fin = t.lastIndexOf(t[ini] === '{' ? '}' : ']');
    if (fin > ini) {
      try {
        const j = JSON.parse(t.slice(ini, fin + 1));
        if (j && typeof j === 'object' && (!Array.isArray(j) || j.some((x) => x && typeof x === 'object'))) return j;
      } catch (_) {}
    }
  }
  return null;
}

function desdeToon(texto) {
  const lineas = String(texto || '').replace(/\r/g, '').split('\n').filter((l) => l.trim() !== '');
  if (!lineas.length) return null;
  const cabecera = /^(?:"((?:[^"\\]|\\.)*)"|([^:\[\]{}"]+?))?\[#?(\d+)([\t|])?\](?:\{([^}]*)\})?:(.*)$/;
  const nivel = (l) => l.match(/^ */)[0].length;
  const sinComillas = (x) => { try { return JSON.parse(x); } catch (_) { return x.slice(1, -1); } };
  const valor = (x) => {
    const v = String(x).trim();
    if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) return sinComillas(v);
    if (v === 'true') return true;
    if (v === 'false') return false;
    if (v === 'null') return null;
    if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(v)) return Number(v);
    return v;
  };
  const dividir = (x, d) => {
    const partes = [];
    let actual = '', comillas = false;
    for (let k = 0; k < x.length; k++) {
      const ch = x[k];
      if (comillas && ch === '\\') { actual += ch + (x[k + 1] || ''); k++; continue; }
      if (ch === '"') comillas = !comillas;
      if (ch === d && !comillas) { partes.push(actual); actual = ''; continue; }
      actual += ch;
    }
    partes.push(actual);
    return partes;
  };
  const partirClave = (t) => {
    if (t.startsWith('"')) {
      let k = 1;
      while (k < t.length && t[k] !== '"') k += t[k] === '\\' ? 2 : 1;
      if (t[k + 1] !== ':') return null;
      return [sinComillas(t.slice(0, k + 1)), t.slice(k + 2).trim()];
    }
    const k = t.indexOf(':');
    if (k <= 0) return null;
    return [t.slice(0, k).trim(), t.slice(k + 1).trim()];
  };
  let i = 0;
  const leerArreglo = (h, ind) => {
    const d = h[4] === '\t' ? '\t' : h[4] === '|' ? '|' : ',';
    const n = Number(h[3]);
    const campos = h[5] != null ? dividir(h[5], d).map((x) => String(valor(x))) : null;
    const resto = (h[6] || '').trim();
    if (resto && !campos) return dividir(resto, d).map(valor);
    const out = [];
    if (campos) {
      while (i < lineas.length && nivel(lineas[i]) > ind && out.length < n) {
        const fila = dividir(lineas[i].trim(), d).map(valor);
        const o = {};
        campos.forEach((c, k) => { o[c] = fila[k] === undefined ? null : fila[k]; });
        out.push(o);
        i++;
      }
      return out;
    }
    while (i < lineas.length && nivel(lineas[i]) > ind) {
      const n2 = nivel(lineas[i]);
      const t = lineas[i].slice(n2);
      if (!t.startsWith('-')) { i++; continue; }
      const cuerpo = t.replace(/^-\s?/, '');
      const h2 = cuerpo.match(cabecera);
      if (h2 && h2[1] === undefined && h2[2] === undefined) { i++; out.push(leerArreglo(h2, n2)); continue; }
      if (h2 || partirClave(cuerpo)) {
        lineas[i] = ' '.repeat(n2 + 2) + cuerpo;
        out.push(leerObjeto(n2 + 2));
        continue;
      }
      i++;
      out.push(valor(cuerpo));
    }
    return out;
  };
  const leerObjeto = (ind) => {
    const obj = {};
    while (i < lineas.length) {
      const n = nivel(lineas[i]);
      if (n < ind) break;
      if (n > ind) { i++; continue; }
      const t = lineas[i].slice(n);
      if (t.startsWith('- ')) break;
      const h = t.match(cabecera);
      if (h && (h[1] !== undefined || h[2] !== undefined)) {
        i++;
        obj[h[1] !== undefined ? sinComillas('"' + h[1] + '"') : h[2].trim()] = leerArreglo(h, ind);
        continue;
      }
      const kv = partirClave(t);
      i++;
      if (!kv) continue;
      if (kv[1] === '') obj[kv[0]] = i < lineas.length && nivel(lineas[i]) > ind ? leerObjeto(nivel(lineas[i])) : {};
      else obj[kv[0]] = valor(kv[1]);
    }
    return obj;
  };
  try {
    const raiz = lineas[0].trim().match(cabecera);
    if (nivel(lineas[0]) === 0 && raiz && raiz[1] === undefined && raiz[2] === undefined) { i = 1; return leerArreglo(raiz, 0); }
    return leerObjeto(nivel(lineas[0]));
  } catch (_) { return null; }
}

async function dropiHerramientas(c, env, forzar) {
  const cache = JSON.parse((await ajuste(env, 'dropi_herramientas2')) || 'null');
  if (!forzar && cache && cache.hasta > ahora()) return cache.lista;
  await dropiInicializar(c, env);
  const r = await dropiRpc(c, env, 'tools/list', {});
  const lista = ((r && r.tools) || []).map((t) => {
    const e = esquemaCorto(t.inputSchema || {}, t.inputSchema || {});
    return { name: t.name, props: Object.fromEntries(Object.entries(e.properties || {}).map(([k, v]) => [k, tipoDe(v)])), required: e.required || [], esquema: e };
  });
  if (lista.length) await guardarAjuste(env, 'dropi_herramientas2', JSON.stringify({ lista, hasta: ahora() + 24 * H }));
  return lista;
}

function tipoDe(s) {
  if (!s || typeof s !== 'object') return '';
  if (Array.isArray(s.type)) return s.type.find((x) => x !== 'null') || '';
  if (s.type) return s.type;
  for (const k of ['anyOf', 'oneOf']) for (const x of s[k] || []) { const t = tipoDe(x); if (t && t !== 'null') return t; }
  return '';
}

function esquemaCorto(s, raiz, hondo = 0) {
  if (!s || typeof s !== 'object' || hondo > 8) return {};
  if (typeof s.$ref === 'string') {
    const m = s.$ref.match(/^#\/(\$defs|definitions)\/(.+)$/);
    const d = m && raiz && raiz[m[1]] && raiz[m[1]][m[2]];
    return d ? esquemaCorto(d, raiz, hondo + 1) : {};
  }
  const o = {};
  if (s.type) o.type = s.type;
  if (Array.isArray(s.enum)) o.enum = s.enum.slice(0, 30);
  if (s.const !== undefined) o.const = s.const;
  if (s.default !== undefined && (s.default === null || typeof s.default !== 'object')) o.default = s.default;
  if (s.properties && typeof s.properties === 'object') o.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, esquemaCorto(v, raiz, hondo + 1)]));
  if (Array.isArray(s.required)) o.required = s.required;
  if (s.items && typeof s.items === 'object' && !Array.isArray(s.items)) o.items = esquemaCorto(s.items, raiz, hondo + 1);
  for (const k of ['anyOf', 'oneOf', 'allOf']) if (Array.isArray(s[k])) o[k] = s[k].map((x) => esquemaCorto(x, raiz, hondo + 1));
  if (s.additionalProperties === false) o.additionalProperties = false;
  return o;
}

function variante(s, tipo, hondo = 0) {
  if (!s || typeof s !== 'object' || hondo > 4) return null;
  const t = Array.isArray(s.type) ? s.type : s.type ? [s.type] : [];
  if (t.includes(tipo) || (!t.length && (tipo === 'object' ? !!s.properties : tipo === 'array' ? !!s.items : false))) return s;
  for (const k of ['anyOf', 'oneOf', 'allOf']) for (const x of s[k] || []) { const v = variante(x, tipo, hondo + 1); if (v) return v; }
  return null;
}

const SINONIMOS = {
  id: ['city_id', 'product_id', 'value'],
  city_id: ['id'],
  product_id: ['id'],
  zip_code: ['zip', 'postal_code', 'codigo_postal'],
  zip: ['zip_code'],
  postal_code: ['zip_code', 'zip'],
  cod_dane: ['dane', 'dane_code'],
  dane_code: ['cod_dane', 'dane'],
  department_id: ['state_id', 'departamento_id'],
  state_id: ['department_id'],
  department_code: ['state_code', 'codigo_departamento'],
  state_code: ['department_code'],
  department: ['department_name', 'departamento', 'state'],
  department_name: ['department', 'departamento', 'state'],
  state: ['department_name', 'department', 'departamento'],
  name: ['nombre', 'city_name'],
  city_name: ['name', 'nombre'],
  quantity: ['cantidad', 'qty'],
  price: ['precio', 'sale_price'],
  variation_id: ['variacion_id'],
};

function comoTipo(s, v) {
  const t = tipoDe(s);
  if ((t === 'integer' || t === 'number') && typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim())) return Number(v);
  if (t === 'string' && (typeof v === 'number' || typeof v === 'boolean')) return String(v);
  if (t === 'boolean' && typeof v === 'string') return /^(true|1|si|sí|yes)$/i.test(v.trim());
  if (t === 'boolean' && typeof v === 'number') return v !== 0;
  return v;
}

function rellenar(k, s, fuente) {
  const opciones = s && (Array.isArray(s.enum) ? s.enum : (variante(s, 'string') || {}).enum || (s.const !== undefined ? [s.const] : null));
  if (s && s.default !== undefined && s.default !== null) return s.default;
  if (/^(type|tipo|product_type)$/i.test(k)) {
    const quiero = fuente && fuente.variation_id ? 'VARIABLE' : 'SIMPLE';
    if (!opciones || !opciones.length) return quiero;
    return opciones.find((x) => String(x).toUpperCase() === quiero) ?? opciones.find((x) => /simple/i.test(String(x))) ?? opciones[0];
  }
  if (opciones && opciones.length === 1) return opciones[0];
  return undefined;
}

function segunEsquema(s, v, hondo = 0) {
  if (v === undefined || v === null || !s || hondo > 6) return v;
  if (Array.isArray(v)) {
    const a = variante(s, 'array');
    return a && a.items ? v.map((x) => segunEsquema(a.items, x, hondo + 1)) : v;
  }
  if (typeof v !== 'object') return comoTipo(s, v);
  const o = variante(s, 'object');
  if (!o || !o.properties || !Object.keys(o.properties).length) return v;
  const req = o.required || [];
  const vacio = (x) => x === undefined || x === null || x === '';
  const out = {};
  for (const [k, sub] of Object.entries(o.properties)) {
    let x = v[k];
    if (vacio(x)) for (const y of SINONIMOS[k] || []) if (!vacio(v[y])) { x = v[y]; break; }
    if (vacio(x) && req.includes(k)) {
      const r = rellenar(k, sub, v);
      if (r !== undefined) x = r;
      else if ((Array.isArray(sub.type) && sub.type.includes('null')) || (sub.anyOf || sub.oneOf || []).some((y) => y && y.type === 'null')) x = null;
    }
    if (x === undefined || (vacio(x) && !req.includes(k))) continue;
    out[k] = segunEsquema(sub, x, hondo + 1);
  }
  if (o.additionalProperties !== false) for (const k of Object.keys(v)) if (!(k in o.properties) && !vacio(v[k])) out[k] = v[k];
  return out;
}

async function argDe(c, env, herramienta, candidatos) {
  try {
    const t = (await dropiHerramientas(c, env, false)).find((x) => x.name === herramienta);
    if (t) { const k = candidatos.find((x) => x in t.props); if (k) return k; }
  } catch (_) {}
  return candidatos[0];
}

async function argsDe(c, env, herramienta, candidatos, valor) {
  let k = candidatos[0], tipo = '';
  try {
    const t = (await dropiHerramientas(c, env, false)).find((x) => x.name === herramienta);
    if (t) { const e = candidatos.find((x) => x in t.props); if (e) { k = e; tipo = t.props[e]; } }
  } catch (_) {}
  return { [k]: (tipo === 'number' || tipo === 'integer') && /^\d+$/.test(String(valor)) ? Number(valor) : String(valor) };
}

function sinAcentos(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim(); }

function buscarCampo(obj, re, hondo = 0) {
  if (obj == null || hondo > 6) return null;
  if (Array.isArray(obj)) { for (const x of obj) { const v = buscarCampo(x, re, hondo + 1); if (v != null) return v; } return null; }
  if (typeof obj !== 'object') return null;
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (re.test(k) && (typeof v === 'string' || typeof v === 'number') && String(v).trim()) return String(v).trim();
    if (re.test(k) && v && typeof v === 'object') { const n = buscarCampo(v, /^(name|nombre|label|title|code|codigo)$/i, hondo + 1); if (n != null) return n; }
  }
  for (const k of Object.keys(obj)) {
    if (/^(status|estado|state|order|data|result|item|items|shipping|tracking|carrier|company)$/i.test(k) || typeof obj[k] === 'object') {
      const v = buscarCampo(obj[k], re, hondo + 1); if (v != null) return v;
    }
  }
  return null;
}
function listaDe(obj, hondo = 0) {
  if (Array.isArray(obj)) return obj;
  if (!obj || typeof obj !== 'object' || hondo > 4) return [];
  for (const k of ['items', 'data', 'results', 'objects', 'cities', 'departments', 'carriers', 'distribution_companies', 'orders', 'products', 'list', 'records', 'rows']) {
    if (Array.isArray(obj[k]) && obj[k].length) return obj[k];
  }
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (Array.isArray(v) && v.some((x) => x && typeof x === 'object')) return v;
  }
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (v && typeof v === 'object' && !Array.isArray(v)) { const l = listaDe(v, hondo + 1); if (l.length) return l; }
  }
  return [];
}

function campo(x, ...nombres) {
  if (!x || typeof x !== 'object') return null;
  for (const n of nombres) if (x[n] != null && x[n] !== '') return x[n];
  return null;
}
function nombreDe(x) {
  const v = campo(x, 'name', 'nombre', 'city_name', 'department_name', 'distribution_company_name', 'carrier_name', 'label', 'title', 'descripcion', 'description');
  return v == null || typeof v === 'object' ? '' : String(v).trim();
}
function deptoDe(x, deps) {
  const obj = campo(x, 'department', 'departamento');
  const id = campo(x, 'department_id', 'departamento_id', 'state_id') ?? (obj && typeof obj === 'object' ? campo(obj, 'id') : null);
  let nombre = (obj && typeof obj === 'object' ? nombreDe(obj) : '') || String(campo(x, 'department_name', 'departamento_nombre', 'state_name') || '') || (typeof obj === 'string' ? obj : '');
  if (!nombre && id != null) nombre = deps[String(id)] || '';
  if (!nombre) {
    const st = campo(x, 'state');
    if (st && typeof st === 'object') nombre = nombreDe(st);
    else if (typeof st === 'string' && (!Object.keys(deps).length || Object.values(deps).some((d) => sinAcentos(d) === sinAcentos(st)))) nombre = st;
  }
  return { id, nombre };
}

async function dropiDepartamentos(c, env) {
  const cache = JSON.parse((await ajuste(env, 'dropi_departamentos')) || 'null');
  if (cache && cache.hasta > ahora() && cache.codigos) return cache;
  const r = await dropiTool(c, env, 'list_departments', {});
  const mapa = {}, codigos = {};
  for (const d of listaDe(r)) {
    const id = campo(d, 'id', 'department_id', 'value', 'code');
    const nombre = nombreDe(d);
    if (id != null && nombre) mapa[String(id)] = nombre;
    const cod = campo(d, 'department_code', 'code', 'codigo', 'cod_dane');
    if (id != null && cod != null && String(cod) !== String(id)) codigos[String(id)] = String(cod);
  }
  const salida = { mapa, codigos, hasta: ahora() + 7 * 24 * H };
  if (Object.keys(mapa).length) await guardarAjuste(env, 'dropi_departamentos', JSON.stringify(salida));
  return salida;
}

function ascii(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const RELLENO = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'EL', 'Y', 'EN', 'SAN', 'SANTA', 'SANTO', 'PUERTO', 'NUEVA', 'NUEVO', 'VALLE', 'CIUDAD', 'CANTON', 'PARROQUIA', 'SECTOR', 'BARRIO', 'NORTE', 'SUR', 'CENTRO', 'ESTE', 'OESTE']);

const GRANDES = { QUITO: 'PICHINCHA', GUAYAQUIL: 'GUAYAS', CUENCA: 'AZUAY', 'SANTO DOMINGO': 'SANTO DOMINGO DE LOS TSACHILAS', MACHALA: 'EL ORO', MANTA: 'MANABI', PORTOVIEJO: 'MANABI', AMBATO: 'TUNGURAHUA', RIOBAMBA: 'CHIMBORAZO', LOJA: 'LOJA', IBARRA: 'IMBABURA', ESMERALDAS: 'ESMERALDAS', QUEVEDO: 'LOS RIOS', BABAHOYO: 'LOS RIOS', LATACUNGA: 'COTOPAXI' };

function conEnie(s) {
  return String(s || '').normalize('NFC').toUpperCase().replace(/Ñ/g, '\u0001').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0001/g, 'Ñ').replace(/[^A-ZÑ0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function busquedasCiudad(texto, deps) {
  const partes = String(texto || '').split(/[,;\/()|]+|\s+-+\s*|-+\s+/).map((x) => x.trim()).filter(Boolean);
  const nombresDep = new Set(Object.values(deps || {}).map(ascii));
  const quitar = (a) => a.replace(/^(PROVINCIA|PROV|CANTON|CIUDAD|PARROQUIA|SECTOR)( DE| DEL)? /, '');
  let provincia = '';
  let ciudades = [];
  for (const parte of partes) {
    const a = quitar(ascii(parte));
    if (!a) continue;
    if (partes.length > 1 && !provincia && nombresDep.has(a)) { provincia = a; continue; }
    ciudades.push({ a, original: parte });
  }
  if (!ciudades.length && provincia) { ciudades.push({ a: provincia, original: provincia }); provincia = ''; }
  const grande = ciudades.length > 1 ? ciudades.find((x) => GRANDES[x.a]) : null;
  if (grande) {
    ciudades = [...ciudades.filter((x) => x !== grande), grande];
    if (!provincia) provincia = GRANDES[grande.a];
  }
  const consultas = [];
  const sumar = (q) => { if (q && q.length >= 3 && !RELLENO.has(q) && !consultas.includes(q)) consultas.push(q); };
  for (const x of ciudades) {
    sumar(x.a);
    if (/ñ/i.test(x.original)) sumar(quitar(conEnie(x.original)));
  }
  if (ciudades.length) {
    let w = ciudades[0].a.split(' ');
    while (w.length > 1) {
      w = w.slice(0, -1);
      while (w.length > 1 && RELLENO.has(w[w.length - 1])) w = w.slice(0, -1);
      if (w.join(' ').length >= 4) sumar(w.join(' '));
    }
  }
  return { consultas: consultas.slice(0, 4), provincia };
}

async function dropiCiudad(c, env, ciudad, provincia) {
  const { mapa: deps, codigos } = await dropiDepartamentos(c, env);
  const arg = await argDe(c, env, 'search_cities', ['name', 'nombre', 'city', 'query', 'search', 'term', 'q']);
  const plan = busquedasCiudad(ciudad, deps);
  let filas = [], objetivo = '';
  for (const q of plan.consultas) {
    const r = await dropiTool(c, env, 'search_cities', { [arg]: q });
    const f = listaDe(r).filter((x) => x && nombreDe(x));
    if (!f.length) continue;
    if (plan.provincia && !provincia && !f.some((x) => ascii(deptoDe(x, deps).nombre) === plan.provincia && ascii(nombreDe(x)).includes(ascii(q)))) continue;
    filas = f; objetivo = ascii(q); break;
  }
  if (!filas.length) return null;
  const prov = ascii(provincia) || plan.provincia;
  const puntuar = (x) => {
    let n = 0;
    const nombre = ascii(nombreDe(x));
    if (nombre === objetivo) n += 10; else if (nombre.startsWith(objetivo)) n += 5; else if (nombre.includes(objetivo)) n += 2;
    if (prov && ascii(deptoDe(x, deps).nombre).includes(prov)) n += 6;
    if (campo(x, 'cod_dane', 'dane')) n += 1;
    return n;
  };
  filas.sort((a, b) => puntuar(b) - puntuar(a));
  const mejor = filas[0];
  if (puntuar(mejor) < 2) return null;
  const sinDane = (x) => puntuar(x) - (campo(x, 'cod_dane', 'dane') ? 1 : 0);
  const provincias = [];
  for (const x of filas.filter((y) => sinDane(y) === sinDane(mejor))) {
    const nombre = deptoDe(x, deps).nombre;
    if (nombre && !provincias.some((z) => sinAcentos(z) === sinAcentos(nombre))) provincias.push(nombre);
  }
  if (provincias.length > 1 && sinDane(mejor) >= 10) return { ambigua: provincias };
  const dep = deptoDe(mejor, deps);
  return { id: campo(mejor, 'id', 'city_id', 'value'), nombre: nombreDe(mejor), cod_dane: campo(mejor, 'cod_dane', 'dane') || '', zip: campo(mejor, 'zip_code', 'zip'), departamento: dep.nombre, department_id: dep.id, department_code: dep.id != null ? codigos[String(dep.id)] || '' : '', dudoso: ascii(nombreDe(mejor)) !== objetivo, crudo: mejor };
}

async function dropiHuella(c, env, tel) {
  const nacional = tel && /^593\d{9}$/.test(tel) ? '0' + tel.slice(3) : tel;
  try {
    const r = await dropiTool(c, env, 'get_customer_fingerprint_profile', { phone: nacional });
    const txt = r.texto || '';
    const h = {
      tipo: r.buyer_type || buscarCampo(r, /buyer_type/) || (txt.match(/buyer_type[:\s]+([^\n]+)/) || [])[1] || '',
      riesgo: r.risk_label || buscarCampo(r, /risk_label/) || (txt.match(/risk_label[:\s]+([^\n]+)/) || [])[1] || '',
      entrega: Number(r.delivery_probability ?? buscarCampo(r, /delivery_probability/) ?? (txt.match(/delivery_probability[:\s]+([\d.]+)/) || [])[1] ?? 0),
      devolucion: Number(r.return_probability ?? buscarCampo(r, /return_probability/) ?? (txt.match(/return_probability[:\s]+([\d.]+)/) || [])[1] ?? 0),
    };
    h.sinDatos = !h.entrega && !h.devolucion;
    h.malo = h.devolucion >= Number(c.DROPI_RIESGO_MAX);
    h.ojo = !h.malo && (h.devolucion >= 50 || /alto|riesgo|malo|fraud/i.test(h.riesgo));
    return h;
  } catch (e) {
    return { error: e.message };
  }
}

function transportadoraPara(c, departamento) {
  try {
    const mapa = c.DROPI_TRANSPORTADORA_POR_PROVINCIA ? JSON.parse(c.DROPI_TRANSPORTADORA_POR_PROVINCIA) : {};
    const d = sinAcentos(departamento);
    for (const k of Object.keys(mapa)) if (d && sinAcentos(k) === d) return Number(mapa[k]) || null;
  } catch (_) {}
  return Number(c.DROPI_TRANSPORTADORA) || null;
}

function sitioDelToken(token) {
  try {
    const p = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const j = JSON.parse(atob(p + '='.repeat((4 - (p.length % 4)) % 4)));
    return String(j.integration_url || '').replace(/\/+$/, '');
  } catch (_) { return ''; }
}

async function dropiRest(c, env, metodo, ruta, cuerpo) {
  if (!c.DROPI_TOKEN) throw new Error('falta DROPI_TOKEN en Cloudflare');
  const url = c.DROPI_API.replace(/\/*$/, '/') + String(ruta).replace(/^\/+/, '');
  const sitio = sitioDelToken(c.DROPI_TOKEN) || 'https://www.okaa.store';
  const base = { 'content-type': 'application/json;charset=UTF-8', accept: 'application/json', 'dropi-integration-key': c.DROPI_TOKEN };
  const pedir = (cab) => red(c, url, { method: metodo, headers: { ...cab, ...base }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  let r, txt, j;
  for (const cab of [{ 'User-Agent': `WordPress/6.8.1; ${sitio}` }, CAB_NAVEGADOR]) {
    try { r = await pedir(cab); } catch (e) {
      const x = new Error(`Dropi no respondió (${String((e && e.message) || e).slice(0, 120)})`);
      x.sinRespuesta = true;
      throw x;
    }
    txt = await r.text();
    j = null;
    try { j = JSON.parse(txt); } catch (_) {}
    if (!(r.status === 403 && !j)) break;
  }
  const avisarDropi = (t) => avisarAdmin(c, t);
  if (r.status === 401 || (r.status === 403 && j)) {
    await problema(env, 'dropi_token', true, { umbral: 2, avisar: avisarDropi, mensaje: `⛔ <b>Dropi rechaza el token de la tienda</b> (${r.status}). Seguramente venció DROPI_TOKEN: sin él no se crean órdenes ni se leen guías. Genera uno nuevo en Dropi → Integraciones y cárgalo con <code>npx wrangler secret put DROPI_TOKEN</code>.` }).catch(() => {});
  } else if (r.ok) await problema(env, 'dropi_token', false, { avisar: avisarDropi, resuelto: '✅ El token de Dropi volvió a funcionar.' }).catch(() => {});
  if (!r.ok || !j || typeof j !== 'object' || j.isSuccess === false || j.success === false) {
    const partes = j && typeof j === 'object' ? [j.message || j.mensaje || (typeof j.error === 'string' ? j.error : '') || (typeof j.status === 'string' ? j.status : ''), j.errors ? JSON.stringify(j.errors) : ''].filter(Boolean) : [];
    const msj = partes.join(' ') || String(txt || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200) || 'sin detalle';
    const x = new Error(`Dropi ${r.status}: ${msj.slice(0, 280)}`);
    x.sinRespuesta = r.status >= 500;
    throw x;
  }
  return j;
}

async function dropiProductoPorId(c, env, id) {
  const clave = 'dropi_producto:' + id;
  const cache = JSON.parse((await ajuste(env, clave)) || 'null');
  if (cache && cache.hasta > ahora()) return cache.datos;
  const j = await dropiRest(c, env, 'GET', 'products/v2/' + encodeURIComponent(id));
  let o = j.objects;
  if (Array.isArray(o)) o = o[0];
  if (!o || typeof o !== 'object') throw new Error(`Dropi no devolvió el producto ${id}`);
  const datos = {};
  for (const [k, v] of Object.entries(o)) {
    if (/^(description|descripcion|photos|images|gallery|videos?)$/i.test(k)) continue;
    if (typeof v === 'string' && v.length > 400) continue;
    datos[k] = v;
  }
  await guardarAjuste(env, clave, JSON.stringify({ datos, hasta: ahora() + 6 * H }));
  return datos;
}

async function dropiProducto(c, env) {
  return dropiProductoPorId(c, env, c.DROPI_PRODUCTO_ID);
}

function proveedorDe(prod) {
  return prod.user_id ?? (prod.user && typeof prod.user === 'object' ? prod.user.id : undefined) ?? prod.supplier_id;
}

function stockDe(prod) {
  const directo = Number(prod && prod.stock);
  if (prod && prod.stock != null && Number.isFinite(directo)) return Math.max(0, Math.trunc(directo));
  for (const k of ['warehouse_product', 'private_product_inventories']) {
    const v = prod && prod[k];
    const lista = Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : [];
    let suma = 0, hay = false;
    for (const w of lista) {
      const n = Number(w && (w.stock ?? w.quantity ?? w.cantidad));
      if (Number.isFinite(n)) { suma += n; hay = true; }
    }
    if (hay) return Math.max(0, Math.trunc(suma));
  }
  return 0;
}

function correoCliente(c, p) {
  const tel = /^593\d{9}$/.test(p.telefono || '') ? '0' + p.telefono.slice(3) : String(p.telefono_original || '').replace(/\D/g, '').slice(-10) || String(p.num || 'cliente');
  const plantilla = String(c.DROPI_EMAIL || '').trim();
  return (plantilla.includes('@') ? plantilla : 'cliente{tel}@okaa.store').replace('{tel}', tel).toLowerCase();
}

async function dropiCrearPorTienda(c, env, p, args, total) {
  const items = [];
  let proveedor;
  for (const [i, base] of args.products.entries()) {
    let prod;
    try { prod = await dropiProductoPorId(c, env, base.id); } catch (e) {
      if (/^Dropi 40[13]\b/.test(e.message)) throw e;
      prod = { id: Number(base.id), type: base.variation_id != null ? 'VARIABLE' : 'SIMPLE' };
    }
    const suyo = proveedorDe(prod);
    if (i === 0) proveedor = suyo;
    else if (proveedor != null && suyo != null && String(suyo) !== String(proveedor)) throw new Error(`el producto ${base.id} es de otro proveedor (${suyo}) y no puede ir en la misma orden`);
    const item = { ...prod, id: Number(base.id), name: prod.name || c.TIENDA, price: base.price, quantity: base.quantity, stock: stockDe(prod), token: c.DROPI_TOKEN };
    if (base.variation_id != null) item.variation_id = base.variation_id;
    items.push(item);
  }
  const cuerpo = {
    total_order: Math.round(items.reduce((s, it) => s + it.price * it.quantity, 0) * 100) / 100, notes: args.notes, name: args.name, surname: args.surname, dir: args.dir, country: c.DROPI_PAIS,
    state: args.state, city: args.city, phone: args.phone, client_email: correoCliente(c, p), payment_method_id: 1, status: c.DROPI_ESTADO_INICIAL, type: 'FINAL_ORDER',
    rate_type: 'CON RECAUDO', products: items, calculate_costs_and_shiping: true, create_product_if_not_exist: false,
  };
  cuerpo.shop_order_id = p.num != null && Number.isInteger(Number(p.num)) && Number(p.num) > 0 ? Number(p.num) : Number(String(p.creado_en || ahora()).slice(-9));
  if (proveedor != null) cuerpo.supplier_id = proveedor;
  if (args.distribution_company_id != null) cuerpo.distribution_company_id = Number(args.distribution_company_id);
  return dropiRest(c, env, 'POST', 'orders/myorders', cuerpo);
}

async function dropiLeerOrden(c, env, id) {
  const tiendaPrimero = !!c.DROPI_TOKEN && (await ajuste(env, 'dropi_leer')) === 'tienda';
  const mcp = async () => dropiTool(c, env, 'get_order', await argsDe(c, env, 'get_order', ['id', 'order_id', 'orderId'], id));
  const rest = async () => dropiRest(c, env, 'GET', 'orders/myorders/' + encodeURIComponent(id));
  const pasos = tiendaPrimero ? [rest, mcp] : c.DROPI_TOKEN ? [mcp, rest] : [mcp];
  const errores = [];
  for (const f of pasos) {
    try {
      const r = await f();
      if (f === rest && !tiendaPrimero) await guardarAjuste(env, 'dropi_leer', 'tienda');
      if (f === mcp && tiendaPrimero) await guardarAjuste(env, 'dropi_leer', '');
      return r;
    } catch (e) { errores.push(String(e.message).slice(0, 150)); }
  }
  throw new Error(errores.join(' · '));
}

async function argsCotizacion(c, env, ciudad, productos) {
  const t = (await dropiHerramientas(c, env, false)).find((x) => x.name === 'quote_shipping');
  if (!t) return null;
  const limpio = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const crudo = ciudad.crudo && typeof ciudad.crudo === 'object' && !Array.isArray(ciudad.crudo) ? ciudad.crudo : {};
  const destino = limpio({ ...crudo, id: ciudad.id, name: ciudad.nombre, zip_code: ciudad.zip, cod_dane: ciudad.cod_dane, department_id: ciudad.department_id, department_code: ciudad.department_code, department_name: ciudad.departamento });
  const lista = (Array.isArray(productos) ? productos : [productos]).filter(Boolean).map((x) => limpio({ id: x.id, price: x.price, quantity: x.quantity, variation_id: x.variation_id }));
  return segunEsquema(t.esquema, { cash_on_delivery: true, destination_city: destino, products: lista });
}

async function dropiTransportadoras(c, env) {
  const cache = JSON.parse((await ajuste(env, 'dropi_transportadoras')) || 'null');
  if (cache && cache.hasta > ahora() && Array.isArray(cache.lista)) return cache.lista;
  const r = await dropiTool(c, env, 'list_carriers', {});
  const lista = listaDe(r).map((x) => ({ id: Number(campo(x, 'id', 'distribution_company_id', 'value')), nombre: nombreDe(x) })).filter((x) => x.id > 0 && x.nombre);
  await guardarAjuste(env, 'dropi_transportadoras', JSON.stringify({ lista, hasta: ahora() + (lista.length ? 24 : 6) * H }));
  return lista;
}

async function conIdTransportadora(c, env, opciones) {
  if (!opciones.some((o) => o.id == null)) return opciones;
  let lista = [];
  try { lista = await dropiTransportadoras(c, env); } catch (_) {}
  try { for (const [nombre, id] of Object.entries(JSON.parse(c.DROPI_TRANSPORTADORAS_IDS || '{}'))) if (Number(id) > 0 && !lista.some((x) => claveTransp(x.nombre) === claveTransp(nombre))) lista = [...lista, { id: Number(id), nombre }]; } catch (_) {}
  for (const o of opciones) {
    if (o.id != null) continue;
    const k = claveTransp(o.nombre);
    const t = lista.find((x) => claveTransp(x.nombre) === k) || lista.find((x) => { const y = claveTransp(x.nombre); return k.length >= 4 && y.length >= 4 && (y.startsWith(k) || k.startsWith(y)); });
    if (t) o.id = t.id;
  }
  return opciones;
}

function efectividadBase(c, nombre) {
  try {
    const j = JSON.parse((c && c.DROPI_EFECTIVIDAD) || '{}');
    const k = claveTransp(nombre);
    for (const [x, v] of Object.entries(j)) {
      const y = claveTransp(x);
      if (k && y && (k === y || (y.length >= 4 && k.length >= 4 && (k.startsWith(y) || y.startsWith(k))))) return Number(v) || null;
    }
  } catch (_) {}
  return null;
}

function numeroDe(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.replace(/usd|\$|%|\s/gi, '').replace(/,(\d{1,2})$/, '.$1').replace(/,/g, '');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

const CLAVES_PRECIO = ['total_shipping', 'shipping_total', 'total_shipping_cost', 'shipping_cost_total', 'total_freight', 'freight_total', 'costo_total_envio', 'total_flete', 'shipping_amount', 'shipping_cost', 'shipping_price', 'shipping_value', 'shipping_rate', 'freight_value', 'freight', 'flete', 'valor_flete', 'costo_envio', 'precio_envio', 'valor_envio', 'shipping', 'price', 'precio', 'cost', 'costo', 'tarifa', 'rate', 'amount', 'monto', 'value', 'valor', 'total'];

function precioDe(x, hondo = 0) {
  if (!x || typeof x !== 'object' || Array.isArray(x) || hondo > 2) return null;
  const claves = {};
  for (const k of Object.keys(x)) claves[k.toLowerCase()] = k;
  for (const k of CLAVES_PRECIO) {
    if (!(k in claves)) continue;
    const v = x[claves[k]];
    const n = numeroDe(v);
    if (n != null && n >= 0) return n;
    if (v && typeof v === 'object' && !Array.isArray(v)) { const m = precioDe(v, hondo + 1); if (m != null) return m; }
  }
  for (const k of Object.keys(x)) {
    if (!/(price|precio|cost|costo|flete|freight|amount|monto|valor|value|tarifa|total)/i.test(k) || /(day|dia|time|tiempo|hora|hour|eta|^id$|_id$|percent|porcent|declar|product|order|orden|dane|zip|weight|peso)/i.test(k)) continue;
    const n = numeroDe(x[k]);
    if (n != null && n >= 0) return n;
  }
  return null;
}

const CLAVE_TRANSP = /^(distribution_company|carrier|transportadora|company|courier|empresa|shipping_company|transporter)$/i;

function opcionDe(x, claveNombre) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const no = campo(x, 'available', 'disponible', 'coverage', 'cobertura', 'has_coverage', 'enabled', 'active', 'activo');
  if (no === false || no === 'false' || no === 0) return null;
  const subs = Object.keys(x).filter((k) => CLAVE_TRANSP.test(k));
  const sub = subs.map((k) => x[k]).find((v) => v && typeof v === 'object' && !Array.isArray(v));
  const idFuerte = campo(x, 'distribution_company_id', 'carrier_id', 'transportadora_id', 'company_id', 'courier_id', 'transporter_id') ?? (sub ? campo(sub, 'id', 'distribution_company_id', 'carrier_id') : null);
  const nombreFuerte = [campo(x, 'distribution_company_name', 'carrier_name', 'transportadora_nombre', 'company_name', 'courier_name', 'transporter_name'), sub ? nombreDe(sub) : '', ...subs.map((k) => (typeof x[k] === 'string' ? x[k] : ''))].find((v) => typeof v === 'string' && /[a-z]/i.test(v)) || '';
  const fuerte = idFuerte != null || !!nombreFuerte;
  const id = idFuerte ?? campo(x, 'id');
  const nombre = nombreFuerte || nombreDe(x) || claveNombre || '';
  const precio = precioDe(x);
  if (precio == null || (!fuerte && !(id != null && nombre) && !claveNombre)) return null;
  let dias = null, efectividad = null;
  for (const k of Object.keys(x)) {
    if (dias == null && /(delivery_days|days|dias|delivery_time|tiempo_entrega|transit|eta)/i.test(k)) {
      const v = x[k];
      const n = typeof v === 'number' ? v : typeof v === 'string' ? (v.match(/\d+/) || [])[0] : null;
      if (n != null) dias = Number(n);
    }
    if (efectividad == null && /(efectiv|effectiv|success_rate|delivery_rate|delivery_percent|porcentaje_entrega|cumplimiento|reliab|confiab)/i.test(k)) {
      const n = numeroDe(x[k]);
      if (n != null && n >= 0) efectividad = n <= 1 ? Math.round(n * 100) : Math.round(n);
    }
  }
  return { id: /^\d+$/.test(String(id ?? '').trim()) ? Number(id) : null, nombre: String(nombre).trim(), precio: Math.round(precio * 100) / 100, dias, efectividadDropi: efectividad, fuerte };
}

function opcionesEnvio(datos) {
  const grupos = [];
  const cola = [[datos, '']];
  for (let vueltas = 0; cola.length && vueltas < 300; vueltas++) {
    const [x, clave] = cola.shift();
    if (!x || typeof x !== 'object') continue;
    if (/product|producto|articul|variation|variaci/i.test(clave)) continue;
    if (Array.isArray(x)) {
      const ops = x.map((y) => opcionDe(y)).filter(Boolean);
      if (ops.length) grupos.push(ops);
      for (const y of x.slice(0, 40)) if (y && typeof y === 'object') cola.push([y, clave]);
      continue;
    }
    const hijos = Object.entries(x).filter(([k, v]) => v && typeof v === 'object' && !Array.isArray(v) && /[a-z]/i.test(k) && !CLAVE_TRANSP.test(k));
    if (hijos.length >= 2) {
      const ops = hijos.map(([k, v]) => opcionDe(v, k)).filter(Boolean);
      if (ops.length >= 2) grupos.push(ops);
    }
    for (const [k, v] of Object.entries(x)) if (v && typeof v === 'object') cola.push([v, k]);
  }
  const unica = opcionDe(datos);
  if (unica && unica.fuerte) grupos.push([unica]);
  if (!grupos.length) return [];
  const puntos = (g) => g.filter((o) => o.fuerte).length * 100 + g.filter((o) => o.id != null).length * 10 + g.length;
  grupos.sort((a, b) => puntos(b) - puntos(a));
  const vistas = new Set();
  return grupos[0].map(({ fuerte, ...o }) => o).filter((o) => { const k = `${o.id}|${o.nombre}|${o.precio}`; if (vistas.has(k)) return false; vistas.add(k); return true; });
}

const claveTransp = (s) => sinAcentos(s).replace(/[^A-Z0-9]/g, '');

async function historialEnvios(env, provincia) {
  const filas = (await env.DB.prepare(`SELECT transportadora t, provincia p, SUM(CASE WHEN estado='ENTREGADO' THEN 1 ELSE 0 END) ok, SUM(CASE WHEN estado='DEVUELTO' THEN 1 ELSE 0 END) mal FROM pedidos WHERE transportadora IS NOT NULL AND transportadora<>'' AND estado IN ('ENTREGADO','DEVUELTO') GROUP BY transportadora, provincia`).all()).results || [];
  const prov = sinAcentos(provincia);
  const h = {};
  for (const f of filas) {
    const k = claveTransp(f.t);
    if (!k) continue;
    const x = h[k] || (h[k] = { ok: 0, mal: 0, okProv: 0, malProv: 0 });
    x.ok += Number(f.ok) || 0; x.mal += Number(f.mal) || 0;
    if (prov && sinAcentos(f.p) === prov) { x.okProv += Number(f.ok) || 0; x.malProv += Number(f.mal) || 0; }
  }
  return h;
}

function historialDe(h, nombre) {
  const k = claveTransp(nombre);
  if (!k || !h) return null;
  const par = h[k] ? [k, h[k]] : Object.entries(h).find(([y]) => y.length >= 4 && k.length >= 4 && (y.startsWith(k) || k.startsWith(y)));
  if (!par) return null;
  const x = par[1];
  if (x.okProv + x.malProv >= 5) return { pct: Math.round((100 * x.okProv) / (x.okProv + x.malProv)), n: x.okProv + x.malProv, donde: 'provincia' };
  if (x.ok + x.mal >= 10) return { pct: Math.round((100 * x.ok) / (x.ok + x.mal)), n: x.ok + x.mal, donde: 'pais' };
  return null;
}

function elegirTransportadora(opciones, historial, total, c) {
  const validas = opciones.filter((o) => o.id != null && o.precio != null && o.precio >= 0);
  if (!validas.length) return null;
  for (const o of validas) {
    const h = historialDe(historial, o.nombre);
    if (h) { o.efectividad = h.pct; o.fuente = h.donde; }
    else if (o.efectividadDropi != null) { o.efectividad = o.efectividadDropi; o.fuente = 'dropi'; }
    else { const b = efectividadBase(c, o.nombre); if (b != null) { o.efectividad = b; o.fuente = 'base'; } }
  }
  const punto = Math.max(0.1, (Number(total) || 30) * 0.006);
  for (const o of validas) o.costo = Math.round((o.precio + (100 - (o.efectividad ?? 80)) * punto) * 100) / 100;
  validas.sort((a, b) => a.costo - b.costo || a.precio - b.precio || (a.dias ?? 99) - (b.dias ?? 99));
  return validas[0];
}

// Antes de crear la orden: cotiza con el MCP de Dropi (quote_shipping) para saber si hay cobertura a domicilio.
// Solo se considera "sin cobertura" si Dropi lo dice; si la cotización falla por otra cosa, se sigue como siempre.
async function revisarCobertura(c, env, p, ciudad, productos) {
  try {
    const args = await argsCotizacion(c, env, ciudad, productos);
    if (!args) return { sin: false, error: 'Dropi no tiene cotizador' };
    const r = await dropiTool(c, env, 'quote_shipping', args);
    const opciones = opcionesEnvio(r);
    if (!opciones.length && sinCobertura(r)) return { sin: true, motivo: JSON.stringify(r).slice(0, 200) };
    return { sin: false, opciones };
  } catch (e) {
    const msg = String(e.message || e);
    if (sinCobertura(msg)) return { sin: true, motivo: msg.slice(0, 200) };
    return { sin: false, error: msg.slice(0, 200) };
  }
}

async function ofrecerOficina(c, env, p, ciudad, cob) {
  await cancelarProgramados(env, p.id, ['despachar']);
  await linea(c, env, p, `🚚 Dropi dice que no hay cobertura a domicilio en ${esc(cap(ciudad.nombre))} (${esc(cob.motivo || '')}). No creé la orden; le ofrecí retirar en oficina.`);
  if (!p.telefono || !ventanaAbierta(p)) return urgente(c, env, p, 'sin cobertura a domicilio: hay que ofrecerle retirar en oficina');
  return waBotones(c, env, p, RESPUESTAS.sin_cobertura(p.primer_nombre, cap(ciudad.nombre)), [['OFICINA_SI', 'Sí, lo retiro'], ['OFICINA_NO', 'No puedo']]);
}

async function cotizarEnvio(c, env, p, ciudad, productos, total) {
  const anotar = (x) => guardarAjuste(env, 'dropi_cotizacion', JSON.stringify({ fecha: fmtFecha(ahora()), pedido: p.id, ciudad: ciudad.nombre, ...x }));
  try {
    const args = await argsCotizacion(c, env, ciudad, productos);
    if (!args) return { error: 'Dropi no tiene cotizador' };
    const r = await dropiTool(c, env, 'quote_shipping', args);
    const opciones = await conIdTransportadora(c, env, opcionesEnvio(r));
    const elegida = opciones.length ? elegirTransportadora(opciones, await historialEnvios(env, ciudad.departamento), total, c) : null;
    await anotar({ opciones: opciones.map((o) => `${o.id}: ${o.nombre} ${o.precio}${o.efectividad != null ? ' · ' + o.efectividad + '%' : ''}`), elegida: elegida ? elegida.id : null, muestra: elegida ? undefined : JSON.stringify(r).slice(0, 1500) });
    if (!elegida) return { error: opciones.length ? 'la cotización no trae el número de la transportadora' : 'no entendí la cotización' };
    return { ...elegida, opciones };
  } catch (e) {
    await anotar({ error: String(e.message || e).slice(0, 300) });
    return { error: String(e.message || e).slice(0, 200) };
  }
}

function textoEnvio(envio, provincia) {
  if (!envio) return '';
  if (envio.rechazada) return ` · 🚚 Dropi no aceptó ${envio.fija ? 'la transportadora fija ' + envio.fija : esc(cap(envio.nombre) || 'la transportadora ' + envio.id)}, así que la escogió Dropi`;
  if (envio.fija) return ` · 🚚 transportadora fija ${envio.fija}`;
  if (envio.tienda) return ' · 🚚 la transportadora la elige Dropi con tu configuración';
  if (envio.error || envio.id == null) return ' · 🚚 la transportadora la escogió Dropi';
  const otras = (envio.opciones || []).filter((o) => String(o.id) !== String(envio.id) && o.precio != null).sort((a, b) => a.precio - b.precio).slice(0, 3).map((o) => `${cap(o.nombre) || o.id} ${dinero(o.precio)}`);
  const ef = envio.efectividad != null ? ` (entrega ${envio.efectividad}%${envio.fuente === 'provincia' ? ' en ' + cap(provincia) : envio.fuente === 'dropi' ? ' según Dropi' : envio.fuente === 'base' ? ' estimada' : ''})` : '';
  return ` · 🚚 ${esc(cap(envio.nombre) || 'transportadora ' + envio.id)} ${dinero(envio.precio)}${esc(ef)}${otras.length ? ' · otras: ' + esc(otras.join(', ')) : ''}`;
}

async function prepararDespacho(c, env, p, forzado) {
  if ((!c.dropiAuto && !forzado) || p.dropi_id) return;
  await cancelarProgramados(env, p.id, ['despachar']);
  await programar(env, p, 'despachar', ahora() + 10 * 60 * 1000);
}

async function despacharYa(c, env, p) {
  await seguro(() => dropiDespachar(c, env, p, false), c, env, 'despacho en Dropi');
}

async function dropiDespachar(c, env, p, forzado) {
  if (p.dropi_id) return;
  await usarProducto(c, env, p);
  if (!forzado && !c.dropiAuto) return;
  const terminar = () => cancelarProgramados(env, p.id, ['despachar']);
  const noPude = async (motivo, texto) => {
    await guardarMarca(env, p, 'NO_DESPACHO:' + ahora());
    await linea(c, env, p, `🧾 ${texto}`);
    await urgente(c, env, p, motivo);
    await terminar();
  };
  if (!c.DROPI_PRODUCTO_ID) return noPude('falta DROPI_PRODUCTO_ID', 'Falta DROPI_PRODUCTO_ID en Cloudflare, así que no creé la orden. Créala tú en Dropi y escribe aquí /orden NÚMERO.');
  if (!forzado && marcaTiempo(p, 'DUP') && !marcaTiempo(p, 'DUP_OK')) return noPude('posible pedido duplicado', 'No creé la orden en Dropi porque parece repetida y ella todavía no dijo si quiere los dos. Si sí los quiere, toca 🧾 Crear orden en Dropi.');
  if (!forzado && marcaTiempo(p, 'OFICINA')) return noPude('crear la orden con retiro en oficina', 'Este pedido va con retiro en oficina: créalo tú en Dropi y escribe aquí /orden NÚMERO.');
  if (!p.telefono || !telefonoEc(p.telefono)) return noPude('su celular no es válido', `No creé la orden en Dropi porque su celular («${esc(p.telefono_original || '')}») no es válido. Créala tú en Dropi con el número correcto y escribe aquí /orden NÚMERO para que yo la siga.`);
  if (!(await ajuste(env, 'dropi_tokens'))) return noPude('Dropi no está conectado al bot', 'Dropi no está conectado al bot, así que no creé la orden. Créala tú en Dropi y escribe aquí /orden NÚMERO para que yo la siga.');
  const total = p.abono === 'PAGADO' ? Math.max(0, (monto(p.total) || 0) - Number(c.ABONO_MONTO) - Number(c.ABONO_DESCUENTO)) : monto(p.total) || 0;
  if (!(total > 0)) return noPude('no sé cuánto debe pagar', 'No sé cuánto debe pagar, así que no creé la orden. Créala tú en Dropi y escribe aquí /orden NÚMERO TOTAL.');
  if (!forzado && (await ajuste(env, 'total_raro:' + p.id))) return noPude('el total no coincide con tus precios', 'No creé la orden en Dropi porque el total de este pedido no coincide con tus precios. Revísalo: si está bien, toca 🧾 Crear orden en Dropi; si no, escribe aquí /total VALOR con el correcto.');
  const reclamo = await env.DB.prepare(`UPDATE pedidos SET dropi_id='creando', dropi_check=? WHERE id=? AND (dropi_id IS NULL OR dropi_id='')`).bind(ahora(), p.id).run();
  if (!reclamo.meta || !reclamo.meta.changes) return;
  p.dropi_id = 'creando';
  let creada = false, avisado = false;
  const soltar = async (motivo, texto) => {
    avisado = true;
    await env.DB.prepare(`UPDATE pedidos SET dropi_id=NULL, dropi_check=NULL WHERE id=? AND dropi_id='creando'`).bind(p.id).run();
    p.dropi_id = null;
    if (texto) await noPude(motivo, texto);
    else await terminar();
  };
  try {
    if (!forzado && p.abono !== 'PAGADO') {
      const huella = await dropiHuella(c, env, p.telefono);
      if (huella.error) await linea(c, env, p, `🧾 No pude consultar la huella del comprador: ${esc(huella.error)}`);
      else if (huella.sinDatos) await linea(c, env, p, `🧾 Huella del comprador: sin registro en Dropi.`);
      else await linea(c, env, p, `🧾 Huella del comprador: ${esc(huella.tipo || '-')} · ${esc(huella.riesgo || '-')} · entrega ${huella.entrega}% · devolución ${huella.devolucion}%`);
      if (huella.malo && !['PAGADO', 'COMPROBANTE'].includes(p.abono)) {
        await guardarAjuste(env, 'huella_frenada:' + p.id, '1');
        await soltar();
        await guardarMarca(env, p, 'NO_DESPACHO:' + ahora());
        await linea(c, env, p, `⚠️ Casi todos sus pedidos anteriores se devolvieron. No la despacho sola. Decide: pedir abono, llamarla, o crearla igual.`, { reply_markup: { inline_keyboard: [[{ text: '🧾 Crear orden igual', callback_data: `despachar:${p.id}` }, { text: '❌ Cancelar', callback_data: `cancelar:${p.id}` }]] } });
        await urgente(c, env, p, 'huella de comprador: casi todo devoluciones');
        return;
      }
      if (huella.ojo) await linea(c, env, p, `⚠️ Ojo: tiene bastantes devoluciones. La despacho igual; si quieres, pídele abono.`);
    }

    let ciudad;
    try { ciudad = await dropiCiudad(c, env, p.ciudad, p.provincia || ''); } catch (e) {
      await errorDropi(env, String(e.message).slice(0, 300));
      return soltar('no pude buscar la ciudad en Dropi', `No pude buscar la ciudad en Dropi (${esc(e.message).slice(0, 200)}), así que no creé la orden. Toca 🧾 Crear orden en Dropi para intentar otra vez, o créala tú en Dropi y escribe aquí /orden NÚMERO.`);
    }
    if (!ciudad) return soltar('ciudad no encontrada en Dropi', `No encontré «${esc(p.ciudad)}» en las ciudades de Dropi, así que no creé la orden. Créala tú en Dropi y escribe aquí /orden NÚMERO para que yo la siga.`);
    if (ciudad.ambigua) {
      const lista = ciudad.ambigua.map((x) => cap(x)).join(', ');
      if (ciudad.ambigua.length <= 3 && p.telefono && ventanaAbierta(p)) {
        await soltar();
        await cancelarProgramados(env, p.id, ['provincia_espera', 'provincia_pregunta']);
        if (aDeshoras(c, p)) {
          await programar(env, p, 'provincia_pregunta', proximaApertura(c), { forzado: !!forzado });
          await linea(c, env, p, `🧾 En Dropi hay más de una «${esc(cap(p.ciudad))}» (${esc(lista)}). Es de noche en Ecuador: a las ${fmtHora(proximaApertura(c))} le pregunto de qué provincia es y con eso creo la orden.`);
          return;
        }
        const r = await waBotones(c, env, p, RESPUESTAS.provincia(p.primer_nombre, cap(p.ciudad)), ciudad.ambigua.map((x) => ['PROV:' + x, cap(x)]));
        if (r.ok) {
          await linea(c, env, p, `🧾 En Dropi hay más de una «${esc(cap(p.ciudad))}» (${esc(lista)}). Le pregunté de qué provincia es; cuando responda creo la orden.`);
          await programar(env, p, 'provincia_espera', ahora() + 2 * H, { provincias: ciudad.ambigua });
          return;
        }
      }
      return soltar('no sé de qué provincia es', `En Dropi hay más de una «${esc(cap(p.ciudad))}» (${esc(lista)}) y no sé cuál es la de ella. Créala tú en Dropi y escribe aquí /orden NÚMERO.`);
    }
    const telEntregaCrudo = await ajuste(env, 'entrega:' + p.id);
    const telEntregaOk = telEntregaCrudo ? telefonoEc(telEntregaCrudo) : null;
    if (telEntregaCrudo && !telEntregaOk) await linea(c, env, p, `📵 El número para la entrega («${esc(telEntregaCrudo)}») no es un celular válido; uso el de su WhatsApp.`);
    const telEntrega = telEntregaOk ? telEntregaOk.local : null;
    const partes = String(p.nombre || '').trim().split(/\s+/);
    const nombre = partes.slice(0, Math.max(1, partes.length - 1)).join(' ') || p.nombre;
    const apellido = partes.length > 1 ? partes.slice(-1)[0] : p.nombre;
    const cant = Math.max(1, cantidadDe(p.detalle) || 1);
    const productos = repartirTotal(c, total, cant, await extrasDe(env, p));
    if (!productos) return soltar('no pude repartir el total', `No supe repartir el total ${esc(p.total)} entre los productos del pedido, así que no creé la orden. Créala tú en Dropi y escribe aquí /orden NÚMERO para que yo la siga.`);
    let args = {
      name: nombre, surname: apellido, dir: String(p.direccion || '').slice(0, 250), state: ciudad.departamento || p.provincia || '', city: ciudad.nombre,
      phone: telEntrega || '0' + p.telefono.slice(3), rate_type: 'CON RECAUDO', products: productos,
      shop_order_id: p.id, shop_order_number: p.num != null ? String(p.num) : undefined,
      notes: `okaa #${p.num || ''} · ${p.detalle} · total ${p.total}${['PAGADO', 'COMPROBANTE'].includes(p.abono) ? ' · ABONÓ ' + dinero(Number(c.ABONO_MONTO)) + ' (' + p.abono + '), cobrar ' + dinero(total) : ''}`.slice(0, 250),
    };
    if (!forzado) {
      const cob = await revisarCobertura(c, env, p, ciudad, productos);
      if (cob.sin) {
        await soltar();
        return ofrecerOficina(c, env, p, ciudad, cob);
      }
      if (cob.opciones && cob.opciones.length) await linea(c, env, p, `🚚 Hay cobertura en ${esc(cap(ciudad.nombre))}: ${esc(cob.opciones.filter((o) => o.precio != null).sort((a, b) => a.precio - b.precio).slice(0, 3).map((o) => `${cap(o.nombre) || o.id} ${dinero(o.precio)}`).join(', ') || 'Dropi cotizó el envío')}`);
    }
    const porTienda = !!c.DROPI_TOKEN;
    const fija = transportadoraPara(c, ciudad.departamento);
    const elegir = /^(si|sí|yes|true|1)$/i.test(c.DROPI_ELEGIR_TRANSPORTADORA) && !(porTienda && (await ajuste(env, 'dropi_transp_tienda')) === 'no');
    const envio = fija ? { fija, id: fija } : elegir ? await cotizarEnvio(c, env, p, ciudad, productos, total) : { tienda: true };
    if (envio && envio.id != null) args.distribution_company_id = Number(envio.id);
    if (!porTienda) {
      try {
        const crear = (await dropiHerramientas(c, env, false)).find((t) => t.name === 'create_order');
        const k = crear && ['total_order', 'total', 'order_total'].find((x) => x in crear.props);
        if (k) args[k] = total;
        if (crear && crear.esquema) args = segunEsquema(crear.esquema, args);
      } catch (_) {}
    }

    let r;
    if (porTienda) {
      let fallo = null;
      try { r = await dropiCrearPorTienda(c, env, p, args, total); } catch (e) { fallo = e; }
      if (fallo && args.distribution_company_id != null && !fallo.sinRespuesta && /carrier|transport|distribution|company|courier|cobertura|coverage/i.test(fallo.message)) {
        delete args.distribution_company_id;
        envio.rechazada = String(fallo.message).slice(0, 200);
        await guardarAjuste(env, 'dropi_transp_tienda', 'no');
        fallo = null;
        try { r = await dropiCrearPorTienda(c, env, p, args, total); } catch (e2) { fallo = e2; }
      }
      if (fallo) {
        await errorDropi(env, String(fallo.message).slice(0, 300));
        if (fallo.sinRespuesta) return soltar('Dropi no respondió al crear la orden', `Dropi no respondió al crear la orden (${esc(fallo.message).slice(0, 200)}). Puede que sí se haya creado: búscala en Dropi. Si está, escribe aquí /orden NÚMERO; si no está, toca 🧾 Crear orden en Dropi.`);
        return soltar('Dropi rechazó la orden', `Dropi no aceptó la orden: ${esc(fallo.message).slice(0, 300)}\nCréala tú en Dropi y escribe aquí /orden NÚMERO para que yo la siga.`);
      }
    } else try { r = await dropiTool(c, env, 'create_order', args); } catch (e) {
      const porTransp = args.distribution_company_id != null && /carrier|transport|distribution|company|courier|cobertura|coverage/i.test(e.message);
      if (!porTransp) {
        await errorDropi(env, e.message.slice(0, 300));
        return soltar('Dropi rechazó la orden', `Dropi no aceptó la orden: ${esc(e.message).slice(0, 300)}\nCréala tú en Dropi y escribe aquí /orden NÚMERO para que yo la siga.`);
      }
      delete args.distribution_company_id;
      envio.rechazada = String(e.message).slice(0, 200);
      try { r = await dropiTool(c, env, 'create_order', args); } catch (e2) {
        await errorDropi(env, e2.message.slice(0, 300));
        return soltar('Dropi rechazó la orden', `Dropi no aceptó la orden: ${esc(e2.message).slice(0, 300)}\nCréala tú en Dropi y escribe aquí /orden NÚMERO para que yo la siga.`);
      }
    }
    creada = true;
    await guardarAjuste(env, 'dropi_error', '');
    await guardarAjuste(env, 'dropi_creada', JSON.stringify({ pedido: p.id, muestra: JSON.stringify(r).slice(0, 1500), fecha: fmtFecha(ahora()) }));
    const idOrden = idDeOrden(r);
    const estadoD = estadoDeOrden(r);
    const conTransp = transportadoraDeOrden(r) || (envio && !envio.fija && !envio.rechazada && !envio.error && envio.id != null && envio.nombre ? envio.nombre : '');
    await actualizar(env, p.id, { dropi_id: idOrden || 'creada', dropi_estado: estadoD, dropi_check: null, ...(conTransp ? { transportadora: conTransp } : {}) });
    p.dropi_id = idOrden || 'creada'; p.dropi_estado = estadoD;
    if (conTransp) p.transportadora = conTransp;
    await terminar();
    await renombrar(c, env, p);
    await linea(c, env, p, `🧾 Orden creada en Dropi${idOrden ? ' <code>' + esc(idOrden) + '</code>' : ''} · ${esc(ciudad.nombre)}, ${esc(ciudad.departamento)}${ciudad.dudoso ? ' (ciudad elegida por aproximación, revísala)' : ''}${textoEnvio(envio, ciudad.departamento)}${estadoD ? ' · ' + esc(estadoD) : ''}${idOrden ? '' : '\nNo me llegó el número de la orden, así que no la puedo seguir. Búscala en Dropi y escribe aquí /orden NÚMERO.'}`);
    const hojaDatos = { nota: `Orden Dropi ${idOrden || 'creada'}` };
    if (conTransp) hojaDatos.transportadora = conTransp;
    if (ciudad.departamento && sinAcentos(ciudad.departamento) !== sinAcentos(p.provincia)) {
      await actualizar(env, p.id, { provincia: ciudad.departamento });
      p.provincia = ciudad.departamento;
      hojaDatos.provincia = ciudad.departamento;
    }
    await hoja(c, env, p, hojaDatos);
    if (idOrden && porConfirmarEnDropi(estadoD)) {
      await guardarMarca(env, p, 'DROPI_SIN_CONFIRMAR');
      await linea(c, env, p, `👉 Dropi dejó la orden <code>${esc(idOrden)}</code> en «${esc(estadoD)}» y no deja que el bot la confirme. Confírmala tú: Dropi → Mis pedidos → filtra «Pendiente confirmación» → márcala → Confirmar.`);
      await urgente(c, env, p, `confirma la orden ${idOrden} en Dropi`);
    }
    if (ciudad.dudoso) { p._revisar = true; await urgente(c, env, p, 'revisa la ciudad de la orden en Dropi'); }
    else if (!idOrden) { p._revisar = true; await urgente(c, env, p, 'falta el número de la orden de Dropi'); }
  } finally {
    if (!creada && !avisado) {
      await env.DB.prepare(`UPDATE pedidos SET dropi_id=NULL, dropi_check=NULL WHERE id=? AND dropi_id='creando'`).bind(p.id).run();
      p.dropi_id = null;
      await terminar();
      await guardarMarca(env, p, 'NO_DESPACHO:' + ahora());
      await linea(c, env, p, `🧾 Algo falló mientras creaba la orden en Dropi y no se creó. Toca 🧾 Crear orden en Dropi para intentar otra vez.`);
      await urgente(c, env, p, 'no se pudo crear la orden en Dropi');
    }
  }
}

function porConfirmarEnDropi(estado) {
  return /PENDIENTE\W*(DE\W*)?CONFIRMACION/.test(sinAcentos(estado));
}

function hallar(obj, re, valido) {
  const cola = [obj];
  let vueltas = 0;
  while (cola.length && vueltas++ < 300) {
    const x = cola.shift();
    if (!x || typeof x !== 'object') continue;
    if (Array.isArray(x)) { cola.push(...x.slice(0, 20)); continue; }
    for (const k of Object.keys(x)) {
      if (!re.test(k)) continue;
      const v = x[k];
      if ((typeof v === 'string' || typeof v === 'number') && valido(String(v).trim())) return String(v).trim();
      if (v && typeof v === 'object' && !Array.isArray(v)) { const n = nombreDe(v); if (n && valido(n)) return n; }
    }
    for (const k of Object.keys(x)) if (x[k] && typeof x[k] === 'object') cola.push(x[k]);
  }
  return '';
}

const conLetras = (s) => /[a-z]/i.test(s) && !/^https?:/i.test(s) && s.length <= 80;

function idDeOrden(r) {
  const id = hallar(r, /^(order_id|orderId|order_number|numero_orden|id)$/i, (s) => /^\w[\w-]{0,39}$/.test(s));
  if (id) return id;
  const txt = r && typeof r.texto === 'string' ? r.texto : '';
  const m = txt.match(/(?:orden|order|pedido)\D{0,25}?(\d{3,})/i) || txt.match(/\bid\D{0,5}(\d{3,})/i);
  return m ? m[1] : '';
}

const GENERICOS = /^(success|ok|error|fail|failed|failure|true|false|done)$/i;

function estadoDeOrden(r) {
  const re = /^(status|estado|status_name|order_status|estado_orden|status_description)$/i;
  const e = hallar(r, re, (s) => conLetras(s) && !GENERICOS.test(s));
  if (e) return e;
  const txt = r && typeof r.texto === 'string' ? r.texto : '';
  const m = txt.match(/(?:estado|status)\s*[:=]\s*["']?([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ _-]{2,40})/i);
  return m ? m[1].trim() : '';
}

function guiaDeOrden(r) {
  return hallar(r, /^(shipping_guide|guia|guide|numero_guia|guide_number|tracking|tracking_number|tracking_code|codigo_rastreo|rastreo)$/i, (s) => /\d{4,}/.test(s) && !/^https?:/i.test(s) && s.length <= 40);
}

function transportadoraDeOrden(r) {
  return hallar(r, /^(distribution_company|distribution_company_name|carrier|carrier_name|transportadora|courier|shipping_company|empresa_transportadora)$/i, conLetras);
}

function motivoDeOrden(r) {
  const bueno = (s) => conLetras(s) && s.length >= 4 && !/okaa #/i.test(s);
  let m = hallar(r, /^(novelty|novedad|novelty_name|novelty_description|novedad_descripcion|reason|motivo)$/i, bueno);
  if (!m) {
    const cola = [r];
    for (let vueltas = 0; cola.length && vueltas < 200 && !m; vueltas++) {
      const x = cola.shift();
      if (!x || typeof x !== 'object') continue;
      for (const k of Object.keys(x)) {
        const v = x[k];
        if (/novel|noved/i.test(k) && v && typeof v === 'object') {
          const ultimo = Array.isArray(v) ? v[v.length - 1] : v;
          const t = ultimo && typeof ultimo === 'object' ? campo(ultimo, 'description', 'descripcion', 'name', 'nombre', 'detail', 'detalle', 'observation', 'observacion', 'novelty', 'novedad') : ultimo;
          if (t != null && typeof t !== 'object' && bueno(String(t).trim())) { m = String(t).trim(); break; }
        }
        if (v && typeof v === 'object') cola.push(v);
      }
    }
  }
  return m && !/[a-z]/.test(m) ? cap(m) : m;
}

async function dropiRevisarTodo(c, env) {
  const tokens = await ajuste(env, 'dropi_tokens');
  if (!tokens) return { saltado: 'sin conexión' };
  const filas = await env.DB.prepare(`SELECT * FROM pedidos WHERE dropi_id IS NOT NULL AND dropi_id NOT IN ('', 'creada', 'creando') AND cerrado=0 AND estado NOT IN ('ENTREGADO','DEVUELTO') AND (dropi_check IS NULL OR dropi_check<?) ORDER BY dropi_check LIMIT 25`).bind(ahora() - 25 * 60 * 1000).all();
  let vistos = 0, cambios = 0;
  for (const p of filas.results || []) {
    if (c.red > 30) break;
    vistos++;
    await env.DB.prepare('UPDATE pedidos SET dropi_check=? WHERE id=?').bind(ahora(), p.id).run();
    let r;
    try { r = await dropiLeerOrden(c, env, p.dropi_id); } catch (e) {
      await errorDropi(env, e.message.slice(0, 300));
      const f = JSON.parse((await ajuste(env, 'falla:' + p.id)) || '{"n":0}');
      f.n += 1;
      if (f.n >= 3 && !f.avisado) {
        f.avisado = true;
        await linea(c, env, p, `🧾 No puedo leer la orden <code>${esc(p.dropi_id)}</code> en Dropi (${esc(String(e.message).slice(0, 150))}). Mientras no la lea, no le aviso a ella del envío. Revisa en Dropi que el número sea el correcto; si es otro, escribe aquí /orden NÚMERO.`);
        await urgente(c, env, p, 'no puedo seguir la orden en Dropi');
      }
      await guardarAjuste(env, 'falla:' + p.id, JSON.stringify(f));
      continue;
    }
    const falla = await ajuste(env, 'falla:' + p.id);
    if (falla) {
      await env.DB.prepare('DELETE FROM ajustes WHERE clave=?').bind('falla:' + p.id).run();
      if (JSON.parse(falla).avisado) await linea(c, env, p, `✅ Ya puedo leer la orden en Dropi otra vez.`);
    }
    const estadoD = estadoDeOrden(r);
    const nombreDropi = nombreDeOrden(r);
    if (nombreDropi && !(await ajuste(env, 'dropi_nombre:' + p.id))) await guardarAjuste(env, 'dropi_nombre:' + p.id, nombreDropi);
    const guia = guiaDeOrden(r);
    const transp = transportadoraDeOrden(r);
    const motivo = motivoDeOrden(r);
    await guardarAjuste(env, 'dropi_ultimo', JSON.stringify({ id: p.dropi_id, estado: estadoD, guia, transp, muestra: JSON.stringify(r).slice(0, 1500), fecha: fmtFecha(ahora()) }));
    if (!estadoD || sinAcentos(estadoD) === sinAcentos(p.dropi_estado || '')) {
      await revisarRecoleccion(c, env, p, estadoD);
      if (porConfirmarEnDropi(estadoD) && !yaAvisado(p, 'DROPI_SIN_CONFIRMAR_2') && ahora() - (p.confirmado_en || p.creado_en || ahora()) > H) {
        await guardarMarca(env, p, 'DROPI_SIN_CONFIRMAR_2');
        await linea(c, env, p, `⏰ La orden <code>${esc(p.dropi_id)}</code> sigue en «${esc(estadoD)}» en Dropi. Mientras no la confirmes, el proveedor no la despacha: Dropi → Mis pedidos → filtra «Pendiente confirmación» → márcala → Confirmar.`);
        await urgente(c, env, p, `la orden ${p.dropi_id} sigue sin confirmar en Dropi`);
      }
      continue;
    }
    cambios++;
    await actualizar(env, p.id, { dropi_estado: estadoD });
    const mapeado = normEstado(estadoD);
    if (!mapeado) { await linea(c, env, p, `ℹ️ Dropi dice: «${esc(estadoD)}». No reconozco ese estado; dile a Claude para agregarlo.`); continue; }
    if (mapeado === 'REVISAR') {
      await linea(c, env, p, `⚠️ Dropi: ${esc(estadoD)}${guia ? ' · guía ' + esc(guia) : ''}${transp ? ' · ' + esc(transp) : ''}. A ella no le escribí nada: revísalo en Dropi y, si hace falta, escríbele aquí.`);
      await hoja(c, env, p, { nota: `Dropi: ${estadoD}` });
      await urgente(c, env, p, `Dropi: ${estadoD}`);
      continue;
    }
    const crudoD = String(estadoD).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z]+/g, '_').replace(/^_|_$/g, '');
    if (['GUIA_GENERADA', 'GENERADA', 'GENERADO', 'GENERADO_CLIENTE_CORPORATIVO', 'ASIGNADO', 'POR_RECOLECTAR', 'PREPARADO_PARA_TRANSPORTADORA'].includes(crudoD) && ['CONFIRMADO', 'PENDIENTE', 'CAMBIO'].includes(p.estado)) {
      const datosGuia = {};
      if (guia && guia !== p.guia) datosGuia.guia = String(guia).trim();
      if (transp && transp !== p.transportadora) datosGuia.transportadora = String(transp).trim();
      if (Object.keys(datosGuia).length) { await actualizar(env, p.id, datosGuia); Object.assign(p, datosGuia); }
      if (!marcaTiempo(p, 'RECOLECTAR')) await guardarMarca(env, p, 'RECOLECTAR:' + ahora());
      await linea(c, env, p, `🧾 Dropi: ${esc(estadoD)}${guia ? ' · guía ' + esc(guia) : ''}${transp ? ' · ' + esc(transp) : ''}. La transportadora todavía no lo recoge: a ella le aviso cuando salga de verdad.`);
      await hoja(c, env, p, { nota: `Dropi: ${estadoD}`, ...(guia ? { guia } : {}), ...(transp ? { transportadora: transp } : {}) });
      continue;
    }
    if (mapeado === 'PENDIENTE' || mapeado === 'CONFIRMADO') { await linea(c, env, p, `🧾 Dropi: ${esc(estadoD)}`); continue; }
    await linea(c, env, p, `🧾 Dropi: ${esc(estadoD)}${guia ? ' · guía ' + esc(guia) : ''}${transp ? ' · ' + esc(transp) : ''}`);
    await cambioEstado({ id: p.id, estado: mapeado, guia: guia || undefined, transportadora: transp || undefined, motivo: motivo || undefined, origen: 'dropi' }, c, env);
    const hojaDatos = { nota: `Dropi: ${estadoD}` };
    if (guia) hojaDatos.guia = guia;
    if (transp) hojaDatos.transportadora = transp;
    hojaDatos.resultado = { DESPACHADO: 'EN CAMINO', EN_REPARTO: 'EN REPARTO', NOVEDAD: 'NOVEDAD', ENTREGADO: 'ENTREGADO', DEVUELTO: 'DEVUELTO' }[mapeado] || undefined;
    await hoja(c, env, p, hojaDatos);
  }
  return { vistos, cambios };
}

async function dropiEstadoAdmin(c, env) {
  const t = JSON.parse((await ajuste(env, 'dropi_tokens')) || 'null');
  const salida = { conectado: !!t, vence: t ? fmtFecha(t.vence) : null, renovable: !!(t && t.refresh_token), automatico: c.dropiAuto, producto: c.DROPI_PRODUCTO_ID || null, ultimo_error: (await ajuste(env, 'dropi_error')) || null, ultimo_seguimiento: JSON.parse((await ajuste(env, 'dropi_ultimo')) || 'null') };
  if (t) {
    try {
      const r = await dropiTool(c, env, 'list_carriers', {});
      salida.prueba = { ok: true, transportadoras: listaDe(r).map((x) => `${campo(x, 'id', 'value', 'distribution_company_id')}: ${nombreDe(x)}`), entendida: !r.texto || Object.keys(r).length > 1 };
    }
    catch (e) { salida.prueba = { ok: false, error: e.message }; }
    const t2 = JSON.parse((await ajuste(env, 'dropi_tokens')) || 'null');
    if (t2) salida.vence = fmtFecha(t2.vence);
    salida.caido = !!(await ajuste(env, 'dropi_caido'));
  }
  return salida;
}

async function dropiResumenTexto(c, env) {
  const e = await dropiEstadoAdmin(c, env);
  if (!e.conectado) return '🧾 Dropi: <b>no conectado</b>. Abre /admin/dropi?clave=… en el navegador.';
  const abiertos = await env.DB.prepare(`SELECT COUNT(*) n FROM pedidos WHERE dropi_id IS NOT NULL AND dropi_id<>'' AND cerrado=0`).first();
  const funciona = e.prueba && e.prueba.ok;
  const sinLista = funciona && !(e.prueba.transportadoras || []).length && !e.prueba.entendida;
  return `🧾 <b>Dropi</b>\nConexión: ${funciona ? '✅ funciona' : '⛔ ' + esc((e.prueba && e.prueba.error) || 'sin probar')}${sinLista ? '\n⚠️ Dropi responde, pero no entendí su lista de transportadoras. Avísale a Claude para que lo revise.' : ''}\nDespacho automático: ${e.automatico ? 'sí' : 'no'}${e.producto ? ' · producto ' + esc(e.producto) : ' · falta DROPI_PRODUCTO_ID'}\nÓrdenes en seguimiento: ${abiertos ? abiertos.n : 0}${e.ultimo_error ? '\nÚltimo error: ' + esc(e.ultimo_error).slice(0, 200) : ''}`;
}

async function dropiDiagnostico(c, env, url) {
  const q = (k) => String(url.searchParams.get(k) || '').trim();
  const parte = q('parte') || 'todo';
  const max = Math.min(6000, Math.max(200, Number(q('largo')) || 900));
  const corto = (v, m = max) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s && s.length > m ? s.slice(0, m) + '…' : s; };
  const out = { hora_ecuador: fmtFecha(ahora()), parte };
  if (parte === 'tienda') {
    if (!c.DROPI_TOKEN) return { ...out, error: 'Falta DROPI_TOKEN en Cloudflare' };
    try {
      const j = await dropiRest(c, env, 'GET', 'products/v2/' + encodeURIComponent(q('producto') || c.DROPI_PRODUCTO_ID));
      const o = (Array.isArray(j.objects) ? j.objects[0] : j.objects) || {};
      out.producto = { id: o.id, nombre: o.name, tipo: o.type, proveedor: o.user_id ?? (o.user && o.user.id), precio_proveedor: o.sale_price, sugerido: o.suggested_price, stock: o.stock, campos: Object.keys(o).slice(0, 80) };
    } catch (e) { out.producto = { error: e.message }; }
    if (q('orden')) {
      try { out.orden = corto(await dropiRest(c, env, 'GET', 'orders/myorders/' + encodeURIComponent(q('orden')))); } catch (e) { out.orden = { error: e.message }; }
    }
    out.subpeticiones = c.red;
    return out;
  }
  if (!(await ajuste(env, 'dropi_tokens'))) return { ...out, error: 'Dropi no está conectado. Abre /admin/dropi?clave=…' };
  let herramientas = [];
  try {
    await dropiInicializar(c, env);
    const r = await dropiRpc(c, env, 'tools/list', {});
    herramientas = (r && r.tools) || [];
  } catch (e) { return { ...out, error: 'tools/list: ' + e.message }; }
  const esquema = (t) => (t && t.inputSchema) || {};
  const existe = (n) => herramientas.find((t) => t.name === n);
  const leer = async (nombre, args) => {
    if (!existe(nombre)) return { existe: false };
    if (!/^(list|search|get)_/.test(nombre) && nombre !== 'quote_shipping') return { omitido: 'no es de solo lectura' };
    try {
      const r = await dropiRpc(c, env, 'tools/call', { name: nombre, arguments: args });
      return { args, crudo: corto(r), datos: r && !r.isError ? contenidoMcp(r) : null };
    } catch (e) { return { args, error: String(e.message).slice(0, 300) }; }
  };
  const sinDatos = (x) => { const { datos, ...resto } = x; return resto; };
  if (parte === 'esquema') {
    const nombre = q('herramienta') || 'quote_shipping';
    const t = existe(nombre);
    return { ...out, herramienta: nombre, descripcion: t ? corto(String(t.description || ''), 6000) : 'no existe', esquema: t ? corto(esquema(t), 6000) : null };
  }
  if (parte === 'probar') {
    const nombre = q('herramienta') || 'quote_shipping';
    let args;
    try { args = JSON.parse(q('args') || '{}'); } catch (_) { return { ...out, error: 'args no es un JSON válido' }; }
    const r = await leer(nombre, args);
    return { ...out, herramienta: nombre, ...sinDatos(r), entendido: r.datos ? (nombre === 'quote_shipping' ? opcionesEnvio(r.datos) : listaDe(r.datos).slice(0, 10)) : null };
  }
  if (parte === 'todo' || parte === 'herramientas') {
    out.herramientas = herramientas.map((t) => {
      const props = esquema(t).properties || {}, req = esquema(t).required || [];
      return `${t.name}(${Object.keys(props).map((k) => `${k}${req.includes(k) ? '*' : ''}:${(props[k] && props[k].type) || '?'}`).join(', ')}) — ${String(t.description || '').replace(/\s+/g, ' ').slice(0, 140)}`;
    });
  }
  if (parte === 'todo' || parte === 'crear') {
    const t = existe('create_order');
    out.create_order = t ? corto({ descripcion: t.description, esquema: t.inputSchema }, parte === 'crear' ? 6000 : max) : 'no existe';
  }
  if (parte !== 'todo' && parte !== 'llamadas') return out;
  const lista = (x) => listaDe(x.datos).slice(0, 8).map((y) => `${campo(y, 'id', 'value', 'distribution_company_id', 'department_id', 'city_id')}: ${nombreDe(y)}`);
  const carriers = await leer('list_carriers', {});
  out.list_carriers = { ...sinDatos(carriers), entendido: lista(carriers) };
  const deps = await leer('list_departments', {});
  out.list_departments = { ...sinDatos(deps), entendido: lista(deps) };
  const ciudad = q('ciudad') || 'Quito';
  const busq = await leer('search_cities', { [await argDe(c, env, 'search_cities', ['name', 'nombre', 'city', 'query', 'search', 'term', 'q'])]: ciudad });
  out.search_cities = { ...sinDatos(busq), entendido: lista(busq) };
  try { out.ciudad_elegida = await dropiCiudad(c, env, ciudad, q('provincia')); } catch (e) { out.ciudad_elegida = 'error: ' + e.message; }
  const tel = normTel(q('telefono') || c.MI_WHATSAPP);
  out.huella = sinDatos(await leer('get_customer_fingerprint_profile', { phone: tel ? '0' + tel.slice(3) : '' }));
  if (q('orden')) {
    const o = await leer('get_order', await argsDe(c, env, 'get_order', ['id', 'order_id', 'orderId'], q('orden')));
    out.get_order = { ...sinDatos(o), entendido: o.datos ? { estado: estadoDeOrden(o.datos), guia: guiaDeOrden(o.datos), transportadora: transportadoraDeOrden(o.datos), motivo: motivoDeOrden(o.datos) } : null };
    if (c.DROPI_TOKEN) {
      try {
        const t = await dropiRest(c, env, 'GET', 'orders/myorders/' + encodeURIComponent(q('orden')));
        out.orden_por_tienda = { crudo: corto(t), entendido: { estado: estadoDeOrden(t), guia: guiaDeOrden(t), transportadora: transportadoraDeOrden(t), motivo: motivoDeOrden(t) } };
      } catch (e) { out.orden_por_tienda = { error: e.message }; }
    }
  }
  const idProducto = Number(/^\d+$/.test(q('producto')) ? q('producto') : c.DROPI_PRODUCTO_ID) || null;
  if (existe('quote_shipping')) {
    const t = existe('quote_shipping');
    out.esquema_cotizacion = corto(esquemaCorto(esquema(t), esquema(t)), 3000);
    const ce = out.ciudad_elegida && typeof out.ciudad_elegida === 'object' && out.ciudad_elegida.id != null ? out.ciudad_elegida : null;
    if (!ce) out.cotizacion = { omitido: 'no encontré la ciudad para cotizar' };
    else if (!idProducto) out.cotizacion = { omitido: 'falta el producto: pon DROPI_PRODUCTO_ID o agrega &producto=NÚMERO' };
    else {
      const precio = precios(c)['1'] || 29.95;
      let args = null;
      try { args = await argsCotizacion(c, env, ce, [{ id: idProducto, price: precio, quantity: 1 }]); } catch (e) { out.cotizacion = { error: 'armando la cotización: ' + e.message }; }
      if (args) {
        const cot = await leer('quote_shipping', args);
        out.cotizacion = sinDatos(cot);
        if (cot.datos) {
          const opciones = await conIdTransportadora(c, env, opcionesEnvio(cot.datos));
          out.cotizacion.entendido = opciones;
          const elegida = elegirTransportadora(opciones.map((o) => ({ ...o })), await historialEnvios(env, ce.departamento), precio, c);
          out.cotizacion.elegida = elegida ? `${elegida.id}: ${elegida.nombre} ${dinero(elegida.precio)}` : 'ninguna: la escogería Dropi';
        }
      }
    }
  }
  out.ultima_cotizacion = JSON.parse((await ajuste(env, 'dropi_cotizacion')) || 'null');
  out.ultima_orden_creada = JSON.parse((await ajuste(env, 'dropi_creada')) || 'null');
  out.ultimo_seguimiento = JSON.parse((await ajuste(env, 'dropi_ultimo')) || 'null');
  out.subpeticiones = c.red;
  return out;
}

async function dropiLatido(c, env) {
  if (!(await ajuste(env, 'dropi_tokens'))) return null;
  if (ahora() - Number((await ajuste(env, 'dropi_latido')) || 0) < 6 * H) return null;
  await guardarAjuste(env, 'dropi_latido', ahora());
  const caido = Number((await ajuste(env, 'dropi_caido')) || 0);
  try {
    const lista = await dropiHerramientas(c, env, true);
    if (!lista.length) throw new Error('Dropi no devolvió sus herramientas');
    if (caido) await guardarAjuste(env, 'dropi_caido', '');
    await problema(env, 'dropi_mcp', false, { avisar: (t) => avisarAdmin(c, t), resuelto: '✅ La conexión del bot con Dropi volvió a funcionar.' }).catch(() => {});
    return { ok: true };
  } catch (e) {
    await errorDropi(env, String(e.message).slice(0, 300));
    if (!caido) await guardarAjuste(env, 'dropi_caido', ahora());
    {
      const cli = JSON.parse((await ajuste(env, 'dropi_client')) || '{}');
      const enlace = cli.origen && c.CLAVE ? `${cli.origen}/admin/dropi?clave=${encodeURIComponent(c.CLAVE)}` : '/admin/dropi?clave=…';
      await problema(env, 'dropi_mcp', true, { avisar: (t) => avisarAdmin(c, t), mensaje: `⚠️ Se cayó la conexión del bot con Dropi (${esc(String(e.message).slice(0, 150))}).\nMientras tanto no puede crear órdenes ni seguir guías. Para arreglarlo abre este enlace y entra con tu usuario de Dropi:\n${esc(enlace)}` }).catch(() => {});
    }
    return { ok: false };
  }
}

/* ---------- tareas programadas ---------- */

// /metricas → resumen. /metricas sync [YYYY-MM-DD] → baja el histórico de Dropi. /metricas desde YYYY-MM-DD → fija el día en que arrancó el bot.
async function comandoMetricas(c, env, texto) {
  const [, sub, ...args] = String(texto || '').trim().split(/\s+/);
  const arg = args[0];
  if (sub === 'desde' && /^\d{4}-\d{2}-\d{2}$/.test(arg || '')) {
    await guardarAjuste(env, 'bot_desde', arg);
    return `Listo: cuento "con el bot" desde el ${arg}.`;
  }
  if (sub === 'excluir') {
    const nums = args.join(' ').split(/[^\d]+/).filter(Boolean);
    if (nums.length) await guardarAjuste(env, 'metricas_excluir', nums.join(','));
    return `Pedidos de prueba que no cuentan: ${esc((await ajuste(env, 'metricas_excluir')) || 'ninguno')}. Tampoco cuentan los que tienen "prueba" o "test" en el nombre ni los de tu número.`;
  }
  if (sub === 'sync') {
    try {
      const r = await sincronizarPedidos(env, (id) => dropiLeerOrden(c, env, id), { max: 15 });
      return `Leí ${r.leidas} órdenes cerradas en Dropi: ${r.cierres} con fecha de entrega o devolución, ${r.novedades} pasaron por una novedad.${r.sinHistorial ? ` ${r.sinHistorial} vinieron sin historial.` : ''}${r.pendientes ? ` Faltan ${r.pendientes}: manda /metricas sync otra vez (o se completan solas en el cron).` : ''}`;
    } catch (e) {
      return `No pude leer Dropi: ${esc(String(e.message || e).slice(0, 200))}`;
    }
  }
  return textoTelegram(await calcular(env));
}

// Una vez al día refresca los últimos 60 días del histórico de Dropi (para que el panel tenga los estados al día),
// y si quedó una bajada a medias, la sigue.
function horaDobleTg(ts) {
  const f = (off) => new Date(ts + off * H).toISOString().slice(11, 16);
  return `${f(-5)} de Ecuador (${f(8)} en China)`;
}

// Cada vuelta del cron: las novedades abiertas que cumplen 2 h, 3 h o el límite de 4 h sin solución avisan una sola vez cada una.
async function guardianNovedades(c, env) {
  for (const n of await alertasPendientes(env)) {
    const p = await pedidoPorId(env, n.pedido_id);
    if (!p || p.estado !== 'NOVEDAD') { await resolverNovedad(env, n.pedido_id); continue; }
    const x = await propuestaGuardada(env, p);
    const listo = x ? `\nElla ya respondió.\n\n${await bloqueDropiNovedad(env, p, x)}` : `\nElla todavía no responde. Llámala al <code>${esc(telBonito(p.telefono) || p.telefono_original || '')}</code>.\n\n${await bloqueDropiNovedad(env, p, null)}`;
    await linea(c, env, p, textoAlerta(n, { ...p, num: p.num }, ahora()) + listo, { reply_markup: { inline_keyboard: [[{ text: '✅ Ya la solucioné en Dropi', callback_data: `nov_ok:${p.id}` }]] } });
    await alerta(c, env, p, textoAlerta(n, p, ahora()), true);
    await contar(env, 'alerta_guardian', p.id);
  }
}

// Resumen de la mañana de Joaquín (8:00 en China, que es la noche anterior en Ecuador): primero las novedades que vencen.
async function resumenManana(c, env) {
  const china = new Date(ahora() + 8 * H);
  const hora = Number((await ajuste(env, 'resumen_hora')) || 8);
  const dia = china.toISOString().slice(0, 10);
  const h = china.getUTCHours();
  if (h < hora || h >= hora + 3 || (await ajuste(env, 'resumen_dia')) === dia) return;
  await guardarAjuste(env, 'resumen_dia', dia);
  const lista = await abiertas(env);
  for (const n of lista) { const p = await pedidoPorId(env, n.pedido_id); n.num = p && p.num; }
  await avisarAdmin(c, `☀️ <b>Buenos días</b>\n\n${textoResumenNovedades(lista, ahora())}\n\n${await resumen(env)}`);
}

/* ---------- video "mira lo que te va a llegar" ---------- */

const PLANTILLA_VIDEO = {
  nombre: 'okaa_video_pedido',
  texto: 'Hola {{1}}, tu pedido ya va en camino 📦 En este video puedes ver cómo es lo que te va a llegar. Cualquier duda, escríbenos por aquí.',
};

// /video PRODUCTO [texto], respondiendo a un video en Telegram: lo sube a WhatsApp y lo guarda para ese producto.
async function comandoVideo(c, env, m, texto) {
  const [, prodCrudo = '', ...resto] = String(texto || '').trim().split(/\s+/);
  const prod = sinAcentos(prodCrudo).toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!prod) {
    const r = await env.DB.prepare(`SELECT clave, valor FROM ajustes WHERE clave LIKE 'video:%'`).all();
    const l = (r.results || []).map((x) => { const v = JSON.parse(x.valor); return `• ${esc(x.clave.slice(6))}: subido ${fmtFecha(v.subido)}${v.texto ? ' · «' + esc(v.texto.slice(0, 60)) + '»' : ''}`; });
    return `<b>Videos</b>\n${l.join('\n') || 'Todavía no hay ninguno.'}\n\nPara poner uno: responde a un video con /video PRODUCTO (y si quieres, el texto que va con el video).`;
  }
  if (prod === 'plantilla') {
    const off = /^(no|off|quitar)$/i.test(resto[0] || '');
    await guardarAjuste(env, 'plantilla_video', off ? 'no' : 'si');
    return off ? 'Listo, ya no uso la plantilla de video: espero a que ella escriba.' : `Listo: si la ventana de 24 h está cerrada, mando el video con la plantilla <code>${PLANTILLA_VIDEO.nombre}</code> (cuesta como una plantilla de utilidad, unos $0,011).`;
  }
  if (!c.productos[prod]) return `No conozco el producto «${esc(prodCrudo)}». Los que hay: ${Object.keys(c.productos).map(esc).join(', ')}.`;
  if (resto[0] === 'borrar') {
    await env.DB.prepare('DELETE FROM ajustes WHERE clave=?').bind('video:' + prod).run();
    return `Listo, ya no mando video del ${esc(prod)}.`;
  }
  const orig = m.reply_to_message || {};
  const v = orig.video || (orig.document && /^video\//.test(orig.document.mime_type || '') ? orig.document : null) || orig.animation;
  if (!v) return 'Responde a un video con /video PRODUCTO (mantén apretado el video → Responder).';
  if (v.file_size && v.file_size > 16 * 1024 * 1024) return `El video pesa ${(v.file_size / 1048576).toFixed(1)} MB y WhatsApp acepta hasta 16 MB. Mándalo más corto o comprimido.`;
  try {
    const bajada = await tgDescargar(c, v.file_id);
    const media = await waSubir(c, bajada.bytes, 'video/mp4', `${prod}.mp4`);
    const datos = { media, tg: v.file_id, subido: ahora(), texto: resto.join(' ').trim().slice(0, 900) };
    await guardarAjuste(env, 'video:' + prod, JSON.stringify(datos));
    return `✅ Video del <b>${esc(prod)}</b> listo. Se lo mando a cada clienta cuando su pedido sale${datos.texto ? ', con este texto: «' + esc(datos.texto) + '»' : ''}.\n\n` +
      `Si sale con la ventana de 24 h cerrada, se lo mando apenas escriba. Para mandarlo igual sin esperar, crea esta plantilla en WhatsApp Manager y cuando la aprueben escribe /video plantilla:\n` +
      `Nombre: <code>${PLANTILLA_VIDEO.nombre}</code> · Categoría: Utilidad · Idioma: español\nEncabezado: Video\nCuerpo: <code>${esc(PLANTILLA_VIDEO.texto)}</code>`;
  } catch (e) {
    return `No pude subir el video: ${esc(String(e.message || e).slice(0, 200))}`;
  }
}

// El id de un archivo subido a WhatsApp dura 30 días: pasados 25, lo vuelvo a subir desde Telegram.
async function videoVigente(c, env, prod) {
  const v = JSON.parse((await ajuste(env, 'video:' + prod)) || 'null');
  if (!v) return null;
  if (ahora() - v.subido < 25 * 24 * H) return v;
  try {
    const bajada = await tgDescargar(c, v.tg);
    v.media = await waSubir(c, bajada.bytes, 'video/mp4', `${prod}.mp4`);
    v.subido = ahora();
    await guardarAjuste(env, 'video:' + prod, JSON.stringify(v));
    return v;
  } catch (_) {
    return null;
  }
}

async function mandarVideo(c, env, p, escribioRecien) {
  if (!p.telefono || yaAvisado(p, 'VIDEO')) return;
  const v = await videoVigente(c, env, c.productoClave);
  if (!v) return;
  const texto = v.texto || `Mira, ${p.primer_nombre}: así es lo que te va a llegar 💖`;
  let r = null;
  if (escribioRecien || (ventanaAbierta(p) && !aDeshoras(c, p))) {
    r = await waEnviar(c, env, p, { type: 'video', video: { id: v.media, caption: texto } }, 'video', `[video] ${texto}`);
  } else if ((await ajuste(env, 'plantilla_video')) === 'si' && dentroHorario(c)) {
    r = await waEnviar(c, env, p, { type: 'template', template: { name: PLANTILLA_VIDEO.nombre, language: { code: 'es' }, components: [
      { type: 'header', parameters: [{ type: 'video', video: { id: v.media } }] },
      { type: 'body', parameters: [{ type: 'text', text: p.primer_nombre || 'hola' }] },
    ] } }, 'plantilla:video', `[video] ${PLANTILLA_VIDEO.texto.replace('{{1}}', p.primer_nombre)}`);
  } else {
    if (!marcaTiempo(p, 'VIDEO_PEND')) {
      await guardarMarca(env, p, 'VIDEO_PEND:' + ahora());
      await linea(c, env, p, `🎬 El video del producto se lo mando cuando vuelva a escribir (la ventana de 24 h está cerrada).`);
    }
    return;
  }
  if (r && r.ok) {
    await quitarMarca(env, p, 'VIDEO_PEND');
    await guardarMarca(env, p, 'VIDEO');
    await contar(env, 'video_enviado', p.id, 1, p.id);
  }
}

// Cada vuelta del cron lee de Dropi unas pocas órdenes ya cerradas que todavía no tienen su historial
// (fecha real de entrega o devolución y si tuvo novedad). list_orders del MCP no ve las órdenes que crea
// la tienda con DROPI_TOKEN, así que se lee orden por orden con get_order.
async function cronHistorial(c, env) {
  if (!(await ajuste(env, 'dropi_tokens')) && !c.DROPI_TOKEN) return;
  await sincronizarPedidos(env, (id) => dropiLeerOrden(c, env, id), { max: 3 });
}

async function cron(c, env) {
  const t = ahora();
  await guardarAjuste(env, 'cron_latido', String(t));
  await problema(env, 'cron', false, { avisar: (x) => avisarAdmin(c, x), resuelto: '✅ El cron volvió a correr.' }).catch(() => {});
  const filas = await env.DB.prepare('SELECT * FROM outbox WHERE enviar_desde<=? ORDER BY enviar_desde LIMIT 40').bind(t).all();
  let hechas = 0, pospuestas = 0;
  for (const o of filas.results || []) {
    if (c.red > 28) break;
    if (['despachar', 'provincia_pregunta'].includes(o.tipo) && c.red > 18) continue;
    const p = o.pedido_id ? await pedidoPorId(env, o.pedido_id) : null;
    const borrar = () => env.DB.prepare('DELETE FROM outbox WHERE id=?').bind(o.id).run();
    if (!p) { await borrar(); continue; }
    await usarProducto(c, env, p);
    const soloParaTi = ['cambio_espera', 'sin_respuesta', 'despachar', 'provincia_espera', 'novedad_recordar', 'abono_obligatorio'].includes(o.tipo);
    if (!soloParaTi && o.tipo !== 'confirmar' && !dentroHorario(c, t)) {
      await env.DB.prepare('UPDATE outbox SET enviar_desde=? WHERE id=?').bind(proximaApertura(c, t), o.id).run();
      pospuestas++; continue;
    }
    await seguro(async () => {
      if (o.tipo === 'confirmar') {
        await borrar();
        return enviarConfirmacion(c, env, p);
      }
      if (o.tipo === 'abono_obligatorio') {
        await borrar();
        if (p.dropi_id || p.estado !== 'CONFIRMADO' || p.abono === 'PAGADO') return;
        await linea(c, env, p, `⏳ Pasaron 24 h y no confirmaste el adelanto obligatorio (${esc(p.abono === 'COMPROBANTE' ? 'mandó una foto: revísala' : 'no mandó comprobante')}). Decide: llamarla, crear la orden igual o cancelar.`, { reply_markup: { inline_keyboard: [[{ text: '🧾 Crear orden igual', callback_data: `despachar:${p.id}` }]] } });
        return alerta(c, env, p, `⏳ ${esc(nombreCorto(p.nombre))}${p.num ? ' (#' + p.num + ')' : ''}: 24 h con el adelanto obligatorio pendiente.`);
      }
      if (o.tipo === 'seguimiento') {
        await borrar();
        return seguimientoVenta(c, env, p, JSON.parse(o.datos || '{}'));
      }
      if (o.tipo === 'armar_pedido') {
        await borrar();
        if (marcaTiempo(p, 'PAUSA')) return;
        const venta = await ventaChat(c, env, p);
        if (!venta) return;
        const v = await pedidoDesdeChat(c, env, p, { listo: true }, venta, null);
        if (v !== true) await linea(c, env, p, `🛒 Intenté de nuevo armar su pedido y no pude${v && v.faltan ? ' (falta: ' + esc(v.faltan.join(', ')) + ')' : ''}. Revísalo tú.`);
        return;
      }
      if (o.tipo === 'recordatorio1' || o.tipo === 'recordatorio2') {
        const hablando = p.ultimo_msg_cliente && t - p.ultimo_msg_cliente < 2 * H;
        if (p.estado !== 'PENDIENTE' || p.atencion || hablando || marcaTiempo(p, 'PAUSA') || ['COMPROBANTE', 'PAGADO'].includes(p.abono)) return borrar();
        const esUltimo = o.tipo === 'recordatorio2';
        const r = esUltimo
          ? await waPlantilla(c, env, p, 'ultimo_aviso', [p.primer_nombre, p.detalle])
          : await waPlantilla(c, env, p, 'recordatorio', [p.primer_nombre, p.detalle, [p.direccion, p.ciudad].filter(Boolean).join(', ')]);
        if (r.ok) await actualizar(env, p.id, { recordatorios: (p.recordatorios || 0) + 1 });
        await borrar();
        p.ultima_alerta = null;
        return silencio(c, env, p, esUltimo ? c.RECORDATORIO2_H : c.RECORDATORIO1_H);
      }
      if (o.tipo === 'sin_respuesta') {
        if (p.estado === 'PENDIENTE' && p.atencion) {
          await env.DB.prepare('UPDATE outbox SET enviar_desde=? WHERE id=?').bind(t + 12 * H, o.id).run();
          return;
        }
        if (p.estado === 'PENDIENTE') {
          await ponerEstado(c, env, p, 'SIN_RESPUESTA', { atencion: 1 });
          await hoja(c, env, p, { estado: 'SIN_RESPUESTA' });
          await linea(c, env, p, `⏳ Pasaron ${c.SIN_RESPUESTA_H} h y no confirmó. Ya no le insisto más. Decide: llamarla, escribirle desde tu número, confirmar o cancelar.`, botonHumano(c, p));
          p.ultima_alerta = null;
          await alerta(c, env, p, `⏳ ${esc(nombreCorto(p.nombre))}${p.num ? ' (#' + p.num + ')' : ''}: ${c.SIN_RESPUESTA_H} h sin confirmar. Toca decidir.`);
        }
        return borrar();
      }
      if (o.tipo === 'cambio_espera') {
        const d = JSON.parse(o.datos || '{}');
        const escribio = p.ultimo_msg_cliente && p.ultimo_msg_cliente > (d.desde || 0) + 1000;
        const sigue = p.estado === 'CAMBIO' || (!escribio && !FINALES.has(p.estado));
        if (sigue && !p.atencion && !FINALES.has(p.estado)) {
          const x = await propuestaGuardada(env, p);
          const motivo = x ? 'no ha confirmado el cambio que pidió' : escribio ? 'pidió un cambio y no quedó claro' : 'pidió cambiar algo y no dijo qué';
          await linea(c, env, p, `⏳ Hace 2 h ${motivo}. Escríbele aquí o desde tu número:`, botonHumano(c, p));
          await urgente(c, env, p, motivo);
        }
        return borrar();
      }
      if (o.tipo === 'aviso') {
        const d = JSON.parse(o.datos || '{}');
        const estadoDelAviso = { despachado: 'DESPACHADO', en_reparto: 'EN_REPARTO', novedad: 'NOVEDAD', entregado: 'ENTREGADO' }[d.clave];
        if (estadoDelAviso && p.estado !== estadoDelAviso) return borrar();
        const r = await waPlantilla(c, env, p, d.clave, d.params || []);
        if (r.ok) await guardarMarca(env, p, d.clave === 'en_reparto' ? 'EN_REPARTO:' + diaEc(t) : (d.marca || d.clave.toUpperCase()));
        return borrar();
      }
      if (o.tipo === 'texto') {
        const d = JSON.parse(o.datos || '{}');
        await borrar();
        if (d.texto) await waTextoSiPuedo(c, env, p, d.texto);
        return;
      }
      if (o.tipo === 'despachar') {
        if (p.dropi_id === 'creando' && t - (p.dropi_check || 0) < 90 * 1000) {
          await env.DB.prepare('UPDATE outbox SET enviar_desde=? WHERE id=?').bind(t + 3 * 60 * 1000, o.id).run();
          return;
        }
        await borrar();
        if (FINALES.has(p.estado) || enCamino(p)) return;
        if (p.dropi_id === 'creando') {
          await actualizar(env, p.id, { dropi_id: null, dropi_check: null });
          p.dropi_id = null;
          await renombrar(c, env, p);
          await linea(c, env, p, `🧾 Se cortó mientras creaba la orden en Dropi y no sé si alcanzó a crearse. Búscala en Dropi: si está, escribe aquí /orden NÚMERO; si no está, toca 🧾 Crear orden en Dropi.`);
          return urgente(c, env, p, 'no sé si la orden quedó creada en Dropi');
        }
        if (p.dropi_id || p.estado !== 'CONFIRMADO') return;
        if (marcaTiempo(p, 'ABONO_OBLIGATORIO') && p.abono !== 'PAGADO') return;
        if (p.quiere_abono && p.abono === 'QUIERE') {
          await actualizar(env, p.id, { quiere_abono: 0, abono: '' });
          p.quiere_abono = 0; p.abono = '';
          await hoja(c, env, p, { abono: '' });
          await linea(c, env, p, `💵 No llegó el comprobante del abono en 3 h: la despacho y paga todo al recibir.`);
          await waAvisoDeTi(c, env, p, RESPUESTAS.abono_vencido(p.primer_nombre, totalPagar(c, p)));
        }
        if (c.dropiAuto) { await prepararDespacho(c, env, p); return dropiDespachar(c, env, p, false); }
        await linea(c, env, p, `🧾 No se terminó de crear la orden en Dropi. Toca 🧾 Crear orden en Dropi otra vez.`);
        return urgente(c, env, p, 'no se terminó de crear la orden en Dropi');
      }
      if (o.tipo === 'provincia_pregunta') {
        await borrar();
        if (p.dropi_id || FINALES.has(p.estado) || enCamino(p)) return;
        const d = JSON.parse(o.datos || '{}');
        if (!d.forzado && !c.dropiAuto) return;
        await prepararDespacho(c, env, p, !!d.forzado);
        return dropiDespachar(c, env, p, !!d.forzado);
      }
      if (o.tipo === 'revisar') {
        await borrar();
        if (p.estado !== 'CAMBIO' || !(await propuestaGuardada(env, p))) return;
        await esperarCambio(env, p);
        return revisarCambio(c, env, p);
      }
      if (o.tipo === 'novedad_recordar') {
        await borrar();
        if (p.estado !== 'NOVEDAD' || p.cerrado) return;
        await linea(c, env, p, `⏳ La novedad sigue abierta desde hace 20 h. Si ya la solucionaste en Dropi, ignora esto; si no, soluciónala hoy para que no la devuelvan.`);
        return urgente(c, env, p, 'la novedad sigue abierta: soluciónala en Dropi');
      }
      if (o.tipo === 'reenvio_ofrecer') {
        await borrar();
        return ofrecerReenvio(c, env, p);
      }
      if (o.tipo === 'recordar') {
        await borrar();
        if (!['PENDIENTE', 'SIN_RESPUESTA'].includes(p.estado)) return;
        return waPlantilla(c, env, p, 'recordatorio', [p.primer_nombre, p.detalle, [p.direccion, p.ciudad].filter(Boolean).join(', ')]);
      }
      if (o.tipo === 'provincia_espera') {
        await borrar();
        if (p.dropi_id || FINALES.has(p.estado) || enCamino(p)) return;
        await linea(c, env, p, `⏳ Hace 2 h le pregunté de qué provincia es y no respondió, así que la orden no está en Dropi. Escríbele, o créala tú en Dropi y escribe aquí /orden NÚMERO.`, botonHumano(c, p));
        return urgente(c, env, p, 'no dijo de qué provincia es y la orden no está en Dropi');
      }
      return borrar();
    }, c, env, 'tarea ' + o.tipo);
    hechas++;
  }
  await env.DB.prepare('DELETE FROM vistos WHERE creado_en<?').bind(t - 7 * 24 * H).run();
  // Las marcas de "llegó al límite de IA" son de un solo día: se limpian las de días anteriores
  await env.DB.prepare(`DELETE FROM ajustes WHERE (clave LIKE 'salud:ia_limite:%' OR clave LIKE 'salud_aviso:ia_limite:%') AND clave NOT LIKE ?`).bind('%:' + diaEc(t)).run();
  const dropi = await seguro(() => dropiRevisarTodo(c, env), c, env, 'seguimiento en Dropi');
  const latido = c.red <= 40 ? await seguro(() => dropiLatido(c, env), c, env, 'chequeo de Dropi') : null;
  try { await guardianNovedades(c, env); } catch (e) { await guardarAjuste(env, 'guardian_error', fmtFecha(t) + ' ' + String(e.message || e).slice(0, 200)); }
  try { await resumenManana(c, env); } catch (e) { await guardarAjuste(env, 'resumen_error', fmtFecha(t) + ' ' + String(e.message || e).slice(0, 200)); }
  if (c.red <= 36) {
    try { await cronHistorial(c, env); } catch (e) { await guardarAjuste(env, 'hist_error', fmtFecha(t) + ' ' + String(e.message || e).slice(0, 200)); }
  }
  return { ok: true, hechas, pospuestas, dropi, latido, hora_ecuador: fmtFecha(t) };
}
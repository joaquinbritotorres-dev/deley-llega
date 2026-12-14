# De Ley Llega

Soy ecuatoriano y vivo en Shanghái, pero vendo contraentrega en Ecuador con Dropi. Con 13 horas de diferencia no hay forma de estar pendiente de cada clienta, y las devoluciones me estaban matando: la clienta pedía, el paquete salía y en la puerta decía "ya no quiero", o la direccion estaba mal, o salía una novedad y nadie la respondía porque acá era de madrugada. Cada devolución es el flete perdido (unos $5,50) mas la venta.

Por eso hice este bot, para que cuide los pedidos mientras yo duermo.

## Lo que pasa con un pedido

Cuando entra un pedido el bot le escribe a la clienta por WhatsApp para que confirme. Entiende como escribimos en Ecuador ("siii de ley lo kiero", "xfa", "no sea malito"), las notas de voz y hasta la foto de una dirección escrita a mano. Si el celular viene mal escrito lo arregla, si el pedido parece repetido le pregunta si quiere los dos antes de crear otra orden, y si la dirección no tiene calle le pide solo lo que falta. Una pregunta como "en cuanto tiempo me llega" ya no se guarda como calle (me pasó con el pedido #38).

Antes de crear la orden revisa en Dropi la huella de la clienta. Si tiene muchas devoluciones le ofrece un descuento por abonar, y ese descuento no es fijo: sale de su tasa de entrega, de lo que gano por producto y del flete, y nunca pasa de lo que el abono me ahorra. La foto del comprobante la lee la IA y solo la da por pagada si cuadran el monto, la fecha y la cuenta, una foto cualquiera no baja el precio. Despues de que confirma le dice que si cambia de opinión avise antes de que salga, porque cancelar ahí no cuesta nada y una devolución sí.

Cuando sale el paquete le manda un video corto de lo que le va a llegar. El día de la entrega le escribe temprano "hoy te llega, ten la plata lista, ¿vas a estar?", y si no va a estar le pregunta si recibe otra persona, otro día o si lo retira en oficina, y me deja la solución lista antes de que salga el motorizado.

Si sale una novedad arranca una cuenta regresiva de 4 horas, porque la transportadora devuelve antes del plazo oficial. Me avisa a las 2 y a las 3 horas, le escribe a la clienta según el tipo de novedad (no contesta, dirección mala, listo en oficina, rechaza) y me deja el texto exacto para pegar en Dropi, con el nombre de la orden tal cual, con tildes. Si el paquete igual se devuelve, le ofrece reenviarlo una sola vez. Y si una clienta dice que le llegó otro producto o que llegó dañado, el bot le contesta una vez y me pasa el chat, sin dar vueltas.

Yo lo veo todo desde Telegram. Cada pedido tiene su tema con la conversación, y si escribo ahí el bot se calla y le llega a ella como si fuera yo. A las 8 de la mañana en China me llega un resumen con las novedades que vencen primero. Si algo se cae (el token de Dropi, la IA, el saldo de WhatsApp, el cron) me avisa una sola vez y otra cuando se arregla.

## Como usa la IA y el MCP de Dropi

La IA es Qwen 3.7 Plus en Alibaba Model Studio. Lee lo que responden las clientas cuando no es un simple sí, separa la dirección en calle principal, secundaria y referencia, mira las fotos (comprobantes, direcciones, la casa) y para las notas de voz uso qwen3-asr-flash de la misma cuenta, que cuesta $0,000032 por segundo de audio. Cada llamada guarda sus tokens, asi el panel muestra cuanto cuesta de verdad.

Del MCP oficial de Dropi uso la huella del cliente (`get_customer_fingerprint_profile`) para el abono, `search_cities` y `quote_shipping` para revisar cobertura y flete antes de crear la orden, `create_order` para crearla, `get_order` para seguirla y leer su historial, y `list_products` para sumar productos nuevos. Las novedades no se pueden solucionar por API ni por MCP, por eso el bot deja todo listo y yo lo pego en Dropi. Tampoco se puede cancelar una orden por API, asi que cuando una clienta se arrepiente antes de la guía el bot me avisa para cancelarla yo.

Cuando Dropi marca un pedido entregado, el bot le manda a Meta un evento "Entregado" con el valor, para que los anuncios aprendan de la gente que sí recibe y no solo de la que pide.

## Los números

El panel está en `okaa.store/panel` (con clave) y en Telegram con `/metricas`. Cuenta solo pedidos reales, sin los de prueba, y entregas y devoluciones por el día en que pasaron.

Del 7 de noviembre al 14 de diciembre tuve 16 pedidos cerrados: 7 entregados y 9 devueltos, 44 % de entrega. Las 9 devoluciones pasaron todas por una novedad, y eso son $49,50 perdidos solo en fletes. Atender cada pedido (IA y avisos de WhatsApp) me cuesta unos 4,5 centavos, y en ese tiempo el bot mandó solo 568 mensajes.

En el panel hay una sección que se llama "Si el bot nuevo hubiera estado". Revisa cada pedido devuelto con sus mensajes y estados, con reglas estrictas: solo cuenta como salvable si hay evidencia, por ejemplo que la clienta dio otro día con tiempo de sobra o que la dirección no tenía calle. Si dijo que no lo quería, si no tenía la plata, si le llegó otro producto o si nunca respondió, no cuenta. Con mis pedidos reales salen 4 de 9 devoluciones salvables, y la tasa de entrega habría pasado de 44 % a 69 %. Es una estimación y el panel la marca así.

El ahorro del panel no es una estimación: sale solo de devoluciones evitadas que se pueden contar una por una (novedades que terminaron entregadas, clientas que se arrepintieron antes de que saliera y pedidos repetidos que no se despacharon) por el flete. Para el video hay un modo vertical en `okaa.store/panel?video=1`, con cada número marcado como real o estimado.

## Sirve para cualquier producto

El bot no está casado con el cepillo. El cepillo y las gotas de drenaje vienen en el código, y cualquier otro se suma desde Telegram sin tocar nada. Por ejemplo, para vender un secador:

```
/producto buscar secador              → trae de Dropi el ID, el nombre, el precio de proveedor y el stock
/producto nuevo secador 555001        → lo crea con los datos de Dropi
/producto secador precios 1=29.99 2=44.99
/producto secador ficha Secador iónico de 2000W, tres temperaturas...
/producto secador palabras secador, secadora, blower
/producto secador activar
/producto secador ofrecer             → es el que se ofrece a quien escribe desde un anuncio
```

No deja poner precios por debajo del proveedor y muestra cuanto me queda por pack antes del flete. Se guarda en la base, no en el código. El video del producto se pone respondiendo a un video en Telegram con `/video secador`, y mi ganancia para el abono con `/abono ganancia secador 12`.

## Como instalarlo

Corre en Cloudflare Workers con una base D1. Cambias en `wrangler.toml` el nombre, las rutas y el id de tu D1, haces `npm install` y cargas las claves con `npx wrangler secret put`: WA_TOKEN, WA_PHONE_ID, WA_VERIFY_TOKEN, WA_APP_SECRET, TG_TOKEN, TG_ADMIN_ID, TG_SECRET, LLM_KEY, DROPI_TOKEN, META_CAPI_TOKEN, CLAVE (para las rutas de administración), PANEL_CLAVE y los datos de tu cuenta para los abonos (BANCO, TIPO_CUENTA, CUENTA, TITULAR, CEDULA). Despues `npx wrangler deploy`, apuntas los webhooks de WhatsApp y Telegram al worker y conectas Dropi abriendo `/admin/dropi`.

`npm test` corre todas las pruebas sin salir a internet: Dropi, WhatsApp, Telegram, la IA y Meta son de mentira y las clientas son inventadas. `npm run demo` corre el bot real con un pedido inventado de punta a punta y arma `demo/index.html`, que es lo que sale en el video.

Desde Telegram uso `/orden`, `/total`, `/listo`, `/bot`, `/pausa`, `/resumen`, `/dropi`, `/novedades`, `/cerrar`, `/metricas`, `/producto`, `/video` y `/abono`.

Lo uso todos los dias con mi tienda, okaa.

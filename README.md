# De Ley Llega

Soy ecuatoriano y vivo en Shanghái, pero vendo contraentrega en Ecuador con Dropi. Con 13 horas de diferencia no hay forma de estar pendiente de cada clienta, y las devoluciones me estaban matando: la clienta pedía, el paquete salía y en la puerta decía "ya no quiero", o la direccion estaba mal, o la novedad se quedaba sin responder porque acá era de madrugada. Cada devolución es flete perdido mas la venta.

Por eso hice este bot, para que cuide los pedidos mientras yo duermo.

Cuando entra un pedido le escribe a la clienta por WhatsApp. Le confirma que pidió, cuanto paga y a dónde va, y si le falta la calle o una referencia se la pide. Entiende como escribimos en Ecuador ("ya mismo", "de ley", "no sea malito"), y si la clienta duda no se despacha hasta tener un sí claro. Antes de crear la orden en Dropi revisa la huella de la clienta, y si tiene muchas devoluciones le pide un adelanto.

Ya despachado, le avisa cuando sale el paquete y el día que llega para que tenga la plata lista. Si el proveedor no entrega a la transportadora en 24 horas le escribe solo por WhatsApp. Y si sale una novedad le escribe a la clienta, entiende lo que responde y me deja la solucion lista para meterla en Dropi antes de que devuelvan el paquete.

Yo lo veo todo desde Telegram en China. Cada pedido tiene su propio tema con toda la conversación, y si yo escribo ahí el bot se calla y le llega a la clienta como si fuera yo. En la mañana (que en Ecuador es la noche anterior) me manda un resumen con las novedades, las clientas que no han contestado, lo que está en reparto y mi saldo. Tambien le avisa a Meta cada venta confirmada para que los anuncios aprendan con ventas reales.

## Como está hecho

Es un solo archivo, `worker.js`, que corre en Cloudflare Workers, y los pedidos y chats se guardan en una base D1. Se conecta a la API oficial de WhatsApp, a Telegram, a Dropi, a un modelo de IA que entiende lo que la gente responde cuando no es un simple "si", y a la API de conversiones de Meta. Un cron revisa los pedidos cada pocos minutos y manda lo pendiente.

Desde Telegram uso `/orden`, `/total`, `/listo`, `/bot`, `/pausa`, `/resumen`, `/dropi`, `/novedades` y `/cerrar`.

Para correrlo cambias en `wrangler.toml` el nombre, las rutas y el id de tu D1, cargas las claves con `wrangler secret put` (WA_TOKEN, WA_PHONE_ID, WA_VERIFY_TOKEN, WA_APP_SECRET, TG_TOKEN, TG_ADMIN_ID, TG_SECRET, LLM_KEY, DROPI_TOKEN, META_CAPI_TOKEN y los datos de tu cuenta para los abonos: BANCO, TIPO_CUENTA, CUENTA, TITULAR, CEDULA), haces `npm install` y `npx wrangler deploy`, y apuntas los webhooks de WhatsApp y Telegram al worker.

Lo uso todos los dias con mi tienda, okaa.

# WhatsApp real

Hay dos proveedores: **Twilio** (recomendado para arrancar: no necesita cuenta de desarrollador de Meta) y **Meta WhatsApp Cloud API** directo.

En el plan Premium, una reserva hecha con más de 3 horas de anticipación queda **pendiente** y se programa un pedido de confirmación para 3 horas antes del turno. Este documento explica cómo pasar ese pedido de simulado a WhatsApp real.

## Cómo funciona

1. Al reservar se crea una `Notification` en estado `PENDING` con `scheduledAt` = inicio del turno menos 3 horas.
2. Un cron llama cada 5 minutos a `POST /api/cron/notifications` (con `Authorization: Bearer $CRON_SECRET`). El despachador toma los avisos vencidos y:
   - los omite (`SKIPPED`) si la reserva ya está confirmada, cancelada o el turno ya empezó;
   - los marca `FAILED` si el teléfono no se puede pasar a formato WhatsApp;
   - con `WHATSAPP_PROVIDER=meta` o `twilio` envía el pedido y queda `SENT` con el id del mensaje del proveedor;
   - con `WHATSAPP_PROVIDER=simulated` (o sin credenciales) no envía nada y queda `SIMULATED`, como antes.
   - Si Meta responde 429 o 5xx, reintenta hasta 3 veces con 5 y 10 minutos de espera.
3. El cliente toca **Confirmar** o **Cancelar** (o escribe "sí" / "no"). El proveedor llama al webhook (`POST /api/whatsapp/webhook` para Meta, `POST /api/whatsapp/twilio` para Twilio), que verifica la firma, confirma o cancela la reserva pendiente y le responde al cliente con un texto.
4. Si Meta informa que un mensaje no se entregó, el aviso pasa a `FAILED` con el motivo. El estado de cada aviso se ve en el panel Premium, pestaña Estadísticas, bloque "Mensajes de confirmación".

Si el cliente no responde, la reserva queda pendiente y el complejo la ve en la Agenda. No se cancela sola.

Los teléfonos se normalizan para Argentina: `11 15 2345-6789`, `011 15 2345 6789` y `+54 9 11 2345 6789` se envían a `5491123456789`.

## Variables de entorno

| Variable | Uso |
| --- | --- |
| `WHATSAPP_PROVIDER` | `simulated` (por defecto), `twilio` o `meta`. |
| `TWILIO_ACCOUNT_SID` | Account SID de Twilio (empieza con `AC`). |
| `TWILIO_AUTH_TOKEN` | Auth Token de Twilio. Firma los webhooks. Secreto. |
| `TWILIO_WHATSAPP_FROM` | Remitente: `whatsapp:+14155238886` en el sandbox, o tu número aprobado. |
| `TWILIO_CONTENT_SID` | Opcional: plantilla de Twilio Content (`HX...`) con botones. Sin ella se manda texto pidiendo SI o NO. |
| `TWILIO_CONTENT_SID_OWNER_NEW_BOOKING` | Opcional: plantilla del aviso al dueño "reserva nueva" (`HX...`). |
| `TWILIO_CONTENT_SID_OWNER_CONFIRMED` | Opcional: plantilla del aviso al dueño "turno confirmado" (`HX...`). |
| `TWILIO_CONTENT_SID_OWNER_CANCELLED` | Opcional: plantilla del aviso al dueño "turno cancelado" (`HX...`). |
| `WHATSAPP_ACCESS_TOKEN` | Token permanente de un usuario del sistema de Meta. Secreto. |
| `WHATSAPP_PHONE_NUMBER_ID` | Id del número en WhatsApp Manager (no es el número de teléfono). |
| `WHATSAPP_APP_SECRET` | App Secret de la app de Meta, para verificar los webhooks. Secreto. |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | Texto libre que se repite al configurar el webhook en Meta. |
| `WHATSAPP_TEMPLATE_NAME` | Nombre de la plantilla. Por defecto `confirmacion_turno`. |
| `WHATSAPP_TEMPLATE_LANGUAGE` | Idioma de la plantilla. Por defecto `es_AR`. |
| `WHATSAPP_TEMPLATE_OWNER_NEW_BOOKING`, `..._CONFIRMED`, `..._CANCELLED` | Solo Meta directo: nombre de las plantillas de avisos al dueño. Por defecto `aviso_reserva_nueva`, `aviso_turno_confirmado` y `aviso_turno_cancelado`. |
| `WHATSAPP_API_VERSION` | Versión de la Graph API. Por defecto `v25.0`. |
| `CRON_SECRET` | Secreto compartido entre el cron y la app. |

Todas se cargan en el panel del hosting. Ninguna va al repo.

## Twilio paso a paso

1. Crear cuenta en [twilio.com](https://www.twilio.com/try-twilio) con tu email. Te pide verificar email y celular (si el SMS no llega, elegí recibir el código por llamada).
2. **Sandbox (gratis, para probar).** Console > Messaging > Try it out > **Send a WhatsApp message**. Muestra el número del sandbox (+1 415 523 8886) y un código: mandá `join <código>` desde tu WhatsApp a ese número. Cada persona que pruebe tiene que hacer lo mismo; la unión dura 3 días.
3. En **Sandbox settings**, en "When a message comes in", poné `https://TU-APP/api/whatsapp/twilio` con método **POST** y guardá.
4. En la portada de la Console están el **Account SID** y el **Auth Token**. Cargalos directo en Render (servicio web > Environment): `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM` = `whatsapp:+14155238886` y `WHATSAPP_PROVIDER` = `twilio`. Guardar y redeployar. `NEXT_PUBLIC_APP_URL` tiene que ser la URL exacta de la app, porque con ella se verifica la firma de Twilio.
5. Probar (ver "Probar" más abajo). En el sandbox, Twilio solo deja escribir texto libre dentro de las 24 h después del último mensaje del cliente, así que probá con turnos cercanos o adelantando el aviso.

**Número real (para clientes).** Messaging > Senders > WhatsApp senders > crear sender: se conecta con "Continuar con Facebook" usando tu Facebook común (no hace falta registrarse como desarrollador). Necesita un número que no esté usado en la app de WhatsApp (Twilio vende números o podés usar uno propio). Después crear en Messaging > Content Template Builder una plantilla **Quick reply** de categoría Utilidad con el mismo texto y variables `{{1}}`…`{{5}}` que la de Meta (abajo) y los botones Confirmar y Cancelar, mandarla a aprobar y poner su SID (`HX...`) en `TWILIO_CONTENT_SID`. Costo: US$0,005 por mensaje más la tarifa de Meta.

## Plantilla a crear en Meta

En WhatsApp Manager > Plantillas de mensajes > Crear plantilla:

- **Categoría:** Utilidad.
- **Nombre:** `confirmacion_turno`.
- **Idioma:** Español (ARG), código `es_AR`.
- **Tipo de variables:** número (`{{1}}`, `{{2}}`...).
- **Cuerpo** (respetar el orden de las variables):

  ```
  Hola {{1}}, tenés un turno en {{2}} el {{3}} a las {{4}} hs ({{5}}). ¿Lo confirmás?
  ```

  Ejemplos para la revisión: `Ana`, `2 de Abril`, `viernes 11 de diciembre`, `20:00`, `Cancha 1`.
- **Botones:** dos de respuesta rápida, en este orden: `Confirmar` y `Cancelar`.

Con Meta directo la app manda en cada botón un código propio de la reserva, así que no importa el texto exacto del botón, pero sí el orden (primero Confirmar).

Con Twilio los botones tienen un id fijo: la app reconoce el texto del botón ("Confirmar" o "Cancelar", también "sí" / "no" escritos) y busca la reserva por el mensaje al que respondió el cliente (`OriginalRepliedMessageSid`). Si se cambia el texto de los botones, tiene que seguir empezando con una de esas palabras.

## Avisos al dueño (Premium)

Además del pedido de confirmación al cliente, el dueño recibe un WhatsApp cuando:

- entra una reserva nueva desde la página pública;
- un cliente confirma su turno por WhatsApp;
- un cliente cancela su turno por WhatsApp.

Los cambios que hace el propio admin desde la Agenda no generan aviso.

El número se carga en el panel Premium, pestaña Estadísticas, tarjeta **Avisos al dueño** (`Business.ownerAlertPhone`). Vacío = sin avisos. Cada aviso queda en la tabla `Notification` con su `kind` (`OWNER_NEW_BOOKING`, `OWNER_CONFIRMED`, `OWNER_CANCELLED`) y se ve en "Últimos mensajes". Se manda en el momento; si Twilio da un error transitorio, lo reintenta el cron. Un aviso que no pudo salir en 12 h se omite. Si el dueño responde a un aviso, no se toca ninguna reserva.

Son mensajes que inicia el negocio, así que necesitan una plantilla aprobada por Meta, una por aviso. Sin la plantilla cargada se manda el mismo texto como mensaje libre, que WhatsApp solo entrega si el dueño le escribió al número del negocio en las últimas 24 h (si no, queda "Falló" con code 63016).

### Plantillas (Twilio > Messaging > Content Template Builder)

Las tres: tipo **Text** (sin botones), categoría **Utility**, el mismo idioma que `confirmacion_turno`. Variables, iguales en las tres: `{{1}}` negocio, `{{2}}` cliente, `{{3}}` fecha, `{{4}}` hora, `{{5}}` cancha, `{{6}}` teléfono del cliente. Ejemplos para la revisión: `2 de Abril`, `Ana`, `sábado 12 de diciembre`, `20:00`, `Cancha 1`, `+5491122334455`.

| Nombre | Cuerpo | Variable de entorno |
| --- | --- | --- |
| `aviso_reserva_nueva` | `Nueva reserva en {{1}}: {{2}} reservó el {{3}} a las {{4}} hs ({{5}}). Teléfono del cliente: {{6}}. La podés ver en la Agenda del panel.` | `TWILIO_CONTENT_SID_OWNER_NEW_BOOKING` |
| `aviso_turno_confirmado` | `Turno confirmado en {{1}}: {{2}} confirmó por WhatsApp su turno del {{3}} a las {{4}} hs ({{5}}). Teléfono del cliente: {{6}}. Ya figura como confirmado en la Agenda.` | `TWILIO_CONTENT_SID_OWNER_CONFIRMED` |
| `aviso_turno_cancelado` | `Turno cancelado en {{1}}: {{2}} canceló por WhatsApp su turno del {{3}} a las {{4}} hs ({{5}}). Teléfono del cliente: {{6}}. El horario quedó libre en la Agenda.` | `TWILIO_CONTENT_SID_OWNER_CANCELLED` |

El texto tiene que coincidir con `src/lib/whatsapp/owner-alerts.ts`. Cuando Meta aprueba cada una, su SID (`HX...`) va en el servicio web `reservation-saas` (no en el cron) y se redeploya.

## Meta directo: pasos (los hace el dueño de la cuenta)

1. **Portfolio comercial.** Entrar a [business.facebook.com](https://business.facebook.com) con tu Facebook y crear el portfolio del negocio (o usar uno existente).
2. **App de desarrollador.** En [developers.facebook.com](https://developers.facebook.com) > Mis apps > Crear app > tipo **Empresa**, asociada al portfolio. Agregar el producto **WhatsApp**.
3. **Probar con el número de prueba (gratis).** WhatsApp > Configuración de la API muestra un número de prueba y su *Phone number ID*. Agregá tu celular como destinatario verificado (hasta 5). Con esto ya se puede probar todo el circuito sin comprar nada.
4. **Webhook.** En WhatsApp > Configuración > Webhook:
   - URL de devolución de llamada: `https://TU-APP/api/whatsapp/webhook`.
   - Token de verificación: el mismo valor que `WHATSAPP_WEBHOOK_VERIFY_TOKEN`.
   - Suscribirse al campo **messages**.
5. **App Secret.** Configuración de la app > Básica > Clave secreta de la app. Copiarla directo al panel del hosting como `WHATSAPP_APP_SECRET`.
6. **Token permanente.** En el portfolio: Configuración > Usuarios del sistema > crear uno (Administrador), asignarle la app y la cuenta de WhatsApp, y generar un token con los permisos `whatsapp_business_messaging` y `whatsapp_business_management`. Pegarlo directo en el hosting como `WHATSAPP_ACCESS_TOKEN`. El token temporal de la pantalla de prueba vence en 24 h: sirve solo para un primer intento.
7. **Plantilla.** Crear `confirmacion_turno` como se describe arriba y esperar la aprobación (suele tardar minutos u horas).
8. **Activar.** En el hosting: `WHATSAPP_PROVIDER=meta`, `WHATSAPP_PHONE_NUMBER_ID` con el id del número. Redeploy.
9. **Número real (cuando se pase a clientes).** Agregar un número propio que no esté usado en la app de WhatsApp (o darlo de baja ahí), verificarlo por SMS o llamada y esperar la aprobación del nombre visible. Cargar un medio de pago en WhatsApp Manager: los mensajes de utilidad se cobran por mensaje entregado. Cambiar `WHATSAPP_PHONE_NUMBER_ID` al del número nuevo.

Sin verificar el negocio, Meta permite hasta 250 conversaciones iniciadas por el negocio por día, más que suficiente para el piloto.

## Probar

1. Reservar en `/business/2-de-abril` con tu celular, para un turno de más de 3 horas después.
2. Para no esperar, se puede adelantar el aviso desde la base: `UPDATE "Notification" SET "scheduledAt" = now() WHERE status = 'PENDING';` y después correr el cron (o esperar 5 minutos).
3. Tocar **Confirmar** en WhatsApp. La reserva tiene que pasar a confirmada en la Agenda y tenés que recibir "¡Listo! ...".

Llamada manual al cron, sin pegar el secreto en el chat ni en el historial:

```bash
read -s CRON_SECRET && curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://TU-APP/api/cron/notifications
```

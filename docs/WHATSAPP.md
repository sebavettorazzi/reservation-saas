# WhatsApp real (Meta WhatsApp Cloud API)

En el plan Premium, una reserva hecha con más de 3 horas de anticipación queda **pendiente** y se programa un pedido de confirmación para 3 horas antes del turno. Este documento explica cómo pasar ese pedido de simulado a WhatsApp real.

## Cómo funciona

1. Al reservar se crea una `Notification` en estado `PENDING` con `scheduledAt` = inicio del turno menos 3 horas.
2. Un cron llama cada 5 minutos a `POST /api/cron/notifications` (con `Authorization: Bearer $CRON_SECRET`). El despachador toma los avisos vencidos y:
   - los omite (`SKIPPED`) si la reserva ya está confirmada, cancelada o el turno ya empezó;
   - los marca `FAILED` si el teléfono no se puede pasar a formato WhatsApp;
   - con `WHATSAPP_PROVIDER=meta` envía la plantilla y queda `SENT` con el id del mensaje de Meta;
   - con `WHATSAPP_PROVIDER=simulated` (o sin credenciales) no envía nada y queda `SIMULATED`, como antes.
   - Si Meta responde 429 o 5xx, reintenta hasta 3 veces con 5 y 10 minutos de espera.
3. El cliente toca **Confirmar** o **Cancelar** (o escribe "sí" / "no"). Meta llama a `POST /api/whatsapp/webhook`, que verifica la firma con el App Secret, confirma o cancela la reserva pendiente y le responde al cliente con un texto.
4. Si Meta informa que un mensaje no se entregó, el aviso pasa a `FAILED` con el motivo. El estado de cada aviso se ve en el panel Premium, pestaña Estadísticas, bloque "Mensajes de confirmación".

Si el cliente no responde, la reserva queda pendiente y el complejo la ve en la Agenda. No se cancela sola.

Los teléfonos se normalizan para Argentina: `11 15 2345-6789`, `011 15 2345 6789` y `+54 9 11 2345 6789` se envían a `5491123456789`.

## Variables de entorno

| Variable | Uso |
| --- | --- |
| `WHATSAPP_PROVIDER` | `simulated` (por defecto) o `meta`. |
| `WHATSAPP_ACCESS_TOKEN` | Token permanente de un usuario del sistema de Meta. Secreto. |
| `WHATSAPP_PHONE_NUMBER_ID` | Id del número en WhatsApp Manager (no es el número de teléfono). |
| `WHATSAPP_APP_SECRET` | App Secret de la app de Meta, para verificar los webhooks. Secreto. |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | Texto libre que se repite al configurar el webhook en Meta. |
| `WHATSAPP_TEMPLATE_NAME` | Nombre de la plantilla. Por defecto `confirmacion_turno`. |
| `WHATSAPP_TEMPLATE_LANGUAGE` | Idioma de la plantilla. Por defecto `es_AR`. |
| `WHATSAPP_API_VERSION` | Versión de la Graph API. Por defecto `v25.0`. |
| `CRON_SECRET` | Secreto compartido entre el cron y la app. |

Todas se cargan en el panel del hosting. Ninguna va al repo.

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

  Ejemplos para la revisión: `Ana`, `2 de Abril`, `viernes, 11 de diciembre`, `20:00`, `Cancha 1`.
- **Botones:** dos de respuesta rápida, en este orden: `Confirmar` y `Cancelar`.

La app manda en cada botón un código propio de la reserva, así que no importa el texto exacto del botón, pero sí el orden (primero Confirmar).

## Pasos en Meta (los hace el dueño de la cuenta)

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

# Planes Base y Premium

El plan se guarda **por negocio** en la base (`Business.plan`). Todos los usuarios de ese negocio ven lo que incluye. El panel, las APIs y el cron de WhatsApp leen el plan en cada pedido, así que cambiarlo vale al instante: no hace falta tocar código ni redeployar.

## Qué incluye cada plan

La lista vive en un solo lugar: [`src/lib/plans.ts`](../src/lib/plans.ts).

| Función | Base | Premium |
| --- | :---: | :---: |
| Reserva pública con link propio | ✓ | ✓ |
| Agenda con turnos libres y ocupados | ✓ | ✓ |
| Canchas, precios, horarios y días especiales | ✓ | ✓ |
| Cargar, confirmar y cancelar turnos a mano | ✓ | ✓ |
| Confirmación por WhatsApp 3 h antes (`whatsappConfirmation`) | | ✓ |
| Avisos al dueño por WhatsApp: reserva nueva, confirmado, cancelado (`whatsappOwnerAlerts`) | | ✓ |
| Estadísticas (`analytics`) | | ✓ |
| Finanzas (`finances`) | | ✓ |
| Torneos: inscripción online, pagos, fixture y canchas bloqueadas (`tournaments`, ver docs/TOURNAMENTS.md) | | ✓ |

En Base, Estadísticas, Finanzas y Torneos se ven en el panel con un candado y una invitación a pasarse a Premium. El servidor tampoco devuelve esos datos: la API de estadísticas responde sin métricas, la de gastos responde 403 y el cron no manda WhatsApp de negocios Base. En Base las reservas quedan confirmadas al reservar.

Para que el botón **Pasate a Premium** lleve a algún lado (un WhatsApp, un formulario o, más adelante, el checkout), cargar `PREMIUM_UPGRADE_URL`, por ejemplo `https://wa.me/549XXXXXXXXXX?text=Quiero%20pasarme%20a%20Premium`. Sin esa variable se muestra un texto que dice que lo pida a quien le dio acceso.

## Cambiar el plan de un negocio

Lo más simple es el panel de super admin: `/superadmin` → botones **Base / Premium** del negocio → **Confirmar**. Ver [SUPERADMIN.md](SUPERADMIN.md). También se puede por consola:

```bash
npm run plan:set -- 2-de-abril            # muestra el plan actual
npm run plan:set -- 2-de-abril base       # pasa a Base
npm run plan:set -- 2-de-abril premium    # pasa a Premium
```

Usa el `DATABASE_URL` del entorno. Al pasar de Premium a Base, los turnos que estaban esperando la confirmación por WhatsApp quedan confirmados (como en Base) y los avisos pendientes se dan de baja, para que nada quede colgado en "pendiente".

### En producción (Render)

- **Con Shell en Render** (instancias pagas): abrir el servicio `reservation-saas` → **Shell** y correr `npm run plan:set -- <slug> <plan>`.
- **Desde la compu**: copiar la **External Database URL** de la base en Render y correr, en la carpeta del proyecto:

  ```bash
  DATABASE_URL="<External Database URL>" npm run plan:set -- 2-de-abril premium
  ```

  No guardar esa URL en `.env` ni commitearla.

La migración `20261214130000_two_de_abril_premium` deja a 2 de Abril en Premium al deployar.

## Pendiente

- Cobro de la suscripción y cambio de plan automático al pagar (Mercado Pago).
- Varios usuarios por negocio (dueño y empleados) como función de Premium.

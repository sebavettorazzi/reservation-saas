# Super admin

Panel en **`/superadmin`** para manejar todos los negocios sin consola:

- Ver todos los negocios con su plan, sus admins y cuántas canchas/recursos, servicios y turnos tienen.
- **Crear un negocio** (nombre, dirección opcional, rubro y plan) junto con su primer admin.
- **Cambiar el plan** Base / Premium de cualquier negocio. Pide confirmación y vale al instante (usa la misma lógica que `npm run plan:set`, ver [PLANS.md](PLANS.md)).
- **Agregar admins** a un negocio (además del dueño), **quitarles el acceso** y **ponerles una contraseña nueva** (cierra sus sesiones abiertas). Si el email ya tiene cuenta, se reutiliza esa cuenta.
- **Abrir el panel** de cualquier negocio para ver lo mismo que ve su admin.

## Quién entra

El acceso no depende de nada que esté en el repo (que es público). Lo define la variable de entorno:

| Variable | Valor |
| --- | --- |
| `SUPERADMIN_EMAILS` | Tu email (o varios separados por coma). Un usuario logueado con ese email es super admin. |
| `SUPERADMIN_INITIAL_PASSWORD` | Opcional, solo para el primer ingreso si **todavía no hay** una cuenta con ese email. Mínimo 8 caracteres. |

Cualquier otro usuario que entre a `/superadmin` ve "no encontrado", y las APIs `/api/superadmin/*` responden 404. Para sacarle el acceso a alguien, se borra su email de `SUPERADMIN_EMAILS`.

### Primer ingreso

1. Cargá `SUPERADMIN_EMAILS` con tu email y `SUPERADMIN_INITIAL_PASSWORD` con una contraseña larga.
2. Entrá a `/admin/login` con ese email y esa contraseña: se crea tu cuenta y te lleva a `/superadmin`.
3. Borrá `SUPERADMIN_INITIAL_PASSWORD` (ya no se usa: tu contraseña quedó guardada hasheada en la base).

Si ya tenías una cuenta con ese email, no hace falta `SUPERADMIN_INITIAL_PASSWORD`: entrás con tu contraseña de siempre. Conviene que la cuenta de super admin sea tuya y distinta de la que usa el dueño de cada negocio.

### En Render

En el servicio **reservation-saas** → **Environment** → agregar `SUPERADMIN_EMAILS` (y, para el primer ingreso, `SUPERADMIN_INITIAL_PASSWORD`) → **Save changes**. Render redeploya solo. El cron `whatsapp-dispatch` no las necesita.

## Cómo está armado

- `src/lib/superadmin.ts`: lectura de `SUPERADMIN_EMAILS` y alta del primer ingreso.
- `src/services/super-admin.ts`: reglas (listar, crear negocio, admins, contraseñas).
- `src/app/api/superadmin/*`: APIs, todas detrás de `requireSuperAdmin()`.
- `BusinessMember`: tabla de admins extra por negocio. El dueño sigue en `Business.ownerId`; `getOwnedBusiness` deja entrar al dueño, a sus admins y al super admin.

Un negocio nuevo arranca sin canchas ni servicios. Por ahora se cargan con datos semilla o directamente en la base; la carga desde el panel queda para cuando se sume un complejo con varias actividades (pádel, fútbol, salón, etc.).

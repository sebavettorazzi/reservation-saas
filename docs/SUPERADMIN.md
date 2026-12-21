# Super admin

Panel en **`/superadmin`** para manejar todos los negocios sin consola:

- Ver todos los negocios con su plan, sus admins y cuántas canchas/recursos, servicios y turnos tienen.
- **Crear un negocio** (nombre, dirección opcional, rubro y plan) junto con su primer admin.
- **Cambiar el plan** Base / Premium de cualquier negocio. Pide confirmación y vale al instante (usa la misma lógica que `npm run plan:set`, ver [PLANS.md](PLANS.md)).
- **Agregar admins** a un negocio (además del dueño), **quitarles el acceso** y **ponerles una contraseña nueva** (cierra sus sesiones abiertas). Si el email ya tiene cuenta, se reutiliza esa cuenta.
- **Abrir el panel** de cualquier negocio para ver lo mismo que ve su admin.
- **Cambiar la imagen** de cada negocio: logo y portada de su página pública (el logo también aparece en el login cuando se entra desde su panel o con `/admin/login?negocio=<slug>`).

## Logo y portada

Cada negocio tiene su propio logo y su portada (columnas `logoUrl` y `coverImageUrl`). Se cargan en la tarjeta del negocio → **Cambiar imagen**, con uno de estos valores:

- Una ruta de un archivo del repo, dentro de `public/brand/`: por ejemplo `/brand/tres-de-tres/logo.png`. Hay que subir el archivo con un PR (Render no guarda archivos subidos).
- Una URL que empiece con `https://`.

Vacío = sin logo (la página arranca sin el espacio de arriba) o portada genérica (degradé verde). 2 de Abril quedó con el logo de Malvinas y la foto de la cancha de siempre.

## Suspender un negocio

Para un cliente que deja el servicio: en la tarjeta del negocio, **Suspender negocio** y confirmar.

- Sus admins no pueden entrar (el login les dice que el servicio está suspendido) y las sesiones abiertas pierden acceso al panel.
- La página pública y los torneos muestran "Servicio no disponible"; no se puede reservar ni inscribirse, y los links de marcador dejan de andar.
- No sale ningún WhatsApp (confirmaciones, avisos al dueño ni respuestas).
- No se borra nada. **Reactivar negocio** deja todo como estaba. El super admin sigue viendo el panel y la página pública del negocio suspendido.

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

Un negocio nuevo arranca sin canchas ni servicios. Se cargan desde su panel, en **Configuración → Canchas**: la primera cancha de cada tipo se crea con "Otro tipo" (nombre, duración y precio, por ejemplo "Pádel", 90 min) y las siguientes eligen esa tarifa. Cada tarifa tiene su propia duración, así que un mismo complejo puede tener pádel de 90 min y fútbol de 60. En **Horarios** conviene poner el "cada" de cada cancha igual a la duración del turno (90 para pádel, 60 para fútbol) para que los turnos queden en bloques fijos.

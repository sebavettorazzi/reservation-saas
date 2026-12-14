# Deploy de Reservation SaaS

La opción recomendada es **Render** con el Blueprint `render.yaml` del repo: crea la app Next.js, un PostgreSQL 16 gestionado con backups y el cron de WhatsApp en un solo paso. Más abajo quedan las notas para Railway o un VPS.

## Render paso a paso

Costo estimado: web Starter US$7 + Postgres basic-256mb US$6 + 1 GB de disco US$0,30 + cron cada 5 minutos (menos de US$1) ≈ **US$14 por mes**. Postgres pago incluye recuperación a un punto en el tiempo de los últimos 3 días.

1. Crear cuenta en [render.com](https://render.com) con GitHub y cargar una tarjeta (plan Hobby del workspace, sin costo fijo).
2. Autorizar a Render a leer el repo `reservation-saas`.
3. New > **Blueprint** > elegir el repo. Render lee `render.yaml` y pide los valores marcados como `sync: false`:
   - `NEXT_PUBLIC_APP_URL` y `APP_URL` (cron): la URL que va a tener la app, por ejemplo `https://reservation-saas.onrender.com` (el nombre definitivo se ve en el panel; si cambia, actualizarlo y redeployar).
   - Las de WhatsApp se pueden dejar vacías al principio: la app arranca en modo simulado.
4. Aplicar. El primer deploy corre `npm ci`, `prisma generate`, `next build`, aplica migraciones (`npm run db:deploy`) y arranca. `/api/health` tiene que responder `{"status":"ok"}`.
5. **Cargar el complejo.** Para el piloto, desde la pestaña Shell del servicio web:
   1. En Environment, agregar `DEMO_ADMIN_EMAIL` (tu email de admin) y `DEMO_ADMIN_PASSWORD` (una contraseña larga y nueva). En un hosting el seed solo crea 2 de Abril; la barbería demo se crea únicamente con `SEED_INCLUDE_DEMO=true` (y entonces usa `DEMO_SALON_EMAIL` y `DEMO_SALON_PASSWORD`).
   2. En Shell: `SEED_CONFIRM_RESET=yes npm run db:seed`. Crea 2 de Abril (Premium) con canchas, horarios y algunos datos de ejemplo que se pueden cancelar desde la Agenda. **Correrlo una sola vez:** vuelve a borrar los turnos y clientes del complejo, por eso pide la confirmación.
   3. Revisar precios y horarios reales desde el panel.
6. Probar: `SMOKE_BASE_URL=https://TU-APP SMOKE_ADMIN_EMAIL=... SMOKE_ADMIN_PASSWORD=... npm run smoke` desde tu máquina (la contraseña se puede leer con `read -s` para que no quede en el historial).
7. WhatsApp real: seguir [WHATSAPP.md](WHATSAPP.md).

Dominio propio (opcional): Settings > Custom Domains en el servicio web, y un registro CNAME en el proveedor del dominio. Render emite el certificado HTTPS solo. Después actualizar `NEXT_PUBLIC_APP_URL`, `APP_URL` y la URL del webhook en Meta.

## Requisitos de produccion

- Node.js 22 o al menos Node 20.19.
- PostgreSQL administrado o instalado en el servidor.
- Variables de entorno cargadas desde `.env.production.example`.
- Migraciones Prisma aplicadas con `npm run db:deploy`.
- Build de Next.js creado con `npm run build`.

## Variables de entorno

Crear las variables en el panel del hosting. No subir secretos reales al repositorio.

| Variable | Uso |
| --- | --- |
| `DATABASE_URL` | Conexion PostgreSQL de produccion. |
| `NEXT_PUBLIC_APP_URL` | URL publica de la app. Obligatoria para los enlaces de recuperacion de contraseña. |
| `EMAIL_PROVIDER` | Envio de emails. `console` los imprime en el log (solo para desarrollo). Sin valor, en produccion no se envian emails. |
| `SIGNUP_ENABLED` | `true` abre `/admin/signup` en producción. Por defecto está cerrado. |
| `CRON_SECRET` | Secreto del cron que llama a `POST /api/cron/notifications`. |
| `SUPERADMIN_EMAILS` | Tu email: habilita el panel `/superadmin`. Ver [SUPERADMIN.md](SUPERADMIN.md). |
| `SUPERADMIN_INITIAL_PASSWORD` | Opcional, solo para crear tu cuenta en el primer ingreso. Borrarla después. |
| `PREMIUM_UPGRADE_URL` | Opcional. Destino del botón "Pasate a Premium" en el panel de negocios Base. Ver [PLANS.md](PLANS.md). |
| `WHATSAPP_*` | Envío real de WhatsApp. Ver [WHATSAPP.md](WHATSAPP.md). |
| `DEMO_SALON_EMAIL` | Email demo/admin inicial para barberia, si se usa seed. |
| `DEMO_SALON_PASSWORD` | Password demo/admin inicial para barberia. Cambiar siempre fuera del entorno local. |
| `DEMO_ADMIN_EMAIL` | Email demo/admin inicial, si se usa seed o reset demo. |
| `DEMO_ADMIN_PASSWORD` | Password demo/admin inicial. Cambiar siempre fuera del entorno local. |

Para proveedores externos de PostgreSQL suele hacer falta `sslmode=require` al final de `DATABASE_URL`.

## Comandos de deploy

Instalacion:

```bash
npm ci
```

Generar Prisma Client:

```bash
npm run db:generate
```

Aplicar migraciones en produccion:

```bash
npm run db:deploy
```

Compilar:

```bash
npm run build
```

Iniciar:

```bash
npm run start
```

## Railway u otro hosting

Configuracion recomendada:

- Build command: `npm ci && npm run db:generate && npm run build`
- Start command: `npm run start`
- Predeploy/Release command, si la plataforma lo permite: `npm run db:deploy`
- Node version: `22`
- Healthcheck: `/api/health`
- Un cron cada 5 minutos que haga `curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/cron/notifications"`.

Si la plataforma no tiene comando de release separado, ejecutar `npm run db:deploy` manualmente desde la consola del servicio antes del primer arranque o despues de cada cambio de schema.

## VPS

Flujo recomendado:

```bash
git pull
npm ci
npm run db:generate
npm run db:deploy
npm run build
npm run start
```

En VPS real conviene usar un process manager como PM2 o un servicio systemd para mantener la app encendida.

## Seed y datos demo

`npm run db:seed` carga datos demo. Usa `DEMO_ADMIN_EMAIL`, `DEMO_ADMIN_PASSWORD`, `DEMO_SALON_EMAIL` y `DEMO_SALON_PASSWORD` para las cuentas demo. Usarlo solo en entornos de prueba o demo controlada.

En produccion real:

1. Crear el negocio real.
2. Crear un admin real.
3. Cambiar cualquier password demo.
4. No usar `test1234`.

## Checklist antes de publicar

- [ ] `DATABASE_URL` apunta a una base PostgreSQL real.
- [ ] La base tiene backup o snapshots.
- [ ] `npm run db:deploy` corre sin errores.
- [ ] `npm run build` corre sin errores.
- [ ] El login admin usa credenciales reales.
- [ ] `.env` y secretos no estan versionados en Git.
- [ ] `npm run smoke` pasa contra la URL publicada.
- [ ] El dominio final usa HTTPS.
- [ ] `CRON_SECRET` cargado y el cron corriendo cada 5 minutos.
- [ ] `SIGNUP_ENABLED` sin valor o en `false` mientras no se abra el alta pública.

## Smoke test publicado

Con la app publicada:

```bash
SMOKE_BASE_URL=https://tu-dominio.com npm run smoke
```

El test crea una reserva demo, verifica que aparezca en admin y luego la cancela.

# Dominio propio (femori.ar)

Cómo queda:

| URL | Qué abre |
| --- | --- |
| `https://app.femori.ar` | La app (login, panel, super admin). Es la `NEXT_PUBLIC_APP_URL`. La raíz manda al login. |
| `https://<negocio>.femori.ar` | La página pública de reservas de ese negocio, por ejemplo `tresdetres.femori.ar`. |
| `https://<negocio>.femori.ar/admin` | El panel de ese negocio, por ejemplo `2deabril.femori.ar/admin`. Si no hay sesión pide login (con el logo del negocio) y vuelve a `/admin`. |
| `https://femori.ar` y `www` | La web de ventas de Femori Studio (`src/app/page.tsx`, imágenes en `public/studio/`). |
| `https://reservation-saas-3jwn.onrender.com` | Sigue andando igual. |

El ruteo por subdominio está en `src/proxy.ts` y `src/lib/tenant-host.ts`. En un
subdominio de negocio, `/` y las páginas públicas (`/torneos/...`) se reescriben a
`/business/<slug>/...`, y `/admin` se reescribe a `/business/<slug>/dashboard`; el resto del panel, la API y los archivos se sirven igual que siempre.

## Variables (servicio web en Render)

| Variable | Valor |
| --- | --- |
| `ROOT_DOMAIN` | `femori.ar` |
| `SUBDOMAIN_ALIASES` | `2deabril:2-de-abril,tresdetres:tres-de-tres` |
| `NEXT_PUBLIC_APP_URL` | `https://app.femori.ar` (recién cuando el dominio ya abra con candado) |

- Sin `ROOT_DOMAIN` no se reescribe nada.
- Un subdominio sin alias se toma como slug tal cual (`2-de-abril.femori.ar` anda sin alias).
- Subdominios reservados, nunca de un negocio: `www`, `app`, `admin`, `api`, `mail`.
- `APP_URL` del cron puede quedar en la URL de onrender.

## DNS (Cloudflare, plan gratis)

NIC.ar no tiene editor de registros: el dominio se delega a los nameservers de
Cloudflare (NIC.ar > Mis dominios > femori.ar > Delegar > Añadir una nueva
delegación > Ejecutar cambios).

Registros en Cloudflare > DNS > Records, todos **DNS only (nube gris)**:

| Tipo | Nombre | Destino |
| --- | --- | --- |
| CNAME | `@` | `reservation-saas-3jwn.onrender.com` |
| CNAME | `www` | `reservation-saas-3jwn.onrender.com` |
| CNAME | `*` | `reservation-saas-3jwn.onrender.com` |
| CNAME | `_acme-challenge` | `reservation-saas-3jwn.verify.renderdns.com` |
| CNAME | `_cf-custom-hostname` | `reservation-saas-3jwn.hostname.renderdns.com` |

Cloudflare > SSL/TLS > Overview: modo **Full**. Sin registros AAAA.

En Render > reservation-saas > Settings > Custom Domains: agregar `femori.ar`
(Render suma `www.femori.ar` solo) y `*.femori.ar`. Esperar a que figuren
"Verified" con certificado emitido.

## WhatsApp (Twilio)

El webhook acepta la firma tanto con `NEXT_PUBLIC_APP_URL` como con la URL de
onrender (`RENDER_EXTERNAL_URL`, la pone Render), así que el cambio de dominio no
corta WhatsApp. Después de cambiar `NEXT_PUBLIC_APP_URL`, conviene apuntar el
webhook del sender ("When a message comes in") a
`https://app.femori.ar/api/whatsapp/twilio`.

## Sesión por subdominio

La cookie de sesión es del host donde se ingresó: entrar en `2deabril.femori.ar/admin`
no deja logueado en `app.femori.ar` ni en otro complejo, y cerrar sesión en uno no
cierra los demás. Así cada complejo tiene su panel separado.

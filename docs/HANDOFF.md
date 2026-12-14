# Reservation SaaS | Traspaso del proyecto

Estado revisado el 4 de diciembre de 2026. Proyecto personal pensado para convertirse en un SaaS de reservas por suscripción y, mientras tanto, funcionar como proyecto de portfolio. El primer caso de uso es el complejo de fútbol 2 de Abril, con horarios y moneda de Argentina. El repositorio de GitHub se configuró como público para compartirlo en postulaciones.

- [Repositorio](https://github.com/sebavettorazzi/reservation-saas)
- [README](../README.md)
- [Guía de deploy](DEPLOY.md)

> **Actualización (4 de diciembre de 2026).** Después de escribir este traspaso se mergearon en `main` tres pull requests que avanzan parte del paso 4 de [Orden para retomar](#orden-para-retomar) y la calidad del repo:
>
> - [PR 1: Fix lint errors and add CI workflow](https://github.com/sebavettorazzi/reservation-saas/pull/1). Corrige errores de lint y agrega un workflow de CI (`.github/workflows/ci.yml`) con lint, chequeo de tipos y build.
> - [PR 2: Add business signup flow](https://github.com/sebavettorazzi/reservation-saas/pull/2). Alta de negocios y administradores sin depender de datos semilla (`/admin/signup`).
> - [PR 3: Add admin password recovery](https://github.com/sebavettorazzi/reservation-saas/pull/3). Recuperación de contraseña del administrador por enlace de correo (`/admin/forgot-password` y `/admin/reset-password`). En producción el envío de correos todavía no tiene proveedor real.
>
> Del paso 4 siguen pendientes el cambio de contraseña desde el panel, los roles, las suscripciones y pagos y WhatsApp real. El PR 3 agrega una migración (`password_reset_tokens`): correr `npm run db:migrate` en local al retomar.

> **Horarios flexibles (9 de diciembre de 2026).** El panel tiene una pestaña **Horarios** separada de Configuración, con el horario semanal (para todas las canchas o una sola, con intervalo de turnos) y **días especiales** por fecha: cerrar un día o cambiar la apertura y el cierre, para todas las canchas o una. Se guardan en `CourtScheduleException` y los respetan la reserva pública, la validación al reservar y los turnos libres de la Agenda, que además avisa si la cancha está cerrada o con horario especial. Las reservas ya tomadas no se cancelan solas: al guardar un día especial se avisa cuántas quedan fuera de horario. El cierre se carga como hora de cierre (24:00 = medianoche) y el panel muestra el último turno resultante. Horario base de 2 de Abril: lunes a viernes 18 a 24 (último turno 23:00), sábado 15 a 24 (último turno 23:00), domingo cerrado, turnos de 1 hora. La migración `court_schedule_exceptions` lo aplica a la base existente.

> **Producción y WhatsApp real (9 de diciembre de 2026).** Se agregó el envío real de la confirmación Premium por WhatsApp Cloud API detrás de `WHATSAPP_PROVIDER=meta` (el modo simulado sigue siendo el de por defecto), el webhook `/api/whatsapp/webhook` que confirma o cancela con los botones o con "sí"/"no", el endpoint de cron `/api/cron/notifications`, `/api/health`, límites de intentos en login, recuperación, alta y reservas, alta pública cerrada en producción salvo `SIGNUP_ENABLED=true`, headers de seguridad y Next 16.5.1 (parche de seguridad). El hosting recomendado es Render con `render.yaml`. Guías: [DEPLOY.md](DEPLOY.md) y [WHATSAPP.md](WHATSAPP.md). Si el cliente no responde, la reserva queda pendiente.

## Producto y decisiones acordadas

- **Plan Base.** Reservas públicas y panel para administrar turnos, cambiar precios y configurar horarios por cancha. Ver turnos libres desde el panel también forma parte del alcance acordado. La disponibilidad ya se calcula en el flujo público. Queda por verificar y completar su consulta desde el panel interno.
- **Plan Premium.** Reutiliza el panel Base y suma Estadísticas, Finanzas y confirmaciones por WhatsApp. Después del login se entra al mismo dashboard y el servidor muestra la variante correspondiente al plan guardado del negocio. Queda pendiente la gestión comercial de la suscripción y del estado de pago.
- **Reserva pública.** Para 2 de Abril, la portada muestra el nombre del complejo y el botón Reservar turno. El recorrido es fecha → cancha → horario → nombre y teléfono → confirmación. Se pidió quitar el correo del flujo del complejo y la sección independiente «Disponibilidad del complejo». Existe un flujo genérico en `/booking` con su propio formulario, que conviene revisar si se va a ofrecer a clientes.
- **Identidad y UX.** Fondo negro, silueta de las Malvinas en celeste y blanco como logo encima del card, y foto aérea horizontal de una cancha en el card. Los recursos en uso están en `public/brand/`. Para admin se pidió una navegación minimalista y secciones separadas. Finanzas tiene pestaña propia porque el registro de gastos quedaba enterrado en Estadísticas.
- **Filtro definitivo.** Tanto en Estadísticas como en Finanzas deben quedar únicamente Fecha desde y Fecha hasta. Los modos «Rápido / Personalizado» y los presets se retiraron de la interfaz. El rango incluye ambos días en horario argentino y permite períodos arbitrarios. La API conserva el formato anterior de mes como compatibilidad.

## Implementación que ya existe

- **Stack.** Next.js 16.1.6 con App Router, React 19, TypeScript, Prisma 7.6, PostgreSQL 16 en Docker Compose, Zod y CSS Modules. La arquitectura separa pantallas y API en `src/app`, reglas en `src/services`, validaciones en `src/contracts` y esquema, migraciones y datos iniciales en `prisma/`.
- **Reservas.** Catálogo por negocio, servicios vinculados a canchas, motor de disponibilidad, asignación de cancha, estados pendiente/confirmado/cancelado y precio histórico por reserva (`priceSnapshot`). Una migración agrega un índice parcial para impedir duplicados activos de cancha y hora de inicio. El motor comprueba disponibilidad antes de guardar.
- **Administración.** Login y logout, sesión en PostgreSQL con cookie `HttpOnly`, control de acceso por negocio, agenda diaria con filtros, confirmación y cancelación manual, edición de precios y horarios semanales por cancha. La fecha de la agenda se interpreta en horario argentino para corregir el problema que mostraba turnos del día anterior.
- **Alta y baja de canchas (14 de diciembre de 2026).** En Configuración > Canchas el dueño agrega una cancha con nombre y tipo y precio: elige una tarifa existente (la comparte con otras canchas, como «Cancha césped natural - 60 min») u «Otro tipo», que crea una tarifa nueva con duración y precio (por ejemplo «Pádel - 90 min»). La cancha nueva copia el horario semanal de otra cancha activa con la misma tarifa, o de cualquiera, y se ajusta en Horarios. Las canchas no se borran: se desactivan (`Staff.active`). Una cancha desactivada sale de la reserva pública, de Horarios y de los turnos libres, pero sus turnos pasados siguen en Estadísticas y Finanzas, y se puede reactivar. No se puede desactivar si tiene reservas pendientes o confirmadas por delante: el panel dice cuántas y cuál es la próxima, para cancelarlas desde la Agenda. Una tarifa sin canchas activas no se ofrece en la reserva pública. Disponible en Base y Premium.
- **Estadísticas y Finanzas.** Ingresos de turnos confirmados, ticket promedio, actividad por servicio y cancha, registro de gastos en ARS, distribución por categoría y neto. El total usa todos los gastos del período y la lista de movimientos muestra hasta 12. Los ingresos del reporte provienen de reservas confirmadas. El proyecto todavía no registra cobros efectivos.
- **Confirmación Premium.** El código usa una ventana fija de 3 horas. Si se reserva con más antelación, el turno queda pendiente y se programa el recordatorio para tres horas antes. Dentro de la ventana, inclusive en el límite, queda confirmado directamente. Base confirma al reservar. El despachador solo marca notificaciones como simuladas. Faltan el envío real, la recepción de la respuesta «SÍ» y una decisión sobre qué hacer si el cliente no responde.

## Datos de prueba y verificaciones anteriores

- `npm run db:simulate-year` carga 365 días de historial para `2-de-abril` por defecto. Simula lunes a viernes con turnos de una hora entre las 18 y las 23, algunos sábados, menor ocupación por feriados, invierno y vacaciones, cancelaciones y gastos de operación. Identifica sus clientes por prefijo de teléfono y sus gastos con `[Sim]`. Al repetirlo reemplaza esos datos en el negocio elegido. Usarlo en una base local o demo.
- En la corrida histórica del 30/09/2025 al 29/09/2026 quedaron 280 clientes, 2.209 turnos, 2.100 confirmados, 109 cancelados y 57 gastos. Resultado de esa corrida en ARS:

  | Concepto | Importe |
  | --- | ---: |
  | Ingresos | $57.389.262 |
  | Gastos | $3.640.332 |
  | Neto | $53.748.930 |

  El simulador multiplicó por 1.000 los importes históricos para compensar precios demo de 28 y 35. Los precios vigentes quedaron intactos y hay que revisarlos antes de un piloto.
- En sesiones anteriores pasaron TypeScript y la prueba automática que crea una reserva, verifica que aparece en admin y la cancela. También se probó la API de estadísticas con un rango de tres meses, un rango exacto y fechas invertidas. Una corrida de lint se interrumpió por demora. Esas pruebas corresponden a sesiones anteriores.

## Estado actual y arranque local

- **Git.** `main` está en `fe86329` y coincide con la referencia local `origin/main`. El estado remoto en vivo no se consultó. Hay cuatro archivos modificados sin commit en `dashboard/` y `premium/` y una carpeta `generated_images/` sin seguimiento. Los cambios visibles renombran Turnos a Agenda, priorizan reservas activas, ordenan por horario y simplifican encabezados y tarjetas. Revisar el diff y conservar esos cambios al retomar.
- **Entorno.** Se migró de Windows a macOS usando Docker Desktop para el mismo PostgreSQL. En la última inspección, Node por defecto era 20.15.1, por debajo del mínimo declarado (20.19.0). El proyecto recomienda Node 22. Docker no tenía su socket disponible y no había servidor escuchando en 3000 ni 3001. Quedó pendiente levantar y verificar la versión local actual.
- **Arranque.** Abrir Docker Desktop, activar Node 22 y ejecutar `npm ci` si faltan dependencias o cambió el lockfile. Crear `.env` desde `.env.example` si falta. Ejecutar `npm run db:up`, `npm run db:generate` y `npm run db:migrate` según corresponda. Usar `npm run db:seed` para poblar una base demo que lo necesite. Luego correr `npm run doctor` y `npm run dev`. Todo se puede hacer desde la terminal integrada de VS Code. Detalle en el [README](../README.md).
- **Rutas.**

  | Ruta | Uso |
  | --- | --- |
  | `/` | Inicio |
  | `/booking` | Reserva genérica |
  | `/business/2-de-abril` | Reserva pública del complejo |
  | `/admin/login` | Login |
  | `/business/2-de-abril/dashboard` | Panel |
  | `/business/2-de-abril/premium` | Redirige al dashboard |

  El puerto por defecto es `3000`. En sesiones previas se usó `3001`, que es también el valor predeterminado del smoke test.
- **Problemas conocidos de entorno.**
  - Si aparece `prisma.session.findUnique()`, comprobar primero Docker, `DATABASE_URL`, migraciones y generación de Prisma.
  - Si aparece `ENOENT` dentro de `.next/dev`, detener el servidor antes de correr `npm run clean` y reiniciar.
  - El reseteo de admin demo pasó a `npm run admin:reset-demo` con un script `.cjs` tras fallar el script TypeScript con `Cannot use import statement outside a module`.
- **Repo público.** `.env` real, `.next`, `node_modules`, `.npm-cache` y `next-env.d.ts` están ignorados. Los archivos de ejemplo sí se versionan. Mantener fuera de Git credenciales reales, tokens y datos de clientes. Hubo un fallo de autenticación HTTPS al hacer `git push` con contraseña. El usuario informó que pudo sincronizar después.

## Orden para retomar

1. **Recuperar el entorno y probar la versión actual.** Levantar Postgres y Next con Node 22. Probar login y redirección, reserva pública en móvil, agenda, configuración y rangos de fechas desde el navegador. Ejecutar `npm run check`, `npm run build` y `npm run smoke` apuntando al puerto efectivo. Revisar el diff local y decidir el destino de las imágenes generadas.
2. **Cerrar el piloto.** Agregar o verificar la vista de horarios libres desde Agenda. Probar Base y Premium con cuentas separadas, con horarios y precios reales en pesos. Revisar el UX del rango al editar ambas fechas y al navegar entre pestañas. Verificar consistencia entre el precio histórico de Estadísticas y el importe estimado de Agenda, que actualmente toma el precio del servicio.
3. **Preparar una demo online.** La [guía de deploy](DEPLOY.md) ya cubre Railway, Render o VPS, PostgreSQL, secretos, migraciones con `npm run db:deploy` y pruebas después de publicar. El usuario prefirió esperar para pagar infraestructura hasta poder aprovecharla. No hay confirmación de un despliegue público funcionando.
4. **Completar el SaaS comercial.** Crear negocios y administradores sin depender de datos semilla, incorporar cambio y recuperación de contraseña, definir roles si habrá varios administradores y gestionar suscripciones y pagos. Para WhatsApp faltan proveedor, ejecución programada, confirmación entrante y reglas para reintentos, cancelaciones y falta de respuesta. Antes del lanzamiento real, probar estos flujos en un entorno de ensayo con datos ficticios. Ver la nota de actualización al inicio: el alta de negocios y la recuperación de contraseña ya están en `main` (PR 2 y 3).

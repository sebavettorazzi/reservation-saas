# Torneos (Premium)

Pestaña **Torneos** del panel. Pensado para pádel, sirve para cualquier deporte por parejas.

## Cómo se usa

1. **Nuevo torneo**: nombre, fechas, franja horaria, canchas y categorías (cupo y precio por pareja).
   - Las canchas elegidas quedan **bloqueadas** todos los días del torneo dentro de la franja: no aparecen en la reserva pública y en la Agenda se ven con 🏆.
   - Si ya había reservas en ese horario, el panel avisa cuántas. No se cancelan solas.
2. **Link de inscripción**: se copia desde el torneo. Cada pareja elige categoría y carga nombre y teléfono de los dos jugadores. Se ve el cupo que queda.
3. **Pagos**: en el panel, botón Pagó / No pagó por pareja. Arriba de cada categoría, cuántas pagaron y lo cobrado.
4. **Fixture**: con la inscripción cerrada, cada categoría muestra los formatos posibles según las parejas anotadas (zonas de 4 o de 3, pasan 2 o 3) con uno recomendado. Al elegirlo se sortean las zonas, se arma el todos contra todos y el cuadro (los mejores 1° pasan directo si sobran lugares). Se puede volver a sortear o borrar.

5. **Resultados**: tocando un partido se abre el marcador. Punto a punto (con deshacer) o el resultado final set por set. Al mejor de 3, tie-break en 6-6; punto de oro y super tie-break a 10 en el tercer set se eligen al crear el torneo. En el link público aparece "En vivo" y se actualiza solo cada 8 segundos.
6. **Tablas y cuadro**: cada zona muestra su tabla (partidos ganados, diferencia de sets, de games y, si sigue el empate, el partido entre ellas). Cuando una zona termina, sus clasificados ocupan su lugar en el cuadro; los ganadores del cuadro pasan a la siguiente ronda solos.

7. **Horarios**: el organizador elige día, hora y cancha de cada partido tocándolo. En una misma cancha tiene que haber al menos 60 minutos entre partidos; si una pareja queda con dos partidos encima o fuera de los días y horas que marcó, se marca con ⚠. En la tarjeta Horarios se prende o apaga "Pedir días y horarios al inscribirse". "Sugerir horarios" es opcional: reparte los partidos de zona que falten en turnos de 60 minutos, sin que una pareja juegue dos a la vez y con 30 minutos de descanso. El link público muestra la programación por día.
8. **Link de marcador por partido**: desde el partido se crea un link secreto (`/marcador/<token>`) para pasarle a quien cargue desde la cancha, sin entrar al panel. Solo sirve para ese partido y se puede cambiar o anular. Pantalla tipo TV con +punto, +game, quién saca, deshacer y cronómetro (arranca solo con el primer punto, se pausa y se frena al terminar; la duración queda en el partido).

## Reglas

- Mínimo 3 parejas por categoría. Con 5 o menos se juega una sola zona.
- Con el fixture armado no se dan de baja parejas ni se reabre la inscripción: primero se borra el fixture.
- Borrar el torneo libera las canchas.
- Con el cuadro empezado no se cambian resultados de zona, y un partido del cuadro no se cambia si el siguiente ya empezó: primero se borra ese resultado.

## Código

- Modelos: `Tournament`, `TournamentCourt`, `TournamentCategory`, `TournamentTeam`, `TournamentMatch` en `prisma/schema.prisma`.
- Formatos, zonas y cuadro (sin base): `src/services/tournament-fixture.ts`, tests en `tests/tournament-fixture.test.ts`.
- Horarios: `src/services/tournament-schedule.ts` (reparto con reintentos al azar si no entran todos).
- Link de marcador: `src/app/marcador/[token]/` y `src/app/api/scorer/[token]/`; tablero compartido en `src/app/business/[slug]/torneos/ScoreBoard.tsx`.
- Marcador y tablas: `src/services/tournament-score.ts` (el partido se guarda como lista de puntos "ABBA..."), `src/services/tournament-results.ts` (resuelve tablas y cuadro al leer).
- Base y bloqueo de canchas: `src/services/tournaments.ts` (`listTournamentBlocks` lo usa `availability-engine.ts`).
- Panel: `src/app/business/[slug]/premium/TournamentsPanel.tsx`. Página pública: `src/app/business/[slug]/torneos/[tournamentId]/`.

## Pendiente

Avisos por WhatsApp a las parejas, ranking del club, ingresos de inscripciones en Finanzas.

## Simular un torneo de prueba

Para ver cómo quedan zonas, cuadro y final sin jugar, se pueden inventar resultados punto a punto (con cronómetro) en todos los partidos sin resultado. No manda WhatsApp.

Lo más simple: entrar al panel como super admin, abrir el torneo y tocar **Simular resultados (prueba)** en la tarjeta de Horarios. El botón solo lo ve el super admin (SUPERADMIN_EMAILS); los dueños no.

También hay comando, para correr en local:

```bash
npm run tournament:simulate -- <id-del-torneo>              # solo muestra qué haría
npm run tournament:simulate -- <id-del-torneo> --confirmar  # carga los resultados
```

Ojo en Render: la Shell corre en la misma instancia que la web, y en la instancia chica (512 MB) el comando puede hacer que se quede sin memoria y se reinicie. Usar el botón.

El id es el último tramo del link público del torneo. Usarlo solo con torneos de prueba: para volver atrás hay que borrar el resultado de cada partido desde el panel, o borrar el fixture y armarlo de nuevo.

# Torneos (Premium)

Pestaña **Torneos** del panel. Pensado para pádel, sirve para cualquier deporte por parejas.

## Cómo se usa

1. **Nuevo torneo**: nombre, fechas, franja horaria, canchas y categorías (cupo y precio por pareja).
   - Las canchas elegidas quedan **bloqueadas** todos los días del torneo dentro de la franja: no aparecen en la reserva pública y en la Agenda se ven con 🏆.
   - Si ya había reservas en ese horario, el panel avisa cuántas. No se cancelan solas.
2. **Link de inscripción**: se copia desde el torneo. Cada pareja elige categoría y carga nombre y teléfono de los dos jugadores. Se ve el cupo que queda.
3. **Pagos**: en el panel, botón Pagó / No pagó por pareja. Arriba de cada categoría, cuántas pagaron y lo cobrado.
4. **Fixture**: con la inscripción cerrada, cada categoría muestra los formatos posibles según las parejas anotadas (zonas de 4 o de 3, pasan 2 o 3) con uno recomendado. Al elegirlo se sortean las zonas, se arma el todos contra todos y el cuadro (los mejores 1° pasan directo si sobran lugares). Se puede volver a sortear o borrar.

## Reglas

- Mínimo 3 parejas por categoría. Con 5 o menos se juega una sola zona.
- Con el fixture armado no se dan de baja parejas ni se reabre la inscripción: primero se borra el fixture.
- Borrar el torneo libera las canchas.

## Código

- Modelos: `Tournament`, `TournamentCourt`, `TournamentCategory`, `TournamentTeam`, `TournamentMatch` en `prisma/schema.prisma`.
- Formatos, zonas y cuadro (sin base): `src/services/tournament-fixture.ts`, tests en `tests/tournament-fixture.test.ts`.
- Base y bloqueo de canchas: `src/services/tournaments.ts` (`listTournamentBlocks` lo usa `availability-engine.ts`).
- Panel: `src/app/business/[slug]/premium/TournamentsPanel.tsx`. Página pública: `src/app/business/[slug]/torneos/[tournamentId]/`.

## Pendiente

Horario y cancha por partido, resultados en vivo, avisos por WhatsApp a las parejas, ranking del club, ingresos de inscripciones en Finanzas.

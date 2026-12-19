# Torneos (Premium)

Pestaña **Torneos** del panel. Cada torneo es de **pádel** (parejas, sets) o de **fútbol** (equipos con lista de buena fe, goles y tarjetas): se elige al crearlo. Ver [Fútbol](#fútbol) más abajo.

## Cómo se usa

1. **Nuevo torneo**: nombre, fechas, franja horaria, canchas y categorías (cupo y precio por pareja).
   - Las canchas elegidas quedan **bloqueadas** todos los días del torneo dentro de la franja: no aparecen en la reserva pública y en la Agenda se ven con 🏆.
   - Si ya había reservas en ese horario, el panel avisa cuántas. No se cancelan solas.
2. **Link de todos los torneos**: `/business/<slug>/torneos` (o `<sub>.femori.ar/torneos`) lista los torneos del complejo (en juego, próximos y terminados, con partidos en vivo e inscripción abierta). Se copia desde la pestaña Torneos del panel. Cada torneo tiene "← Todos los torneos".
   **Link de inscripción**: se copia desde el torneo. Cada pareja elige categoría y carga nombre y teléfono de los dos jugadores. Se ve el cupo que queda.
3. **Pagos**: en pádel, un botón por jugador (con su apellido, verde con ✓ si pagó); cada uno paga la mitad de la inscripción. Arriba de cada categoría, cuántos jugadores pagaron y lo cobrado. En fútbol, Pagó / No pagó por equipo.
4. **Fixture**: con la inscripción cerrada, cada categoría muestra los formatos posibles según las parejas anotadas (zonas de 4 o de 3, pasan 2 o 3) con uno recomendado. Al elegirlo se sortean las zonas, se arma el todos contra todos y el cuadro (los mejores 1° pasan directo si sobran lugares). Se puede volver a sortear o borrar.

5. **Resultados**: tocando un partido se abre el marcador. Punto a punto (con deshacer) o el resultado final set por set. Al mejor de 3, tie-break en 6-6; punto de oro y super tie-break a 10 en el tercer set se eligen al crear el torneo. En el link público aparece "En vivo" y se actualiza solo cada 8 segundos.
6. **Tablas y cuadro**: cada zona muestra su tabla (partidos ganados, diferencia de sets, de games y, si sigue el empate, el partido entre ellas). Cuando una zona termina, sus clasificados ocupan su lugar en el cuadro; los ganadores del cuadro pasan a la siguiente ronda solos.

7. **Horarios**: el organizador elige día, hora y cancha de cada partido tocándolo. En una misma cancha tiene que haber al menos 60 minutos entre partidos; si una pareja queda con dos partidos encima o fuera de los días y horas que marcó, se marca con ⚠. En la tarjeta Horarios se prende o apaga "Pedir días y horarios al inscribirse". "Sugerir horarios" es opcional: reparte los partidos de zona que falten en turnos de 60 minutos, sin que una pareja juegue dos a la vez y con 30 minutos de descanso. El link público muestra la programación por día.
8. **Link de marcador por partido**: desde el partido se crea un link secreto (`/marcador/<token>`) para pasarle a quien cargue desde la cancha, sin entrar al panel. Solo sirve para ese partido y se puede cambiar o anular. Pantalla tipo TV con +punto, +game, quién saca, deshacer y cronómetro (arranca solo con el primer punto, se pausa y se frena al terminar; la duración queda en el partido).

## Reglas

- Mínimo 3 parejas por categoría. Con 5 o menos se juega una sola zona.
- Tercer set (super tie-break a 10 o set completo) y punto de oro se cambian en la tarjeta "Reglas de los partidos", aun con el torneo en juego: los marcadores punto a punto se recalculan con la regla nueva.
- Con el fixture armado no se dan de baja parejas (primero se borra el fixture). La inscripción sí se puede reabrir: lo jugado no cambia y las parejas nuevas quedan "sin zona" hasta que el organizador las ubica con el selector de zona.
- Con parejas "sin zona" (3 o más) y el fixture armado, "Armar zonas de 3/de 4" sortea zonas nuevas (siguientes letras) aunque haya resultados: las zonas existentes no se tocan y el cuadro se rearma si no empezó.
- El organizador puede inscribir desde el panel ("+ Inscribir pareja" en cada categoría de pádel): teléfono opcional, con la inscripción cerrada o el cupo lleno, sin días obligatorios.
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

## Fútbol

Al crear el torneo se elige **Fútbol (equipos)**. En un complejo sin canchas de pádel viene elegido solo.

- **Configuración**: cupo de equipos, precio por equipo (referencia $300.000), minutos de cada tiempo (se juegan 2) y si se acumulan amarillas (No, o 2 a 5 amarillas = 1 fecha). Una sola categoría por torneo.
- **Inscripción**: nombre del equipo, delegado (nombre y WhatsApp) y **lista de buena fe de 7 a 14 jugadores** con DNI (y número opcional). No se repiten nombre de equipo, teléfono del delegado ni DNI entre equipos. Desde el panel se ve la lista de cada equipo y se pueden sumar (hasta 14) o sacar jugadores (no si ya tienen goles, asistencias o tarjetas).
- **Zonas**: igual que en pádel (3 o 4 equipos, formatos recomendados). Tabla con PJ, G, E, P, GF, GC, DG y Pts: **3 por ganar, 1 por empatar**. Desempate: puntos, diferencia de gol, goles a favor, los partidos entre los empatados (mismos criterios) y sorteo (fijo por equipo).
- **Cuadro**: si termina empatado se define **por penales** directo (sin alargue).
- **Pantalla del partido** (panel o link `/marcador/<token>`): Arrancar 1° tiempo, pausar y seguir el reloj, Terminar tiempo, Arrancar 2° tiempo, Terminar partido. Botón **⚽ Gol** por equipo (autor, asistencia opcional, o gol en contra) y **🟨 Tarjeta** (amarilla o roja y a quién). El minuto sale del reloj ("23'", y "20+2'" en el descuento). Cada evento se puede borrar. En el cuadro, si termina empatado aparece la carga de penales. También se puede cargar solo el **Resultado final** (goles y penales), y **Reabrir partido** para corregir.
- **Tarjetas**: dos amarillas en un partido = roja (el jugador ya no se puede elegir). La roja suspende el partido siguiente del equipo; si se configuró, cada N amarillas en partidos distintos también. El partido siguiente muestra los suspendidos y no deja cargarles goles ni tarjetas.
- **Goleadores y asistencias**: en el panel y en la página pública (los goles en contra no cuentan). En la página pública, los partidos en vivo muestran reloj, goles con autor y tarjetas.

Código: reglas puras en `src/services/tournament-football.ts` (tests en `tests/tournament-football.test.ts`); base de datos (inscripción, jugadores, carga del partido) en `src/services/tournament-football-db.ts`; modelos `TournamentPlayer` y `TournamentMatchEvent` y campos `sport`, `halfMinutes`, `yellowsForSuspension`, `period`, `periodOver`, `penaltiesA/B`. Pantalla del partido: `src/app/business/[slug]/torneos/FootballBoard.tsx`; inscripción: `torneos/[tournamentId]/FootballRegisterForm.tsx`; lista de buena fe y goleadores del panel: `premium/FootballTournament.tsx`.

## Pendiente

Avisos por WhatsApp a las parejas, ranking del club, ingresos de inscripciones en Finanzas.

## Simular un torneo de prueba

Para ver cómo quedan zonas, cuadro y final sin jugar, se pueden inventar resultados punto a punto (con cronómetro) en todos los partidos sin resultado. No manda WhatsApp.

El botón "Simular resultados (prueba)" se sacó del panel el 18/12/2026, con torneos reales en curso, para que nadie lo toque por error. La acción `simulate_results` sigue en la API (solo super admin).

También hay comando, para correr en local:

```bash
npm run tournament:simulate -- <id-del-torneo>              # solo muestra qué haría
npm run tournament:simulate -- <id-del-torneo> --confirmar  # carga los resultados
```

Ojo en Render: la Shell corre en la misma instancia que la web, y en la instancia chica (512 MB) el comando puede hacer que se quede sin memoria y se reinicie. Usar el botón.

El id es el último tramo del link público del torneo. Usarlo solo con torneos de prueba: para volver atrás hay que borrar el resultado de cada partido desde el panel, o borrar el fixture y armarlo de nuevo.

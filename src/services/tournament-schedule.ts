/**
 * Armado de horarios de un torneo, sin base de datos: reparte partidos en los
 * horarios libres de las canchas del torneo respetando que una pareja no
 * juegue dos partidos a la vez, que descanse entre uno y otro y, si el torneo
 * lo pide, los días y horas que puede jugar.
 */

/**
 * Turno de cada partido en la grilla: dos partidos de la misma cancha tienen
 * que estar separados al menos esto. No se pide al organizador.
 */
export const MATCH_SLOT_MINUTES = 60;

/** Descanso mínimo de una pareja entre el fin de un partido y el comienzo del siguiente. */
export const REST_MINUTES = 30;

export type ScheduleSlot = { staffId: string; start: Date; end: Date };

/** Disponibilidad de una pareja: por día ("YYYY-MM-DD"), desde qué minuto puede empezar. */
export type TeamAvailability = { days: { date: string; fromMinute: number }[] };

export type SchedulableMatch = {
  key: string;
  teamIds: string[];
};

export type TeamBusy = { start: Date; end: Date };

/** Fecha argentina "YYYY-MM-DD" y minuto del día de un instante (UTC-3, sin horario de verano). */
export function argentinaParts(value: Date) {
  const local = new Date(value.getTime() - 3 * 60 * 60 * 1000);
  return {
    date: local.toISOString().slice(0, 10),
    minute: local.getUTCHours() * 60 + local.getUTCMinutes(),
  };
}

/** La pareja puede jugar en ese horario según lo que marcó al inscribirse (sin datos: puede siempre). */
export function teamCanPlay(availability: TeamAvailability | null | undefined, start: Date) {
  if (!availability) return true;
  const { date, minute } = argentinaParts(start);
  const day = availability.days.find((item) => item.date === date);
  return day !== undefined && minute >= day.fromMinute;
}

function overlapsWithRest(busy: TeamBusy, slot: ScheduleSlot) {
  const rest = REST_MINUTES * 60 * 1000;
  return busy.start.getTime() < slot.end.getTime() + rest && busy.end.getTime() + rest > slot.start.getTime();
}

/**
 * Asigna a cada partido, en orden, el primer horario libre donde las dos
 * parejas pueden jugar y no tienen otro partido cerca. `busy` trae los
 * partidos que ya tienen horario (se respetan). Devuelve los que no entraron.
 *
 * Si con el orden de las fechas de zona no entran todos, prueba otros
 * órdenes al azar (`attempts`) y se queda con el que más partidos ubica.
 */
export function scheduleMatches(
  matches: readonly SchedulableMatch[],
  slots: readonly ScheduleSlot[],
  options: {
    availability?: Map<string, TeamAvailability | null>;
    busy?: Map<string, TeamBusy[]>;
    attempts?: number;
    random?: () => number;
  } = {}
) {
  let best = greedyPass(matches, slots, options);
  const attempts = options.attempts ?? 300;
  const random = options.random ?? Math.random;

  for (let attempt = 0; attempt < attempts && best.unscheduled.length > 0; attempt++) {
    const shuffled = [...matches];
    for (let index = shuffled.length - 1; index > 0; index--) {
      const other = Math.floor(random() * (index + 1));
      [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
    }
    const result = greedyPass(shuffled, slots, options);
    if (result.unscheduled.length < best.unscheduled.length) best = result;
  }

  return best;
}

function greedyPass(
  matches: readonly SchedulableMatch[],
  slots: readonly ScheduleSlot[],
  options: {
    availability?: Map<string, TeamAvailability | null>;
    busy?: Map<string, TeamBusy[]>;
  } = {}
) {
  const ordered = [...slots].sort(
    (left, right) => left.start.getTime() - right.start.getTime() || left.staffId.localeCompare(right.staffId)
  );
  const used = new Set<number>();
  const assigned = new Map<string, ScheduleSlot>();
  const busyByTeam = new Map<string, TeamBusy[]>(
    [...(options.busy ?? new Map())].map(([teamId, items]) => [teamId, [...items]])
  );
  const unscheduled: string[] = [];

  // Primero los partidos con menos horarios posibles (parejas con restricciones);
  // a igual cantidad, se respeta el orden recibido (fechas de zona).
  const feasible = new Map(
    matches.map((match) => [
      match.key,
      ordered.filter((slot) => match.teamIds.every((teamId) => teamCanPlay(options.availability?.get(teamId), slot.start)))
        .length,
    ])
  );
  const queue = matches
    .map((match, index) => ({ match, index }))
    .sort((left, right) => {
      const constrained = (item: { match: SchedulableMatch }) => feasible.get(item.match.key)! < ordered.length;
      return (
        Number(constrained(right)) - Number(constrained(left)) ||
        (constrained(left) ? feasible.get(left.match.key)! - feasible.get(right.match.key)! : 0) ||
        left.index - right.index
      );
    })
    .map((item) => item.match);

  for (const match of queue) {
    const index = ordered.findIndex(
      (slot, slotIndex) =>
        !used.has(slotIndex) &&
        match.teamIds.every(
          (teamId) =>
            teamCanPlay(options.availability?.get(teamId), slot.start) &&
            (busyByTeam.get(teamId) ?? []).every((busy) => !overlapsWithRest(busy, slot))
        )
    );

    if (index === -1) {
      unscheduled.push(match.key);
      continue;
    }

    used.add(index);
    assigned.set(match.key, ordered[index]);
    for (const teamId of match.teamIds) {
      busyByTeam.set(teamId, [...(busyByTeam.get(teamId) ?? []), ordered[index]]);
    }
  }

  return { assigned, unscheduled };
}

/** Avisos de un partido con horario: parejas con otro partido encima o fuera de su disponibilidad. */
export function scheduleWarnings(
  match: { id: string; start: Date; end: Date; teams: { id: string; name: string }[] },
  others: readonly { id: string; start: Date; end: Date; teamIds: string[] }[],
  availability: Map<string, TeamAvailability | null>
) {
  const warnings: string[] = [];
  for (const team of match.teams) {
    const clash = others.some(
      (other) =>
        other.id !== match.id &&
        other.teamIds.includes(team.id) &&
        other.start < match.end &&
        other.end > match.start
    );
    if (clash) warnings.push(`${team.name} tiene otro partido a esa hora`);
    else if (!teamCanPlay(availability.get(team.id), match.start)) warnings.push(`${team.name} no puede a esa hora`);
  }
  return warnings;
}

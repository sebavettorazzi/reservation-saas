/**
 * Armado del fixture de un torneo por parejas, sin base de datos: formatos
 * posibles según la cantidad de parejas, zonas, partidos de zona (todos contra
 * todos) y cuadro eliminatorio. Lo usa src/services/tournaments.ts y se prueba
 * en tests/tournament-fixture.test.ts.
 */

export type FixtureGroup = { label: string; teamIds: string[] };

export type GroupMatchPlan = {
  key: string;
  groupLabel: string;
  /** Fecha del todos contra todos (1, 2, 3...): ordena los partidos en el tiempo. */
  matchday: number;
  position: number;
  teamAId: string;
  teamBId: string;
};

export type KnockoutMatchPlan = {
  key: string;
  /** Parejas que quedan en esa ronda: 8 = cuartos, 4 = semis, 2 = final. */
  round: number;
  position: number;
  slotALabel: string;
  slotBLabel: string;
  /** Partidos del cuadro que tienen que terminar antes de este. */
  dependsOn: string[];
};

export const MIN_TEAMS = 3;
const GROUP_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export type GroupSize = 3 | 4;

/**
 * Tamaño de cada zona. Con zonas de 4, si no cierra la cuenta, algunas quedan
 * de 3; con zonas de 3, algunas quedan de 4. Con 5 parejas o menos se juega
 * una sola zona.
 */
export function groupSizes(teamCount: number, preferred: GroupSize = 4): number[] {
  if (teamCount < MIN_TEAMS) return [];
  if (teamCount <= 5) return [teamCount];

  const groups = preferred === 4 ? Math.ceil(teamCount / 4) : Math.floor(teamCount / 3);
  const base = Math.floor(teamCount / groups);
  const extra = teamCount % groups;

  return Array.from({ length: groups }, (_, index) => base + (index < extra ? 1 : 0));
}

/** Mezcla al azar (Fisher-Yates). `random` se puede fijar en los tests. */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

/** Sortea las parejas en zonas A, B, C... */
export function drawGroups(
  teamIds: readonly string[],
  preferred: GroupSize = 4,
  random?: () => number
): FixtureGroup[] {
  const drawn = shuffle(teamIds, random);
  let offset = 0;

  return groupSizes(teamIds.length, preferred).map((size, index) => {
    const group = { label: GROUP_LETTERS[index], teamIds: drawn.slice(offset, offset + size) };
    offset += size;
    return group;
  });
}

/** Todos contra todos de una zona, ordenado por fechas (método del círculo). */
export function roundRobin(group: FixtureGroup): GroupMatchPlan[] {
  const teams: (string | null)[] = [...group.teamIds];
  if (teams.length % 2 === 1) teams.push(null);

  const rounds = teams.length - 1;
  const half = teams.length / 2;
  const matches: GroupMatchPlan[] = [];

  for (let round = 0; round < rounds; round++) {
    for (let index = 0; index < half; index++) {
      const teamA = teams[index];
      const teamB = teams[teams.length - 1 - index];
      if (teamA && teamB) {
        matches.push({
          key: `G-${group.label}-${matches.length + 1}`,
          groupLabel: group.label,
          matchday: round + 1,
          position: matches.length + 1,
          teamAId: teamA,
          teamBId: teamB,
        });
      }
    }
    // Rota todos menos el primero.
    teams.splice(1, 0, teams.pop()!);
  }

  return matches;
}

/** Cuántas parejas pasan de una zona: nunca todas. */
export function qualifiersFor(groupSize: number, qualifiersPerGroup: number) {
  return Math.max(1, Math.min(qualifiersPerGroup, groupSize - 1));
}

export function roundName(round: number) {
  switch (round) {
    case 2:
      return "Final";
    case 4:
      return "Semifinal";
    case 8:
      return "Cuartos";
    case 16:
      return "Octavos";
    default:
      return `Ronda de ${round}`;
  }
}

/** Nombre corto de un partido del cuadro: "Cuartos 1", "Semifinal 2", "Final". */
export function knockoutMatchName(round: number, position: number) {
  return round === 2 ? "Final" : `${roundName(round)} ${position}`;
}

/** Orden de los cabezas de serie en un cuadro de `size` lugares: 8 → [1, 8, 4, 5, 2, 7, 3, 6]. */
export function seedPositions(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const total = order.length * 2 + 1;
    order = order.flatMap((seed) => [seed, total - seed]);
  }
  return order;
}

type Qualifier = { label: string; group: string; place: number };

/**
 * Cuadro eliminatorio a partir de las zonas. Primero van todos los 1°, después
 * los 2° y los 3°; si el cuadro no es potencia de 2, los mejores 1° pasan
 * directo a la segunda ronda. Se evita que dos parejas de la misma zona se
 * crucen en la primera ronda.
 */
export function buildKnockout(groups: readonly FixtureGroup[], qualifiersPerGroup: number): KnockoutMatchPlan[] {
  const qualifiers: Qualifier[] = [];
  const maxPlace = Math.max(...groups.map((group) => qualifiersFor(group.teamIds.length, qualifiersPerGroup)));

  for (let place = 1; place <= maxPlace; place++) {
    const tier = groups.filter((group) => qualifiersFor(group.teamIds.length, qualifiersPerGroup) >= place);
    // Los 2° van en orden inverso para cruzarse con 1° de otras zonas.
    const ordered = place % 2 === 0 ? [...tier].reverse() : tier;
    for (const group of ordered) {
      qualifiers.push({ label: `${place}° Zona ${group.label}`, group: group.label, place });
    }
  }

  if (qualifiers.length < 2) return [];

  let size = 2;
  while (size < qualifiers.length) size *= 2;

  const slots: (Qualifier | null)[] = seedPositions(size).map((seed) => qualifiers[seed - 1] ?? null);
  avoidSameGroupPairs(slots);

  const matches: KnockoutMatchPlan[] = [];
  /** Lo que llega a cada lugar de la ronda: una pareja de zona o el ganador de un partido. */
  let entrants: { label: string; matchKey: string | null }[] = [];

  for (let index = 0; index < slots.length; index += 2) {
    const [slotA, slotB] = [slots[index], slots[index + 1]];
    if (slotA && slotB) {
      const position = matches.length + 1;
      const key = `K-${size}-${position}`;
      matches.push({ key, round: size, position, slotALabel: slotA.label, slotBLabel: slotB.label, dependsOn: [] });
      entrants.push({ label: `Ganador ${knockoutMatchName(size, position)}`, matchKey: key });
    } else {
      // Bye: pasa directo.
      entrants.push({ label: (slotA ?? slotB)!.label, matchKey: null });
    }
  }

  for (let round = size / 2; round >= 2; round /= 2) {
    const next: typeof entrants = [];
    for (let index = 0; index < entrants.length; index += 2) {
      const [entrantA, entrantB] = [entrants[index], entrants[index + 1]];
      const position = index / 2 + 1;
      const key = `K-${round}-${position}`;
      matches.push({
        key,
        round,
        position,
        slotALabel: entrantA.label,
        slotBLabel: entrantB.label,
        dependsOn: [entrantA.matchKey, entrantB.matchKey].filter((value): value is string => value !== null),
      });
      next.push({ label: `Ganador ${knockoutMatchName(round, position)}`, matchKey: key });
    }
    entrants = next;
  }

  return matches;
}

function avoidSameGroupPairs(slots: (Qualifier | null)[]) {
  const pairOf = (index: number) => index - (index % 2);
  const clash = (pair: number) =>
    slots[pair] !== null && slots[pair + 1] !== null && slots[pair]!.group === slots[pair + 1]!.group;

  for (let pair = 0; pair < slots.length; pair += 2) {
    if (!clash(pair)) continue;
    // Cambia la pareja peor ubicada por otra del mismo puesto (o peor) de otro cruce.
    const moving = slots[pair]!.place >= slots[pair + 1]!.place ? pair : pair + 1;

    for (let candidate = 0; candidate < slots.length; candidate++) {
      if (pairOf(candidate) === pair || slots[candidate] === null) continue;
      if (slots[candidate]!.place < slots[moving]!.place) continue;

      [slots[moving], slots[candidate]] = [slots[candidate], slots[moving]];
      if (!clash(pair) && !clash(pairOf(candidate))) break;
      [slots[moving], slots[candidate]] = [slots[candidate], slots[moving]];
    }
  }
}

function bracketSize(qualifiers: number) {
  let size = 2;
  while (size < qualifiers) size *= 2;
  return size;
}

export type FormatOption = {
  groupSize: GroupSize;
  qualifiersPerGroup: number;
  /** Tamaño de cada zona. */
  groups: number[];
  /** Parejas que pasan al cuadro. */
  qualifiers: number;
  /** Ronda en la que arranca el cuadro: 8 = cuartos, 4 = semis, 2 = final. */
  firstRound: number;
  /** Parejas que pasan directo a la segunda ronda. */
  byes: number;
  groupMatches: number;
  knockoutMatches: number;
  /** Partidos que juega como mínimo cada pareja (los de su zona). */
  minMatchesPerTeam: number;
  recommended: boolean;
  summary: string;
};

function describeGroups(groups: number[]) {
  const count = (size: number) => groups.filter((group) => group === size).length;
  const parts = [...new Set(groups)]
    .sort((left, right) => right - left)
    .map((size) => `${count(size)} ${count(size) === 1 ? "zona" : "zonas"} de ${size}`);
  return parts.join(" y ");
}

/**
 * Formatos posibles para una categoría con `teamCount` parejas, el recomendado
 * primero. Se recomienda el que llena el cuadro justo (sin parejas que pasen
 * directo), prefiriendo zonas de 4 y que pasen 2.
 */
export function formatOptions(teamCount: number): FormatOption[] {
  if (teamCount < MIN_TEAMS) return [];

  const options: FormatOption[] = [];
  const seen = new Set<string>();

  for (const groupSize of [4, 3] as const) {
    for (const qualifiersPerGroup of [2, 3]) {
      const groups = groupSizes(teamCount, groupSize);
      // Que pasen 3 solo tiene sentido si todas las zonas son de 4 o más.
      if (qualifiersPerGroup === 3 && groups.some((size) => size < 4)) continue;

      const qualifiers = groups.reduce((total, size) => total + qualifiersFor(size, qualifiersPerGroup), 0);
      const key = `${groups.join(",")}|${qualifiers}`;
      if (seen.has(key) || qualifiers < 2) continue;
      seen.add(key);

      const firstRound = bracketSize(qualifiers);
      const byes = firstRound - qualifiers;
      const groupMatches = groups.reduce((total, size) => total + (size * (size - 1)) / 2, 0);
      const zones = groups.length === 1 ? `Una zona de ${groups[0]}` : describeGroups(groups);
      const bracket =
        firstRound === 2
          ? "final"
          : `cuadro desde ${roundName(firstRound).toLowerCase()}` +
            (byes > 0 ? ` (${byes} ${byes === 1 ? "pasa" : "pasan"} directo a ${roundName(firstRound / 2).toLowerCase()})` : "");

      options.push({
        groupSize,
        qualifiersPerGroup,
        groups,
        qualifiers,
        firstRound,
        byes,
        groupMatches,
        knockoutMatches: qualifiers - 1,
        minMatchesPerTeam: Math.min(...groups) - 1,
        recommended: false,
        summary: `${zones}, pasan ${qualifiersPerGroup} por zona: ${bracket}`,
      });
    }
  }

  // Un cuadro con más de un cuarto de lugares vacíos (ej. 9 parejas en octavos) no se ofrece.
  const sensible = options.filter((option) => option.byes <= option.firstRound / 4);
  if (sensible.length > 0) options.splice(0, options.length, ...sensible);

  const score = (option: FormatOption) =>
    option.byes * 10 + (option.groupSize === 4 ? 0 : 2) + (option.qualifiersPerGroup === 2 ? 0 : 1);
  options.sort((left, right) => score(left) - score(right));
  if (options[0]) options[0].recommended = true;

  return options;
}

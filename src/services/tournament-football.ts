/**
 * Fútbol, sin base de datos: goles y resultado de un partido, minuto de cada
 * evento, tabla de zona (3 por victoria, 1 por empate), suspensiones por
 * tarjetas y tabla de goleadores y asistencias.
 */

export type Side = "A" | "B";

export const FOOTBALL_HALVES = 2;
export const MIN_PLAYERS = 7;
export const MAX_PLAYERS = 14;
export const POINTS_WIN = 3;
export const POINTS_DRAW = 1;

export type FootballRules = {
  /** Minutos de cada tiempo. */
  halfMinutes: number;
  /** Amarillas en partidos distintos que suspenden una fecha (0 = no se acumulan). */
  yellowsForSuspension: number;
};

export type FootballEventType = "GOAL" | "OWN_GOAL" | "YELLOW" | "RED";

export type FootballEvent = {
  id: string;
  type: FootballEventType;
  /** Equipo que suma el gol, o el del jugador amonestado. */
  side: string;
  playerId: string | null;
  assistId: string | null;
  period: number;
  second: number;
};

export type FootballMatchState = {
  status: "PENDING" | "LIVE" | "FINISHED";
  manualSets: unknown;
  penaltiesA: number | null;
  penaltiesB: number | null;
  events: readonly FootballEvent[];
};

export type FootballScore = {
  goals: { a: number; b: number };
  penalties: { a: number; b: number } | null;
  /** Null si no terminó o si terminó empatado (en zona). */
  winner: Side | null;
  finished: boolean;
  /** Resultado cargado a mano, sin goles uno por uno. */
  manual: boolean;
};

function sideOf(value: string): Side | null {
  return value === "A" || value === "B" ? value : null;
}

/** Resultado final cargado a mano: se guarda como [{ a, b }]. */
export function parseManualGoals(value: unknown): { a: number; b: number } | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const [first] = value as { a?: unknown; b?: unknown }[];
  return Number.isInteger(first?.a) && Number.isInteger(first?.b) ? { a: first.a as number, b: first.b as number } : null;
}

export function goalsFromEvents(events: readonly FootballEvent[]) {
  const goals = { a: 0, b: 0 };
  for (const event of events) {
    if (event.type !== "GOAL" && event.type !== "OWN_GOAL") continue;
    const side = sideOf(event.side);
    if (side === "A") goals.a++;
    if (side === "B") goals.b++;
  }
  return goals;
}

export function footballScore(match: FootballMatchState): FootballScore {
  const manualGoals = parseManualGoals(match.manualSets);
  const goals = manualGoals ?? goalsFromEvents(match.events);
  const penalties =
    match.penaltiesA !== null && match.penaltiesB !== null ? { a: match.penaltiesA, b: match.penaltiesB } : null;
  const finished = match.status === "FINISHED";
  let winner: Side | null = null;
  if (finished) {
    if (goals.a !== goals.b) winner = goals.a > goals.b ? "A" : "B";
    else if (penalties && penalties.a !== penalties.b) winner = penalties.a > penalties.b ? "A" : "B";
  }
  return { goals, penalties, winner, finished, manual: manualGoals !== null };
}

/** Minuto de un evento: "23'" o, pasado el tiempo, "25+2'". El segundo tiempo sigue la cuenta. */
export function minuteLabel(halfMinutes: number, period: number, second: number) {
  const base = Math.max(0, period - 1) * halfMinutes;
  const minute = Math.floor(second / 60) + 1;
  return minute > halfMinutes ? `${base + halfMinutes}+${minute - halfMinutes}'` : `${base + minute}'`;
}

/**
 * Tarjetas de un partido por jugador: amarillas y si fue expulsado (roja
 * directa o dos amarillas). También marca qué amarilla fue la segunda.
 */
export function cardsByPlayer(events: readonly FootballEvent[]) {
  const players = new Map<string, { yellows: number; sentOff: boolean }>();
  const secondYellows = new Set<string>();
  for (const event of events) {
    if (!event.playerId || (event.type !== "YELLOW" && event.type !== "RED")) continue;
    const row = players.get(event.playerId) ?? { yellows: 0, sentOff: false };
    if (event.type === "RED") row.sentOff = true;
    else {
      row.yellows++;
      if (row.yellows === 2) {
        row.sentOff = true;
        secondYellows.add(event.id);
      }
    }
    players.set(event.playerId, row);
  }
  return { players, secondYellows };
}

export type FootballStandingRow = {
  teamId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
};

export type FootballResult = { teamAId: string; teamBId: string; goalsA: number; goalsB: number };

function emptyRow(teamId: string): FootballStandingRow {
  return { teamId, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0 };
}

function addResult(rows: Map<string, FootballStandingRow>, result: FootballResult) {
  const rowA = rows.get(result.teamAId);
  const rowB = rows.get(result.teamBId);
  if (!rowA || !rowB) return;
  rowA.played++;
  rowB.played++;
  rowA.goalsFor += result.goalsA;
  rowA.goalsAgainst += result.goalsB;
  rowB.goalsFor += result.goalsB;
  rowB.goalsAgainst += result.goalsA;
  if (result.goalsA === result.goalsB) {
    rowA.drawn++;
    rowB.drawn++;
    rowA.points += POINTS_DRAW;
    rowB.points += POINTS_DRAW;
  } else {
    const [winner, loser] = result.goalsA > result.goalsB ? [rowA, rowB] : [rowB, rowA];
    winner.won++;
    loser.lost++;
    winner.points += POINTS_WIN;
  }
}

/** Número fijo por equipo para el sorteo final: no cambia entre lecturas. */
function drawKey(teamId: string) {
  let hash = 2166136261;
  for (let index = 0; index < teamId.length; index++) {
    hash ^= teamId.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const byMain = (left: FootballStandingRow, right: FootballStandingRow) =>
  right.points - left.points ||
  right.goalsFor - right.goalsAgainst - (left.goalsFor - left.goalsAgainst) ||
  right.goalsFor - left.goalsFor;

/**
 * Tabla de una zona: puntos (3 ganar, 1 empatar), diferencia de gol, goles a
 * favor, los partidos entre los empatados (mismos criterios entre ellos) y,
 * si siguen iguales, sorteo (fijo por equipo).
 */
export function footballStandings(teamIds: readonly string[], results: readonly FootballResult[]): FootballStandingRow[] {
  const rows = new Map(teamIds.map((teamId) => [teamId, emptyRow(teamId)]));
  for (const result of results) addResult(rows, result);

  const sorted = [...rows.values()].sort(byMain);
  const final: FootballStandingRow[] = [];
  for (let start = 0; start < sorted.length; ) {
    let end = start + 1;
    while (end < sorted.length && byMain(sorted[start], sorted[end]) === 0) end++;
    const tied = sorted.slice(start, end);
    if (tied.length === 1) final.push(tied[0]);
    else {
      const ids = new Set(tied.map((row) => row.teamId));
      const mini = new Map(tied.map((row) => [row.teamId, emptyRow(row.teamId)]));
      for (const result of results) {
        if (ids.has(result.teamAId) && ids.has(result.teamBId)) addResult(mini, result);
      }
      final.push(
        ...[...tied].sort(
          (left, right) =>
            byMain(mini.get(left.teamId)!, mini.get(right.teamId)!) || drawKey(left.teamId) - drawKey(right.teamId)
        )
      );
    }
    start = end;
  }
  return final;
}

export type SuspensionMatch = {
  id: string;
  status: "PENDING" | "LIVE" | "FINISHED";
  teamAId: string | null;
  teamBId: string | null;
  events: readonly FootballEvent[];
};

/**
 * Suspendidos de cada partido. `matches` va en el orden en que se juegan. La
 * roja (directa o por dos amarillas) suspende el partido siguiente del
 * equipo; si se acumulan amarillas, cada `yellowsForSuspension` amarillas en
 * partidos distintos suspenden también uno.
 */
export function suspensions(matches: readonly SuspensionMatch[], rules: Pick<FootballRules, "yellowsForSuspension">) {
  const result = new Map<string, { side: Side; playerId: string; reason: string }[]>();
  const pending = new Map<string, { count: number; reason: string }>();
  const yellows = new Map<string, number>();

  const teamIds = new Set(matches.flatMap((match) => [match.teamAId, match.teamBId]).filter((id): id is string => !!id));
  for (const teamId of teamIds) {
    for (const match of matches) {
      const side: Side | null = match.teamAId === teamId ? "A" : match.teamBId === teamId ? "B" : null;
      if (!side) continue;

      for (const [playerId, suspension] of pending) {
        if (suspension.count <= 0 || !playerId.startsWith(`${teamId}:`)) continue;
        const list = result.get(match.id) ?? [];
        list.push({ side, playerId: playerId.slice(teamId.length + 1), reason: suspension.reason });
        result.set(match.id, list);
        suspension.count--;
      }

      if (match.status === "PENDING") continue;
      const { players } = cardsByPlayer(match.events.filter((event) => event.side === side));
      for (const [playerId, cards] of players) {
        const key = `${teamId}:${playerId}`;
        const current = pending.get(key) ?? { count: 0, reason: "" };
        if (cards.sentOff) {
          pending.set(key, { count: current.count + 1, reason: cards.yellows >= 2 ? "Doble amarilla" : "Roja" });
          continue;
        }
        if (cards.yellows > 0 && rules.yellowsForSuspension > 0) {
          const total = (yellows.get(key) ?? 0) + 1;
          yellows.set(key, total);
          if (total % rules.yellowsForSuspension === 0) {
            pending.set(key, { count: current.count + 1, reason: `${total} amarillas` });
          }
        }
      }
    }
  }
  return result;
}

export type ScorerRow = { playerId: string; name: string; team: string; goals: number; assists: number };

/** Goleadores y asistidores de todo el torneo (los goles en contra no cuentan). */
export function scorerTable(
  events: readonly FootballEvent[],
  players: ReadonlyMap<string, { name: string; team: string }>
): ScorerRow[] {
  const rows = new Map<string, ScorerRow>();
  const row = (playerId: string) => {
    const player = players.get(playerId);
    if (!player) return null;
    if (!rows.has(playerId)) rows.set(playerId, { playerId, name: player.name, team: player.team, goals: 0, assists: 0 });
    return rows.get(playerId)!;
  };
  for (const event of events) {
    if (event.type !== "GOAL") continue;
    if (event.playerId) {
      const scorer = row(event.playerId);
      if (scorer) scorer.goals++;
    }
    if (event.assistId) {
      const assist = row(event.assistId);
      if (assist) assist.assists++;
    }
  }
  return [...rows.values()].sort(
    (left, right) => right.goals - left.goals || right.assists - left.assists || left.name.localeCompare(right.name)
  );
}

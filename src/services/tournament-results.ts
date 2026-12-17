/**
 * Resultados de una categoría, sin base de datos: marcador de cada partido,
 * tablas de las zonas y quién ocupa cada lugar del cuadro ("1° Zona A",
 * "Ganador Cuartos 1") a medida que hay resultados.
 */
import { knockoutMatchName } from "./tournament-fixture";
import {
  groupStandings,
  manualWinner,
  scoreFromPoints,
  type LiveScore,
  type ScoreRules,
  type SetScore,
  type Side,
  type StandingRow,
} from "./tournament-score";
import {
  cardsByPlayer,
  footballScore,
  footballStandings,
  minuteLabel,
  suspensions,
  type FootballEvent,
  type FootballRules,
} from "./tournament-football";

export type ResultPlayer = { id: string; name: string; number: number | null };

export type ResultTeam = {
  id: string;
  name: string;
  groupLabel: string | null;
  /** Fútbol: lista de buena fe. */
  players?: ResultPlayer[];
};

export type ResultMatch = {
  id: string;
  categoryId: string;
  stage: "GROUP" | "KNOCKOUT";
  groupLabel: string | null;
  round: number | null;
  position: number;
  teamAId: string | null;
  teamBId: string | null;
  slotALabel: string | null;
  slotBLabel: string | null;
  status: "PENDING" | "LIVE" | "FINISHED";
  pointLog: string;
  manualSets: unknown;
  scoreUpdatedAt: Date | null;
  firstServer: string | null;
  clockSeconds: number;
  clockStartedAt: Date | null;
  staffId: string | null;
  startTime: Date | null;
  endTime: Date | null;
  /** Fútbol. */
  period?: number;
  periodOver?: boolean;
  penaltiesA?: number | null;
  penaltiesB?: number | null;
  events?: FootballEvent[];
};

export type FootballEventView = {
  id: string;
  type: FootballEvent["type"];
  side: Side;
  minute: string;
  player: string | null;
  assist: string | null;
  /** Segunda amarilla del jugador en el partido (= roja). */
  secondYellow: boolean;
};

/** Lo propio de un partido de fútbol. */
export type FootballMatchView = {
  goals: { a: number; b: number };
  penalties: { a: number; b: number } | null;
  /** 0 = no arrancó; 1 o 2 = tiempo en juego (o terminado, si `periodOver`). */
  period: number;
  periodOver: boolean;
  halfMinutes: number;
  events: FootballEventView[];
  /** Jugadores de cada equipo, para elegir autor del gol o amonestado. */
  players: { A: ResultPlayer[]; B: ResultPlayer[] };
  /** Expulsados en este partido (no pueden volver a entrar). */
  sentOff: string[];
  /** Suspendidos para este partido, por tarjetas de partidos anteriores. */
  suspended: { side: Side; playerId: string; name: string; reason: string }[];
};

export type TournamentMatchView = {
  id: string;
  categoryId: string;
  stage: "GROUP" | "KNOCKOUT";
  /** "Zona A" o "Cuartos 1", "Final". */
  title: string;
  groupLabel: string | null;
  round: number | null;
  /** Nombre de la pareja, o el lugar que todavía no se definió ("1° Zona A"). */
  sideA: string;
  sideB: string;
  teamAId: string | null;
  teamBId: string | null;
  /** Las dos parejas se conocen: se puede cargar el marcador. */
  ready: boolean;
  status: "PENDING" | "LIVE" | "FINISHED";
  sets: SetScore[];
  current: LiveScore["current"];
  winner: Side | null;
  /** Se cargó el resultado final a mano (sin punto a punto). */
  manual: boolean;
  scoreUpdatedAt: string | null;
  staffId: string | null;
  startTime: string | null;
  endTime: string | null;
  /** Nombre de la cancha, si tiene horario. */
  court: string | null;
  /** Choques de horario: pareja con otro partido encima o fuera de su disponibilidad. */
  warnings: string[];
  /** Cronómetro: segundos acumulados y desde cuándo corre (null = pausado). */
  clock: { seconds: number; runningSince: string | null };
  /** Solo en torneos de fútbol. */
  football?: FootballMatchView;
};

export type GroupTableRow = StandingRow & {
  name: string;
  /** Fútbol. */
  drawn?: number;
  goalsFor?: number;
  goalsAgainst?: number;
  points?: number;
};

export type GroupTable = {
  groupLabel: string;
  /** Todos los partidos de la zona terminaron: la tabla es definitiva. */
  complete: boolean;
  rows: GroupTableRow[];
};

export function parseManualSets(value: unknown): { a: number; b: number }[] | null {
  if (!Array.isArray(value)) return null;
  const sets = value.filter(
    (set): set is { a: number; b: number } =>
      typeof set === "object" && set !== null && Number.isInteger(set.a) && Number.isInteger(set.b)
  );
  return sets.length ? sets : null;
}

/** Marcador de un partido: el cargado a mano si lo hay, si no el punto a punto. */
export function matchScore(
  match: Pick<ResultMatch, "pointLog" | "manualSets"> & { firstServer?: string | null },
  rules: ScoreRules
): LiveScore & { manual: boolean } {
  const manualSets = parseManualSets(match.manualSets);
  if (manualSets) {
    return { sets: manualSets, current: null, winner: manualWinner({ sets: manualSets }, rules), manual: true };
  }
  const firstServer = match.firstServer === "A" || match.firstServer === "B" ? match.firstServer : null;
  return { ...scoreFromPoints(match.pointLog, rules, firstServer), manual: false };
}

export function matchTitle(match: Pick<ResultMatch, "stage" | "groupLabel" | "round" | "position">) {
  return match.stage === "GROUP" ? `Zona ${match.groupLabel}` : knockoutMatchName(match.round ?? 2, match.position);
}

/** Resuelve marcadores, tablas y cuadro de una categoría. */
export function resolveCategory(
  teams: readonly ResultTeam[],
  matches: readonly ResultMatch[],
  rules: ScoreRules,
  /** Torneo de fútbol: goles, tabla por puntos y tarjetas. */
  football: FootballRules | null = null
) {
  const names = new Map(teams.map((team) => [team.id, team.name]));
  const footballScores = new Map(
    football
      ? matches.map((match) => [
          match.id,
          footballScore({
            status: match.status,
            manualSets: match.manualSets,
            penaltiesA: match.penaltiesA ?? null,
            penaltiesB: match.penaltiesB ?? null,
            events: match.events ?? [],
          }),
        ])
      : []
  );
  const scores = new Map(
    matches.map((match) => {
      const goals = footballScores.get(match.id);
      const score: LiveScore & { manual: boolean } = goals
        ? { sets: [], current: null, winner: goals.winner, manual: goals.manual }
        : matchScore(match, rules);
      return [match.id, score];
    })
  );

  const groupLabels = [...new Set(teams.map((team) => team.groupLabel).filter((label): label is string => !!label))].sort();
  const tables: GroupTable[] = groupLabels.map((groupLabel) => {
    const groupMatches = matches.filter((match) => match.stage === "GROUP" && match.groupLabel === groupLabel);
    const groupTeamIds = teams.filter((team) => team.groupLabel === groupLabel).map((team) => team.id);
    if (football) {
      const results = groupMatches.flatMap((match) => {
        const score = footballScores.get(match.id)!;
        return match.teamAId && match.teamBId && score.finished
          ? [{ teamAId: match.teamAId, teamBId: match.teamBId, goalsA: score.goals.a, goalsB: score.goals.b }]
          : [];
      });
      return {
        groupLabel,
        complete: groupMatches.length > 0 && results.length === groupMatches.length,
        rows: footballStandings(groupTeamIds, results).map((row) => ({
          ...row,
          setsFor: 0,
          setsAgainst: 0,
          gamesFor: 0,
          gamesAgainst: 0,
          name: names.get(row.teamId) ?? "",
        })),
      };
    }
    const finished = groupMatches.flatMap((match) => {
      const score = scores.get(match.id)!;
      return match.teamAId && match.teamBId && score.winner
        ? [{ teamAId: match.teamAId, teamBId: match.teamBId, sets: score.sets, winner: score.winner }]
        : [];
    });
    const rows = groupStandings(groupTeamIds, finished);
    return {
      groupLabel,
      complete: groupMatches.length > 0 && finished.length === groupMatches.length,
      rows: rows.map((row) => ({ ...row, name: names.get(row.teamId) ?? "" })),
    };
  });

  // Lugar del cuadro → pareja, a medida que se definen.
  const placed = new Map<string, string>();
  for (const table of tables) {
    if (!table.complete) continue;
    table.rows.forEach((row, index) => placed.set(`${index + 1}° Zona ${table.groupLabel}`, row.teamId));
  }

  const resolve = (teamId: string | null, label: string | null) => {
    if (teamId) return teamId;
    if (!label) return null;
    return placed.get(label) ?? null;
  };

  const views = new Map<string, TournamentMatchView>();
  const resolvedTeams = new Map<string, { teamAId: string | null; teamBId: string | null }>();
  // El cuadro se resuelve de la primera ronda a la final: cada ganador ocupa su lugar en la siguiente.
  const ordered = [...matches].sort(
    (left, right) =>
      (left.stage === "GROUP" ? 0 : 1) - (right.stage === "GROUP" ? 0 : 1) ||
      (right.round ?? 0) - (left.round ?? 0) ||
      left.position - right.position
  );

  for (const match of ordered) {
    const score = scores.get(match.id)!;
    const teamAId = resolve(match.teamAId, match.slotALabel);
    const teamBId = resolve(match.teamBId, match.slotBLabel);
    const title = matchTitle(match);
    const winnerId = score.winner === "A" ? teamAId : score.winner === "B" ? teamBId : null;
    if (match.stage === "KNOCKOUT" && winnerId) placed.set(`Ganador ${title}`, winnerId);
    resolvedTeams.set(match.id, { teamAId, teamBId });

    views.set(match.id, {
      id: match.id,
      categoryId: match.categoryId,
      stage: match.stage,
      title,
      groupLabel: match.groupLabel,
      round: match.round,
      sideA: (teamAId && names.get(teamAId)) || match.slotALabel || "A definir",
      sideB: (teamBId && names.get(teamBId)) || match.slotBLabel || "A definir",
      teamAId,
      teamBId,
      ready: teamAId !== null && teamBId !== null,
      status: match.status,
      sets: score.sets,
      current: score.current,
      winner: score.winner,
      manual: score.manual,
      scoreUpdatedAt: match.scoreUpdatedAt?.toISOString() ?? null,
      staffId: match.staffId,
      startTime: match.startTime?.toISOString() ?? null,
      endTime: match.endTime?.toISOString() ?? null,
      court: null,
      warnings: [],
      clock: { seconds: match.clockSeconds, runningSince: match.clockStartedAt?.toISOString() ?? null },
    });
  }

  if (football) addFootball(teams, ordered, views, resolvedTeams, footballScores, football);

  return { matches: matches.map((match) => views.get(match.id)!), tables };
}

/** Suma a cada partido de fútbol goles, eventos con minuto, planteles y suspendidos. */
function addFootball(
  teams: readonly ResultTeam[],
  ordered: readonly ResultMatch[],
  views: Map<string, TournamentMatchView>,
  resolvedTeams: Map<string, { teamAId: string | null; teamBId: string | null }>,
  scores: Map<string, ReturnType<typeof footballScore>>,
  rules: FootballRules
) {
  const players = new Map(teams.map((team) => [team.id, team.players ?? []]));
  const playerNames = new Map(teams.flatMap((team) => (team.players ?? []).map((player) => [player.id, player.name])));

  // Orden en que se juegan: por horario si lo tienen; si no, el del fixture.
  const playOrder = [...ordered].sort((left, right) => {
    if (left.startTime && right.startTime) return left.startTime.getTime() - right.startTime.getTime();
    return ordered.indexOf(left) - ordered.indexOf(right);
  });
  const suspended = suspensions(
    playOrder.map((match) => ({ ...match, ...resolvedTeams.get(match.id)!, events: match.events ?? [] })),
    rules
  );

  for (const match of ordered) {
    const view = views.get(match.id)!;
    const score = scores.get(match.id)!;
    const events = [...(match.events ?? [])].sort((left, right) => left.period - right.period || left.second - right.second);
    const { players: cards, secondYellows } = cardsByPlayer(events);
    view.football = {
      goals: score.goals,
      penalties: score.penalties,
      period: match.period ?? 0,
      periodOver: match.periodOver ?? false,
      halfMinutes: rules.halfMinutes,
      events: events.map((event) => ({
        id: event.id,
        type: event.type,
        side: event.side === "B" ? "B" : "A",
        minute: minuteLabel(rules.halfMinutes, event.period, event.second),
        player: (event.playerId && playerNames.get(event.playerId)) || null,
        assist: (event.assistId && playerNames.get(event.assistId)) || null,
        secondYellow: secondYellows.has(event.id),
      })),
      players: {
        A: (view.teamAId && players.get(view.teamAId)) || [],
        B: (view.teamBId && players.get(view.teamBId)) || [],
      },
      sentOff: [...cards].filter(([, row]) => row.sentOff).map(([playerId]) => playerId),
      suspended: (suspended.get(match.id) ?? []).map((item) => ({
        ...item,
        name: playerNames.get(item.playerId) ?? "",
      })),
    };
  }
}

/**
 * Partidos que ya no se pueden tocar sin desarmar lo que sigue: si cambia un
 * resultado de zona con el cuadro empezado, o el de un partido del cuadro con
 * el siguiente empezado. Devuelve el nombre del partido que lo impide.
 */
export function blockedBy(match: ResultMatch, all: readonly ResultMatch[]): string | null {
  const started = (other: ResultMatch) => other.status !== "PENDING";
  if (match.stage === "GROUP") {
    const knockout = all.find((other) => other.stage === "KNOCKOUT" && started(other));
    return knockout ? matchTitle(knockout) : null;
  }
  const label = `Ganador ${matchTitle(match)}`;
  const next = all.find(
    (other) => other.stage === "KNOCKOUT" && (other.slotALabel === label || other.slotBLabel === label) && started(other)
  );
  return next ? matchTitle(next) : null;
}

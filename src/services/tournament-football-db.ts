/**
 * Fútbol con base de datos: inscripción de equipos con lista de buena fe,
 * jugadores agregados o quitados desde el panel, y la carga de cada partido
 * (tiempos, goles, tarjetas, penales). Las reglas puras están en
 * tournament-football.ts.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import type { FootballPlayerInput, RegisterFootballTeamInput } from "../contracts/tournament.contract";
import { fromDbDate } from "./court-hours";
import { cardsByPlayer, scorerTable, FOOTBALL_HALVES, MAX_PLAYERS, type FootballEvent, type Side } from "./tournament-football";
import type { ResultMatch, TournamentMatchView } from "./tournament-results";
import type { RegisterTeamResult, ScoreInput, ScoreMatchResult } from "./tournaments";

export type FootballScoreInput =
  | { action: "period_start" }
  | { action: "period_end" }
  | { action: "goal"; side: Side; playerId?: string | null; assistId?: string | null; ownGoal?: boolean }
  | { action: "card"; side: Side; playerId: string; color: "YELLOW" | "RED" }
  | { action: "delete_event"; eventId: string }
  | { action: "penalties"; a: number; b: number }
  | { action: "manual_goals"; a: number; b: number; penaltiesA?: number | null; penaltiesB?: number | null }
  | { action: "reopen" };


type FootballMatch = ResultMatch & { id: string; tournamentId?: string };

const reject = (message: string): ScoreMatchResult => ({ status: "rejected", message });

/**
 * Una acción sobre un partido de fútbol. `view` es el partido ya resuelto
 * (equipos, goles, planteles); `blocking` el partido que impide cambiar el
 * resultado (cuadro ya empezado), si hay.
 */
export async function scoreFootballMatch(
  match: FootballMatch,
  view: TournamentMatchView,
  input: ScoreInput,
  blocking: string | null
): Promise<ScoreMatchResult> {
  const football = view.football!;
  const now = new Date();
  const running = match.clockStartedAt !== null;
  const elapsed = () =>
    match.clockSeconds + (match.clockStartedAt ? Math.round((now.getTime() - match.clockStartedAt.getTime()) / 1000) : 0);
  const period = match.period ?? 0;
  const periodOver = match.periodOver ?? false;
  const finished = match.status === "FINISHED";
  const tied = football.goals.a === football.goals.b;
  const update = (data: Prisma.TournamentMatchUpdateInput) =>
    prisma.tournamentMatch.update({ where: { id: match.id }, data: { ...data, scoreUpdatedAt: now } });

  const changesResult = ["reset", "manual_goals", "reopen", "delete_event", "undo"].includes(input.action);
  if (blocking && (changesResult || finished)) return { status: "blocked", by: blocking };

  switch (input.action) {
    case "period_start": {
      if (finished) return { status: "finished" };
      if (view.manual) return { status: "manual_result" };
      if (period > 0 && !periodOver) return reject("El tiempo ya está en juego.");
      if (period >= FOOTBALL_HALVES) return reject("Ya se jugaron los dos tiempos.");
      await update({ period: period + 1, periodOver: false, clockSeconds: 0, clockStartedAt: now, status: "LIVE" });
      return { status: "ok" };
    }
    case "clock_start": {
      if (period === 0 || periodOver || finished) return reject("Arrancá el tiempo primero.");
      if (!running) await update({ clockStartedAt: now });
      return { status: "ok" };
    }
    case "clock_pause": {
      if (running) await update({ clockSeconds: elapsed(), clockStartedAt: null });
      return { status: "ok" };
    }
    case "period_end": {
      if (period === 0 || periodOver || finished) return reject("No hay un tiempo en juego.");
      const last = period >= FOOTBALL_HALVES;
      // En el cuadro, si termina empatado se definen penales antes de cerrar el partido.
      const done = last && !(match.stage === "KNOCKOUT" && tied);
      await update({
        clockSeconds: elapsed(),
        clockStartedAt: null,
        periodOver: true,
        status: done ? "FINISHED" : "LIVE",
      });
      return { status: "ok" };
    }
    case "goal":
    case "card": {
      if (finished) return reject("El partido terminó. Reabrilo para corregir.");
      if (view.manual) return { status: "manual_result" };
      if (period === 0) return reject("Arrancá el primer tiempo antes de cargar goles o tarjetas.");
      const own = input.action === "goal" && input.ownGoal === true;
      // En un gol en contra el autor es del otro equipo.
      const playerSide: Side = own ? (input.side === "A" ? "B" : "A") : input.side;
      const roster = new Set(football.players[playerSide].map((player) => player.id));
      const playerId = input.playerId ?? null;
      if (input.action === "card" && !playerId) return reject("Elegí a quién le sacaron la tarjeta.");
      if (playerId && !roster.has(playerId)) return reject("Ese jugador no está en la lista de ese equipo.");
      if (playerId && football.sentOff.includes(playerId)) return reject("Ese jugador ya fue expulsado.");
      if (playerId && football.suspended.some((item) => item.playerId === playerId)) {
        return reject("Ese jugador está suspendido para este partido.");
      }
      const assistId = input.action === "goal" && !own ? (input.assistId ?? null) : null;
      if (
        assistId &&
        (!football.players[input.side].some((player) => player.id === assistId) ||
          assistId === playerId ||
          football.suspended.some((item) => item.playerId === assistId))
      ) {
        return reject("La asistencia tiene que ser de otro jugador del mismo equipo.");
      }
      await prisma.$transaction([
        prisma.tournamentMatchEvent.create({
          data: {
            matchId: match.id,
            type: input.action === "card" ? input.color : own ? "OWN_GOAL" : "GOAL",
            side: input.side,
            playerId,
            assistId,
            period,
            second: elapsed(),
          },
        }),
        prisma.tournamentMatch.update({ where: { id: match.id }, data: { scoreUpdatedAt: now } }),
      ]);
      return { status: "ok" };
    }
    case "undo":
    case "delete_event": {
      if (finished) return reject("El partido terminó. Reabrilo para corregir.");
      const events = match.events ?? [];
      const target =
        input.action === "undo"
          ? events.at(-1)
          : events.find((event) => event.id === input.eventId);
      if (!target) return input.action === "undo" ? reject("No hay nada para deshacer.") : { status: "not_found" };
      await prisma.$transaction([
        prisma.tournamentMatchEvent.delete({ where: { id: target.id } }),
        prisma.tournamentMatch.update({ where: { id: match.id }, data: { scoreUpdatedAt: now } }),
      ]);
      return { status: "ok" };
    }
    case "penalties": {
      if (match.stage !== "KNOCKOUT") return reject("En la zona el empate vale 1 punto: no hay penales.");
      if (!(period >= FOOTBALL_HALVES && periodOver) || finished) return reject("Los penales van al terminar el segundo tiempo.");
      if (!tied) return reject("El partido no terminó empatado.");
      if (input.a === input.b) return reject("En los penales tiene que haber un ganador.");
      await update({ penaltiesA: input.a, penaltiesB: input.b, status: "FINISHED" });
      return { status: "ok" };
    }
    case "manual_goals": {
      const penalties =
        input.a === input.b && match.stage === "KNOCKOUT"
          ? input.penaltiesA != null && input.penaltiesB != null && input.penaltiesA !== input.penaltiesB
            ? { penaltiesA: input.penaltiesA, penaltiesB: input.penaltiesB }
            : null
          : { penaltiesA: null, penaltiesB: null };
      if (!penalties) return reject("Si terminó empatado, cargá los penales (con un ganador).");
      await update({
        manualSets: [{ a: input.a, b: input.b }],
        ...penalties,
        status: "FINISHED",
        clockStartedAt: null,
        clockSeconds: running ? elapsed() : match.clockSeconds,
      });
      return { status: "ok" };
    }
    case "reopen": {
      if (!finished) return { status: "ok" };
      await update({
        status: period > 0 || (match.events ?? []).length > 0 ? "LIVE" : "PENDING",
        manualSets: Prisma.DbNull,
        penaltiesA: null,
        penaltiesB: null,
      });
      return { status: "ok" };
    }
    case "reset": {
      await prisma.$transaction([
        prisma.tournamentMatchEvent.deleteMany({ where: { matchId: match.id } }),
        prisma.tournamentMatch.update({
          where: { id: match.id },
          data: {
            status: "PENDING",
            manualSets: Prisma.DbNull,
            penaltiesA: null,
            penaltiesB: null,
            period: 0,
            periodOver: false,
            clockSeconds: 0,
            clockStartedAt: null,
            winner: null,
            scoreUpdatedAt: now,
          },
        }),
      ]);
      return { status: "ok" };
    }
    default:
      return reject("Esa acción no corresponde a un partido de fútbol.");
  }
}

type ScorerTeam = {
  id: string;
  teamName?: string | null;
  player1Name: string;
  player2Name: string;
  players: { id: string; name: string }[];
};

/** Goleadores y asistidores del torneo (vacío en pádel). */
export function tournamentScorers(
  categories: readonly { teams: readonly ScorerTeam[] }[],
  matches: readonly { events?: readonly FootballEvent[] }[]
) {
  const players = new Map(
    categories.flatMap((category) =>
      category.teams.flatMap((team) =>
        team.players.map((player) => [player.id, { name: player.name, team: team.teamName || team.player1Name }] as const)
      )
    )
  );
  if (players.size === 0) return [];
  return scorerTable(
    matches.flatMap((match) => match.events ?? []),
    players
  );
}

/** Tarjetas de todo el torneo por jugador (para la lista de buena fe del panel). */
export function cardTotals(matches: readonly { events?: readonly FootballEvent[] }[]) {
  const totals = new Map<string, { yellows: number; reds: number }>();
  for (const match of matches) {
    const { players } = cardsByPlayer(match.events ?? []);
    for (const [playerId, cards] of players) {
      const row = totals.get(playerId) ?? { yellows: 0, reds: 0 };
      row.yellows += cards.sentOff && cards.yellows >= 2 ? 0 : cards.yellows;
      row.reds += cards.sentOff ? 1 : 0;
      totals.set(playerId, row);
    }
  }
  return totals;
}

const digits = (value: string) => value.replace(/\D/g, "");

/** Inscripción pública de un equipo de fútbol con su lista de buena fe. */
export async function registerFootballTeam(
  tournamentId: string,
  input: RegisterFootballTeamInput
): Promise<RegisterTeamResult | { status: "duplicate_name" } | { status: "duplicate_dni"; dni: string }> {
  return prisma.$transaction(async (tx) => {
    const category = await tx.tournamentCategory.findFirst({
      where: { id: input.categoryId, tournamentId },
      include: {
        tournament: { select: { status: true, askAvailability: true, startDate: true, endDate: true } },
        teams: { select: { teamName: true, player1Phone: true, players: { select: { dni: true } } } },
      },
    });

    if (!category) return { status: "not_found" };
    if (category.tournament.status !== "REGISTRATION") return { status: "closed" };
    if (category.teams.length >= category.maxTeams) return { status: "full" };

    if (category.teams.some((team) => digits(team.player1Phone) === digits(input.captainPhone))) {
      return { status: "duplicate" };
    }
    const name = input.teamName.trim().toLowerCase();
    if (category.teams.some((team) => (team.teamName ?? "").trim().toLowerCase() === name)) {
      return { status: "duplicate_name" };
    }
    const taken = new Set(category.teams.flatMap((team) => team.players.map((player) => player.dni)));
    const repeated = input.players.find((player) => taken.has(player.dni));
    if (repeated) return { status: "duplicate_dni", dni: repeated.dni };

    const days = category.tournament.askAvailability
      ? (input.availability?.days ?? []).filter(
          (day) =>
            day.date >= fromDbDate(category.tournament.startDate) && day.date <= fromDbDate(category.tournament.endDate)
        )
      : null;
    if (days && days.length === 0) return { status: "no_days" };

    const team = await tx.tournamentTeam.create({
      data: {
        categoryId: category.id,
        teamName: input.teamName.trim(),
        player1Name: input.captainName,
        player1Phone: input.captainPhone,
        player2Name: "",
        player2Phone: "",
        availability: days ? { days } : Prisma.DbNull,
        players: { create: input.players },
      },
    });
    return {
      status: "ok",
      team: { id: team.id, name: team.teamName ?? "", category: category.name, price: category.price },
    };
  });
}

export type AddPlayerResult = "ok" | "not_found" | "full" | "duplicate_dni";

/** Suma un jugador a la lista de buena fe desde el panel (hasta 14). */
export async function addPlayer(businessId: string, teamId: string, input: FootballPlayerInput): Promise<AddPlayerResult> {
  const team = await prisma.tournamentTeam.findFirst({
    where: { id: teamId, category: { tournament: { businessId, sport: "FOOTBALL" } } },
    select: { id: true, categoryId: true, _count: { select: { players: true } } },
  });
  if (!team) return "not_found";
  if (team._count.players >= MAX_PLAYERS) return "full";
  const repeated = await prisma.tournamentPlayer.findFirst({
    where: { dni: input.dni, team: { categoryId: team.categoryId } },
    select: { id: true },
  });
  if (repeated) return "duplicate_dni";

  await prisma.tournamentPlayer.create({ data: { ...input, teamId } });
  return "ok";
}

export type RemovePlayerResult = "ok" | "not_found" | "has_events";

/** Quita un jugador de la lista. Si ya tiene goles o tarjetas cargados, no. */
export async function removePlayer(businessId: string, playerId: string): Promise<RemovePlayerResult> {
  const player = await prisma.tournamentPlayer.findFirst({
    where: { id: playerId, team: { category: { tournament: { businessId } } } },
    select: { id: true, _count: { select: { goals: true, assists: true } } },
  });
  if (!player) return "not_found";
  if (player._count.goals + player._count.assists > 0) return "has_events";

  await prisma.tournamentPlayer.delete({ where: { id: playerId } });
  return "ok";
}

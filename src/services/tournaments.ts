import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { hasFeature } from "../lib/plans";
import { prisma } from "../lib/prisma";
import type { CreateTournamentInput, RegisterTeamInput } from "../contracts/tournament.contract";
import { argentinaDayRange, fromDbDate, toDbDate } from "./court-hours";
import {
  blockedBy,
  matchTitle,
  resolveCategory,
  type ResultMatch,
  type ResultTeam,
} from "./tournament-results";
import { DEFAULT_RULES, manualSetsError, manualWinner, scoreFromPoints, trimPointLog, type ScoreRules, type Side } from "./tournament-score";
import {
  MATCH_SLOT_MINUTES,
  scheduleMatches,
  scheduleWarnings,
  type ScheduleSlot,
  type TeamAvailability,
  type TeamBusy,
} from "./tournament-schedule";
import { cardTotals, scoreFootballMatch, tournamentScorers, type FootballScoreInput } from "./tournament-football-db";
import type { FootballRules } from "./tournament-football";
import {
  buildKnockout,
  drawGroups,
  formatOptions,
  MIN_TEAMS,
  roundRobin,
  type GroupSize,
} from "./tournament-fixture";
import { fixtureTeamName } from "./tournament-names";

/** Nombre de la pareja ("Pérez / Gómez") o del equipo de fútbol. */
export function teamName(team: { player1Name: string; player2Name: string; teamName?: string | null }) {
  return team.teamName || `${team.player1Name} / ${team.player2Name}`;
}

/** Equipos de una categoría (ordenados por inscripción) con su nombre corto para los cuadros. */
function withFixtureNames<T extends { player1Name: string; player2Name: string; teamName?: string | null }>(
  teams: readonly T[]
) {
  return teams.map((team, index) => ({ ...team, name: fixtureTeamName(team, index + 1) }));
}

function addDays(date: string, days: number) {
  const value = toDbDate(date);
  value.setUTCDate(value.getUTCDate() + days);
  return fromDbDate(value);
}

const MATCH_SELECT = {
  id: true,
  categoryId: true,
  stage: true,
  groupLabel: true,
  round: true,
  position: true,
  teamAId: true,
  teamBId: true,
  slotALabel: true,
  slotBLabel: true,
  status: true,
  pointLog: true,
  manualSets: true,
  scoreUpdatedAt: true,
  firstServer: true,
  clockSeconds: true,
  clockStartedAt: true,
  staffId: true,
  startTime: true,
  endTime: true,
  period: true,
  periodOver: true,
  penaltiesA: true,
  penaltiesB: true,
  events: {
    orderBy: { createdAt: "asc" as const },
    select: { id: true, type: true, side: true, playerId: true, assistId: true, period: true, second: true },
  },
} as const;

/** Lo que se pide de cada equipo para resolver resultados (con su lista de buena fe). */
const TEAM_RESULT_SELECT = {
  id: true,
  player1Name: true,
  player2Name: true,
  teamName: true,
  groupLabel: true,
  players: { orderBy: { createdAt: "asc" as const }, select: { id: true, name: true, number: true } },
} as const;

/** Zonas primero (por zona y orden), después el cuadro de la ronda más grande a la final. */
const MATCH_ORDER = [
  { stage: "asc" as const },
  { groupLabel: "asc" as const },
  { round: "desc" as const },
  { position: "asc" as const },
];

function rulesOf(tournament: { goldenPoint: boolean; superTiebreak: boolean }): ScoreRules {
  return { ...DEFAULT_RULES, goldenPoint: tournament.goldenPoint, superTiebreak: tournament.superTiebreak };
}

type SportFields = { sport: "PADEL" | "FOOTBALL"; halfMinutes: number; yellowsForSuspension: number };

/** Reglas de fútbol del torneo, o null si es de pádel. */
export function footballRulesOf(tournament: SportFields): FootballRules | null {
  return tournament.sport === "FOOTBALL"
    ? { halfMinutes: tournament.halfMinutes, yellowsForSuspension: tournament.yellowsForSuspension }
    : null;
}

/** Marcadores, tablas y cuadro de cada categoría, con cancha y avisos de horario. */
export function resolveTournament(
  tournament: { goldenPoint: boolean; superTiebreak: boolean } & SportFields,
  categories: { id: string; teams: (ResultTeam & { availability?: unknown })[] }[],
  matches: ResultMatch[],
  courts: { id: string; name: string }[] = []
) {
  const rules = rulesOf(tournament);
  const football = footballRulesOf(tournament);
  const courtNames = new Map(courts.map((court) => [court.id, court.name]));
  const availability = new Map(
    categories.flatMap((category) => category.teams.map((team) => [team.id, parseAvailability(team.availability)]))
  );
  const byCategory = new Map(
    categories.map((category) => [
      category.id,
      resolveCategory(
        category.teams,
        matches.filter((match) => match.categoryId === category.id),
        rules,
        football
      ),
    ])
  );
  const views = matches.map(
    (match) => byCategory.get(match.categoryId)!.matches.find((view) => view.id === match.id)!
  );
  const scheduled = views.flatMap((view) =>
    view.startTime && view.endTime
      ? [
          {
            id: view.id,
            start: new Date(view.startTime),
            end: new Date(view.endTime),
            teamIds: [view.teamAId, view.teamBId].filter((id): id is string => !!id),
          },
        ]
      : []
  );

  return {
    matches: views.map((view) => {
      if (!view.startTime || !view.endTime) return view;
      const teams = [
        view.teamAId ? { id: view.teamAId, name: view.sideA } : null,
        view.teamBId ? { id: view.teamBId, name: view.sideB } : null,
      ].filter((team): team is { id: string; name: string } => team !== null);
      return {
        ...view,
        court: (view.staffId && courtNames.get(view.staffId)) || null,
        warnings: scheduleWarnings(
          { id: view.id, start: new Date(view.startTime), end: new Date(view.endTime), teams },
          scheduled,
          availability
        ),
      };
    }),
    tablesByCategory: new Map([...byCategory].map(([id, result]) => [id, result.tables])),
  };
}

export function parseAvailability(value: unknown): TeamAvailability | null {
  if (!value || typeof value !== "object" || !Array.isArray((value as TeamAvailability).days)) return null;
  const days = (value as TeamAvailability).days.filter(
    (day) => typeof day?.date === "string" && Number.isInteger(day?.fromMinute)
  );
  return { days };
}

/** Torneos del negocio, el más próximo primero, con inscriptos y cupo total. */
export async function listTournaments(businessId: string) {
  const tournaments = await prisma.tournament.findMany({
    where: { businessId },
    orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      name: true,
      startDate: true,
      endDate: true,
      status: true,
      sport: true,
      categories: { select: { maxTeams: true, _count: { select: { teams: true } } } },
    },
  });

  return tournaments.map(({ categories, startDate, endDate, ...tournament }) => ({
    ...tournament,
    startDate: fromDbDate(startDate),
    endDate: fromDbDate(endDate),
    teams: categories.reduce((total, category) => total + category._count.teams, 0),
    maxTeams: categories.reduce((total, category) => total + category.maxTeams, 0),
  }));
}

/** Hoy en Argentina, YYYY-MM-DD. */
function argentinaToday(now = new Date()) {
  return new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export type PublicTournamentListItem = {
  id: string;
  name: string;
  sport: "PADEL" | "FOOTBALL";
  startDate: string;
  endDate: string;
  registrationOpen: boolean;
  categories: string[];
  liveMatches: number;
  when: "live" | "upcoming" | "finished";
};

/**
 * Lista pública de torneos de un negocio (página /torneos): en juego primero,
 * después los próximos (el más cercano arriba) y al final los terminados.
 */
export async function listPublicTournaments(slug: string) {
  const business = await prisma.business.findFirst({
    where: { slug, suspendedAt: null },
    select: { id: true, name: true, plan: true, logoUrl: true },
  });
  if (!business || !hasFeature(business.plan, "tournaments")) return null;

  const tournaments = await prisma.tournament.findMany({
    where: { businessId: business.id },
    orderBy: [{ startDate: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      sport: true,
      startDate: true,
      endDate: true,
      status: true,
      categories: { orderBy: { createdAt: "asc" }, select: { name: true } },
      _count: { select: { matches: { where: { status: "LIVE" } } } },
    },
  });

  const today = argentinaToday();
  const items: PublicTournamentListItem[] = tournaments.map((tournament) => {
    const startDate = fromDbDate(tournament.startDate);
    const endDate = fromDbDate(tournament.endDate);
    const liveMatches = tournament._count.matches;
    const when = liveMatches > 0 || (startDate <= today && endDate >= today) ? "live" : startDate > today ? "upcoming" : "finished";
    return {
      id: tournament.id,
      name: tournament.name,
      sport: tournament.sport,
      startDate,
      endDate,
      registrationOpen: tournament.status === "REGISTRATION",
      categories: tournament.categories.map((category) => category.name),
      liveMatches,
      when,
    };
  });

  const rank = { live: 0, upcoming: 1, finished: 2 } as const;
  items.sort((a, b) => {
    if (a.when !== b.when) return rank[a.when] - rank[b.when];
    // Terminados: el más reciente arriba.
    return a.when === "finished" ? b.endDate.localeCompare(a.endDate) : a.startDate.localeCompare(b.startDate);
  });

  return { business: { name: business.name, logoUrl: business.logoUrl }, tournaments: items };
}

export type CreateTournamentResult =
  | { status: "ok"; id: string; conflictingAppointments: number }
  | { status: "invalid_courts" };

export async function createTournament(
  businessId: string,
  input: CreateTournamentInput
): Promise<CreateTournamentResult> {
  const courtIds = [...new Set(input.courtIds)];
  const courts = await prisma.staff.count({ where: { businessId, active: true, id: { in: courtIds } } });
  if (courts !== courtIds.length) return { status: "invalid_courts" };

  const tournament = await prisma.tournament.create({
    data: {
      businessId,
      name: input.name,
      description: input.description || null,
      startDate: toDbDate(input.startDate),
      endDate: toDbDate(input.endDate),
      dayStartMinute: input.dayStart,
      dayEndMinute: input.dayEnd,
      goldenPoint: input.goldenPoint,
      superTiebreak: input.superTiebreak,
      askAvailability: input.askAvailability,
      sport: input.sport,
      halfMinutes: input.halfMinutes,
      yellowsForSuspension: input.yellowsForSuspension,
      courts: { create: courtIds.map((staffId) => ({ staffId })) },
      // Fútbol: una sola categoría por torneo.
      categories: { create: input.sport === "FOOTBALL" ? input.categories.slice(0, 1) : input.categories },
    },
    select: { id: true },
  });

  const conflictingAppointments = await countConflictingAppointments(tournament.id);
  return { status: "ok", id: tournament.id, conflictingAppointments };
}

/** Días del torneo, "YYYY-MM-DD", del primero al último. */
function tournamentDays(startDate: Date, endDate: Date) {
  const days: string[] = [];
  for (let date = fromDbDate(startDate); date <= fromDbDate(endDate); date = addDays(date, 1)) days.push(date);
  return days;
}

/**
 * Reservas (no canceladas) que ya estaban en las canchas y la franja del
 * torneo. No se cancelan solas: se avisa para que el negocio las mueva.
 */
export async function countConflictingAppointments(tournamentId: string) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
    select: {
      startDate: true,
      endDate: true,
      dayStartMinute: true,
      dayEndMinute: true,
      courts: { select: { staffId: true } },
    },
  });
  if (!tournament) return 0;

  return prisma.appointment.count({
    where: {
      staffId: { in: tournament.courts.map((court) => court.staffId) },
      status: { not: "CANCELLED" },
      OR: tournamentDays(tournament.startDate, tournament.endDate).map((date) => {
        const block = argentinaDayRange(date, tournament.dayStartMinute, tournament.dayEndMinute);
        return { startTime: { lt: block.end }, endTime: { gt: block.start } };
      }),
    },
  });
}

/** Todo el torneo para el panel: categorías, parejas con teléfono y pago, y fixture. */
export async function getTournamentForAdmin(businessId: string, tournamentId: string) {
  const tournament = await prisma.tournament.findFirst({
    where: { id: tournamentId, businessId },
    include: {
      courts: { select: { staff: { select: { id: true, name: true } } } },
      categories: {
        orderBy: { createdAt: "asc" },
        include: {
          teams: {
            orderBy: { createdAt: "asc" },
            include: { players: { orderBy: { createdAt: "asc" } } },
          },
        },
      },
      matches: { orderBy: MATCH_ORDER, select: MATCH_SELECT },
    },
  });

  if (!tournament) return null;

  const results = resolveTournament(
    tournament,
    tournament.categories.map((category) => ({
      id: category.id,
      teams: category.teams.map((team, index) => ({
        id: team.id,
        name: fixtureTeamName(team, index + 1),
        groupLabel: team.groupLabel,
        availability: team.availability,
        players: team.players,
      })),
    })),
    tournament.matches,
    tournament.courts.map(({ staff }) => staff)
  );

  const scorerTokens = new Map(
    (
      await prisma.tournamentMatch.findMany({
        where: { tournamentId: tournament.id, scorerToken: { not: null } },
        select: { id: true, scorerToken: true },
      })
    ).map((match) => [match.id, match.scorerToken])
  );

  const cards = cardTotals(tournament.matches);

  return {
    id: tournament.id,
    askAvailability: tournament.askAvailability,
    name: tournament.name,
    description: tournament.description,
    status: tournament.status,
    goldenPoint: tournament.goldenPoint,
    superTiebreak: tournament.superTiebreak,
    sport: tournament.sport,
    halfMinutes: tournament.halfMinutes,
    yellowsForSuspension: tournament.yellowsForSuspension,
    scorers: tournamentScorers(tournament.categories, tournament.matches),
    startDate: fromDbDate(tournament.startDate),
    endDate: fromDbDate(tournament.endDate),
    dayStartMinute: tournament.dayStartMinute,
    dayEndMinute: tournament.dayEndMinute,
    courts: tournament.courts.map(({ staff }) => staff).sort((left, right) => left.name.localeCompare(right.name)),
    categories: tournament.categories.map((category) => ({
      id: category.id,
      name: category.name,
      maxTeams: category.maxTeams,
      price: category.price,
      groupSize: category.groupSize,
      qualifiersPerGroup: category.qualifiersPerGroup,
      hasFixture: tournament.matches.some((match) => match.categoryId === category.id),
      formatOptions: formatOptions(category.teams.length),
      tables: results.tablesByCategory.get(category.id) ?? [],
      teams: category.teams.map((team) => ({
        id: team.id,
        name: teamName(team),
        player1Name: team.player1Name,
        player1Phone: team.player1Phone,
        player2Name: team.player2Name,
        player2Phone: team.player2Phone,
        paid: team.paid,
        player1Paid: team.player1Paid,
        player2Paid: team.player2Paid,
        groupLabel: team.groupLabel,
        availability: parseAvailability(team.availability),
        teamName: team.teamName,
        players: team.players.map((player) => ({
          id: player.id,
          name: player.name,
          dni: player.dni,
          number: player.number,
          yellows: cards.get(player.id)?.yellows ?? 0,
          reds: cards.get(player.id)?.reds ?? 0,
        })),
        createdAt: team.createdAt.toISOString(),
      })),
    })),
    matches: results.matches.map((match) => ({ ...match, scorerToken: scorerTokens.get(match.id) ?? null })),
    conflictingAppointments: await countConflictingAppointments(tournament.id),
  };
}

export async function deleteTournament(businessId: string, tournamentId: string) {
  const { count } = await prisma.tournament.deleteMany({ where: { id: tournamentId, businessId } });
  return count > 0;
}

/** Torneo para la página pública: sin teléfonos. Null si no existe o el negocio no tiene torneos. */
export async function getPublicTournament(slug: string, tournamentId: string) {
  const tournament = await prisma.tournament.findFirst({
    where: { id: tournamentId, business: { slug, suspendedAt: null } },
    include: {
      business: { select: { name: true, slug: true, plan: true, logoUrl: true } },
      courts: { select: { staff: { select: { id: true, name: true } } } },
      categories: {
        orderBy: { createdAt: "asc" },
        include: {
          teams: { orderBy: { createdAt: "asc" }, select: TEAM_RESULT_SELECT },
        },
      },
      matches: { orderBy: MATCH_ORDER, select: MATCH_SELECT },
    },
  });

  if (!tournament) return null;

  const results = resolveTournament(
    tournament,
    tournament.categories.map((category) => ({
      id: category.id,
      teams: withFixtureNames(category.teams),
    })),
    tournament.matches,
    tournament.courts.map(({ staff }) => staff)
  );

  return {
    business: tournament.business,
    tournament: {
      id: tournament.id,
      name: tournament.name,
      description: tournament.description,
      status: tournament.status,
      startDate: fromDbDate(tournament.startDate),
      endDate: fromDbDate(tournament.endDate),
      dayStartMinute: tournament.dayStartMinute,
      dayEndMinute: tournament.dayEndMinute,
      askAvailability: tournament.askAvailability,
      sport: tournament.sport,
      halfMinutes: tournament.halfMinutes,
      scorers: tournamentScorers(tournament.categories, tournament.matches),
      categories: tournament.categories.map((category) => ({
        id: category.id,
        name: category.name,
        price: category.price,
        maxTeams: category.maxTeams,
        spotsLeft: Math.max(0, category.maxTeams - category.teams.length),
        qualifiersPerGroup: category.qualifiersPerGroup,
        teams: category.teams.map((team) => ({
          name: teamName(team),
          groupLabel: team.groupLabel,
          players: team.players.length,
        })),
        tables: results.tablesByCategory.get(category.id) ?? [],
      })),
      matches: results.matches,
    },
  };
}

export type RegisterTeamResult =
  | { status: "ok"; team: { id: string; name: string; category: string; price: number } }
  | { status: "not_found" }
  | { status: "closed" }
  | { status: "full" }
  | { status: "duplicate" }
  | { status: "no_days" };

/** Inscripción pública de una pareja. */
export async function registerTeam(
  tournamentId: string,
  input: RegisterTeamInput,
  options: { organizer?: boolean } = {}
): Promise<RegisterTeamResult> {
  const digits = (value: string) => value.replace(/\D/g, "");

  return prisma.$transaction(async (tx) => {
    const category = await tx.tournamentCategory.findFirst({
      where: { id: input.categoryId, tournamentId },
      include: {
        tournament: { select: { status: true, askAvailability: true, startDate: true, endDate: true } },
        teams: { select: { player1Phone: true, player2Phone: true } },
      },
    });

    if (!category) return { status: "not_found" };
    // El organizador puede sumar parejas tarde (con la inscripción cerrada o el cupo lleno):
    // quedan "sin zona" hasta que las agregue a una zona desde el panel.
    if (!options.organizer) {
      if (category.tournament.status !== "REGISTRATION") return { status: "closed" };
      if (category.teams.length >= category.maxTeams) return { status: "full" };
    }

    // El organizador puede repetir o dejar vacío el teléfono (parejas anotadas en persona).
    if (!options.organizer) {
      const newPhones = [digits(input.player1Phone), digits(input.player2Phone)].filter(Boolean);
      const taken = category.teams.some((team) =>
        [digits(team.player1Phone), digits(team.player2Phone)].some((phone) => phone && newPhones.includes(phone))
      );
      if (taken) return { status: "duplicate" };
    }

    const { availability, ...teamInput } = input;
    // Solo se guarda si el torneo la pide, y solo días del torneo.
    const days = category.tournament.askAvailability
      ? (availability?.days ?? []).filter(
          (day) =>
            day.date >= fromDbDate(category.tournament.startDate) && day.date <= fromDbDate(category.tournament.endDate)
        )
      : null;
    // El organizador puede anotar sin días (la pareja se anotó en persona).
    if (days && days.length === 0 && !options.organizer) return { status: "no_days" };

    const team = await tx.tournamentTeam.create({
      data: { ...teamInput, availability: days && days.length > 0 ? { days } : Prisma.DbNull },
    });
    return {
      status: "ok",
      team: { id: team.id, name: teamName(team), category: category.name, price: category.price },
    };
  });
}

export async function setTeamPaid(businessId: string, teamId: string, paid: boolean) {
  const team = await prisma.tournamentTeam.findFirst({
    where: { id: teamId, category: { tournament: { businessId } } },
    select: { id: true },
  });
  if (!team) return false;

  // Marcar la pareja entera también marca a los dos jugadores.
  await prisma.tournamentTeam.update({
    where: { id: teamId },
    data: { paid, paidAt: paid ? new Date() : null, player1Paid: paid, player2Paid: paid },
  });
  return true;
}

/** Pádel: marca el pago de un jugador. La pareja figura paga cuando pagaron los dos. */
export async function setPlayerPaid(businessId: string, teamId: string, player: 1 | 2, paid: boolean) {
  const team = await prisma.tournamentTeam.findFirst({
    where: { id: teamId, category: { tournament: { businessId } } },
    select: { id: true, player1Paid: true, player2Paid: true, paidAt: true },
  });
  if (!team) return false;

  const player1Paid = player === 1 ? paid : team.player1Paid;
  const player2Paid = player === 2 ? paid : team.player2Paid;
  const both = player1Paid && player2Paid;
  await prisma.tournamentTeam.update({
    where: { id: teamId },
    data: { player1Paid, player2Paid, paid: both, paidAt: both ? (team.paidAt ?? new Date()) : null },
  });
  return true;
}

export type DeleteTeamResult = "ok" | "not_found" | "has_fixture";

/** Da de baja una pareja. Con el fixture de su categoría armado, primero hay que borrarlo. */
export async function deleteTeam(businessId: string, teamId: string): Promise<DeleteTeamResult> {
  const team = await prisma.tournamentTeam.findFirst({
    where: { id: teamId, category: { tournament: { businessId } } },
    select: { id: true, category: { select: { _count: { select: { matches: true } } } } },
  });
  if (!team) return "not_found";
  if (team.category._count.matches > 0) return "has_fixture";

  await prisma.tournamentTeam.delete({ where: { id: teamId } });
  return "ok";
}

/** Cambia los jugadores o teléfonos de una pareja. Los cuadros y marcadores leen el nombre de acá. */
export async function updateTeamPlayers(
  businessId: string,
  teamId: string,
  data: { player1Name: string; player1Phone: string; player2Name: string; player2Phone: string }
) {
  const { count } = await prisma.tournamentTeam.updateMany({
    where: { id: teamId, category: { tournament: { businessId } } },
    data,
  });
  return count > 0;
}

export type SwapTeamsResult =
  | { status: "ok" }
  | { status: "not_found" }
  | { status: "same_group" }
  | { status: "played"; team: string };

/**
 * Intercambia de zona dos parejas de la misma categoría: cada una toma el
 * lugar de la otra en sus partidos de zona (con sus horarios). Solo si
 * ninguna de las dos jugó todavía un partido de zona.
 */
export async function swapTeamGroups(businessId: string, teamId: string, otherId: string): Promise<SwapTeamsResult> {
  const teams = await prisma.tournamentTeam.findMany({
    where: { id: { in: [teamId, otherId] }, category: { tournament: { businessId } } },
    select: { id: true, categoryId: true, groupLabel: true, player1Name: true, player2Name: true },
  });
  const team = teams.find((item) => item.id === teamId);
  const other = teams.find((item) => item.id === otherId);
  if (!team || !other || team.categoryId !== other.categoryId || !team.groupLabel || !other.groupLabel) {
    return { status: "not_found" };
  }
  if (team.groupLabel === other.groupLabel) return { status: "same_group" };

  const matches = await prisma.tournamentMatch.findMany({
    where: {
      categoryId: team.categoryId,
      stage: "GROUP",
      OR: [{ teamAId: { in: [teamId, otherId] } }, { teamBId: { in: [teamId, otherId] } }],
    },
    select: { id: true, teamAId: true, teamBId: true, status: true, pointLog: true, manualSets: true },
  });
  const started = matches.find((match) => match.status !== "PENDING" || match.pointLog !== "" || match.manualSets !== null);
  if (started) {
    const who = [team, other].find((item) => item.id === started.teamAId || item.id === started.teamBId)!;
    return { status: "played", team: teamName(who) };
  }

  const swap = (id: string | null) => (id === teamId ? otherId : id === otherId ? teamId : id);
  await prisma.$transaction([
    prisma.tournamentTeam.update({ where: { id: teamId }, data: { groupLabel: other.groupLabel } }),
    prisma.tournamentTeam.update({ where: { id: otherId }, data: { groupLabel: team.groupLabel } }),
    ...matches.map((match) =>
      prisma.tournamentMatch.update({
        where: { id: match.id },
        data: { teamAId: swap(match.teamAId), teamBId: swap(match.teamBId) },
      })
    ),
  ]);
  return { status: "ok" };
}

export async function setRegistrationOpen(businessId: string, tournamentId: string, open: boolean) {
  const tournament = await prisma.tournament.findFirst({
    where: { id: tournamentId, businessId },
    select: { id: true },
  });
  if (!tournament) return "not_found" as const;
  // Con fixture armado también se puede reabrir: las parejas nuevas quedan
  // "sin zona" y el organizador las ubica a mano (setTeamGroup).

  await prisma.tournament.update({
    where: { id: tournamentId },
    data: { status: open ? "REGISTRATION" : "CLOSED" },
  });
  return "ok" as const;
}

/** Borra el fixture de una categoría para volver a armarlo. */
export async function clearFixture(businessId: string, categoryId: string) {
  const category = await prisma.tournamentCategory.findFirst({
    where: { id: categoryId, tournament: { businessId } },
    select: { id: true },
  });
  if (!category) return false;

  await prisma.$transaction([
    prisma.tournamentMatch.deleteMany({ where: { categoryId } }),
    prisma.tournamentTeam.updateMany({ where: { categoryId }, data: { groupLabel: null } }),
  ]);
  return true;
}

export type GenerateFixtureResult =
  | { status: "ok"; matches: number }
  | { status: "not_found" }
  | { status: "registration_open" }
  | { status: "not_enough_teams" }
  | { status: "invalid_format" };

/**
 * Arma el fixture de una categoría con el formato elegido (tamaño de zona y
 * cuántas pasan): sortea las zonas, arma el todos contra todos y el cuadro.
 * Reemplaza el fixture anterior de esa categoría si había uno.
 */
export async function generateFixture(
  businessId: string,
  categoryId: string,
  format: { groupSize: GroupSize; qualifiersPerGroup: number },
  random?: () => number
): Promise<GenerateFixtureResult> {
  const category = await prisma.tournamentCategory.findFirst({
    where: { id: categoryId, tournament: { businessId } },
    include: {
      tournament: { select: { id: true, status: true } },
      teams: { orderBy: { createdAt: "asc" }, select: { id: true } },
    },
  });

  if (!category) return { status: "not_found" };
  if (category.tournament.status === "REGISTRATION") return { status: "registration_open" };
  if (category.teams.length < MIN_TEAMS) return { status: "not_enough_teams" };

  const valid = formatOptions(category.teams.length).some(
    (option) => option.groupSize === format.groupSize && option.qualifiersPerGroup === format.qualifiersPerGroup
  );
  if (!valid) return { status: "invalid_format" };

  const groups = drawGroups(
    category.teams.map((team) => team.id),
    format.groupSize,
    random
  );
  const base = { tournamentId: category.tournament.id, categoryId };
  const matches = [
    ...groups.flatMap((group) =>
      roundRobin(group).map((match) => ({
        ...base,
        stage: "GROUP" as const,
        groupLabel: match.groupLabel,
        position: match.position,
        teamAId: match.teamAId,
        teamBId: match.teamBId,
      }))
    ),
    ...buildKnockout(groups, format.qualifiersPerGroup).map((match) => ({
      ...base,
      stage: "KNOCKOUT" as const,
      round: match.round,
      position: match.position,
      slotALabel: match.slotALabel,
      slotBLabel: match.slotBLabel,
    })),
  ];

  await prisma.$transaction(async (tx) => {
    await tx.tournamentMatch.deleteMany({ where: { categoryId } });
    await tx.tournamentTeam.updateMany({ where: { categoryId }, data: { groupLabel: null } });
    for (const group of groups) {
      await tx.tournamentTeam.updateMany({ where: { id: { in: group.teamIds } }, data: { groupLabel: group.label } });
    }
    await tx.tournamentCategory.update({
      where: { id: categoryId },
      data: { groupSize: format.groupSize, qualifiersPerGroup: format.qualifiersPerGroup },
    });
    await tx.tournamentMatch.createMany({ data: matches });
  });

  return { status: "ok", matches: matches.length };
}

export type SetTeamGroupResult =
  | { status: "ok"; created: number; removed: number; knockout: "rebuilt" | "kept_started" }
  | { status: "not_found" }
  | { status: "no_fixture" }
  | { status: "same_group" }
  | { status: "played" };

/**
 * Pone una pareja en la zona que elija el organizador (existente, nueva o
 * "sin zona", con null), con el fixture ya armado. Se borran sus partidos de
 * zona sin jugar y se crean los nuevos contra cada pareja de la zona destino.
 * Si ya tiene un partido de zona con marcador, no se mueve. Si el cuadro
 * todavía no empezó, se rearma con las zonas que queden.
 */
export async function setTeamGroup(
  businessId: string,
  teamId: string,
  target: string | "new" | null
): Promise<SetTeamGroupResult> {
  const team = await prisma.tournamentTeam.findFirst({
    where: { id: teamId, category: { tournament: { businessId } } },
    select: {
      id: true,
      groupLabel: true,
      category: {
        select: {
          id: true,
          tournamentId: true,
          qualifiersPerGroup: true,
          teams: { select: { id: true, groupLabel: true } },
          matches: {
            select: {
              id: true,
              stage: true,
              groupLabel: true,
              position: true,
              teamAId: true,
              teamBId: true,
              status: true,
              pointLog: true,
              manualSets: true,
            },
          },
        },
      },
    },
  });
  if (!team) return { status: "not_found" };
  const { category } = team;
  if (category.matches.length === 0) return { status: "no_fixture" };

  const hasScore = (match: { status: string; pointLog: string; manualSets: unknown }) =>
    match.status !== "PENDING" || match.pointLog !== "" || match.manualSets !== null;
  const own = category.matches.filter(
    (match) => match.stage === "GROUP" && (match.teamAId === teamId || match.teamBId === teamId)
  );
  if (own.some(hasScore)) return { status: "played" };

  const others = category.teams.filter((item) => item.id !== teamId);
  const labels = [...new Set(others.map((item) => item.groupLabel).filter((label): label is string => !!label))].sort();
  let label: string | null = target;
  if (label === "new") {
    // Siguiente letra libre: A, B, C...
    let code = 65;
    while (labels.includes(String.fromCharCode(code)) || String.fromCharCode(code) === team.groupLabel) code++;
    label = String.fromCharCode(code);
  }
  if (label === team.groupLabel) return { status: "same_group" };

  const rivals = label ? others.filter((item) => item.groupLabel === label).map((item) => item.id) : [];
  const lastPosition = Math.max(
    0,
    ...category.matches.filter((match) => match.stage === "GROUP" && match.groupLabel === label).map((match) => match.position)
  );
  const newMatches = rivals.map((rivalId, index) => ({
    tournamentId: category.tournamentId,
    categoryId: category.id,
    stage: "GROUP" as const,
    groupLabel: label,
    position: lastPosition + index + 1,
    teamAId: rivalId,
    teamBId: teamId,
  }));

  const knockoutStarted = category.matches.some((match) => match.stage === "KNOCKOUT" && hasScore(match));
  const finalLabels = [...new Set([...labels, ...(label ? [label] : [])])].sort();
  const groups = finalLabels
    .map((item) => ({
      label: item,
      teamIds: [...others.filter((other) => other.groupLabel === item).map((other) => other.id), ...(item === label ? [teamId] : [])],
    }))
    .filter((group) => group.teamIds.length > 0);

  await prisma.$transaction(async (tx) => {
    if (own.length) await tx.tournamentMatch.deleteMany({ where: { id: { in: own.map((match) => match.id) } } });
    await tx.tournamentTeam.update({ where: { id: teamId }, data: { groupLabel: label } });
    if (newMatches.length) await tx.tournamentMatch.createMany({ data: newMatches });
    if (!knockoutStarted && groups.length > 0) {
      await tx.tournamentMatch.deleteMany({ where: { categoryId: category.id, stage: "KNOCKOUT" } });
      const plan = buildKnockout(groups, category.qualifiersPerGroup);
      await tx.tournamentMatch.createMany({
        data: plan.map((match) => ({
          tournamentId: category.tournamentId,
          categoryId: category.id,
          stage: "KNOCKOUT" as const,
          round: match.round,
          position: match.position,
          slotALabel: match.slotALabel,
          slotBLabel: match.slotBLabel,
        })),
      });
    }
  });

  return {
    status: "ok",
    created: newMatches.length,
    removed: own.length,
    knockout: knockoutStarted ? "kept_started" : "rebuilt",
  };
}

export type DrawUnzonedResult =
  | { status: "ok"; groups: string[]; matches: number; knockout: "rebuilt" | "kept_started" }
  | { status: "not_found" }
  | { status: "no_fixture" }
  | { status: "not_enough_teams" };

/**
 * Arma zonas nuevas (C, D...) con las parejas que quedaron sin zona, con el
 * fixture ya armado y aunque haya resultados: las zonas existentes no se
 * tocan. Si el cuadro todavía no empezó, se rearma con todas las zonas.
 */
export async function drawUnzonedGroups(
  businessId: string,
  categoryId: string,
  groupSize: 3 | 4,
  random?: () => number
): Promise<DrawUnzonedResult> {
  const category = await prisma.tournamentCategory.findFirst({
    where: { id: categoryId, tournament: { businessId } },
    select: {
      id: true,
      tournamentId: true,
      qualifiersPerGroup: true,
      teams: { orderBy: { createdAt: "asc" }, select: { id: true, groupLabel: true } },
      matches: {
        select: { stage: true, groupLabel: true, status: true, pointLog: true, manualSets: true },
      },
    },
  });
  if (!category) return { status: "not_found" };
  if (category.matches.length === 0) return { status: "no_fixture" };

  const unzoned = category.teams.filter((team) => !team.groupLabel).map((team) => team.id);
  if (unzoned.length < 3) return { status: "not_enough_teams" };

  const used = new Set(category.teams.map((team) => team.groupLabel).filter((label): label is string => !!label));
  const free = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").filter((letter) => !used.has(letter));
  const drawn = drawGroups(unzoned, groupSize, random).map((group, index) => ({ ...group, label: free[index] }));

  const base = { tournamentId: category.tournamentId, categoryId: category.id };
  const groupMatches = drawn.flatMap((group) =>
    roundRobin(group).map((match) => ({
      ...base,
      stage: "GROUP" as const,
      groupLabel: group.label,
      position: match.position,
      teamAId: match.teamAId,
      teamBId: match.teamBId,
    }))
  );

  const hasScore = (match: { status: string; pointLog: string; manualSets: unknown }) =>
    match.status !== "PENDING" || match.pointLog !== "" || match.manualSets !== null;
  const knockoutStarted = category.matches.some((match) => match.stage === "KNOCKOUT" && hasScore(match));
  const allGroups = [
    ...[...used].sort().map((label) => ({
      label,
      teamIds: category.teams.filter((team) => team.groupLabel === label).map((team) => team.id),
    })),
    ...drawn,
  ];

  await prisma.$transaction(async (tx) => {
    for (const group of drawn) {
      await tx.tournamentTeam.updateMany({ where: { id: { in: group.teamIds } }, data: { groupLabel: group.label } });
    }
    await tx.tournamentMatch.createMany({ data: groupMatches });
    if (!knockoutStarted) {
      await tx.tournamentMatch.deleteMany({ where: { categoryId: category.id, stage: "KNOCKOUT" } });
      await tx.tournamentMatch.createMany({
        data: buildKnockout(allGroups, category.qualifiersPerGroup).map((match) => ({
          ...base,
          stage: "KNOCKOUT" as const,
          round: match.round,
          position: match.position,
          slotALabel: match.slotALabel,
          slotBLabel: match.slotBLabel,
        })),
      });
    }
  });

  return {
    status: "ok",
    groups: drawn.map((group) => group.label),
    matches: groupMatches.length,
    knockout: knockoutStarted ? "kept_started" : "rebuilt",
  };
}

export type CourtTournamentBlock = { staffId: string; start: Date; end: Date; label: string };

/**
 * Canchas bloqueadas por torneos en un día (YYYY-MM-DD, horario argentino):
 * cada cancha del torneo, de punta a punta de la franja. Las usa el motor de
 * disponibilidad (no se pueden reservar) y la Agenda (se ven como "Torneo").
 */
export async function listTournamentBlocks(businessId: string, date: string): Promise<CourtTournamentBlock[]> {
  const day = toDbDate(date);
  const tournaments = await prisma.tournament.findMany({
    where: { businessId, startDate: { lte: day }, endDate: { gte: day } },
    select: { name: true, dayStartMinute: true, dayEndMinute: true, courts: { select: { staffId: true } } },
  });

  return tournaments.flatMap((tournament) => {
    const { start, end } = argentinaDayRange(date, tournament.dayStartMinute, tournament.dayEndMinute);
    return tournament.courts.map(({ staffId }) => ({ staffId, start, end, label: tournament.name }));
  });
}

export type ScoreInput =
  | { action: "point"; side: Side }
  | { action: "game"; side: Side }
  | { action: "serve"; side: Side }
  | { action: "clock_start" }
  | { action: "clock_pause" }
  | { action: "undo" }
  | { action: "manual"; sets: { a: number; b: number }[] }
  | { action: "reset" }
  | FootballScoreInput;

type PadelScoreInput = Exclude<ScoreInput, FootballScoreInput>;

const FOOTBALL_ACTIONS = new Set([
  "period_start",
  "period_end",
  "goal",
  "card",
  "delete_event",
  "penalties",
  "manual_goals",
  "reopen",
]);

function isPadelInput(input: ScoreInput): input is PadelScoreInput {
  return !FOOTBALL_ACTIONS.has(input.action);
}

export type ScoreMatchResult =
  | { status: "ok" }
  | { status: "not_found" }
  | { status: "not_ready" }
  | { status: "finished" }
  | { status: "manual_result" }
  | { status: "invalid_result" }
  | { status: "blocked"; by: string }
  /** Fútbol: algo que no se puede hacer en ese momento del partido, con el motivo. */
  | { status: "rejected"; message: string };

/**
 * Carga el marcador de un partido: un punto, deshacer el último, el resultado
 * final a mano o borrar todo. Los partidos que siguen (tabla de la zona,
 * cuadro) se recalculan solos al leer.
 */
export async function scoreMatch(businessId: string, matchId: string, input: ScoreInput): Promise<ScoreMatchResult> {
  return scoreMatchWhere({ id: matchId, tournament: { businessId } }, input);
}

/** Lo mismo que `scoreMatch`, desde el link del partido (sin login). */
export async function scoreMatchByToken(token: string, input: ScoreInput): Promise<ScoreMatchResult> {
  return scoreMatchWhere({ scorerToken: token }, input);
}

async function scoreMatchWhere(where: Prisma.TournamentMatchWhereInput, input: ScoreInput): Promise<ScoreMatchResult> {
  const match = await prisma.tournamentMatch.findFirst({
    where,
    select: {
      ...MATCH_SELECT,
      tournament: {
        select: { goldenPoint: true, superTiebreak: true, sport: true, halfMinutes: true, yellowsForSuspension: true },
      },
      category: {
        select: {
          id: true,
          teams: { orderBy: { createdAt: "asc" }, select: TEAM_RESULT_SELECT },
          matches: { select: MATCH_SELECT },
        },
      },
    },
  });
  if (!match) return { status: "not_found" };

  const rules = rulesOf(match.tournament);
  const football = footballRulesOf(match.tournament);
  const { matches: views } = resolveCategory(
    withFixtureNames(match.category.teams),
    match.category.matches,
    rules,
    football
  );
  const matchId = match.id;
  const view = views.find((item) => item.id === matchId)!;
  if (!view.ready) return { status: "not_ready" };
  if (football) return scoreFootballMatch(match, view, input, blockedBy(match, match.category.matches));
  if (!isPadelInput(input)) return { status: "rejected", message: "Esa acción es para partidos de fútbol." };

  const now = new Date();
  const running = match.clockStartedAt !== null;
  const elapsed = () =>
    match.clockSeconds + (match.clockStartedAt ? Math.round((now.getTime() - match.clockStartedAt.getTime()) / 1000) : 0);

  if (input.action === "clock_start" || input.action === "clock_pause") {
    if (input.action === "clock_start" && !running) {
      // Con el cronómetro andando el partido ya figura "En vivo", aunque todavía no haya puntos.
      const startsLive = match.status === "PENDING" && !view.winner;
      await prisma.tournamentMatch.update({
        where: { id: match.id },
        data: { clockStartedAt: now, ...(startsLive ? { status: "LIVE" as const, scoreUpdatedAt: now } : {}) },
      });
    }
    if (input.action === "clock_pause" && running) {
      await prisma.tournamentMatch.update({
        where: { id: match.id },
        data: { clockSeconds: elapsed(), clockStartedAt: null },
      });
    }
    return { status: "ok" };
  }

  const live = input.action === "point" || input.action === "game" || input.action === "serve";
  const blocking = blockedBy(match, match.category.matches);
  if (blocking && (!live || view.winner)) return { status: "blocked", by: blocking };

  if (input.action === "serve") {
    if (view.manual) return { status: "manual_result" };
    if (view.winner) return { status: "finished" };
    // Se guarda quién sacó primero de forma que ahora saque `side`.
    const withA = scoreFromPoints(match.pointLog, rules, "A").current?.server;
    await prisma.tournamentMatch.update({
      where: { id: matchId },
      data: { firstServer: withA === input.side ? "A" : "B", scoreUpdatedAt: new Date() },
    });
    return { status: "ok" };
  }

  let data: { pointLog: string; manualSets: { a: number; b: number }[] | null; status: "PENDING" | "LIVE" | "FINISHED"; winner: Side | null };

  switch (input.action) {
    case "point":
    case "game": {
      if (view.manual) return { status: "manual_result" };
      if (view.winner) return { status: "finished" };
      const mark = input.action === "point" ? input.side : input.side.toLowerCase();
      const pointLog = trimPointLog(match.pointLog + mark, rules);
      const { winner } = scoreFromPoints(pointLog, rules);
      data = { pointLog, manualSets: null, status: winner ? "FINISHED" : "LIVE", winner };
      break;
    }
    case "undo": {
      if (view.manual) return { status: "manual_result" };
      const pointLog = match.pointLog.slice(0, -1);
      data = { pointLog, manualSets: null, status: pointLog || running || match.clockSeconds > 0 ? "LIVE" : "PENDING", winner: null };
      break;
    }
    case "manual": {
      const problem = manualSetsError(input.sets, rules);
      if (problem) return { status: "rejected", message: problem };
      const winner = manualWinner({ sets: input.sets }, rules);
      if (!winner) return { status: "invalid_result" };
      data = { pointLog: "", manualSets: input.sets, status: "FINISHED", winner };
      break;
    }
    case "reset":
      data = { pointLog: "", manualSets: null, status: "PENDING", winner: null };
      break;
  }
  if (input.action === "reset") {
    await prisma.tournamentMatch.update({ where: { id: matchId }, data: { firstServer: null } });
  }

  // Cronómetro: arranca solo con el primer punto, se frena al terminar y se pone en cero al borrar.
  let clock: { clockSeconds?: number; clockStartedAt?: Date | null } = {};
  if (input.action === "reset") clock = { clockSeconds: 0, clockStartedAt: null };
  else if (data.status === "FINISHED" && running) clock = { clockSeconds: elapsed(), clockStartedAt: null };
  else if (data.status === "LIVE" && !running && match.clockSeconds === 0 && !view.winner) clock = { clockStartedAt: now };

  await prisma.tournamentMatch.update({
    where: { id: matchId },
    data: { ...data, ...clock, manualSets: data.manualSets ?? Prisma.DbNull, scoreUpdatedAt: now },
  });
  return { status: "ok" };
}

export type TournamentSettings = { askAvailability?: boolean; goldenPoint?: boolean; superTiebreak?: boolean };

export async function updateTournamentSettings(businessId: string, tournamentId: string, settings: TournamentSettings) {
  const { count } = await prisma.tournament.updateMany({ where: { id: tournamentId, businessId }, data: settings });
  if (count === 0) return false;

  // Con otra regla de tercer set o de punto de oro, los partidos cargados punto a
  // punto pueden cambiar de ganador (o dejar de estar terminados): se recalculan.
  if (settings.goldenPoint !== undefined || settings.superTiebreak !== undefined) {
    const tournament = await prisma.tournament.findUniqueOrThrow({
      where: { id: tournamentId },
      select: { goldenPoint: true, superTiebreak: true, sport: true },
    });
    if (tournament.sport === "PADEL") {
      const rules = rulesOf(tournament);
      const matches = await prisma.tournamentMatch.findMany({
        where: { tournamentId, pointLog: { not: "" } },
        select: { id: true, pointLog: true, status: true, winner: true },
      });
      for (const match of matches) {
        const { winner } = scoreFromPoints(match.pointLog, rules);
        const status = winner ? "FINISHED" : "LIVE";
        if (winner !== match.winner || status !== match.status) {
          await prisma.tournamentMatch.update({
            where: { id: match.id },
            data: { winner, status, scoreUpdatedAt: new Date() },
          });
        }
      }
    }
  }
  return true;
}

/** Horarios de partido libres: cada día, en cada cancha, uno detrás del otro desde el inicio de la franja. */
async function freeMatchSlots(
  tournament: {
    id: string;
    startDate: Date;
    endDate: Date;
    dayStartMinute: number;
    dayEndMinute: number;
  },
  staffIds: string[],
  taken: { staffId: string | null; startTime: Date | null; endTime: Date | null }[],
  now: Date
) {
  const first = fromDbDate(tournament.startDate);
  const last = fromDbDate(tournament.endDate);
  const range = { start: argentinaDayRange(first).start, end: argentinaDayRange(last).end };
  const appointments = await prisma.appointment.findMany({
    where: {
      staffId: { in: staffIds },
      status: { not: "CANCELLED" },
      startTime: { lt: range.end },
      endTime: { gt: range.start },
    },
    select: { staffId: true, startTime: true, endTime: true },
  });
  // Otro torneo del complejo con partidos en las mismas canchas (dos torneos el mismo finde).
  const otherTournaments = await prisma.tournamentMatch.findMany({
    where: {
      tournamentId: { not: tournament.id },
      staffId: { in: staffIds },
      startTime: { lt: range.end },
      endTime: { gt: range.start },
    },
    select: { staffId: true, startTime: true, endTime: true },
  });
  const busy = [...appointments, ...otherTournaments, ...taken];

  const slots: ScheduleSlot[] = [];
  for (let date = first; date <= last; date = addDays(date, 1)) {
    for (
      let minute = tournament.dayStartMinute;
      minute + MATCH_SLOT_MINUTES <= tournament.dayEndMinute;
      minute += MATCH_SLOT_MINUTES
    ) {
      const { start, end } = argentinaDayRange(date, minute, minute + MATCH_SLOT_MINUTES);
      if (start <= now) continue;
      for (const staffId of staffIds) {
        const occupied = busy.some(
          (item) => item.staffId === staffId && item.startTime! < end && item.endTime! > start
        );
        if (!occupied) slots.push({ staffId, start, end });
      }
    }
  }
  return slots;
}

export type ScheduleTournamentResult =
  | { status: "ok"; scheduled: number; unscheduled: number }
  | { status: "not_found" }
  | { status: "nothing_to_schedule" };

/**
 * Arma los horarios de los partidos de zona que todavía no tienen: los
 * reparte en las canchas y la franja del torneo. Los partidos que ya tienen
 * horario (armados antes o movidos a mano) se respetan.
 */
export async function scheduleTournament(
  businessId: string,
  tournamentId: string,
  now: Date = new Date()
): Promise<ScheduleTournamentResult> {
  const tournament = await prisma.tournament.findFirst({
    where: { id: tournamentId, businessId },
    include: {
      courts: { select: { staffId: true } },
      categories: { orderBy: { createdAt: "asc" }, select: { id: true, teams: { select: { id: true, availability: true } } } },
      matches: { select: { ...MATCH_SELECT } },
    },
  });
  if (!tournament) return { status: "not_found" };

  const categoryOrder = new Map(tournament.categories.map((category, index) => [category.id, index]));
  const pending = tournament.matches
    .filter((match) => match.stage === "GROUP" && !match.startTime && match.teamAId && match.teamBId)
    // Fechas de zona en orden: todas las zonas y categorías avanzan parejo.
    .sort(
      (left, right) =>
        left.position - right.position ||
        categoryOrder.get(left.categoryId)! - categoryOrder.get(right.categoryId)! ||
        (left.groupLabel ?? "").localeCompare(right.groupLabel ?? "")
    );
  if (pending.length === 0) return { status: "nothing_to_schedule" };

  const taken = tournament.matches.filter((match) => match.startTime && match.endTime && match.staffId);
  const busy = new Map<string, TeamBusy[]>();
  for (const match of taken) {
    for (const teamId of [match.teamAId, match.teamBId]) {
      if (teamId) busy.set(teamId, [...(busy.get(teamId) ?? []), { start: match.startTime!, end: match.endTime! }]);
    }
  }
  const availability = new Map(
    tournament.askAvailability
      ? tournament.categories.flatMap((category) =>
          category.teams.map((team) => [team.id, parseAvailability(team.availability)] as const)
        )
      : []
  );

  const slots = await freeMatchSlots(
    tournament,
    tournament.courts.map((court) => court.staffId),
    taken,
    now
  );
  const { assigned, unscheduled } = scheduleMatches(
    pending.map((match) => ({ key: match.id, teamIds: [match.teamAId!, match.teamBId!] })),
    slots,
    { availability, busy }
  );

  await prisma.$transaction(
    [...assigned].map(([matchId, slot]) =>
      prisma.tournamentMatch.update({
        where: { id: matchId },
        data: { staffId: slot.staffId, startTime: slot.start, endTime: slot.end },
      })
    )
  );

  return { status: "ok", scheduled: assigned.size, unscheduled: unscheduled.length };
}

/** Saca el horario a todos los partidos del torneo que todavía no empezaron. */
export async function clearTournamentSchedule(businessId: string, tournamentId: string) {
  const { count } = await prisma.tournamentMatch.updateMany({
    where: { tournamentId, tournament: { businessId }, status: "PENDING" },
    data: { staffId: null, startTime: null, endTime: null },
  });
  return count;
}

export type SetMatchScheduleResult =
  | { status: "ok" }
  | { status: "not_found" }
  | { status: "invalid_court" }
  | { status: "out_of_range" }
  | { status: "court_taken"; by: string };

/** Mueve un partido a mano: día, hora y cancha; o le saca el horario (`slot` null). */
export async function setMatchSchedule(
  businessId: string,
  matchId: string,
  slot: { date: string; minute: number; staffId: string } | null
): Promise<SetMatchScheduleResult> {
  const match = await prisma.tournamentMatch.findFirst({
    where: { id: matchId, tournament: { businessId } },
    select: {
      id: true,
      tournament: {
        select: {
          id: true,
          startDate: true,
          endDate: true,
          courts: { select: { staffId: true } },
        },
      },
    },
  });
  if (!match) return { status: "not_found" };

  if (!slot) {
    await prisma.tournamentMatch.update({
      where: { id: matchId },
      data: { staffId: null, startTime: null, endTime: null },
    });
    return { status: "ok" };
  }

  const { tournament } = match;
  if (!tournament.courts.some((court) => court.staffId === slot.staffId)) return { status: "invalid_court" };
  if (slot.date < fromDbDate(tournament.startDate) || slot.date > fromDbDate(tournament.endDate)) {
    return { status: "out_of_range" };
  }

  const { start, end } = argentinaDayRange(slot.date, slot.minute, slot.minute + MATCH_SLOT_MINUTES);
  const clash = await prisma.tournamentMatch.findFirst({
    where: {
      id: { not: matchId },
      staffId: slot.staffId,
      // Cualquier torneo del complejo: si hay dos a la vez, no pueden usar la misma cancha a la misma hora.
      tournament: { businessId },
      startTime: { lt: end },
      endTime: { gt: start },
    },
    select: {
      tournamentId: true,
      stage: true,
      groupLabel: true,
      round: true,
      position: true,
      category: { select: { name: true } },
      tournament: { select: { name: true } },
    },
  });
  if (clash) {
    const where = clash.tournamentId === tournament.id ? "" : `${clash.tournament.name} · `;
    return { status: "court_taken", by: `${where}${clash.category.name} · ${matchTitle(clash)}` };
  }

  await prisma.tournamentMatch.update({
    where: { id: matchId },
    data: { staffId: slot.staffId, startTime: start, endTime: end },
  });
  return { status: "ok" };
}

export type SetMatchTeamsResult =
  | { status: "ok" }
  | { status: "not_found" }
  | { status: "has_result" }
  | { status: "invalid"; message: string };

/**
 * Cambia a mano quién juega un partido (cambios de último momento). En zona,
 * las dos parejas tienen que ser de esa zona; en el cuadro, cualquiera de la
 * categoría, o null para volver al cruce automático. Solo sin resultado cargado.
 */
export async function setMatchTeams(
  businessId: string,
  matchId: string,
  input: { teamAId?: string | null; teamBId?: string | null }
): Promise<SetMatchTeamsResult> {
  const match = await prisma.tournamentMatch.findFirst({
    where: { id: matchId, tournament: { businessId } },
    select: {
      id: true,
      stage: true,
      groupLabel: true,
      teamAId: true,
      teamBId: true,
      slotALabel: true,
      slotBLabel: true,
      status: true,
      pointLog: true,
      manualSets: true,
      category: { select: { teams: { select: { id: true, groupLabel: true } } } },
    },
  });
  if (!match) return { status: "not_found" };
  if (match.status !== "PENDING" || match.pointLog !== "" || match.manualSets !== null) return { status: "has_result" };

  const teamAId = input.teamAId === undefined ? match.teamAId : input.teamAId;
  const teamBId = input.teamBId === undefined ? match.teamBId : input.teamBId;
  const teams = new Map(match.category.teams.map((team) => [team.id, team]));
  for (const id of [teamAId, teamBId]) {
    if (id && !teams.has(id)) return { status: "invalid", message: "Esa pareja no es de esta categoría." };
  }
  if (teamAId && teamAId === teamBId) return { status: "invalid", message: "Elegí dos parejas distintas." };
  if (match.stage === "GROUP") {
    if (!teamAId || !teamBId) return { status: "invalid", message: "En la zona hay que elegir las dos parejas." };
    if ([teamAId, teamBId].some((id) => teams.get(id)!.groupLabel !== match.groupLabel)) {
      return {
        status: "invalid",
        message: `Las dos parejas tienen que ser de la Zona ${match.groupLabel}. Para pasar una pareja de zona, usá "Cambiar de zona" en la lista de inscriptos.`,
      };
    }
  } else if ((!teamAId && !match.slotALabel) || (!teamBId && !match.slotBLabel)) {
    return { status: "invalid", message: "Elegí las dos parejas." };
  }

  await prisma.tournamentMatch.update({ where: { id: matchId }, data: { teamAId, teamBId, firstServer: null } });
  return { status: "ok" };
}

/** Crea (o cambia, si ya había) el link para cargar el marcador de un partido sin entrar al panel. */
export async function createScorerLink(businessId: string, matchId: string) {
  const match = await prisma.tournamentMatch.findFirst({
    where: { id: matchId, tournament: { businessId } },
    select: { id: true },
  });
  if (!match) return null;

  const token = randomBytes(18).toString("base64url");
  await prisma.tournamentMatch.update({ where: { id: matchId }, data: { scorerToken: token } });
  return token;
}

/** Anula el link del partido: el que lo tenga ya no puede cargar nada. */
export async function revokeScorerLink(businessId: string, matchId: string) {
  const { count } = await prisma.tournamentMatch.updateMany({
    where: { id: matchId, tournament: { businessId } },
    data: { scorerToken: null },
  });
  return count > 0;
}

/** Partido del link de marcador, con lo justo para la pantalla (sin teléfonos). */
export async function getScorerMatch(token: string) {
  // Con el negocio suspendido el link del marcador deja de andar.
  const match = await prisma.tournamentMatch.findFirst({
    where: { scorerToken: token, tournament: { business: { suspendedAt: null } } },
    select: {
      ...MATCH_SELECT,
      tournament: {
        select: {
          id: true,
          name: true,
          goldenPoint: true,
          superTiebreak: true,
          sport: true,
          halfMinutes: true,
          yellowsForSuspension: true,
          business: { select: { name: true, slug: true, plan: true, logoUrl: true } },
          courts: { select: { staff: { select: { id: true, name: true } } } },
        },
      },
      category: {
        select: {
          id: true,
          name: true,
          teams: { orderBy: { createdAt: "asc" }, select: TEAM_RESULT_SELECT },
          matches: { select: MATCH_SELECT },
        },
      },
    },
  });
  if (!match || !hasFeature(match.tournament.business.plan, "tournaments")) return null;

  const { matches } = resolveTournament(
    match.tournament,
    [
      {
        id: match.category.id,
        teams: withFixtureNames(match.category.teams),
      },
    ],
    match.category.matches,
    match.tournament.courts.map(({ staff }) => staff)
  );
  const view = matches.find((item) => item.id === match.id)!;

  return {
    business: match.tournament.business,
    tournament: {
      id: match.tournament.id,
      name: match.tournament.name,
      goldenPoint: match.tournament.goldenPoint,
      sport: match.tournament.sport,
    },
    category: match.category.name,
    match: { ...view, warnings: [] },
  };
}

/**
 * Huella del estado del torneo (marcadores, horarios, parejas, zonas): cambia
 * con cualquier movimiento. Las pantallas la consultan seguido y recargan solo
 * cuando cambia, así todos los dispositivos ven lo mismo casi al instante.
 */
export async function getTournamentVersion(slug: string, tournamentId: string) {
  const tournament = await prisma.tournament.findFirst({
    where: { id: tournamentId, business: { slug, suspendedAt: null } },
    select: {
      status: true,
      matches: {
        orderBy: { id: "asc" },
        select: {
          id: true,
          status: true,
          pointLog: true,
          manualSets: true,
          firstServer: true,
          teamAId: true,
          teamBId: true,
          staffId: true,
          startTime: true,
          scoreUpdatedAt: true,
          clockSeconds: true,
          clockStartedAt: true,
          period: true,
          periodOver: true,
          penaltiesA: true,
          penaltiesB: true,
          _count: { select: { events: true } },
        },
      },
      categories: {
        orderBy: { id: "asc" },
        select: {
          teams: {
            orderBy: { id: "asc" },
            select: { id: true, groupLabel: true, paid: true, player1Paid: true, player2Paid: true, player1Name: true, player2Name: true, teamName: true },
          },
        },
      },
    },
  });
  if (!tournament) return null;
  return createHash("sha1").update(JSON.stringify(tournament)).digest("base64url").slice(0, 16);
}

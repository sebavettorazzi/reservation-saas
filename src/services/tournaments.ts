import { Prisma } from "@prisma/client";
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
import { DEFAULT_RULES, manualWinner, scoreFromPoints, trimPointLog, type ScoreRules, type Side } from "./tournament-score";
import {
  scheduleMatches,
  scheduleWarnings,
  type ScheduleSlot,
  type TeamAvailability,
  type TeamBusy,
} from "./tournament-schedule";
import {
  buildKnockout,
  drawGroups,
  formatOptions,
  MIN_TEAMS,
  roundRobin,
  type GroupSize,
} from "./tournament-fixture";

export function teamName(team: { player1Name: string; player2Name: string }) {
  return `${team.player1Name} / ${team.player2Name}`;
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
  staffId: true,
  startTime: true,
  endTime: true,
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

/** Marcadores, tablas y cuadro de cada categoría, con cancha y avisos de horario. */
function resolveTournament(
  tournament: { goldenPoint: boolean; superTiebreak: boolean },
  categories: { id: string; teams: (ResultTeam & { availability?: unknown })[] }[],
  matches: ResultMatch[],
  courts: { id: string; name: string }[] = []
) {
  const rules = rulesOf(tournament);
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
        rules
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
      matchMinutes: input.matchMinutes,
      askAvailability: input.askAvailability,
      courts: { create: courtIds.map((staffId) => ({ staffId })) },
      categories: { create: input.categories },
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
        include: { teams: { orderBy: { createdAt: "asc" } } },
      },
      matches: { orderBy: MATCH_ORDER, select: MATCH_SELECT },
    },
  });

  if (!tournament) return null;

  const results = resolveTournament(
    tournament,
    tournament.categories.map((category) => ({
      id: category.id,
      teams: category.teams.map((team) => ({
        id: team.id,
        name: teamName(team),
        groupLabel: team.groupLabel,
        availability: team.availability,
      })),
    })),
    tournament.matches,
    tournament.courts.map(({ staff }) => staff)
  );

  return {
    id: tournament.id,
    matchMinutes: tournament.matchMinutes,
    askAvailability: tournament.askAvailability,
    name: tournament.name,
    description: tournament.description,
    status: tournament.status,
    goldenPoint: tournament.goldenPoint,
    superTiebreak: tournament.superTiebreak,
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
        groupLabel: team.groupLabel,
        availability: parseAvailability(team.availability),
        createdAt: team.createdAt.toISOString(),
      })),
    })),
    matches: results.matches,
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
    where: { id: tournamentId, business: { slug } },
    include: {
      business: { select: { name: true, slug: true, plan: true, logoUrl: true } },
      courts: { select: { staff: { select: { id: true, name: true } } } },
      categories: {
        orderBy: { createdAt: "asc" },
        include: {
          teams: {
            orderBy: { createdAt: "asc" },
            select: { id: true, player1Name: true, player2Name: true, groupLabel: true },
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
      teams: category.teams.map((team) => ({ id: team.id, name: teamName(team), groupLabel: team.groupLabel })),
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
      matchMinutes: tournament.matchMinutes,
      askAvailability: tournament.askAvailability,
      categories: tournament.categories.map((category) => ({
        id: category.id,
        name: category.name,
        price: category.price,
        maxTeams: category.maxTeams,
        spotsLeft: Math.max(0, category.maxTeams - category.teams.length),
        qualifiersPerGroup: category.qualifiersPerGroup,
        teams: category.teams.map((team) => ({ name: teamName(team), groupLabel: team.groupLabel })),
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
export async function registerTeam(tournamentId: string, input: RegisterTeamInput): Promise<RegisterTeamResult> {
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
    if (category.tournament.status !== "REGISTRATION") return { status: "closed" };
    if (category.teams.length >= category.maxTeams) return { status: "full" };

    const newPhones = [digits(input.player1Phone), digits(input.player2Phone)];
    const taken = category.teams.some((team) =>
      [digits(team.player1Phone), digits(team.player2Phone)].some((phone) => newPhones.includes(phone))
    );
    if (taken) return { status: "duplicate" };

    const { availability, ...teamInput } = input;
    // Solo se guarda si el torneo la pide, y solo días del torneo.
    const days = category.tournament.askAvailability
      ? (availability?.days ?? []).filter(
          (day) =>
            day.date >= fromDbDate(category.tournament.startDate) && day.date <= fromDbDate(category.tournament.endDate)
        )
      : null;
    if (days && days.length === 0) return { status: "no_days" };

    const team = await tx.tournamentTeam.create({
      data: { ...teamInput, availability: days ? { days } : Prisma.DbNull },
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

  await prisma.tournamentTeam.update({ where: { id: teamId }, data: { paid, paidAt: paid ? new Date() : null } });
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

export async function setRegistrationOpen(businessId: string, tournamentId: string, open: boolean) {
  const tournament = await prisma.tournament.findFirst({
    where: { id: tournamentId, businessId },
    select: { _count: { select: { matches: true } } },
  });
  if (!tournament) return "not_found" as const;
  // Con algún fixture armado no se reabre: se borraría el sorteo con parejas nuevas.
  if (open && tournament._count.matches > 0) return "has_fixture" as const;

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
  | { action: "undo" }
  | { action: "manual"; sets: { a: number; b: number }[] }
  | { action: "reset" };

export type ScoreMatchResult =
  | { status: "ok" }
  | { status: "not_found" }
  | { status: "not_ready" }
  | { status: "finished" }
  | { status: "manual_result" }
  | { status: "invalid_result" }
  | { status: "blocked"; by: string };

/**
 * Carga el marcador de un partido: un punto, deshacer el último, el resultado
 * final a mano o borrar todo. Los partidos que siguen (tabla de la zona,
 * cuadro) se recalculan solos al leer.
 */
export async function scoreMatch(businessId: string, matchId: string, input: ScoreInput): Promise<ScoreMatchResult> {
  const match = await prisma.tournamentMatch.findFirst({
    where: { id: matchId, tournament: { businessId } },
    select: {
      ...MATCH_SELECT,
      tournament: { select: { goldenPoint: true, superTiebreak: true } },
      category: {
        select: {
          id: true,
          teams: { select: { id: true, player1Name: true, player2Name: true, groupLabel: true } },
          matches: { select: MATCH_SELECT },
        },
      },
    },
  });
  if (!match) return { status: "not_found" };

  const rules = rulesOf(match.tournament);
  const { matches: views } = resolveCategory(
    match.category.teams.map((team) => ({ id: team.id, name: teamName(team), groupLabel: team.groupLabel })),
    match.category.matches,
    rules
  );
  const view = views.find((item) => item.id === matchId)!;
  if (!view.ready) return { status: "not_ready" };

  const blocking = blockedBy(match, match.category.matches);
  if (blocking && (input.action !== "point" || view.winner)) return { status: "blocked", by: blocking };

  let data: { pointLog: string; manualSets: { a: number; b: number }[] | null; status: "PENDING" | "LIVE" | "FINISHED"; winner: Side | null };

  switch (input.action) {
    case "point": {
      if (view.manual) return { status: "manual_result" };
      if (view.winner) return { status: "finished" };
      const pointLog = trimPointLog(match.pointLog + input.side, rules);
      const { winner } = scoreFromPoints(pointLog, rules);
      data = { pointLog, manualSets: null, status: winner ? "FINISHED" : "LIVE", winner };
      break;
    }
    case "undo": {
      if (view.manual) return { status: "manual_result" };
      const pointLog = match.pointLog.slice(0, -1);
      data = { pointLog, manualSets: null, status: pointLog ? "LIVE" : "PENDING", winner: null };
      break;
    }
    case "manual": {
      const winner = manualWinner({ sets: input.sets }, rules);
      if (!winner) return { status: "invalid_result" };
      data = { pointLog: "", manualSets: input.sets, status: "FINISHED", winner };
      break;
    }
    case "reset":
      data = { pointLog: "", manualSets: null, status: "PENDING", winner: null };
      break;
  }

  await prisma.tournamentMatch.update({
    where: { id: matchId },
    data: { ...data, manualSets: data.manualSets ?? Prisma.DbNull, scoreUpdatedAt: new Date() },
  });
  return { status: "ok" };
}

export type TournamentSettings = { matchMinutes?: number; askAvailability?: boolean };

export async function updateTournamentSettings(businessId: string, tournamentId: string, settings: TournamentSettings) {
  const { count } = await prisma.tournament.updateMany({ where: { id: tournamentId, businessId }, data: settings });
  return count > 0;
}

/** Horarios de partido libres: cada día, en cada cancha, uno detrás del otro desde el inicio de la franja. */
async function freeMatchSlots(
  tournament: {
    id: string;
    startDate: Date;
    endDate: Date;
    dayStartMinute: number;
    dayEndMinute: number;
    matchMinutes: number;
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
  const busy = [...appointments, ...taken];

  const slots: ScheduleSlot[] = [];
  for (let date = first; date <= last; date = addDays(date, 1)) {
    for (
      let minute = tournament.dayStartMinute;
      minute + tournament.matchMinutes <= tournament.dayEndMinute;
      minute += tournament.matchMinutes
    ) {
      const { start, end } = argentinaDayRange(date, minute, minute + tournament.matchMinutes);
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
          matchMinutes: true,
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

  const { start, end } = argentinaDayRange(slot.date, slot.minute, slot.minute + tournament.matchMinutes);
  const clash = await prisma.tournamentMatch.findFirst({
    where: {
      id: { not: matchId },
      staffId: slot.staffId,
      tournamentId: tournament.id,
      startTime: { lt: end },
      endTime: { gt: start },
    },
    select: { stage: true, groupLabel: true, round: true, position: true, category: { select: { name: true } } },
  });
  if (clash) {
    return { status: "court_taken", by: `${clash.category.name} · ${matchTitle(clash)}` };
  }

  await prisma.tournamentMatch.update({
    where: { id: matchId },
    data: { staffId: slot.staffId, startTime: start, endTime: end },
  });
  return { status: "ok" };
}

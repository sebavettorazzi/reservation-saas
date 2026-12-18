import { prisma } from "../lib/prisma";
import { getTournamentForAdmin } from "./tournaments";
import { simulateFootballResults } from "./tournament-football-sim";
import { DEFAULT_RULES, scoreFromPoints, type ScoreRules, type Side } from "./tournament-score";

export type SimulatedMatch = { title: string; sideA: string; sideB: string; score: string };

/**
 * Completa un torneo de prueba con resultados inventados, punto a punto, ronda
 * por ronda (zonas, después el cuadro hasta la final). Solo toca partidos sin
 * resultado y no manda WhatsApp. Null si el torneo no es de ese negocio.
 */
export async function simulateTournamentResults(businessId: string, tournamentId: string) {
  const tournament = await prisma.tournament.findFirst({
    where: { id: tournamentId, businessId },
    select: { goldenPoint: true, superTiebreak: true, sport: true },
  });
  if (!tournament) return null;
  // Los partidos de fútbol se anotan con goles, no punto a punto.
  if (tournament.sport === "FOOTBALL") {
    const football = await simulateFootballResults(businessId, tournamentId);
    if (!football) return null;
    return { status: "ok" as const, filled: football.filled as SimulatedMatch[], remaining: football.remaining };
  }
  if (tournament.sport !== "PADEL") return { status: "not_padel" as const };
  const rules: ScoreRules = { ...DEFAULT_RULES, goldenPoint: tournament.goldenPoint, superTiebreak: tournament.superTiebreak };

  // Cada pareja tiene un nivel, así los resultados son coherentes entre zona y cuadro.
  const level = new Map<string, number>();
  const levelOf = (teamId: string | null) => {
    if (!teamId) return 0.5;
    if (!level.has(teamId)) level.set(teamId, Math.random());
    return level.get(teamId)!;
  };

  const filled: SimulatedMatch[] = [];
  // Las zonas definen los cruces del cuadro, y cada ronda la siguiente: se repite hasta que no queda nada listo.
  for (;;) {
    const view = await getTournamentForAdmin(businessId, tournamentId);
    const ready = (view?.matches ?? []).filter((match) => match.ready && match.status !== "FINISHED" && !match.manual);
    if (!ready.length) break;

    for (const match of ready) {
      const current = await prisma.tournamentMatch.findUniqueOrThrow({
        where: { id: match.id },
        select: { pointLog: true, firstServer: true },
      });
      const chanceA = 0.5 + (levelOf(match.teamAId) - levelOf(match.teamBId)) * 0.12;
      const firstServer: Side = (current.firstServer as Side | null) ?? (Math.random() < 0.5 ? "A" : "B");
      let pointLog = current.pointLog;
      let score = scoreFromPoints(pointLog, rules, firstServer);
      while (!score.winner) {
        pointLog += Math.random() < chanceA ? "A" : "B";
        score = scoreFromPoints(pointLog, rules, firstServer);
      }
      const minutes = 50 + score.sets.length * 12 + Math.floor(Math.random() * 15);

      await prisma.tournamentMatch.update({
        where: { id: match.id },
        data: {
          pointLog,
          firstServer,
          status: "FINISHED",
          winner: score.winner,
          clockSeconds: minutes * 60,
          clockStartedAt: null,
          scoreUpdatedAt: new Date(),
        },
      });
      filled.push({
        title: match.title,
        sideA: match.sideA,
        sideB: match.sideB,
        score: score.sets
          .map((set) => (set.a + set.b === 1 && set.tiebreak ? `[${set.tiebreak.a}-${set.tiebreak.b}]` : `${set.a}-${set.b}`))
          .join(" "),
      });
    }
  }

  const final = await getTournamentForAdmin(businessId, tournamentId);
  const remaining = (final?.matches ?? []).filter((match) => match.status !== "FINISHED").length;
  return { status: "ok" as const, filled, remaining };
}

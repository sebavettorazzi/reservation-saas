import { prisma } from "../lib/prisma";
import { getTournamentForAdmin } from "../services/tournaments";
import { DEFAULT_RULES, scoreFromPoints, type ScoreRules, type Side } from "../services/tournament-score";

/**
 * Completa un torneo de prueba con resultados inventados, punto a punto,
 * para ver cómo quedan las zonas, el cuadro y la final. Solo toca partidos
 * sin resultado y no manda WhatsApp.
 *
 *   npm run tournament:simulate -- <id-del-torneo>              # solo muestra qué haría
 *   npm run tournament:simulate -- <id-del-torneo> --confirmar  # carga los resultados
 *
 * El id es el último tramo del link público del torneo. Usa el DATABASE_URL del entorno.
 */
async function main() {
  const args = process.argv.slice(2);
  const confirm = args.includes("--confirmar");
  const tournamentId = args.find((arg) => !arg.startsWith("--"));
  if (!tournamentId) throw new Error("Uso: npm run tournament:simulate -- <id-del-torneo> [--confirmar]");

  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
    select: { businessId: true, name: true, sport: true, goldenPoint: true, superTiebreak: true, business: { select: { name: true } } },
  });
  if (!tournament) throw new Error(`No existe un torneo con id "${tournamentId}".`);
  if (tournament.sport !== "PADEL") throw new Error("Este simulador es solo para torneos de pádel.");
  const rules: ScoreRules = { ...DEFAULT_RULES, goldenPoint: tournament.goldenPoint, superTiebreak: tournament.superTiebreak };

  const first = await getTournamentForAdmin(tournament.businessId, tournamentId);
  if (!first) throw new Error("No se pudo leer el torneo.");
  const pending = first.matches.filter((match) => match.status !== "FINISHED");
  const live = pending.filter((match) => match.status === "LIVE").length;

  console.log(`Torneo: ${tournament.name} (${tournament.business.name})`);
  console.log(`Partidos: ${first.matches.length}, sin terminar: ${pending.length}${live ? ` (${live} en vivo)` : ""}`);
  if (!first.matches.length) {
    console.log("No hay fixture armado. Armalo desde el panel antes de simular.");
    return;
  }
  if (!confirm) {
    console.log("Modo prueba: no se cargó nada.");
    console.log(`Para cargar resultados: npm run tournament:simulate -- ${tournamentId} --confirmar`);
    return;
  }

  // Cada pareja tiene un nivel, así los resultados son coherentes entre zona y cuadro.
  const level = new Map<string, number>();
  const levelOf = (teamId: string | null) => {
    if (!teamId) return 0.5;
    if (!level.has(teamId)) level.set(teamId, Math.random());
    return level.get(teamId)!;
  };

  let filled = 0;
  // Las zonas definen los cruces del cuadro, y cada ronda la siguiente: se repite hasta que no queda nada listo.
  for (;;) {
    const view = await getTournamentForAdmin(tournament.businessId, tournamentId);
    const ready = (view?.matches ?? []).filter((match) => match.ready && match.status !== "FINISHED");
    if (!ready.length) break;

    for (const match of ready) {
      const current = await prisma.tournamentMatch.findUniqueOrThrow({
        where: { id: match.id },
        select: { pointLog: true, firstServer: true, manualSets: true },
      });
      if (current.manualSets) continue;
      const chanceA = 0.5 + (levelOf(match.teamAId) - levelOf(match.teamBId)) * 0.12;
      const firstServer: Side = current.firstServer === "B" ? "B" : current.firstServer === "A" ? "A" : Math.random() < 0.5 ? "A" : "B";
      let pointLog = current.pointLog;
      let winner: Side | null = scoreFromPoints(pointLog, rules, firstServer).winner;
      while (!winner) {
        pointLog += Math.random() < chanceA ? "A" : "B";
        winner = scoreFromPoints(pointLog, rules, firstServer).winner;
      }
      const sets = scoreFromPoints(pointLog, rules, firstServer).sets;
      const minutes = 50 + sets.length * 12 + Math.floor(Math.random() * 15);

      await prisma.tournamentMatch.update({
        where: { id: match.id },
        data: {
          pointLog,
          firstServer,
          status: "FINISHED",
          winner,
          clockSeconds: minutes * 60,
          clockStartedAt: null,
          scoreUpdatedAt: new Date(),
        },
      });
      filled += 1;
      const score = sets
        .map((set) => (set.a + set.b === 1 && set.tiebreak ? `[${set.tiebreak.a}-${set.tiebreak.b}]` : `${set.a}-${set.b}`))
        .join(" ");
      console.log(`  ${match.title}: ${match.sideA} vs ${match.sideB}  ${score}`);
    }
  }

  const final = await getTournamentForAdmin(tournament.businessId, tournamentId);
  const stuck = (final?.matches ?? []).filter((match) => match.status !== "FINISHED");
  console.log(`Listo: ${filled} partidos cargados.${stuck.length ? ` Quedan ${stuck.length} sin poder cargar (resultado a mano o sin rivales).` : ""}`);
}

main()
  .finally(() => prisma.$disconnect())
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });

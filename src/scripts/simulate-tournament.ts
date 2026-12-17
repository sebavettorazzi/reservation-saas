import { prisma } from "../lib/prisma";
import { getTournamentForAdmin } from "../services/tournaments";
import { simulateTournamentResults } from "../services/tournament-simulate";

/**
 * Completa un torneo de prueba con resultados inventados, punto a punto,
 * para ver cómo quedan las zonas, el cuadro y la final. Solo toca partidos
 * sin resultado y no manda WhatsApp. El super admin también lo puede hacer
 * desde el panel (botón "Simular resultados"), sin usar la Shell.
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
    select: { businessId: true, name: true, sport: true, business: { select: { name: true } } },
  });
  if (!tournament) throw new Error(`No existe un torneo con id "${tournamentId}".`);
  if (tournament.sport !== "PADEL") throw new Error("Este simulador es solo para torneos de pádel.");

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

  const simulated = await simulateTournamentResults(tournament.businessId, tournamentId);
  const result = simulated?.status === "ok" ? simulated : null;
  for (const match of result?.filled ?? []) {
    console.log(`  ${match.title}: ${match.sideA} vs ${match.sideB}  ${match.score}`);
  }
  const remaining = result?.remaining ?? 0;
  console.log(
    `Listo: ${result?.filled.length ?? 0} partidos cargados.` +
      (remaining ? ` Quedan ${remaining} sin poder cargar (resultado a mano o sin rivales).` : "")
  );
}

main()
  .finally(() => prisma.$disconnect())
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });

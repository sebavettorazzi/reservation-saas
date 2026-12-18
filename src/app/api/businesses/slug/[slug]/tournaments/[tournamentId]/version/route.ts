import { NextResponse } from "next/server";
import { getTournamentVersion } from "@/services/tournaments";

type Context = { params: Promise<{ slug: string; tournamentId: string }> };

/** Huella del estado del torneo: las pantallas recargan solo cuando cambia (público, sin datos). */
export async function GET(_req: Request, context: Context) {
  const { slug, tournamentId } = await context.params;
  const version = await getTournamentVersion(slug, tournamentId);
  return version
    ? NextResponse.json({ version }, { headers: { "Cache-Control": "no-store" } })
    : NextResponse.json({ error: "Torneo no encontrado." }, { status: 404 });
}

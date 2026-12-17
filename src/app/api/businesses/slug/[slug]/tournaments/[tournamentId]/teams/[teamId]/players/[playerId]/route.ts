import { NextResponse } from "next/server";
import { removePlayer } from "@/services/tournament-football-db";
import { authorizeTournaments } from "../../../../../authorize";

type Context = { params: Promise<{ slug: string; tournamentId: string; teamId: string; playerId: string }> };

/** Quita un jugador de la lista de buena fe (si no tiene goles, asistencias ni tarjetas). */
export async function DELETE(_req: Request, context: Context) {
  const { slug, playerId } = await context.params;
  const auth = await authorizeTournaments(slug);
  if ("error" in auth) return auth.error;

  switch (await removePlayer(auth.business.id, playerId)) {
    case "ok":
      return NextResponse.json({ ok: true });
    case "not_found":
      return NextResponse.json({ error: "Jugador no encontrado." }, { status: 404 });
    case "has_events":
      return NextResponse.json(
        { error: "Ese jugador tiene goles, asistencias o tarjetas cargados: no se puede sacar de la lista." },
        { status: 409 }
      );
  }
}

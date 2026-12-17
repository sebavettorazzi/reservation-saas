import { NextResponse } from "next/server";
import { AddPlayerSchema } from "@/contracts/tournament.contract";
import { addPlayer } from "@/services/tournament-football-db";
import { authorizeTournaments, invalid } from "../../../../authorize";

type Context = { params: Promise<{ slug: string; tournamentId: string; teamId: string }> };

/** Suma un jugador a la lista de buena fe de un equipo de fútbol. */
export async function POST(req: Request, context: Context) {
  const { slug, teamId } = await context.params;
  const auth = await authorizeTournaments(slug);
  if ("error" in auth) return auth.error;

  const parsed = AddPlayerSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return invalid(parsed.error.issues);

  switch (await addPlayer(auth.business.id, teamId, parsed.data)) {
    case "ok":
      return NextResponse.json({ ok: true }, { status: 201 });
    case "not_found":
      return NextResponse.json({ error: "Equipo no encontrado." }, { status: 404 });
    case "full":
      return NextResponse.json({ error: "La lista ya tiene 14 jugadores." }, { status: 409 });
    case "duplicate_dni":
      return NextResponse.json({ error: "Ese DNI ya está en la lista de un equipo." }, { status: 409 });
  }
}

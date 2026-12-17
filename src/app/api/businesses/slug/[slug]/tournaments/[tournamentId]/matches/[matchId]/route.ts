import { NextResponse } from "next/server";
import { ScoreMatchSchema } from "@/contracts/tournament.contract";
import { scoreMatch } from "@/services/tournaments";
import { authorizeTournaments, invalid } from "../../../authorize";

type Context = { params: Promise<{ slug: string; tournamentId: string; matchId: string }> };

/** Marcador de un partido: punto, deshacer, resultado final a mano o borrar. */
export async function POST(req: Request, context: Context) {
  const { slug, matchId } = await context.params;
  const auth = await authorizeTournaments(slug);
  if ("error" in auth) return auth.error;

  const parsed = ScoreMatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return invalid(parsed.error.issues);

  const result = await scoreMatch(auth.business.id, matchId, parsed.data);
  switch (result.status) {
    case "ok":
      return NextResponse.json({ ok: true });
    case "not_found":
      return NextResponse.json({ error: "Partido no encontrado." }, { status: 404 });
    case "not_ready":
      return NextResponse.json({ error: "Todavía no se sabe quiénes juegan este partido." }, { status: 409 });
    case "finished":
      return NextResponse.json({ error: "El partido ya terminó. Deshacé el último punto para corregir." }, { status: 409 });
    case "manual_result":
      return NextResponse.json(
        { error: "El resultado se cargó a mano. Borralo para seguir punto a punto." },
        { status: 409 }
      );
    case "invalid_result":
      return NextResponse.json({ error: "El resultado no define un ganador (al mejor de 3 sets)." }, { status: 400 });
    case "blocked":
      return NextResponse.json(
        { error: `No se puede cambiar: ${result.by} ya empezó. Borrá ese resultado primero.` },
        { status: 409 }
      );
  }
}

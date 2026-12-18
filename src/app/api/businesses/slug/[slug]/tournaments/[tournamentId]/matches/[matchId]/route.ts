import { NextResponse } from "next/server";
import { ScoreMatchSchema } from "@/contracts/tournament.contract";
import { createScorerLink, revokeScorerLink, scoreMatch, setMatchSchedule, setMatchTeams } from "@/services/tournaments";
import { authorizeTournaments, invalid } from "../../../authorize";

type Context = { params: Promise<{ slug: string; tournamentId: string; matchId: string }> };

/** Marcador de un partido: punto, deshacer, resultado final a mano o borrar. */
export async function POST(req: Request, context: Context) {
  const { slug, matchId } = await context.params;
  const auth = await authorizeTournaments(slug);
  if ("error" in auth) return auth.error;

  const parsed = ScoreMatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return invalid(parsed.error.issues);

  const input = parsed.data;
  if (input.action === "create_link") {
    const token = await createScorerLink(auth.business.id, matchId);
    return token
      ? NextResponse.json({ token })
      : NextResponse.json({ error: "Partido no encontrado." }, { status: 404 });
  }
  if (input.action === "revoke_link") {
    return (await revokeScorerLink(auth.business.id, matchId))
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: "Partido no encontrado." }, { status: 404 });
  }
  if (input.action === "set_teams") {
    const result = await setMatchTeams(auth.business.id, matchId, input);
    switch (result.status) {
      case "ok":
        return NextResponse.json({ ok: true });
      case "not_found":
        return NextResponse.json({ error: "Partido no encontrado." }, { status: 404 });
      case "has_result":
        return NextResponse.json(
          { error: "El partido ya tiene marcador. Borrá el resultado antes de cambiar las parejas." },
          { status: 409 }
        );
      case "invalid":
        return NextResponse.json({ error: result.message }, { status: 400 });
    }
  }
  if (input.action === "schedule" || input.action === "unschedule") {
    const [hours, minutes] = input.action === "schedule" ? input.time.split(":").map(Number) : [0, 0];
    const scheduled = await setMatchSchedule(
      auth.business.id,
      matchId,
      input.action === "schedule" ? { date: input.date, minute: hours * 60 + minutes, staffId: input.courtId } : null
    );
    switch (scheduled.status) {
      case "ok":
        return NextResponse.json({ ok: true });
      case "not_found":
        return NextResponse.json({ error: "Partido no encontrado." }, { status: 404 });
      case "invalid_court":
        return NextResponse.json({ error: "Esa cancha no es del torneo." }, { status: 400 });
      case "out_of_range":
        return NextResponse.json({ error: "Ese día no es del torneo." }, { status: 400 });
      case "court_taken":
        return NextResponse.json({ error: `En esa cancha ya hay un partido a menos de 60 minutos (${scheduled.by}).` }, { status: 409 });
    }
  }

  const result = await scoreMatch(auth.business.id, matchId, input);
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
    case "rejected":
      return NextResponse.json({ error: result.message }, { status: 409 });
    case "blocked":
      return NextResponse.json(
        { error: `No se puede cambiar: ${result.by} ya empezó. Borrá ese resultado primero.` },
        { status: 409 }
      );
  }
}

import { NextResponse } from "next/server";
import { UpdateTeamSchema } from "@/contracts/tournament.contract";
import { deleteTeam, setPlayerPaid, setTeamGroup, setTeamPaid, swapTeamGroups, updateTeamPlayers } from "@/services/tournaments";
import { authorizeTournaments, invalid } from "../../../authorize";

type Context = { params: Promise<{ slug: string; tournamentId: string; teamId: string }> };

const NOT_FOUND = () => NextResponse.json({ error: "Pareja no encontrada." }, { status: 404 });

/** Marca o desmarca el pago, cambia los jugadores o intercambia de zona con otra pareja. */
export async function PATCH(req: Request, context: Context) {
  const { slug, teamId } = await context.params;
  const auth = await authorizeTournaments(slug);
  if ("error" in auth) return auth.error;

  const parsed = UpdateTeamSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return invalid(parsed.error.issues);

  const input = parsed.data;
  const businessId = auth.business.id;

  if ("playerPaid" in input) {
    return (await setPlayerPaid(businessId, teamId, input.playerPaid, input.paid))
      ? NextResponse.json({ ok: true })
      : NOT_FOUND();
  }
  if ("paid" in input) {
    return (await setTeamPaid(businessId, teamId, input.paid)) ? NextResponse.json({ ok: true }) : NOT_FOUND();
  }
  if ("setGroup" in input) {
    const result = await setTeamGroup(businessId, teamId, input.setGroup);
    switch (result.status) {
      case "ok":
        return NextResponse.json(result);
      case "not_found":
        return NOT_FOUND();
      case "no_fixture":
        return NextResponse.json({ error: "Todavía no hay fixture: armalo y la pareja entra en el sorteo." }, { status: 409 });
      case "same_group":
        return NextResponse.json({ error: "La pareja ya está en esa zona." }, { status: 409 });
      case "played":
        return NextResponse.json(
          { error: "La pareja ya tiene un partido de zona con marcador. Borrá ese resultado antes de moverla." },
          { status: 409 }
        );
    }
  }
  if ("swapWithTeamId" in input) {
    const result = await swapTeamGroups(businessId, teamId, input.swapWithTeamId);
    switch (result.status) {
      case "ok":
        return NextResponse.json({ ok: true });
      case "not_found":
        return NOT_FOUND();
      case "same_group":
        return NextResponse.json({ error: "Las dos parejas ya están en la misma zona." }, { status: 409 });
      case "played":
        return NextResponse.json(
          { error: `${result.team} ya jugó (o tiene marcador cargado) en su zona: no se puede cambiar.` },
          { status: 409 }
        );
    }
  }
  return (await updateTeamPlayers(businessId, teamId, input)) ? NextResponse.json({ ok: true }) : NOT_FOUND();
}

export async function DELETE(_req: Request, context: Context) {
  const { slug, teamId } = await context.params;
  const auth = await authorizeTournaments(slug);
  if ("error" in auth) return auth.error;

  const result = await deleteTeam(auth.business.id, teamId);
  if (result === "not_found") return NOT_FOUND();
  if (result === "has_fixture") {
    return NextResponse.json(
      { error: "La categoría ya tiene fixture. Borralo antes de dar de baja una pareja." },
      { status: 409 }
    );
  }
  return NextResponse.json({ ok: true });
}

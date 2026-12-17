import { NextResponse } from "next/server";
import { UpdateTeamSchema } from "@/contracts/tournament.contract";
import { deleteTeam, setTeamPaid } from "@/services/tournaments";
import { authorizeTournaments, invalid } from "../../../authorize";

type Context = { params: Promise<{ slug: string; tournamentId: string; teamId: string }> };

const NOT_FOUND = () => NextResponse.json({ error: "Pareja no encontrada." }, { status: 404 });

/** Marca o desmarca el pago de la inscripción. */
export async function PATCH(req: Request, context: Context) {
  const { slug, teamId } = await context.params;
  const auth = await authorizeTournaments(slug);
  if ("error" in auth) return auth.error;

  const parsed = UpdateTeamSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return invalid(parsed.error.issues);

  return (await setTeamPaid(auth.business.id, teamId, parsed.data.paid)) ? NextResponse.json({ ok: true }) : NOT_FOUND();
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

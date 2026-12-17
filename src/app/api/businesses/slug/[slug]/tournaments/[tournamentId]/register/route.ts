import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasFeature } from "@/lib/plans";
import { getClientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { RegisterTeamSchema } from "@/contracts/tournament.contract";
import { registerTeam } from "@/services/tournaments";
import { invalid } from "../../authorize";

type Context = { params: Promise<{ slug: string; tournamentId: string }> };

/** Inscripción pública de una pareja (sin login). */
export async function POST(req: Request, context: Context) {
  const limit = rateLimit(`tournament-register:ip:${getClientIp(req)}`, 30, 10 * 60 * 1000);
  if (!limit.allowed) {
    return tooManyRequests(limit.retryAfterSeconds, "Demasiadas inscripciones seguidas. Probá de nuevo en unos minutos.");
  }

  const { slug, tournamentId } = await context.params;
  const tournament = await prisma.tournament.findFirst({
    where: { id: tournamentId, business: { slug } },
    select: { business: { select: { plan: true } } },
  });
  if (!tournament || !hasFeature(tournament.business.plan, "tournaments")) {
    return NextResponse.json({ error: "Torneo no encontrado." }, { status: 404 });
  }

  const parsed = RegisterTeamSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return invalid(parsed.error.issues);

  const result = await registerTeam(tournamentId, parsed.data);
  switch (result.status) {
    case "not_found":
      return NextResponse.json({ error: "Categoría no encontrada." }, { status: 404 });
    case "closed":
      return NextResponse.json({ error: "La inscripción está cerrada." }, { status: 409 });
    case "full":
      return NextResponse.json({ error: "No quedan lugares en esa categoría." }, { status: 409 });
    case "duplicate":
      return NextResponse.json(
        { error: "Uno de los teléfonos ya está inscripto en esa categoría." },
        { status: 409 }
      );
    case "no_days":
      return NextResponse.json({ error: "Marcá al menos un día en el que puedan jugar." }, { status: 400 });
    case "ok":
      return NextResponse.json(result.team, { status: 201 });
  }
}

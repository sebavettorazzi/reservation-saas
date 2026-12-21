import { NextResponse } from "next/server";
import { getCurrentUser, getOwnedBusiness } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasFeature } from "@/lib/plans";
import { getClientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import {
  OrganizerRegisterTeamSchema,
  RegisterFootballTeamSchema,
  RegisterTeamSchema,
} from "@/contracts/tournament.contract";
import { registerTeam } from "@/services/tournaments";
import { registerFootballTeam } from "@/services/tournament-football-db";
import { invalid } from "../../authorize";

type Context = { params: Promise<{ slug: string; tournamentId: string }> };

/** Inscripción pública de una pareja o de un equipo de fútbol (sin login). */
export async function POST(req: Request, context: Context) {
  const { slug, tournamentId } = await context.params;

  // El organizador logueado puede cargar muchas parejas seguidas (las que se anotaron por WhatsApp).
  const user = await getCurrentUser();
  const isOrganizer = Boolean(user && (await getOwnedBusiness(user, slug)));
  if (!isOrganizer) {
    const limit = rateLimit(`tournament-register:ip:${getClientIp(req)}`, 30, 10 * 60 * 1000);
    if (!limit.allowed) {
      return tooManyRequests(limit.retryAfterSeconds, "Demasiadas inscripciones seguidas. Probá de nuevo en unos minutos.");
    }
  }

  const tournament = await prisma.tournament.findFirst({
    where: { id: tournamentId, business: { slug, suspendedAt: null } },
    select: { sport: true, business: { select: { plan: true } } },
  });
  if (!tournament || !hasFeature(tournament.business.plan, "tournaments")) {
    return NextResponse.json({ error: "Torneo no encontrado." }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  let result: Awaited<ReturnType<typeof registerFootballTeam>>;
  if (tournament.sport === "FOOTBALL") {
    const parsed = RegisterFootballTeamSchema.safeParse(body);
    if (!parsed.success) return invalid(parsed.error.issues);
    result = await registerFootballTeam(tournamentId, parsed.data);
  } else {
    const parsed = (isOrganizer ? OrganizerRegisterTeamSchema : RegisterTeamSchema).safeParse(body);
    if (!parsed.success) return invalid(parsed.error.issues);
    result = await registerTeam(tournamentId, parsed.data, { organizer: isOrganizer });
  }
  switch (result.status) {
    case "duplicate_name":
      return NextResponse.json({ error: "Ya hay un equipo inscripto con ese nombre." }, { status: 409 });
    case "duplicate_dni":
      return NextResponse.json(
        { error: `El DNI ${result.dni} ya está en la lista de otro equipo.` },
        { status: 409 }
      );
    case "not_found":
      return NextResponse.json({ error: "Categoría no encontrada." }, { status: 404 });
    case "closed":
      return NextResponse.json({ error: "La inscripción está cerrada." }, { status: 409 });
    case "full":
      return NextResponse.json({ error: "No quedan lugares en esa categoría." }, { status: 409 });
    case "duplicate":
      return NextResponse.json(
        {
          error:
            tournament.sport === "FOOTBALL"
              ? "Ese teléfono ya inscribió un equipo."
              : "Uno de los teléfonos ya está inscripto en esa categoría.",
        },
        { status: 409 }
      );
    case "no_days":
      return NextResponse.json({ error: "Marcá al menos un día en el que puedan jugar." }, { status: 400 });
    case "ok":
      return NextResponse.json(result.team, { status: 201 });
  }
}

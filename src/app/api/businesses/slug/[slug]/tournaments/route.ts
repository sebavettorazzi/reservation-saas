import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CreateTournamentSchema } from "@/contracts/tournament.contract";
import { createTournament, listTournaments } from "@/services/tournaments";
import { authorizeTournaments, invalid } from "./authorize";

type Context = { params: Promise<{ slug: string }> };

/** Torneos del negocio y las canchas activas para elegir al crear uno. */
export async function GET(_req: Request, context: Context) {
  const { slug } = await context.params;
  const auth = await authorizeTournaments(slug);
  if ("error" in auth) return auth.error;

  const [tournaments, courts] = await Promise.all([
    listTournaments(auth.business.id),
    prisma.staff.findMany({
      where: { businessId: auth.business.id, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, services: { select: { service: { select: { name: true } } } } },
    }),
  ]);

  return NextResponse.json({
    tournaments,
    courts: courts.map((court) => ({
      id: court.id,
      name: court.name,
      type: court.services[0]?.service.name ?? null,
    })),
  });
}

export async function POST(req: Request, context: Context) {
  const { slug } = await context.params;
  const auth = await authorizeTournaments(slug);
  if ("error" in auth) return auth.error;

  const parsed = CreateTournamentSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return invalid(parsed.error.issues);

  const result = await createTournament(auth.business.id, parsed.data);
  if (result.status === "invalid_courts") {
    return NextResponse.json({ error: "Alguna de las canchas elegidas no existe o está desactivada." }, { status: 400 });
  }

  return NextResponse.json(result, { status: 201 });
}

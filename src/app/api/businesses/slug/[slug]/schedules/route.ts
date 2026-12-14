import { NextResponse } from "next/server";
import { getCurrentUser, getOwnedBusiness } from "@/lib/auth";
import { UpdateCourtSchedulesSchema } from "@/contracts/court-schedule.contract";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ slug: string }> };

export async function GET(_req: Request, context: Context) {
  const { slug } = await context.params;
  const user = await getCurrentUser();
  const business = user ? await getOwnedBusiness(user, slug) : null;

  if (!business) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const courts = await prisma.staff.findMany({
    where: { businessId: business.id, active: true },
    orderBy: { name: "asc" },
    include: {
      schedules: { orderBy: { weekday: "asc" } },
      services: { select: { service: { select: { duration: true } } } },
    },
  });

  // Para cada cancha se informa la duración más corta de sus servicios, así el
  // panel puede mostrar a qué hora arranca el último turno.
  return NextResponse.json(
    courts.map(({ services, ...court }) => ({
      ...court,
      minDuration: services.length > 0 ? Math.min(...services.map(({ service }) => service.duration)) : null,
    }))
  );
}

export async function PATCH(req: Request, context: Context) {
  const { slug } = await context.params;
  const user = await getCurrentUser();
  const business = user ? await getOwnedBusiness(user, slug) : null;

  if (!business) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = UpdateCourtSchedulesSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Horarios inválidos.", details: parsed.error.flatten() }, { status: 400 });
  }

  const staffIds = [...new Set(parsed.data.schedules.map((schedule) => schedule.staffId))];
  const ownedCourts = await prisma.staff.count({ where: { id: { in: staffIds }, businessId: business.id } });
  if (ownedCourts !== staffIds.length) return NextResponse.json({ error: "Cancha inválida." }, { status: 400 });

  await prisma.$transaction(
    parsed.data.schedules.map((schedule) =>
      prisma.courtSchedule.upsert({
        where: { staffId_weekday: { staffId: schedule.staffId, weekday: schedule.weekday } },
        update: {
          startMinute: schedule.startMinute,
          endMinute: schedule.endMinute,
          slotInterval: schedule.slotInterval,
          isOpen: schedule.isOpen,
        },
        create: schedule,
      })
    )
  );

  return NextResponse.json({ ok: true });
}

import { NextResponse } from "next/server";
import { getCurrentUser, getOwnedBusiness } from "@/lib/auth";
import {
  CreateScheduleExceptionSchema,
  DeleteScheduleExceptionsSchema,
} from "@/contracts/court-schedule.contract";
import { prisma } from "@/lib/prisma";
import { countAppointmentsOutsideHours, fromDbDate, toDbDate } from "@/services/court-hours";

type Context = { params: Promise<{ slug: string }> };

async function getBusiness(context: Context) {
  const { slug } = await context.params;
  const user = await getCurrentUser();
  return user ? getOwnedBusiness(user.id, slug) : null;
}

function todayInArgentina() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Cordoba" });
}

async function listExceptions(businessId: string, from: string) {
  const exceptions = await prisma.courtScheduleException.findMany({
    where: { staff: { businessId }, date: { gte: toDbDate(from) } },
    orderBy: [{ date: "asc" }, { staff: { name: "asc" } }],
    include: { staff: { select: { id: true, name: true } } },
  });

  return exceptions.map((exception) => ({
    id: exception.id,
    date: fromDbDate(exception.date),
    staffId: exception.staff.id,
    staffName: exception.staff.name,
    isOpen: exception.isOpen,
    startMinute: exception.startMinute,
    endMinute: exception.endMinute,
    note: exception.note,
  }));
}

/** Excepciones desde hoy (o desde ?from=YYYY-MM-DD) en adelante. */
export async function GET(req: Request, context: Context) {
  const business = await getBusiness(context);
  if (!business) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const from = new URL(req.url).searchParams.get("from");
  const fromDate = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : todayInArgentina();

  return NextResponse.json({ exceptions: await listExceptions(business.id, fromDate) });
}

/** Crea o reemplaza la excepción de cada cancha elegida para esa fecha. */
export async function POST(req: Request, context: Context) {
  const business = await getBusiness(context);
  if (!business) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = CreateScheduleExceptionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Excepción inválida.";
    return NextResponse.json({ error: message, details: parsed.error.flatten() }, { status: 400 });
  }

  const { date, isOpen, note } = parsed.data;
  const staffIds = [...new Set(parsed.data.staffIds)];
  const ownedCourts = await prisma.staff.count({ where: { id: { in: staffIds }, businessId: business.id } });
  if (ownedCourts !== staffIds.length) return NextResponse.json({ error: "Cancha inválida." }, { status: 400 });

  const hours = isOpen
    ? { startMinute: parsed.data.startMinute!, endMinute: parsed.data.endMinute! }
    : null;
  const data = {
    isOpen,
    startMinute: hours?.startMinute ?? null,
    endMinute: hours?.endMinute ?? null,
    note: note || null,
  };

  await prisma.$transaction(
    staffIds.map((staffId) =>
      prisma.courtScheduleException.upsert({
        where: { staffId_date: { staffId, date: toDbDate(date) } },
        update: data,
        create: { staffId, date: toDbDate(date), ...data },
      })
    )
  );

  // Las reservas ya tomadas no se cancelan solas: se avisa para revisarlas en Agenda.
  const appointmentsOutside = await countAppointmentsOutsideHours(staffIds, date, hours);

  return NextResponse.json(
    { exceptions: await listExceptions(business.id, todayInArgentina()), appointmentsOutside },
    { status: 201 }
  );
}

/** Quita excepciones: la cancha vuelve a su horario semanal ese día. */
export async function DELETE(req: Request, context: Context) {
  const business = await getBusiness(context);
  if (!business) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = DeleteScheduleExceptionsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });

  await prisma.courtScheduleException.deleteMany({
    where: { id: { in: parsed.data.ids }, staff: { businessId: business.id } },
  });

  return NextResponse.json({ exceptions: await listExceptions(business.id, todayInArgentina()) });
}

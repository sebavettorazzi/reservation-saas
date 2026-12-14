import { prisma } from "../lib/prisma";
import type { CreateCourtInput, UpdateCourtInput } from "../contracts/court.contract";

/** Horario semanal por defecto de una cancha nueva sin otra de la cual copiar: todos los días de 7 a 22. */
const DEFAULT_SCHEDULE = { startMinute: 420, endMinute: 1320, slotInterval: 30, isOpen: true };

/** Turnos que impiden desactivar una cancha: los que todavía no terminaron y no están cancelados. */
function upcomingAppointmentsWhere(staffId: string, now: Date) {
  return { staffId, status: { not: "CANCELLED" as const }, endTime: { gt: now } };
}

export type CourtSummary = {
  id: string;
  name: string;
  active: boolean;
  tariffs: { id: string; name: string; duration: number; price: number }[];
  upcomingAppointments: number;
};

/** Todas las canchas del negocio, activas primero, con su tarifa y cuántos turnos le quedan por delante. */
export async function listBusinessCourts(businessId: string, now: Date = new Date()): Promise<CourtSummary[]> {
  const courts = await prisma.staff.findMany({
    where: { businessId },
    orderBy: [{ active: "desc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      active: true,
      services: { select: { service: { select: { id: true, name: true, duration: true, price: true } } } },
      _count: { select: { appointments: { where: { status: { not: "CANCELLED" }, endTime: { gt: now } } } } },
    },
  });

  return courts.map(({ services, _count, ...court }) => ({
    ...court,
    tariffs: services.map(({ service }) => service),
    upcomingAppointments: _count.appointments,
  }));
}

/** Tarifas del negocio, para elegir una al crear una cancha. */
export async function listBusinessTariffs(businessId: string) {
  return prisma.service.findMany({
    where: { businessId },
    orderBy: [{ name: "asc" }],
    select: { id: true, name: true, duration: true, price: true },
  });
}

async function nameTaken(businessId: string, name: string, exceptId?: string) {
  const existing = await prisma.staff.findFirst({
    where: { businessId, name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  return existing !== null;
}

export type CreateCourtResult =
  | { status: "ok"; court: { id: string; name: string } }
  | { status: "name_taken" }
  | { status: "tariff_not_found" }
  | { status: "tariff_name_taken" };

/**
 * Crea una cancha con su tarifa. El horario semanal se copia de otra cancha
 * activa con la misma tarifa (o de cualquier cancha activa); si no hay
 * ninguna, queda abierta todos los días de 7 a 22. Se ajusta en Horarios.
 */
export async function createBusinessCourt(businessId: string, input: CreateCourtInput): Promise<CreateCourtResult> {
  if (await nameTaken(businessId, input.name)) {
    return { status: "name_taken" };
  }

  let serviceId: string | null = null;
  const newTariff = "serviceId" in input.tariff ? null : input.tariff;

  if ("serviceId" in input.tariff) {
    const service = await prisma.service.findFirst({
      where: { id: input.tariff.serviceId, businessId },
      select: { id: true },
    });
    if (!service) return { status: "tariff_not_found" };
    serviceId = service.id;
  } else {
    const existing = await prisma.service.findFirst({
      where: { businessId, name: { equals: input.tariff.name, mode: "insensitive" } },
      select: { id: true },
    });
    if (existing) return { status: "tariff_name_taken" };
  }

  const candidates = await prisma.staff.findMany({
    where: { businessId, active: true, schedules: { some: {} } },
    orderBy: { name: "asc" },
    select: {
      services: { select: { serviceId: true } },
      schedules: { select: { weekday: true, startMinute: true, endMinute: true, slotInterval: true, isOpen: true } },
    },
  });
  const template =
    candidates.find((candidate) => candidate.services.some((link) => link.serviceId === serviceId)) ?? candidates[0];

  const schedules = template?.schedules.length
    ? template.schedules
    : Array.from({ length: 7 }, (_, weekday) => ({ weekday, ...DEFAULT_SCHEDULE }));

  const court = await prisma.$transaction(async (tx) => {
    const tariffId =
      serviceId ??
      (
        await tx.service.create({
          data: {
            businessId,
            name: newTariff!.name,
            duration: newTariff!.duration,
            price: newTariff!.price,
          },
          select: { id: true },
        })
      ).id;

    return tx.staff.create({
      data: {
        businessId,
        name: input.name,
        services: { create: { serviceId: tariffId } },
        schedules: { create: schedules },
      },
      select: { id: true, name: true },
    });
  });

  return { status: "ok", court };
}

export type UpdateCourtResult =
  | { status: "ok"; court: { id: string; name: string; active: boolean } }
  | { status: "not_found" }
  | { status: "name_taken" }
  | { status: "has_upcoming_appointments"; count: number; next: Date };

/**
 * Renombra, desactiva o reactiva una cancha. No se borra nunca: así sus turnos
 * pasados siguen en Estadísticas y Finanzas. Para desactivarla no tiene que
 * tener turnos por delante (pendientes o confirmados): primero se cancelan o
 * se espera a que pasen, para no dejar a nadie con una reserva en una cancha
 * que ya no se ofrece.
 */
export async function updateBusinessCourt(
  businessId: string,
  courtId: string,
  input: UpdateCourtInput,
  now: Date = new Date()
): Promise<UpdateCourtResult> {
  const court = await prisma.staff.findFirst({ where: { id: courtId, businessId }, select: { id: true, active: true } });
  if (!court) return { status: "not_found" };

  if (input.name !== undefined && (await nameTaken(businessId, input.name, courtId))) {
    return { status: "name_taken" };
  }

  if (input.active === false && court.active) {
    const where = upcomingAppointmentsWhere(courtId, now);
    const [count, next] = await Promise.all([
      prisma.appointment.count({ where }),
      prisma.appointment.findFirst({ where, orderBy: { startTime: "asc" }, select: { startTime: true } }),
    ]);
    if (next) return { status: "has_upcoming_appointments", count, next: next.startTime };
  }

  const updated = await prisma.staff.update({
    where: { id: courtId },
    data: { name: input.name, active: input.active },
    select: { id: true, name: true, active: true },
  });

  return { status: "ok", court: updated };
}

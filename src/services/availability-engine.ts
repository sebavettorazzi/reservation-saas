import { prisma } from "../lib/prisma";
import { resolveDayHours } from "./court-hours";
import { listTournamentBlocks } from "./tournaments";

type Slot = {
  start: Date;
  end: Date;
  availableStaff: { id: string; name: string }[];
  bestStaffId: string | null;
};

type DateParts = { year: number; month: number; day: number };

const ARGENTINA_UTC_OFFSET_HOURS = 3;

function getArgentinaDateParts(value: Date | string): DateParts {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return { year, month, day };
  }

  const date = typeof value === "string" ? new Date(value) : value;
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Cordoba",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  return {
    year: Number(formatted.find((part) => part.type === "year")?.value),
    month: Number(formatted.find((part) => part.type === "month")?.value),
    day: Number(formatted.find((part) => part.type === "day")?.value),
  };
}

function argentinaDateAt(parts: DateParts, minutes: number) {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;

  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, hour + ARGENTINA_UTC_OFFSET_HOURS, minute));
}

function getArgentinaDayBounds(parts: DateParts) {
  return {
    start: argentinaDateAt(parts, 0),
    end: argentinaDateAt({ ...parts, day: parts.day + 1 }, 0),
  };
}

function getWeekday(parts: DateParts) {
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12)).getUTCDay();
}

function staffIsBusy(
  staffId: string,
  slot: { start: Date; end: Date },
  appointments: Array<{ staffId: string | null; startTime: Date; endTime: Date }>
) {
  return appointments.some(
    (appointment) =>
      appointment.staffId === staffId &&
      appointment.startTime < slot.end &&
      appointment.endTime > slot.start
  );
}

export async function getAvailableSlots(
  businessId: string,
  serviceId: string,
  date: Date | string,
  now: Date = new Date()
): Promise<Slot[]> {
  const parts = getArgentinaDateParts(date);
  const weekday = getWeekday(parts);
  const dbDate = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const service = await prisma.service.findFirst({
    where: { id: serviceId, businessId },
    include: {
      business: { select: { suspendedAt: true } },
      staff: {
        // Las canchas desactivadas no se ofrecen.
        where: { staff: { active: true } },
        include: {
          staff: {
            include: {
              schedules: { where: { weekday } },
              scheduleExceptions: { where: { date: dbDate } },
            },
          },
        },
      },
    },
  });

  if (!service) {
    throw new Error("Service not found");
  }

  // Negocio suspendido desde /superadmin: no se ofrece ningún horario.
  if (service.business.suspendedAt) {
    return [];
  }

  const { start, end } = getArgentinaDayBounds(parts);
  const dateKey = `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
  const [bookings, tournamentBlocks] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        businessId,
        status: { not: "CANCELLED" },
        startTime: { gte: start, lt: end },
      },
      select: { staffId: true, startTime: true, endTime: true },
    }),
    listTournamentBlocks(businessId, dateKey),
  ]);
  // Las canchas de un torneo están ocupadas en toda la franja del torneo.
  const appointments = [
    ...bookings,
    ...tournamentBlocks.map((block) => ({ staffId: block.staffId, startTime: block.start, endTime: block.end })),
  ];
  const slots = new Map<string, Slot>();

  for (const staffService of service.staff) {
    const staff = staffService.staff;
    // Una excepción por fecha reemplaza el horario semanal de ese día.
    const hours = resolveDayHours(staff.schedules[0], staff.scheduleExceptions[0]);

    if (!hours) {
      continue;
    }

    for (
      let minute = hours.startMinute;
      minute + service.duration <= hours.endMinute;
      minute += hours.slotInterval
    ) {
      const slot = {
        start: argentinaDateAt(parts, minute),
        end: argentinaDateAt(parts, minute + service.duration),
      };

      // Un turno que ya empezó no se puede reservar.
      if (slot.start <= now || staffIsBusy(staff.id, slot, appointments)) {
        continue;
      }

      const key = slot.start.toISOString();
      const current = slots.get(key) ?? {
        ...slot,
        availableStaff: [],
        bestStaffId: null,
      };
      current.availableStaff.push({ id: staff.id, name: staff.name });
      current.bestStaffId ??= staff.id;
      slots.set(key, current);
    }
  }

  return Array.from(slots.values()).sort(
    (left, right) => left.start.getTime() - right.start.getTime()
  );
}

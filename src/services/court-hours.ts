import { prisma } from "../lib/prisma";

/**
 * Horario efectivo de una cancha en un día puntual.
 *
 * El horario semanal (CourtSchedule) define cada día de la semana. Una
 * excepción por fecha (CourtScheduleException) lo reemplaza ese día: puede
 * cerrar la cancha o cambiar la apertura y el cierre. Los minutos se cuentan
 * desde las 00:00 en horario argentino; el cierre puede ser 1440 (medianoche).
 */
export type DayHours = {
  startMinute: number;
  endMinute: number;
  slotInterval: number;
};

type WeeklySchedule = {
  startMinute: number;
  endMinute: number;
  slotInterval: number;
  isOpen: boolean;
};

type ScheduleException = {
  isOpen: boolean;
  startMinute: number | null;
  endMinute: number | null;
};

/** Intervalo entre turnos cuando la cancha abre un día que no tiene horario semanal. */
export const DEFAULT_SLOT_INTERVAL = 60;

export function resolveDayHours(
  weekly: WeeklySchedule | null | undefined,
  exception: ScheduleException | null | undefined
): DayHours | null {
  if (exception) {
    if (!exception.isOpen || exception.startMinute == null || exception.endMinute == null) {
      return null;
    }

    return {
      startMinute: exception.startMinute,
      endMinute: exception.endMinute,
      slotInterval: weekly?.slotInterval ?? DEFAULT_SLOT_INTERVAL,
    };
  }

  if (!weekly?.isOpen) {
    return null;
  }

  return {
    startMinute: weekly.startMinute,
    endMinute: weekly.endMinute,
    slotInterval: weekly.slotInterval,
  };
}

/** Convierte "YYYY-MM-DD" al valor que Prisma guarda en una columna DATE. */
export function toDbDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/** Convierte una columna DATE de Prisma a "YYYY-MM-DD". */
export function fromDbDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

/** Inicio y fin (excluido) de un día en horario argentino (UTC-3, sin horario de verano). */
export function argentinaDayRange(date: string, startMinute = 0, endMinute = 1440) {
  const [year, month, day] = date.split("-").map(Number);
  const at = (minutes: number) =>
    new Date(Date.UTC(year, month - 1, day, 3, minutes));

  return { start: at(startMinute), end: at(endMinute) };
}

/**
 * Cuenta las reservas activas de una cancha en una fecha que quedan fuera del
 * horario indicado (o todas, si el día queda cerrado). Sirve para avisar al
 * administrador al cargar una excepción: las reservas no se cancelan solas.
 */
export async function countAppointmentsOutsideHours(
  staffIds: string[],
  date: string,
  hours: { startMinute: number; endMinute: number } | null
) {
  const day = argentinaDayRange(date);
  const appointments = await prisma.appointment.findMany({
    where: {
      staffId: { in: staffIds },
      status: { not: "CANCELLED" },
      startTime: { gte: day.start, lt: day.end },
    },
    select: { startTime: true, endTime: true },
  });

  if (!hours) {
    return appointments.length;
  }

  const open = argentinaDayRange(date, hours.startMinute, hours.endMinute);

  return appointments.filter(
    (appointment) => appointment.startTime < open.start || appointment.endTime > open.end
  ).length;
}

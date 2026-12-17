import { prisma } from "../lib/prisma";
import { getAvailableSlots } from "./availability-engine";
import { resolveDayHours, toDbDate } from "./court-hours";
import { listTournamentBlocks } from "./tournaments";

export type CourtFreeSlot = {
  start: string;
  end: string;
  serviceId: string;
  serviceName: string;
  price: number;
};

export type CourtFreeSlots = {
  staffId: string;
  name: string;
  slots: CourtFreeSlot[];
  /** Horario de ese día (apertura y cierre en minutos), o null si la cancha está cerrada. */
  hours: { startMinute: number; endMinute: number } | null;
  /** Hay una excepción por fecha que reemplaza el horario semanal. */
  special: boolean;
  note: string | null;
  /** Franjas bloqueadas por torneos ese día. */
  tournaments: { name: string; start: string; end: string }[];
};

/**
 * Turnos libres por cancha para un día (YYYY-MM-DD, horario argentino).
 *
 * Reutiliza el mismo motor de disponibilidad que la reserva pública: consulta
 * cada servicio del negocio y agrupa los horarios libres por cancha. Si una
 * cancha ofrece más de un servicio en el mismo horario, se muestra el de menor
 * duración. El motor ya descarta los turnos que empezaron.
 */
export async function listCourtFreeSlots(
  businessId: string,
  date: string,
  now: Date = new Date()
): Promise<CourtFreeSlots[]> {
  const [courts, services, blocks] = await Promise.all([
    prisma.staff.findMany({
      where: { businessId, active: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        schedules: { where: { weekday: toDbDate(date).getUTCDay() } },
        scheduleExceptions: { where: { date: toDbDate(date) } },
      },
    }),
    prisma.service.findMany({
      where: { businessId },
      orderBy: [{ duration: "asc" }, { name: "asc" }],
      select: { id: true, name: true, duration: true, price: true },
    }),
    listTournamentBlocks(businessId, date),
  ]);

  const slotsByCourt = new Map<string, Map<string, CourtFreeSlot>>(
    courts.map((court) => [court.id, new Map()])
  );

  const availability = await Promise.all(
    services.map(async (service) => ({
      service,
      slots: await getAvailableSlots(businessId, service.id, date, now),
    }))
  );

  // Los servicios vienen ordenados por duración: el primero que ocupa un
  // horario en una cancha es el más corto y se conserva.
  for (const { service, slots } of availability) {
    for (const slot of slots) {
      for (const staff of slot.availableStaff) {
        const courtSlots = slotsByCourt.get(staff.id);
        const key = slot.start.toISOString();

        if (!courtSlots || courtSlots.has(key)) {
          continue;
        }

        courtSlots.set(key, {
          start: key,
          end: slot.end.toISOString(),
          serviceId: service.id,
          serviceName: service.name,
          price: service.price,
        });
      }
    }
  }

  return courts.map((court) => {
    const exception = court.scheduleExceptions[0] ?? null;
    const hours = resolveDayHours(court.schedules[0], exception);

    return {
      staffId: court.id,
      name: court.name,
      hours: hours && { startMinute: hours.startMinute, endMinute: hours.endMinute },
      special: exception !== null,
      note: exception?.note ?? null,
      tournaments: blocks
        .filter((block) => block.staffId === court.id)
        .map((block) => ({ name: block.label, start: block.start.toISOString(), end: block.end.toISOString() })),
      slots: Array.from(slotsByCourt.get(court.id)?.values() ?? []).sort((left, right) =>
        left.start.localeCompare(right.start)
      ),
    };
  });
}

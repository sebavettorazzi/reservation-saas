import { prisma } from "../lib/prisma";
import { getAvailableSlots } from "./availability-engine";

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
};

/**
 * Turnos libres por cancha para un día (YYYY-MM-DD, horario argentino).
 *
 * Reutiliza el mismo motor de disponibilidad que la reserva pública: consulta
 * cada servicio del negocio y agrupa los horarios libres por cancha. Si una
 * cancha ofrece más de un servicio en el mismo horario, se muestra el de menor
 * duración. Los turnos que ya empezaron no se listan.
 */
export async function listCourtFreeSlots(
  businessId: string,
  date: string,
  now: Date = new Date()
): Promise<CourtFreeSlots[]> {
  const [courts, services] = await Promise.all([
    prisma.staff.findMany({
      where: { businessId },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.service.findMany({
      where: { businessId },
      orderBy: [{ duration: "asc" }, { name: "asc" }],
      select: { id: true, name: true, duration: true, price: true },
    }),
  ]);

  const slotsByCourt = new Map<string, Map<string, CourtFreeSlot>>(
    courts.map((court) => [court.id, new Map()])
  );

  const availability = await Promise.all(
    services.map(async (service) => ({
      service,
      slots: await getAvailableSlots(businessId, service.id, date),
    }))
  );

  // Los servicios vienen ordenados por duración: el primero que ocupa un
  // horario en una cancha es el más corto y se conserva.
  for (const { service, slots } of availability) {
    for (const slot of slots) {
      if (slot.start <= now) {
        continue;
      }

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

  return courts.map((court) => ({
    staffId: court.id,
    name: court.name,
    slots: Array.from(slotsByCourt.get(court.id)?.values() ?? []).sort((left, right) =>
      left.start.localeCompare(right.start)
    ),
  }));
}

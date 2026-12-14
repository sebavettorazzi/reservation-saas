import { prisma } from "../lib/prisma";

/** Datos de actividad de un negocio: lo que se borra al dejarlo en cero. */
export type BusinessActivityCounts = {
  appointments: number;
  customers: number;
  expenses: number;
  notifications: number;
};

/** Configuración que se conserva al dejar un negocio en cero. */
export type BusinessSetupCounts = {
  courts: number;
  services: number;
  weeklySchedules: number;
  specialDays: number;
  extraAdmins: number;
};

export type BusinessResetPreview =
  | { status: "business_not_found" }
  | {
      status: "ok";
      business: { id: string; name: string; slug: string | null; plan: string; ownerEmail: string };
      toDelete: BusinessActivityCounts;
      toKeep: BusinessSetupCounts;
    };

/**
 * Cuenta lo que se borraría (turnos, clientes, gastos y avisos de WhatsApp) y
 * lo que queda (canchas, precios, horarios, días especiales, admins), sin
 * tocar nada.
 */
export async function previewBusinessReset(slug: string): Promise<BusinessResetPreview> {
  const business = await prisma.business.findUnique({
    where: { slug },
    select: { id: true, name: true, slug: true, plan: true, owner: { select: { email: true } } },
  });

  if (!business) {
    return { status: "business_not_found" };
  }

  const businessId = business.id;
  const [appointments, customers, expenses, notifications, courts, services, weeklySchedules, specialDays, extraAdmins] =
    await Promise.all([
      prisma.appointment.count({ where: { businessId } }),
      prisma.customer.count({ where: { businessId } }),
      prisma.expense.count({ where: { businessId } }),
      prisma.notification.count({ where: { businessId } }),
      prisma.staff.count({ where: { businessId } }),
      prisma.service.count({ where: { businessId } }),
      prisma.courtSchedule.count({ where: { staff: { businessId } } }),
      prisma.courtScheduleException.count({ where: { staff: { businessId } } }),
      prisma.businessMember.count({ where: { businessId } }),
    ]);

  return {
    status: "ok",
    business: {
      id: business.id,
      name: business.name,
      slug: business.slug,
      plan: business.plan,
      ownerEmail: business.owner.email,
    },
    toDelete: { appointments, customers, expenses, notifications },
    toKeep: { courts, services, weeklySchedules, specialDays, extraAdmins },
  };
}

/**
 * Deja la actividad de un negocio en cero: borra sus turnos, clientes, gastos
 * y avisos de WhatsApp, todo en una sola transacción. No toca el negocio, su
 * plan, canchas, precios, horarios, días especiales ni usuarios.
 */
export async function resetBusinessActivity(businessId: string): Promise<BusinessActivityCounts> {
  return prisma.$transaction(async (tx) => {
    const notifications = (await tx.notification.deleteMany({ where: { businessId } })).count;
    // Avisos de otro negocio que apunten a estos turnos (no debería haber).
    await tx.notification.updateMany({
      where: { appointment: { businessId } },
      data: { appointmentId: null },
    });
    const appointments = (await tx.appointment.deleteMany({ where: { businessId } })).count;
    // Solo clientes sin turnos en ningún lado, por las dudas.
    const customers = (
      await tx.customer.deleteMany({ where: { businessId, appointments: { none: {} } } })
    ).count;
    const expenses = (await tx.expense.deleteMany({ where: { businessId } })).count;

    return { appointments, customers, expenses, notifications };
  });
}

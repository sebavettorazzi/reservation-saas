import { prisma } from "../lib/prisma";
import { hasFeature, type Plan } from "../lib/plans";

export type ChangePlanResult =
  | { status: "business_not_found" }
  | {
      status: "unchanged" | "changed";
      business: { name: string; slug: string | null };
      previousPlan: Plan;
      plan: Plan;
      /** Turnos que esperaban confirmación por WhatsApp y quedaron confirmados. */
      confirmedAppointments: number;
      /** Avisos de WhatsApp pendientes que se dieron de baja. */
      skippedNotifications: number;
    };

/**
 * Cambia el plan de un negocio. El panel, las APIs y el despachador de
 * WhatsApp leen el plan en cada pedido, así que el cambio vale al instante.
 *
 * Si el negocio pierde la confirmación por WhatsApp, los turnos que estaban
 * esperando ese pedido se confirman (como en Base) y los avisos pendientes se
 * dan de baja, para que no queden reservas colgadas en "pendiente".
 */
export async function changeBusinessPlan(slug: string, plan: Plan): Promise<ChangePlanResult> {
  const business = await prisma.business.findUnique({
    where: { slug },
    select: { id: true, name: true, slug: true, plan: true },
  });

  if (!business) {
    return { status: "business_not_found" };
  }

  const losesWhatsApp =
    hasFeature(business.plan, "whatsappConfirmation") && !hasFeature(plan, "whatsappConfirmation");

  return prisma.$transaction(async (tx) => {
    await tx.business.update({ where: { id: business.id }, data: { plan } });

    let confirmedAppointments = 0;
    let skippedNotifications = 0;

    if (losesWhatsApp) {
      const now = new Date();
      skippedNotifications = (
        await tx.notification.updateMany({
          where: { businessId: business.id, status: { in: ["PENDING", "SENDING"] } },
          data: { status: "SKIPPED", lastError: "El negocio pasó a un plan sin confirmación por WhatsApp." },
        })
      ).count;

      confirmedAppointments = (
        await tx.appointment.updateMany({
          where: {
            businessId: business.id,
            status: "PENDING",
            startTime: { gt: now },
            notifications: { some: { kind: "CUSTOMER_CONFIRMATION" } },
          },
          data: { status: "CONFIRMED" },
        })
      ).count;
    }

    return {
      status: business.plan === plan ? "unchanged" : "changed",
      business: { name: business.name, slug: business.slug },
      previousPlan: business.plan,
      plan,
      confirmedAppointments,
      skippedNotifications,
    };
  });
}

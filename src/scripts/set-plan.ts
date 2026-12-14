import { prisma } from "../lib/prisma";
import { PLANS, PLAN_LABELS, parsePlan } from "../lib/plans";
import { changeBusinessPlan } from "../services/business-plan";

/**
 * Cambia el plan de un negocio:
 *   npm run plan:set -- 2-de-abril premium
 *   npm run plan:set -- 2-de-abril base
 * Sin plan, muestra el plan actual. Usa el DATABASE_URL del entorno.
 */
async function main() {
  const [slug, planArg] = process.argv.slice(2);

  if (!slug) {
    throw new Error(`Uso: npm run plan:set -- <slug> [${PLANS.join("|").toLowerCase()}]`);
  }

  if (!planArg) {
    const business = await prisma.business.findUnique({ where: { slug }, select: { name: true, plan: true } });
    if (!business) throw new Error(`No existe un negocio con slug "${slug}".`);
    console.log(`${business.name} está en plan ${PLAN_LABELS[business.plan]}.`);
    return;
  }

  const plan = parsePlan(planArg);
  if (!plan) {
    throw new Error(`Plan inválido "${planArg}". Opciones: ${PLANS.join(", ").toLowerCase()}.`);
  }

  const result = await changeBusinessPlan(slug, plan);
  if (result.status === "business_not_found") {
    throw new Error(`No existe un negocio con slug "${slug}".`);
  }

  if (result.status === "unchanged") {
    console.log(`${result.business.name} ya estaba en plan ${PLAN_LABELS[plan]}.`);
    return;
  }

  console.log(
    `${result.business.name}: plan ${PLAN_LABELS[result.previousPlan]} → ${PLAN_LABELS[plan]}.`
  );
  if (result.confirmedAppointments || result.skippedNotifications) {
    console.log(
      `Turnos que esperaban WhatsApp y quedaron confirmados: ${result.confirmedAppointments}. ` +
        `Avisos dados de baja: ${result.skippedNotifications}.`
    );
  }
}

main()
  .finally(() => prisma.$disconnect())
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });

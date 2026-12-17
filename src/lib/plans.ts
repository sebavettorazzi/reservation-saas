/**
 * Qué incluye cada plan. Es la única fuente de verdad: pantallas, APIs y el
 * despachador de WhatsApp preguntan acá en vez de comparar con "PREMIUM".
 *
 * El plan se guarda por negocio (`Business.plan`) y todos los usuarios de ese
 * negocio ven lo que incluye. Cambiarlo en la base (ver `npm run plan:set`)
 * se refleja en la próxima carga del panel, sin tocar código ni redeployar.
 */
export type Plan = "BASE" | "PREMIUM";

export type PlanFeature =
  /** Pestaña Estadísticas: ocupación, ingresos por servicio y por cancha. */
  | "analytics"
  /** Pestaña Finanzas: gastos, ingresos y resultado. */
  | "finances"
  /** Pedido de confirmación por WhatsApp 3 h antes del turno. */
  | "whatsappConfirmation"
  /** Aviso por WhatsApp al dueño: reserva nueva, turno confirmado y turno cancelado. */
  | "whatsappOwnerAlerts"
  /** Pestaña Torneos: inscripción online de parejas, fixture y canchas bloqueadas. */
  | "tournaments";

export const PLANS: readonly Plan[] = ["BASE", "PREMIUM"];

const PLAN_FEATURES: Record<Plan, readonly PlanFeature[]> = {
  BASE: [],
  PREMIUM: ["analytics", "finances", "whatsappConfirmation", "whatsappOwnerAlerts", "tournaments"],
};

export const PLAN_LABELS: Record<Plan, string> = {
  BASE: "Base",
  PREMIUM: "Premium",
};

export function hasFeature(plan: Plan, feature: PlanFeature) {
  return PLAN_FEATURES[plan].includes(feature);
}

export function parsePlan(value: string | null | undefined): Plan | null {
  const normalized = value?.trim().toUpperCase();
  return PLANS.find((plan) => plan === normalized) ?? null;
}

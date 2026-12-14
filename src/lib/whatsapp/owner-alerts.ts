/**
 * Avisos por WhatsApp al dueño del negocio (Premium): reserva nueva, turno
 * confirmado por el cliente y turno cancelado por el cliente.
 *
 * Son mensajes que inicia el negocio, así que fuera de la ventana de 24 h
 * necesitan una plantilla aprobada por Meta, una por tipo de aviso. Los textos
 * de acá son los mismos que las plantillas (ver docs/WHATSAPP.md); sin la
 * plantilla configurada se mandan como texto libre, que solo llega si el dueño
 * le escribió al número del negocio en las últimas 24 h.
 *
 * Piezas puras: no tocan la base, así se pueden testear sin Postgres.
 */

export type OwnerAlertKind = "OWNER_NEW_BOOKING" | "OWNER_CONFIRMED" | "OWNER_CANCELLED";

export const OWNER_ALERT_KINDS: readonly OwnerAlertKind[] = [
  "OWNER_NEW_BOOKING",
  "OWNER_CONFIRMED",
  "OWNER_CANCELLED",
];

export type OwnerAlert = {
  kind: OwnerAlertKind;
  /** Número del dueño en formato WhatsApp (solo dígitos, con código de país). */
  to: string;
  businessName: string;
  customerName: string;
  /** Teléfono del cliente para mostrar, por ejemplo "+5491123456789". */
  customerPhone: string;
  /** "sábado 12 de diciembre". */
  dateLabel: string;
  /** "20:00". */
  timeLabel: string;
  /** "Cancha 1". */
  resourceLabel: string;
};

type OwnerAlertTemplate = {
  /** Nombre de la plantilla en Meta / Twilio. */
  name: string;
  /** Variable de entorno con el Content SID de Twilio (HX...). */
  twilioContentSidEnv: string;
  /** Variable de entorno con el nombre de la plantilla en Meta directo. */
  metaTemplateEnv: string;
  /** Texto con {{1}}...{{6}}, igual al que se carga en la plantilla. */
  body: string;
};

/**
 * Variables, iguales para las tres plantillas:
 * 1 negocio, 2 cliente, 3 fecha, 4 hora, 5 cancha, 6 teléfono del cliente.
 */
export const OWNER_ALERT_TEMPLATES: Record<OwnerAlertKind, OwnerAlertTemplate> = {
  OWNER_NEW_BOOKING: {
    name: "aviso_reserva_nueva",
    twilioContentSidEnv: "TWILIO_CONTENT_SID_OWNER_NEW_BOOKING",
    metaTemplateEnv: "WHATSAPP_TEMPLATE_OWNER_NEW_BOOKING",
    body:
      "Nueva reserva en {{1}}: {{2}} reservó el {{3}} a las {{4}} hs ({{5}}). " +
      "Teléfono del cliente: {{6}}. La podés ver en la Agenda del panel.",
  },
  OWNER_CONFIRMED: {
    name: "aviso_turno_confirmado",
    twilioContentSidEnv: "TWILIO_CONTENT_SID_OWNER_CONFIRMED",
    metaTemplateEnv: "WHATSAPP_TEMPLATE_OWNER_CONFIRMED",
    body:
      "Turno confirmado en {{1}}: {{2}} confirmó por WhatsApp su turno del {{3}} a las {{4}} hs ({{5}}). " +
      "Teléfono del cliente: {{6}}. Ya figura como confirmado en la Agenda.",
  },
  OWNER_CANCELLED: {
    name: "aviso_turno_cancelado",
    twilioContentSidEnv: "TWILIO_CONTENT_SID_OWNER_CANCELLED",
    metaTemplateEnv: "WHATSAPP_TEMPLATE_OWNER_CANCELLED",
    body:
      "Turno cancelado en {{1}}: {{2}} canceló por WhatsApp su turno del {{3}} a las {{4}} hs ({{5}}). " +
      "Teléfono del cliente: {{6}}. El horario quedó libre en la Agenda.",
  },
};

export const OWNER_ALERT_LABELS: Record<OwnerAlertKind, string> = {
  OWNER_NEW_BOOKING: "Reserva nueva",
  OWNER_CONFIRMED: "Turno confirmado",
  OWNER_CANCELLED: "Turno cancelado",
};

export function isOwnerAlertKind(kind: string): kind is OwnerAlertKind {
  return (OWNER_ALERT_KINDS as readonly string[]).includes(kind);
}

/**
 * Meta rechaza variables vacías o con saltos de línea, tabs o más de cuatro
 * espacios seguidos: se dejan en una sola línea y nunca vacías.
 */
export function templateValue(value: string) {
  return value.replace(/\s+/g, " ").trim() || "-";
}

/** Las 6 variables de la plantilla, en orden ("1" a "6"). */
export function buildOwnerAlertVariables(alert: Omit<OwnerAlert, "to" | "kind">) {
  return {
    "1": templateValue(alert.businessName),
    "2": templateValue(alert.customerName),
    "3": templateValue(alert.dateLabel),
    "4": templateValue(alert.timeLabel),
    "5": templateValue(alert.resourceLabel),
    "6": templateValue(alert.customerPhone),
  };
}

/** El texto del aviso, igual al de la plantilla con las variables puestas. */
export function buildOwnerAlertText(kind: OwnerAlertKind, alert: Omit<OwnerAlert, "to" | "kind">) {
  const variables: Record<string, string> = buildOwnerAlertVariables(alert);
  return OWNER_ALERT_TEMPLATES[kind].body.replace(/\{\{(\d)\}\}/g, (_, index: string) => variables[index] ?? "-");
}

/** Teléfono del cliente para el aviso: "+5491123456789" si se puede normalizar, o tal cual. */
export function displayPhone(normalized: string | null, raw: string | null | undefined) {
  if (normalized) {
    return `+${normalized}`;
  }

  return raw?.trim() || "sin teléfono";
}

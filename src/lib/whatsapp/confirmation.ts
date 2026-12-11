/**
 * Piezas puras del pedido de confirmación por WhatsApp: cómo se formatea el
 * turno en el mensaje y cómo se interpreta la respuesta del cliente. No tocan la
 * base, así se pueden testear sin Postgres.
 */

export const ARGENTINA_TIME_ZONE = "America/Argentina/Buenos_Aires";

export const CONFIRM_PREFIX = "CONFIRM:";
export const CANCEL_PREFIX = "CANCEL:";

/**
 * Fecha y hora del turno en horario argentino, como van en la plantilla:
 * "viernes 12 de diciembre" y "20:00".
 */
export function formatAppointmentLabels(startTime: Date) {
  const dateLabel = startTime
    .toLocaleDateString("es-AR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: ARGENTINA_TIME_ZONE,
    })
    // Intl pone "viernes, 12 de diciembre"; en la frase queda mejor sin coma.
    .replace(",", "");
  const timeLabel = startTime.toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: ARGENTINA_TIME_ZONE,
  });

  return { dateLabel, timeLabel };
}


export type InboundReply = {
  /** Número del cliente tal como lo manda el proveedor (con o sin "+" / "whatsapp:"). */
  from: string;
  /** Payload del botón, si el proveedor lo informa. */
  buttonPayload?: string | null;
  /** Texto del mensaje o del botón. */
  text?: string | null;
  /** Id del mensaje nuestro al que respondió (botón de plantilla), si el proveedor lo informa. */
  repliedToMessageId?: string | null;
};

export type ReplyIntent = "confirm" | "cancel";

const CONFIRM_WORDS = ["si", "confirmo", "confirmar", "confirmado", "confirm", "ok", "dale"];
const CANCEL_WORDS = ["no", "cancelo", "cancelar", "cancelado", "cancela", "cancel"];

/** Interpreta una respuesta escrita o el texto de un botón: "sí", "Confirmar", "no", "Cancelar"... */
export function parseReplyIntent(text: string): ReplyIntent | null {
  const normalized = text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .trim()
    .split(/\s+/)[0];

  if (!normalized) {
    return null;
  }

  if (CONFIRM_WORDS.includes(normalized)) {
    return "confirm";
  }

  if (CANCEL_WORDS.includes(normalized)) {
    return "cancel";
  }

  return null;
}

/**
 * Qué quiso hacer el cliente y, si el botón trae el código de la reserva, cuál.
 *
 * - Botón con payload propio ("CONFIRM:<token>"): la plantilla de Meta lo manda.
 * - Botón con id fijo (plantilla de Twilio, por ejemplo "confirmar"): se usa el
 *   texto del botón y, si no alcanza, el id.
 * - Texto libre: "SI", "no", etc.
 */
export function resolveReplyIntent(reply: { buttonPayload?: string | null; text?: string | null }): {
  intent: ReplyIntent | null;
  token: string | null;
} {
  const payload = reply.buttonPayload?.trim() || null;

  if (payload?.startsWith(CONFIRM_PREFIX)) {
    return { intent: "confirm", token: payload.slice(CONFIRM_PREFIX.length) || null };
  }

  if (payload?.startsWith(CANCEL_PREFIX)) {
    return { intent: "cancel", token: payload.slice(CANCEL_PREFIX.length) || null };
  }

  const intent =
    (reply.text ? parseReplyIntent(reply.text) : null) ?? (payload ? parseReplyIntent(payload) : null);

  return { intent, token: null };
}

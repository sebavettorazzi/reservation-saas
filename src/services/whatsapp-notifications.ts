import { randomBytes } from "node:crypto";
import { prisma } from "../lib/prisma";
import { getWhatsAppSender, maskPhone, type WhatsAppSender } from "../lib/whatsapp";
import { toWhatsAppNumber } from "../lib/whatsapp/phone";

const ARGENTINA_TIME_ZONE = "America/Argentina/Cordoba";
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 5 * 60 * 1000;
/** Un aviso en SENDING más viejo que esto se considera trabado (el proceso murió). */
const STUCK_SENDING_MS = 10 * 60 * 1000;

const CONFIRM_PREFIX = "CONFIRM:";
const CANCEL_PREFIX = "CANCEL:";

export type DispatchSummary = {
  mode: WhatsAppSender["mode"];
  processed: number;
  sent: number;
  simulated: number;
  skipped: number;
  failed: number;
  retrying: number;
};

function formatAppointmentLabels(startTime: Date) {
  const dateLabel = startTime.toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: ARGENTINA_TIME_ZONE,
  });
  const timeLabel = startTime.toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: ARGENTINA_TIME_ZONE,
  });

  return { dateLabel, timeLabel };
}

/**
 * Envía los pedidos de confirmación vencidos (status PENDING y scheduledAt <= ahora).
 * Pensado para correr cada pocos minutos desde un cron. Es seguro correrlo en
 * paralelo: cada aviso se reclama con un update condicionado antes de enviarse.
 */
export async function dispatchDueNotifications(options: { now?: Date; limit?: number } = {}) {
  const now = options.now ?? new Date();
  const limit = options.limit ?? 50;
  const sender = getWhatsAppSender();
  const summary: DispatchSummary = {
    mode: sender.mode,
    processed: 0,
    sent: 0,
    simulated: 0,
    skipped: 0,
    failed: 0,
    retrying: 0,
  };

  await prisma.notification.updateMany({
    where: { status: "SENDING", scheduledAt: { lt: new Date(now.getTime() - STUCK_SENDING_MS) } },
    data: { status: "PENDING" },
  });

  const due = await prisma.notification.findMany({
    where: { status: "PENDING", scheduledAt: { lte: now } },
    orderBy: { scheduledAt: "asc" },
    take: limit,
    include: {
      business: { select: { name: true } },
      appointment: {
        select: {
          id: true,
          status: true,
          startTime: true,
          confirmationToken: true,
          customer: { select: { name: true } },
          staff: { select: { name: true } },
          service: { select: { name: true } },
        },
      },
    },
  });

  for (const notification of due) {
    const claim = await prisma.notification.updateMany({
      where: { id: notification.id, status: "PENDING" },
      data: { status: "SENDING", scheduledAt: now, attempts: { increment: 1 } },
    });

    if (claim.count === 0) {
      continue;
    }

    summary.processed += 1;

    try {
      const attempts = notification.attempts + 1;
      const appointment = notification.appointment;

      const skipReason = !appointment
        ? "La reserva ya no existe."
        : appointment.status !== "PENDING"
          ? `La reserva ya está ${appointment.status === "CONFIRMED" ? "confirmada" : "cancelada"}.`
          : appointment.startTime <= now
            ? "El turno ya empezó."
            : null;

      if (skipReason || !appointment) {
        await prisma.notification.update({
          where: { id: notification.id },
          data: { status: "SKIPPED", lastError: skipReason },
        });
        summary.skipped += 1;
        continue;
      }

      const to = toWhatsAppNumber(notification.recipient);

      if (!to) {
        await prisma.notification.update({
          where: { id: notification.id },
          data: { status: "FAILED", lastError: "Teléfono inválido para WhatsApp." },
        });
        summary.failed += 1;
        continue;
      }

      const token = appointment.confirmationToken ?? randomBytes(18).toString("base64url");

      if (!appointment.confirmationToken) {
        await prisma.appointment.update({
          where: { id: appointment.id },
          data: { confirmationToken: token, confirmationExpiresAt: appointment.startTime },
        });
      }

      const { dateLabel, timeLabel } = formatAppointmentLabels(appointment.startTime);
      const result = await sender.sendConfirmationRequest({
        to,
        customerName: appointment.customer.name,
        businessName: notification.business.name,
        dateLabel,
        timeLabel,
        resourceLabel: appointment.staff?.name ?? appointment.service.name,
        confirmPayload: `${CONFIRM_PREFIX}${token}`,
        cancelPayload: `${CANCEL_PREFIX}${token}`,
      });

      if (result.status === "sent") {
        await prisma.notification.update({
          where: { id: notification.id },
          data: {
            status: "SENT",
            sentAt: new Date(),
            providerMessageId: result.providerMessageId,
            lastError: null,
          },
        });
        summary.sent += 1;
      } else if (result.status === "simulated") {
        await prisma.notification.update({
          where: { id: notification.id },
          data: { status: "SIMULATED", sentAt: new Date(), lastError: null },
        });
        summary.simulated += 1;
      } else if (result.retryable && attempts < MAX_ATTEMPTS) {
        await prisma.notification.update({
          where: { id: notification.id },
          data: {
            status: "PENDING",
            scheduledAt: new Date(now.getTime() + RETRY_DELAY_MS * attempts),
            lastError: result.error,
          },
        });
        summary.retrying += 1;
      } else {
        await prisma.notification.update({
          where: { id: notification.id },
          data: { status: "FAILED", lastError: result.error },
        });
        summary.failed += 1;
        console.error(
          `[whatsapp] Falló el aviso ${notification.id} para ${maskPhone(to)}: ${result.error}`
        );
      }
    } catch (error) {
      // Un error inesperado con un aviso no frena al resto. Se marca FAILED para
      // que no se reenvíe solo y quede visible en el panel.
      summary.failed += 1;
      console.error(`[whatsapp] Error procesando el aviso ${notification.id}:`, error);
      await prisma.notification
        .update({
          where: { id: notification.id },
          data: {
            status: "FAILED",
            lastError: `Error interno: ${error instanceof Error ? error.message.slice(0, 300) : String(error)}`,
          },
        })
        .catch(() => undefined);
    }
  }

  return summary;
}

type ReplyIntent = "confirm" | "cancel";

/** Interpreta una respuesta escrita: "sí", "si", "confirmo", "no", "cancelar"... */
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

  if (["si", "confirmo", "confirmar", "confirmado", "ok", "dale"].includes(normalized)) {
    return "confirm";
  }

  if (["no", "cancelo", "cancelar", "cancelado", "cancela"].includes(normalized)) {
    return "cancel";
  }

  return null;
}

type InboundMessage = {
  from?: string;
  type?: string;
  text?: { body?: string };
  button?: { payload?: string; text?: string };
  interactive?: { button_reply?: { id?: string; title?: string } };
};

type InboundStatus = {
  id?: string;
  status?: string;
  errors?: { code?: number; title?: string; message?: string }[];
};

type WebhookPayload = {
  object?: string;
  entry?: {
    changes?: {
      field?: string;
      value?: { messages?: InboundMessage[]; statuses?: InboundStatus[] };
    }[];
  }[];
};

async function findAppointmentForReply(from: string, token: string | null) {
  const select = {
    id: true,
    status: true,
    startTime: true,
    customer: { select: { phone: true } },
    business: { select: { name: true } },
  } as const;

  if (token) {
    const appointment = await prisma.appointment.findUnique({
      where: { confirmationToken: token },
      select,
    });

    // El botón solo vale desde el mismo número al que se le mandó.
    if (appointment && toWhatsAppNumber(appointment.customer.phone) === from) {
      return appointment;
    }

    return null;
  }

  // Respuesta escrita: el último pedido enviado a ese número con la reserva pendiente.
  const candidates = await prisma.notification.findMany({
    where: {
      status: "SENT",
      appointment: { status: "PENDING", startTime: { gt: new Date() } },
    },
    orderBy: { sentAt: "desc" },
    take: 200,
    select: { recipient: true, appointment: { select } },
  });

  return candidates.find((candidate) => toWhatsAppNumber(candidate.recipient) === from)?.appointment ?? null;
}

export type InboundReply = {
  /** Número del cliente tal como lo manda el proveedor (con o sin "+" / "whatsapp:"). */
  from: string;
  /** Payload del botón, si el proveedor lo informa. */
  buttonPayload?: string | null;
  /** Texto del mensaje o del botón. */
  text?: string | null;
};

/**
 * Aplica la respuesta de un cliente: confirma o cancela su reserva pendiente.
 * Sirve para cualquier proveedor. Idempotente.
 */
export async function handleInboundReply(reply: InboundReply, sender: WhatsAppSender = getWhatsAppSender()) {
  const rawFrom = reply.from.replace(/^whatsapp:/, "").trim();
  const from = toWhatsAppNumber(rawFrom.startsWith("+") ? rawFrom : `+${rawFrom}`);

  if (!from) {
    return;
  }

  const buttonPayload = reply.buttonPayload ?? null;
  let intent: ReplyIntent | null = null;
  let token: string | null = null;

  if (buttonPayload?.startsWith(CONFIRM_PREFIX)) {
    intent = "confirm";
    token = buttonPayload.slice(CONFIRM_PREFIX.length);
  } else if (buttonPayload?.startsWith(CANCEL_PREFIX)) {
    intent = "cancel";
    token = buttonPayload.slice(CANCEL_PREFIX.length);
  } else {
    intent = reply.text ? parseReplyIntent(reply.text) : null;
  }

  if (!intent) {
    return;
  }

  const appointment = await findAppointmentForReply(from, token);

  if (!appointment) {
    return;
  }

  if (appointment.status !== "PENDING" || appointment.startTime <= new Date()) {
    return;
  }

  const updated = await prisma.appointment.updateMany({
    where: { id: appointment.id, status: "PENDING" },
    data: { status: intent === "confirm" ? "CONFIRMED" : "CANCELLED" },
  });

  if (updated.count === 0) {
    return;
  }

  const { dateLabel, timeLabel } = formatAppointmentLabels(appointment.startTime);
  const answer =
    intent === "confirm"
      ? `¡Listo! Tu turno en ${appointment.business.name} del ${dateLabel} a las ${timeLabel} hs quedó confirmado.`
      : `Cancelamos tu turno en ${appointment.business.name} del ${dateLabel} a las ${timeLabel} hs. ¡Gracias por avisar!`;

  // Dentro de la ventana de 24 h abierta por el cliente: texto libre, sin plantilla.
  const result = await sender.sendText(from, answer);

  if (result.status === "failed") {
    console.warn(`[whatsapp] No se pudo enviar la respuesta a ${maskPhone(from)}: ${result.error}`);
  }
}

/** Marca como fallido el aviso cuyo mensaje el proveedor no pudo entregar. */
export async function markDeliveryFailed(providerMessageId: string, error: string) {
  await prisma.notification.updateMany({
    where: { providerMessageId, status: { in: ["SENT", "SENDING"] } },
    data: { status: "FAILED", lastError: error },
  });
}

/** Procesa un webhook de WhatsApp Cloud API ya verificado. Idempotente. */
export async function handleWhatsAppWebhook(payload: WebhookPayload) {
  const sender = getWhatsAppSender();

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;

      for (const status of value?.statuses ?? []) {
        if (status.status === "failed" && status.id) {
          const error = status.errors?.[0];
          await markDeliveryFailed(
            status.id,
            error
              ? `${error.title ?? error.message ?? "Error"} (code ${error.code ?? "?"})`
              : "Meta informó que el mensaje no se entregó."
          );
        }
      }

      for (const message of value?.messages ?? []) {
        if (!message.from) {
          continue;
        }

        await handleInboundReply(
          {
            from: message.from,
            buttonPayload: message.button?.payload ?? message.interactive?.button_reply?.id ?? null,
            text:
              message.text?.body ?? message.button?.text ?? message.interactive?.button_reply?.title ?? null,
          },
          sender
        );
      }
    }
  }
}

import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { hasFeature } from "../lib/plans";
import { getWhatsAppSender, maskPhone, type SendResult, type WhatsAppSender } from "../lib/whatsapp";
import {
  CANCEL_PREFIX,
  CONFIRM_PREFIX,
  formatAppointmentLabels,
  resolveReplyIntent,
  type InboundReply,
} from "../lib/whatsapp/confirmation";
import { buildOwnerAlertText, displayPhone, type OwnerAlertKind } from "../lib/whatsapp/owner-alerts";
import { toWhatsAppNumber } from "../lib/whatsapp/phone";

export type { InboundReply };

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 5 * 60 * 1000;
/** Un aviso en SENDING más viejo que esto se considera trabado (el proceso murió). */
const STUCK_SENDING_MS = 10 * 60 * 1000;
/** Un aviso al dueño que no salió en este tiempo ya no sirve (por ejemplo, si el cron estuvo caído). */
const OWNER_ALERT_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export type DispatchSummary = {
  mode: WhatsAppSender["mode"];
  processed: number;
  sent: number;
  simulated: number;
  skipped: number;
  failed: number;
  retrying: number;
};

type Outcome = "sent" | "simulated" | "skipped" | "failed" | "retrying";

const notificationInclude = {
  business: { select: { name: true, plan: true, suspendedAt: true } },
  appointment: {
    select: {
      id: true,
      status: true,
      startTime: true,
      confirmationToken: true,
      customer: { select: { name: true, phone: true } },
      staff: { select: { name: true } },
      service: { select: { name: true } },
    },
  },
} satisfies Prisma.NotificationInclude;

type QueuedNotification = Prisma.NotificationGetPayload<{ include: typeof notificationInclude }>;

/**
 * Envía los avisos vencidos (status PENDING y scheduledAt <= ahora): pedidos de
 * confirmación al cliente y avisos al dueño que no pudieron salir en el momento.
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
    include: notificationInclude,
  });

  for (const notification of due) {
    if (!(await claimNotification(notification.id, now))) {
      continue;
    }

    summary.processed += 1;
    summary[await processClaimedNotification(notification, sender, now)] += 1;
  }

  return summary;
}

/**
 * Envía ya mismo un aviso pendiente (lo usan los avisos al dueño, para no
 * esperar al cron). Si falla con un error transitorio queda para el cron.
 */
export async function dispatchNotificationById(
  notificationId: string,
  options: { now?: Date; sender?: WhatsAppSender } = {}
): Promise<Outcome | null> {
  const now = options.now ?? new Date();
  const notification = await prisma.notification.findFirst({
    where: { id: notificationId, status: "PENDING" },
    include: notificationInclude,
  });

  if (!notification || !(await claimNotification(notification.id, now))) {
    return null;
  }

  return processClaimedNotification(notification, options.sender ?? getWhatsAppSender(), now);
}

async function claimNotification(notificationId: string, now: Date) {
  const claim = await prisma.notification.updateMany({
    where: { id: notificationId, status: "PENDING" },
    data: { status: "SENDING", scheduledAt: now, attempts: { increment: 1 } },
  });

  return claim.count > 0;
}

function getSkipReason(notification: QueuedNotification, now: Date) {
  const { appointment, business } = notification;

  if (business.suspendedAt) {
    return "El negocio está suspendido.";
  }

  if (notification.kind === "CUSTOMER_CONFIRMATION") {
    return !hasFeature(business.plan, "whatsappConfirmation")
      ? "El negocio no tiene la confirmación por WhatsApp de su plan."
      : !appointment
        ? "La reserva ya no existe."
        : appointment.status !== "PENDING"
          ? `La reserva ya está ${appointment.status === "CONFIRMED" ? "confirmada" : "cancelada"}.`
          : appointment.startTime <= now
            ? "El turno ya empezó."
            : null;
  }

  return !hasFeature(business.plan, "whatsappOwnerAlerts")
    ? "El negocio no tiene avisos al dueño en su plan."
    : !appointment
      ? "La reserva ya no existe."
      : notification.kind === "OWNER_NEW_BOOKING" && appointment.status === "CANCELLED"
        ? "La reserva ya se canceló."
        : now.getTime() - notification.createdAt.getTime() > OWNER_ALERT_MAX_AGE_MS
          ? "El aviso quedó viejo sin enviarse."
          : null;
}

async function processClaimedNotification(
  notification: QueuedNotification,
  sender: WhatsAppSender,
  now: Date
): Promise<Outcome> {
  try {
    const attempts = notification.attempts + 1;
    const appointment = notification.appointment;
    const skipReason = getSkipReason(notification, now);

    if (skipReason || !appointment) {
      await prisma.notification.update({
        where: { id: notification.id },
        data: { status: "SKIPPED", lastError: skipReason },
      });
      return "skipped";
    }

    const to = toWhatsAppNumber(notification.recipient);

    if (!to) {
      await prisma.notification.update({
        where: { id: notification.id },
        data: { status: "FAILED", lastError: "Teléfono inválido para WhatsApp." },
      });
      return "failed";
    }

    const { dateLabel, timeLabel } = formatAppointmentLabels(appointment.startTime);
    const resourceLabel = appointment.staff?.name ?? appointment.service.name;
    let result: SendResult;

    if (notification.kind === "CUSTOMER_CONFIRMATION") {
      const token = appointment.confirmationToken ?? randomBytes(18).toString("base64url");

      if (!appointment.confirmationToken) {
        await prisma.appointment.update({
          where: { id: appointment.id },
          data: { confirmationToken: token, confirmationExpiresAt: appointment.startTime },
        });
      }

      result = await sender.sendConfirmationRequest({
        to,
        customerName: appointment.customer.name,
        businessName: notification.business.name,
        dateLabel,
        timeLabel,
        resourceLabel,
        confirmPayload: `${CONFIRM_PREFIX}${token}`,
        cancelPayload: `${CANCEL_PREFIX}${token}`,
      });
    } else {
      result = await sender.sendOwnerAlert({
        kind: notification.kind,
        to,
        businessName: notification.business.name,
        customerName: appointment.customer.name,
        customerPhone: displayPhone(toWhatsAppNumber(appointment.customer.phone), appointment.customer.phone),
        dateLabel,
        timeLabel,
        resourceLabel,
      });
    }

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
      return "sent";
    }

    if (result.status === "simulated") {
      await prisma.notification.update({
        where: { id: notification.id },
        data: { status: "SIMULATED", sentAt: new Date(), lastError: null },
      });
      return "simulated";
    }

    if (result.retryable && attempts < MAX_ATTEMPTS) {
      await prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: "PENDING",
          scheduledAt: new Date(now.getTime() + RETRY_DELAY_MS * attempts),
          lastError: result.error,
        },
      });
      return "retrying";
    }

    await prisma.notification.update({
      where: { id: notification.id },
      data: { status: "FAILED", lastError: result.error },
    });
    console.error(`[whatsapp] Falló el aviso ${notification.id} para ${maskPhone(to)}: ${result.error}`);
    return "failed";
  } catch (error) {
    // Un error inesperado con un aviso no frena al resto. Se marca FAILED para
    // que no se reenvíe solo y quede visible en el panel.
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
    return "failed";
  }
}

/**
 * Deja registrado un aviso al dueño sobre esta reserva y lo manda en el momento.
 * No hace nada si el negocio no tiene avisos al dueño en su plan o no cargó su
 * WhatsApp. Nunca tira error: un aviso que falla no puede romper la reserva.
 */
export async function notifyOwner(
  appointmentId: string,
  kind: OwnerAlertKind,
  options: { sender?: WhatsAppSender; now?: Date } = {}
) {
  try {
    const appointment = await prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        businessId: true,
        startTime: true,
        business: { select: { name: true, plan: true, ownerAlertPhone: true, suspendedAt: true } },
        customer: { select: { name: true, phone: true } },
        staff: { select: { name: true } },
        service: { select: { name: true } },
      },
    });

    const recipient = appointment?.business.ownerAlertPhone?.trim();

    if (
      !appointment ||
      !recipient ||
      appointment.business.suspendedAt ||
      !hasFeature(appointment.business.plan, "whatsappOwnerAlerts")
    ) {
      return null;
    }

    const { dateLabel, timeLabel } = formatAppointmentLabels(appointment.startTime);
    const notification = await prisma.notification.create({
      data: {
        businessId: appointment.businessId,
        appointmentId,
        kind,
        recipient,
        body: buildOwnerAlertText(kind, {
          businessName: appointment.business.name,
          customerName: appointment.customer.name,
          customerPhone: displayPhone(toWhatsAppNumber(appointment.customer.phone), appointment.customer.phone),
          dateLabel,
          timeLabel,
          resourceLabel: appointment.staff?.name ?? appointment.service.name,
        }),
        status: "PENDING",
        scheduledAt: options.now ?? new Date(),
      },
      select: { id: true },
    });

    return await dispatchNotificationById(notification.id, options);
  } catch (error) {
    console.error(`[whatsapp] No se pudo avisar al dueño (${kind}) de la reserva ${appointmentId}:`, error);
    return null;
  }
}

type InboundMessage = {
  from?: string;
  type?: string;
  text?: { body?: string };
  button?: { payload?: string; text?: string };
  context?: { id?: string };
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

async function findAppointmentForReply(from: string, token: string | null, repliedToMessageId: string | null) {
  const select = {
    id: true,
    status: true,
    startTime: true,
    customer: { select: { phone: true } },
    business: { select: { name: true, suspendedAt: true } },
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

  // Botón de una plantilla con id fijo (Twilio): el proveedor dice a qué mensaje
  // respondió, así que se busca ese pedido exacto aunque haya otros pendientes.
  if (repliedToMessageId) {
    const notification = await prisma.notification.findFirst({
      where: { providerMessageId: repliedToMessageId, kind: "CUSTOMER_CONFIRMATION" },
      select: { recipient: true, appointment: { select } },
    });

    if (notification?.appointment && toWhatsAppNumber(notification.recipient) === from) {
      return notification.appointment;
    }
  }

  // Respuesta escrita: el último pedido enviado a ese número con la reserva pendiente.
  const candidates = await prisma.notification.findMany({
    where: {
      kind: "CUSTOMER_CONFIRMATION",
      status: "SENT",
      appointment: { status: "PENDING", startTime: { gt: new Date() } },
    },
    orderBy: { sentAt: "desc" },
    take: 200,
    select: { recipient: true, appointment: { select } },
  });

  return candidates.find((candidate) => toWhatsAppNumber(candidate.recipient) === from)?.appointment ?? null;
}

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

  const { intent, token } = resolveReplyIntent(reply);

  if (!intent) {
    return;
  }

  const appointment = await findAppointmentForReply(from, token, reply.repliedToMessageId ?? null);

  if (!appointment) {
    return;
  }

  // Con el negocio suspendido no se toca la reserva ni se contesta.
  if (appointment.business.suspendedAt || appointment.status !== "PENDING" || appointment.startTime <= new Date()) {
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

  await notifyOwner(appointment.id, intent === "confirm" ? "OWNER_CONFIRMED" : "OWNER_CANCELLED", { sender });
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
            repliedToMessageId: message.context?.id ?? null,
          },
          sender
        );
      }
    }
  }
}

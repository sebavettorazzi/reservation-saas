import { createHmac, timingSafeEqual } from "node:crypto";
import type { ConfirmationRequest, SendResult, WhatsAppSender } from "./index";
import {
  buildOwnerAlertText,
  buildOwnerAlertVariables,
  templateValue,
  type OwnerAlert,
  type OwnerAlertKind,
} from "./owner-alerts";
import type { InboundReply } from "./confirmation";

/**
 * WhatsApp por Twilio.
 *
 * - Con TWILIO_CONTENT_SID manda esa plantilla de Twilio Content (con botones
 *   Confirmar / Cancelar) y las variables 1 a 5 en el mismo orden que la de Meta.
 *   Es lo que hace falta para escribirle a un cliente que no habló antes.
 * - Sin TWILIO_CONTENT_SID manda texto libre pidiendo que responda SI o NO. Sirve
 *   en el sandbox y dentro de las 24 h después de que el cliente escribió.
 *
 * La respuesta del cliente llega a /api/whatsapp/twilio y se interpreta por el
 * texto del botón o del mensaje ("Confirmar", "sí", "Cancelar", "no"). Los botones
 * de una plantilla de Twilio tienen id fijo, así que la reserva se busca por el
 * mensaje al que respondió (OriginalRepliedMessageSid).
 */
type TwilioConfig = {
  accountSid: string;
  authToken: string;
  /** Remitente, por ejemplo "whatsapp:+14155238886" (sandbox). */
  from: string;
  contentSid: string | null;
  /** Plantilla de cada aviso al dueño (HX...), o null si todavía no está aprobada. */
  ownerContentSids?: Partial<Record<OwnerAlertKind, string | null>>;
  statusCallbackUrl: string | null;
  /** Solo para pruebas locales con un servidor falso. */
  apiBaseUrl: string;
};

function toWhatsAppAddress(value: string) {
  if (value.startsWith("whatsapp:")) {
    return value;
  }

  return `whatsapp:${value.startsWith("+") ? value : `+${value}`}`;
}

/**
 * Variables de la plantilla, en este orden:
 * "Hola {{1}}, tenés un turno en {{2}} el {{3}} a las {{4}} hs ({{5}}). ¿Lo confirmás?"
 * 1 nombre, 2 negocio, 3 fecha ("viernes 12 de diciembre"), 4 hora ("20:00"), 5 cancha.
 */
export function buildContentVariables(request: ConfirmationRequest) {
  return JSON.stringify({
    "1": templateValue(request.customerName),
    "2": templateValue(request.businessName),
    "3": templateValue(request.dateLabel),
    "4": templateValue(request.timeLabel),
    "5": templateValue(request.resourceLabel),
  });
}

export type TwilioInbound =
  | { kind: "status"; messageSid: string | null; status: string; errorCode: string | null }
  | { kind: "reply"; reply: InboundReply }
  | { kind: "ignore" };

/**
 * Clasifica un POST de Twilio: estado de entrega (StatusCallback) o mensaje del
 * cliente. Un botón de plantilla llega con ButtonText ("Confirmar"), ButtonPayload
 * (el id del botón), Body (igual al texto) y OriginalRepliedMessageSid.
 */
export function parseTwilioInbound(params: URLSearchParams): TwilioInbound {
  const messageStatus = params.get("MessageStatus");
  const body = params.get("Body");
  const buttonText = params.get("ButtonText");
  const buttonPayload = params.get("ButtonPayload");

  if (messageStatus && !body && !buttonText && !buttonPayload) {
    return {
      kind: "status",
      messageSid: params.get("MessageSid"),
      status: messageStatus,
      errorCode: params.get("ErrorCode"),
    };
  }

  const from = params.get("From");

  if (!from) {
    return { kind: "ignore" };
  }

  return {
    kind: "reply",
    reply: {
      from,
      buttonPayload,
      text: buttonText || body,
      repliedToMessageId: params.get("OriginalRepliedMessageSid"),
    },
  };
}

export class TwilioWhatsAppSender implements WhatsAppSender {
  readonly mode = "twilio" as const;

  constructor(private readonly config: TwilioConfig) {}

  async sendConfirmationRequest(request: ConfirmationRequest): Promise<SendResult> {
    if (this.config.contentSid) {
      return this.post(request.to, {
        ContentSid: this.config.contentSid,
        ContentVariables: buildContentVariables(request),
      });
    }

    return this.post(request.to, {
      Body:
        `Hola ${request.customerName}, tenés un turno en ${request.businessName} ` +
        `el ${request.dateLabel} a las ${request.timeLabel} hs (${request.resourceLabel}). ` +
        "Respondé SI para confirmarlo o NO para cancelarlo.",
    });
  }

  /**
   * Con la plantilla del aviso (TWILIO_CONTENT_SID_OWNER_*) llega siempre. Sin
   * ella va como texto libre, que WhatsApp solo entrega si el dueño le escribió
   * al número del negocio en las últimas 24 h; si no, Twilio lo informa como no
   * entregado (code 63016) y el aviso queda "Falló" en el panel.
   */
  async sendOwnerAlert(alert: OwnerAlert): Promise<SendResult> {
    const contentSid = this.config.ownerContentSids?.[alert.kind];

    if (contentSid) {
      return this.post(alert.to, {
        ContentSid: contentSid,
        ContentVariables: JSON.stringify(buildOwnerAlertVariables(alert)),
      });
    }

    return this.post(alert.to, { Body: buildOwnerAlertText(alert.kind, alert) });
  }

  async sendText(to: string, body: string): Promise<SendResult> {
    return this.post(to, { Body: body });
  }

  private async post(to: string, fields: Record<string, string>): Promise<SendResult> {
    const params = new URLSearchParams({
      From: toWhatsAppAddress(this.config.from),
      To: toWhatsAppAddress(to),
      ...fields,
    });

    if (this.config.statusCallbackUrl) {
      params.set("StatusCallback", this.config.statusCallbackUrl);
    }

    const url = `${this.config.apiBaseUrl}/2010-04-01/Accounts/${this.config.accountSid}/Messages.json`;
    const auth = Buffer.from(`${this.config.accountSid}:${this.config.authToken}`).toString("base64");
    let response: Response;

    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      return {
        status: "failed",
        error: `Network error: ${error instanceof Error ? error.message : String(error)}`,
        retryable: true,
      };
    }

    const body = (await response.json().catch(() => null)) as
      | { sid?: string; message?: string; code?: number }
      | null;

    if (response.ok && body?.sid) {
      return { status: "sent", providerMessageId: body.sid };
    }

    const message = body?.message ?? `HTTP ${response.status}`;

    return {
      status: "failed",
      error: body?.code ? `${message} (code ${body.code})` : message,
      retryable: response.status === 429 || response.status >= 500,
    };
  }
}

/**
 * Verifica X-Twilio-Signature: HMAC-SHA1 con el Auth Token sobre la URL exacta
 * que llamó Twilio más los parámetros POST ordenados por nombre, en base64.
 */
export function verifyTwilioSignature(
  url: string,
  params: URLSearchParams,
  signatureHeader: string | null,
  authToken: string
) {
  if (!signatureHeader) {
    return false;
  }

  const keys = Array.from(new Set(params.keys())).sort();
  let data = url;

  for (const key of keys) {
    for (const value of params.getAll(key)) {
      data += key + value;
    }
  }

  const expected = createHmac("sha1", authToken).update(data, "utf8").digest();
  const received = Buffer.from(signatureHeader, "base64");

  return received.length === expected.length && timingSafeEqual(received, expected);
}

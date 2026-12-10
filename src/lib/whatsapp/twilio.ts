import { createHmac, timingSafeEqual } from "node:crypto";
import type { ConfirmationRequest, SendResult, WhatsAppSender } from "./index";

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
 * texto del botón o del mensaje ("Confirmar", "sí", "Cancelar", "no").
 */
type TwilioConfig = {
  accountSid: string;
  authToken: string;
  /** Remitente, por ejemplo "whatsapp:+14155238886" (sandbox). */
  from: string;
  contentSid: string | null;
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

export class TwilioWhatsAppSender implements WhatsAppSender {
  readonly mode = "twilio" as const;

  constructor(private readonly config: TwilioConfig) {}

  async sendConfirmationRequest(request: ConfirmationRequest): Promise<SendResult> {
    if (this.config.contentSid) {
      return this.post(request.to, {
        ContentSid: this.config.contentSid,
        ContentVariables: JSON.stringify({
          1: request.customerName,
          2: request.businessName,
          3: request.dateLabel,
          4: request.timeLabel,
          5: request.resourceLabel,
        }),
      });
    }

    return this.post(request.to, {
      Body:
        `Hola ${request.customerName}, tenés un turno en ${request.businessName} ` +
        `el ${request.dateLabel} a las ${request.timeLabel} hs (${request.resourceLabel}). ` +
        "Respondé SI para confirmarlo o NO para cancelarlo.",
    });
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

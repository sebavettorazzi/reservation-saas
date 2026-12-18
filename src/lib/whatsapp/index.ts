import { createHmac, timingSafeEqual } from "node:crypto";
import { TwilioWhatsAppSender } from "./twilio";
import {
  buildOwnerAlertVariables,
  OWNER_ALERT_TEMPLATES,
  type OwnerAlert,
  type OwnerAlertKind,
} from "./owner-alerts";

export type { OwnerAlert, OwnerAlertKind };

/**
 * Envío de WhatsApp.
 *
 * WHATSAPP_PROVIDER elige el modo:
 * - "simulated" (o vacío): no sale nada; el despachador marca el aviso como
 *   SIMULATED. Es el modo por defecto, también en producción.
 * - "meta": WhatsApp Cloud API de Meta. Necesita WHATSAPP_ACCESS_TOKEN y
 *   WHATSAPP_PHONE_NUMBER_ID. Si falta alguno, se vuelve al modo simulado y se
 *   avisa en el log.
 * - "twilio": Twilio (proveedor oficial de WhatsApp). Necesita TWILIO_ACCOUNT_SID,
 *   TWILIO_AUTH_TOKEN y TWILIO_WHATSAPP_FROM. Ver src/lib/whatsapp/twilio.ts.
 *
 * El pedido de confirmación es una plantilla aprobada por Meta (los mensajes
 * que inicia el negocio fuera de una conversación abierta tienen que serlo).
 * Ver docs/WHATSAPP.md para el texto exacto de la plantilla.
 */

export type ConfirmationRequest = {
  /** Número en formato WhatsApp (solo dígitos, con código de país). */
  to: string;
  customerName: string;
  businessName: string;
  /** Fecha ya formateada, por ejemplo "sábado 12 de diciembre". */
  dateLabel: string;
  /** Hora ya formateada, por ejemplo "20:00". */
  timeLabel: string;
  /** Cancha o recurso, por ejemplo "Cancha 1". */
  resourceLabel: string;
  /** Payload de los botones: vuelve en el webhook cuando el cliente responde. */
  confirmPayload: string;
  cancelPayload: string;
};

export type SendResult =
  | { status: "sent"; providerMessageId: string }
  | { status: "simulated" }
  | { status: "failed"; error: string; retryable: boolean };

export interface WhatsAppSender {
  readonly mode: "meta" | "twilio" | "simulated";
  sendConfirmationRequest(request: ConfirmationRequest): Promise<SendResult>;
  /** Aviso al dueño del negocio: plantilla si está configurada, si no texto libre. */
  sendOwnerAlert(alert: OwnerAlert): Promise<SendResult>;
  /** Texto libre: solo vale dentro de las 24 h después de que escribió el cliente. */
  sendText(to: string, body: string): Promise<SendResult>;
}

export class SimulatedWhatsAppSender implements WhatsAppSender {
  readonly mode = "simulated" as const;

  async sendConfirmationRequest(request: ConfirmationRequest): Promise<SendResult> {
    console.info(`[whatsapp:simulated] Pedido de confirmación para ${maskPhone(request.to)}.`);
    return { status: "simulated" };
  }

  async sendOwnerAlert(alert: OwnerAlert): Promise<SendResult> {
    console.info(`[whatsapp:simulated] Aviso ${alert.kind} al dueño ${maskPhone(alert.to)}.`);
    return { status: "simulated" };
  }

  async sendText(to: string): Promise<SendResult> {
    console.info(`[whatsapp:simulated] Texto para ${maskPhone(to)}.`);
    return { status: "simulated" };
  }
}

type MetaConfig = {
  accessToken: string;
  phoneNumberId: string;
  apiVersion: string;
  templateName: string;
  templateLanguage: string;
  /** Nombre de la plantilla de cada aviso al dueño. */
  ownerTemplates: Record<OwnerAlertKind, string>;
  /** Solo para pruebas locales con un servidor falso. */
  apiBaseUrl: string;
};

export class MetaWhatsAppSender implements WhatsAppSender {
  readonly mode = "meta" as const;

  constructor(private readonly config: MetaConfig) {}

  async sendConfirmationRequest(request: ConfirmationRequest): Promise<SendResult> {
    const text = (value: string) => ({ type: "text", text: value });

    return this.post({
      messaging_product: "whatsapp",
      to: request.to,
      type: "template",
      template: {
        name: this.config.templateName,
        language: { code: this.config.templateLanguage },
        components: [
          {
            type: "body",
            parameters: [
              text(request.customerName),
              text(request.businessName),
              text(request.dateLabel),
              text(request.timeLabel),
              text(request.resourceLabel),
            ],
          },
          {
            type: "button",
            sub_type: "quick_reply",
            index: "0",
            parameters: [{ type: "payload", payload: request.confirmPayload }],
          },
          {
            type: "button",
            sub_type: "quick_reply",
            index: "1",
            parameters: [{ type: "payload", payload: request.cancelPayload }],
          },
        ],
      },
    });
  }

  async sendOwnerAlert(alert: OwnerAlert): Promise<SendResult> {
    const variables = buildOwnerAlertVariables(alert);

    return this.post({
      messaging_product: "whatsapp",
      to: alert.to,
      type: "template",
      template: {
        name: this.config.ownerTemplates[alert.kind],
        language: { code: this.config.templateLanguage },
        components: [
          {
            type: "body",
            parameters: Object.values(variables).map((value) => ({ type: "text", text: value })),
          },
        ],
      },
    });
  }

  async sendText(to: string, body: string): Promise<SendResult> {
    return this.post({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body, preview_url: false },
    });
  }

  private async post(payload: unknown): Promise<SendResult> {
    const url = `${this.config.apiBaseUrl}/${this.config.apiVersion}/${this.config.phoneNumberId}/messages`;

    let response: Response;

    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.config.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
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
      | { messages?: { id?: string }[]; error?: { message?: string; code?: number } }
      | null;

    if (response.ok && body?.messages?.[0]?.id) {
      return { status: "sent", providerMessageId: body.messages[0].id };
    }

    const message = body?.error?.message ?? `HTTP ${response.status}`;
    const code = body?.error?.code;

    return {
      status: "failed",
      error: code ? `${message} (code ${code})` : message,
      // 429 y 5xx se reintentan; 4xx (plantilla, número inválido, token) no.
      retryable: response.status === 429 || response.status >= 500,
    };
  }
}

function metaOwnerTemplate(kind: OwnerAlertKind) {
  const template = OWNER_ALERT_TEMPLATES[kind];
  return process.env[template.metaTemplateEnv]?.trim() || template.name;
}

function twilioOwnerContentSid(kind: OwnerAlertKind) {
  return process.env[OWNER_ALERT_TEMPLATES[kind].twilioContentSidEnv]?.trim() || null;
}

let overrideSender: WhatsAppSender | null = null;

/** Para tests: reemplaza el sender. */
export function setWhatsAppSender(sender: WhatsAppSender | null) {
  overrideSender = sender;
}

export function getWhatsAppSender(): WhatsAppSender {
  if (overrideSender) {
    return overrideSender;
  }

  const provider = process.env.WHATSAPP_PROVIDER?.trim().toLowerCase() || "simulated";

  if (provider === "meta") {
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

    if (accessToken && phoneNumberId) {
      return new MetaWhatsAppSender({
        accessToken,
        phoneNumberId,
        apiVersion: process.env.WHATSAPP_API_VERSION?.trim() || "v25.0",
        templateName: process.env.WHATSAPP_TEMPLATE_NAME?.trim() || "confirmacion_turno",
        templateLanguage: process.env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() || "es_AR",
        ownerTemplates: {
          OWNER_NEW_BOOKING: metaOwnerTemplate("OWNER_NEW_BOOKING"),
          OWNER_CONFIRMED: metaOwnerTemplate("OWNER_CONFIRMED"),
          OWNER_CANCELLED: metaOwnerTemplate("OWNER_CANCELLED"),
        },
        apiBaseUrl: process.env.WHATSAPP_API_BASE_URL?.trim() || "https://graph.facebook.com",
      });
    }

    console.warn(
      "[whatsapp] WHATSAPP_PROVIDER=meta sin WHATSAPP_ACCESS_TOKEN o WHATSAPP_PHONE_NUMBER_ID; se usa el modo simulado."
    );
  } else if (provider === "twilio") {
    const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
    const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
    const from = process.env.TWILIO_WHATSAPP_FROM?.trim();

    if (accountSid && authToken && from) {
      return new TwilioWhatsAppSender({
        accountSid,
        authToken,
        from,
        contentSid: process.env.TWILIO_CONTENT_SID?.trim() || null,
        ownerContentSids: {
          OWNER_NEW_BOOKING: twilioOwnerContentSid("OWNER_NEW_BOOKING"),
          OWNER_CONFIRMED: twilioOwnerContentSid("OWNER_CONFIRMED"),
          OWNER_CANCELLED: twilioOwnerContentSid("OWNER_CANCELLED"),
        },
        statusCallbackUrl: getPublicUrl("/api/whatsapp/twilio"),
        apiBaseUrl: process.env.TWILIO_API_BASE_URL?.trim() || "https://api.twilio.com",
      });
    }

    console.warn(
      "[whatsapp] WHATSAPP_PROVIDER=twilio sin TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN o TWILIO_WHATSAPP_FROM; se usa el modo simulado."
    );
  } else if (provider !== "simulated") {
    console.warn(`[whatsapp] WHATSAPP_PROVIDER desconocido "${provider}"; se usa el modo simulado.`);
  }

  return new SimulatedWhatsAppSender();
}

/**
 * Verifica la firma X-Hub-Signature-256 que Meta agrega a cada webhook,
 * calculada con el App Secret sobre el cuerpo crudo.
 */
export function verifyMetaSignature(rawBody: string, signatureHeader: string | null, appSecret: string) {
  if (!signatureHeader?.startsWith("sha256=")) {
    return false;
  }

  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  const received = Buffer.from(signatureHeader.slice("sha256=".length), "hex");

  return received.length === expected.length && timingSafeEqual(received, expected);
}

export function maskPhone(phone: string) {
  return phone.length > 4 ? `${"*".repeat(phone.length - 4)}${phone.slice(-4)}` : "****";
}

/** URL pública de la app (NEXT_PUBLIC_APP_URL) para un path, o null si no está configurada. */
export function getPublicUrl(path: string) {
  const base = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  return base ? `${base}${path}` : null;
}

/**
 * URLs públicas posibles para un path: NEXT_PUBLIC_APP_URL y la de onrender
 * (RENDER_EXTERNAL_URL). Para verificar firmas de webhooks durante un cambio
 * de dominio. Ambas vienen de la configuración, nunca del Host del pedido.
 */
export function getPublicUrlCandidates(path: string) {
  const bases = [process.env.NEXT_PUBLIC_APP_URL, process.env.RENDER_EXTERNAL_URL]
    .map((value) => value?.trim().replace(/\/+$/, ""))
    .filter((value): value is string => Boolean(value));

  return Array.from(new Set(bases)).map((base) => `${base}${path}`);
}

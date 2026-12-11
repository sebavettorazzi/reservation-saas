import { getPublicUrl } from "@/lib/whatsapp";
import { parseTwilioInbound, verifyTwilioSignature } from "@/lib/whatsapp/twilio";
import { handleInboundReply, markDeliveryFailed } from "@/services/whatsapp-notifications";

export const dynamic = "force-dynamic";

const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

function twiml(status = 200) {
  return new Response(EMPTY_TWIML, { status, headers: { "Content-Type": "text/xml" } });
}

/**
 * Webhook de Twilio: mensajes entrantes ("When a message comes in") y estados de
 * entrega (StatusCallback). Se verifica la firma con TWILIO_AUTH_TOKEN sobre la
 * URL pública, que sale de NEXT_PUBLIC_APP_URL porque detrás del proxy del
 * hosting req.url no es la que llamó Twilio.
 */
export async function POST(req: Request) {
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const requestUrl = new URL(req.url);
  const publicUrl = getPublicUrl(`${requestUrl.pathname}${requestUrl.search}`);

  if (!authToken || !publicUrl) {
    console.warn("[whatsapp] Webhook de Twilio sin TWILIO_AUTH_TOKEN o NEXT_PUBLIC_APP_URL; se ignora.");
    return new Response("Not configured", { status: 503 });
  }

  const params = new URLSearchParams(await req.text());

  if (!verifyTwilioSignature(publicUrl, params, req.headers.get("x-twilio-signature"), authToken)) {
    return new Response("Invalid signature", { status: 401 });
  }

  try {
    const inbound = parseTwilioInbound(params);

    if (inbound.kind === "status") {
      if ((inbound.status === "failed" || inbound.status === "undelivered") && inbound.messageSid) {
        await markDeliveryFailed(
          inbound.messageSid,
          `Twilio informó que el mensaje no se entregó${inbound.errorCode ? ` (code ${inbound.errorCode})` : ""}.`
        );
      }
    } else if (inbound.kind === "reply") {
      await handleInboundReply(inbound.reply);
    }
  } catch (error) {
    // 500 hace que Twilio reintente; las operaciones son idempotentes.
    console.error("[whatsapp] Error procesando webhook de Twilio:", error);
    return twiml(500);
  }

  return twiml();
}

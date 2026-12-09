import { NextResponse } from "next/server";
import { verifyMetaSignature } from "@/lib/whatsapp";
import { handleWhatsAppWebhook } from "@/services/whatsapp-notifications";

export const dynamic = "force-dynamic";

/** Verificación del webhook al configurarlo en Meta (hub.challenge). */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const verifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim();

  if (
    verifyToken &&
    params.get("hub.mode") === "subscribe" &&
    params.get("hub.verify_token") === verifyToken
  ) {
    return new Response(params.get("hub.challenge") ?? "", {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return new Response("Forbidden", { status: 403 });
}

/** Respuestas de clientes (botones o texto) y estados de entrega. */
export async function POST(req: Request) {
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();

  if (!appSecret) {
    console.warn("[whatsapp] Webhook recibido sin WHATSAPP_APP_SECRET configurado; se ignora.");
    return new Response("Not configured", { status: 503 });
  }

  const rawBody = await req.text();

  if (!verifyMetaSignature(rawBody, req.headers.get("x-hub-signature-256"), appSecret)) {
    return new Response("Invalid signature", { status: 401 });
  }

  let payload: unknown;

  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  try {
    await handleWhatsAppWebhook(payload as Parameters<typeof handleWhatsAppWebhook>[0]);
  } catch (error) {
    // 500 hace que Meta reintente; las operaciones son idempotentes.
    console.error("[whatsapp] Error procesando webhook:", error);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}

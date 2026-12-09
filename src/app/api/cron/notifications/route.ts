import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { dispatchDueNotifications } from "@/services/whatsapp-notifications";

export const dynamic = "force-dynamic";

function isAuthorized(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const header = req.headers.get("authorization") ?? "";

  if (!secret || !header.startsWith("Bearer ")) {
    return false;
  }

  const received = Buffer.from(header.slice("Bearer ".length));
  const expected = Buffer.from(secret);

  return received.length === expected.length && timingSafeEqual(received, expected);
}

/**
 * Envía los pedidos de confirmación por WhatsApp que ya vencieron.
 * Lo llama un cron cada 5 minutos con `Authorization: Bearer $CRON_SECRET`.
 */
export async function POST(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await dispatchDueNotifications();
    return NextResponse.json(summary);
  } catch (error) {
    console.error("[cron] Error enviando notificaciones:", error);
    return NextResponse.json({ error: "Dispatch failed" }, { status: 500 });
  }
}

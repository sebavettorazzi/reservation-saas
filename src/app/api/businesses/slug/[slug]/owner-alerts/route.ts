import { NextResponse } from "next/server";
import { getCurrentUser, getOwnedBusiness } from "@/lib/auth";
import { OwnerAlertPhoneSchema } from "@/contracts/owner-alerts.contract";
import { hasFeature } from "@/lib/plans";
import { prisma } from "@/lib/prisma";
import { toWhatsAppNumber } from "@/lib/whatsapp/phone";

type Context = { params: Promise<{ slug: string }> };

/**
 * Guarda el WhatsApp del dueño al que le llegan los avisos de reserva nueva,
 * turno confirmado y turno cancelado (Premium). Un valor vacío los apaga.
 */
export async function PUT(req: Request, context: Context) {
  const { slug } = await context.params;
  const user = await getCurrentUser();
  const business = user ? await getOwnedBusiness(user, slug) : null;

  if (!business) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!hasFeature(business.plan, "whatsappOwnerAlerts")) {
    return NextResponse.json({ error: "Los avisos por WhatsApp son del plan Premium." }, { status: 403 });
  }

  const parsed = OwnerAlertPhoneSchema.safeParse(await req.json().catch(() => null));

  if (!parsed.success) {
    return NextResponse.json({ error: "Teléfono inválido." }, { status: 400 });
  }

  let ownerAlertPhone: string | null = null;

  if (parsed.data.phone) {
    const normalized = toWhatsAppNumber(parsed.data.phone);

    if (!normalized) {
      return NextResponse.json(
        { error: "No reconocemos ese número. Probá con el código de área, por ejemplo 11 2345-6789." },
        { status: 400 }
      );
    }

    ownerAlertPhone = `+${normalized}`;
  }

  const updated = await prisma.business.update({
    where: { id: business.id },
    data: { ownerAlertPhone },
    select: { ownerAlertPhone: true },
  });

  return NextResponse.json(updated);
}

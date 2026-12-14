import { NextResponse } from "next/server";
import { getCurrentUser, getOwnedBusiness } from "@/lib/auth";
import { CreateCourtSchema } from "@/contracts/court.contract";
import { createBusinessCourt, listBusinessCourts, listBusinessTariffs } from "@/services/business-courts";

type Context = { params: Promise<{ slug: string }> };

async function authorize(context: Context) {
  const { slug } = await context.params;
  const user = await getCurrentUser();
  return user ? getOwnedBusiness(user, slug) : null;
}

/** Canchas del negocio (activas y desactivadas) y las tarifas disponibles. */
export async function GET(_req: Request, context: Context) {
  const business = await authorize(context);
  if (!business) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [courts, tariffs] = await Promise.all([listBusinessCourts(business.id), listBusinessTariffs(business.id)]);
  return NextResponse.json({ courts, tariffs });
}

export async function POST(req: Request, context: Context) {
  const business = await authorize(context);
  if (!business) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = CreateCourtSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Datos inválidos.";
    return NextResponse.json({ error: message, details: parsed.error.flatten() }, { status: 400 });
  }

  const result = await createBusinessCourt(business.id, parsed.data);

  switch (result.status) {
    case "name_taken":
      return NextResponse.json({ error: "Ya hay una cancha con ese nombre." }, { status: 409 });
    case "tariff_not_found":
      return NextResponse.json({ error: "La tarifa elegida no existe." }, { status: 400 });
    case "tariff_name_taken":
      return NextResponse.json({ error: "Ya hay una tarifa con ese tipo. Elegila de la lista." }, { status: 409 });
    case "ok":
      return NextResponse.json(result.court, { status: 201 });
  }
}

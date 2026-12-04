import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, getOwnedBusiness } from "@/lib/auth";
import { listCourtFreeSlots } from "@/services/court-free-slots";

type Context = { params: Promise<{ slug: string }> };

const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export async function GET(req: Request, context: Context) {
  try {
    const { slug } = await context.params;
    const user = await getCurrentUser();
    const business = user ? await getOwnedBusiness(user.id, slug) : null;

    if (!business) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const parsed = DateSchema.safeParse(
      searchParams.get("date") ??
        new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Cordoba" })
    );

    if (!parsed.success) {
      return NextResponse.json({ error: "Fecha inválida." }, { status: 400 });
    }

    const courts = await listCourtFreeSlots(business.id, parsed.data);

    return NextResponse.json({ date: parsed.data, courts });
  } catch (error) {
    console.error("Free slots error:", error);

    return NextResponse.json({ error: "Could not load free slots" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { ChangePlanSchema } from "@/contracts/super-admin.contract";
import { invalidBody, requireSuperAdmin } from "@/lib/superadmin-api";
import { changeBusinessPlan } from "@/services/business-plan";

type Context = { params: Promise<{ slug: string }> };

/** Cambia el plan del negocio. Vale al instante (el panel lee el plan en cada carga). */
export async function PATCH(req: Request, context: Context) {
  const { response } = await requireSuperAdmin();

  if (response) {
    return response;
  }

  const parsed = ChangePlanSchema.safeParse(await req.json().catch(() => null));

  if (!parsed.success) {
    return invalidBody(parsed.error);
  }

  try {
    const { slug } = await context.params;
    const result = await changeBusinessPlan(slug, parsed.data.plan);

    if (result.status === "business_not_found") {
      return NextResponse.json({ error: "No existe ese negocio." }, { status: 404 });
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("Superadmin change plan error:", error);
    return NextResponse.json({ error: "No se pudo cambiar el plan." }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { SetSuspendedSchema } from "@/contracts/super-admin.contract";
import { invalidBody, requireSuperAdmin } from "@/lib/superadmin-api";
import { setBusinessSuspended } from "@/services/super-admin";

type Context = { params: Promise<{ slug: string }> };

/** Suspende ({ suspended: true }) o reactiva ({ suspended: false }) el negocio. Vale al instante. */
export async function PATCH(req: Request, context: Context) {
  const { response } = await requireSuperAdmin();

  if (response) {
    return response;
  }

  const parsed = SetSuspendedSchema.safeParse(await req.json().catch(() => null));

  if (!parsed.success) {
    return invalidBody(parsed.error);
  }

  try {
    const { slug } = await context.params;
    const result = await setBusinessSuspended(slug, parsed.data.suspended);

    if (result.status === "business_not_found") {
      return NextResponse.json({ error: "No existe ese negocio." }, { status: 404 });
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("Superadmin suspend error:", error);
    return NextResponse.json({ error: "No se pudo cambiar el estado del negocio." }, { status: 500 });
  }
}

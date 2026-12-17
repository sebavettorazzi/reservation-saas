import { NextResponse } from "next/server";
import { BrandingSchema } from "@/contracts/branding.contract";
import { invalidBody, requireSuperAdmin } from "@/lib/superadmin-api";
import { updateBusinessBranding } from "@/services/super-admin";

type Context = { params: Promise<{ slug: string }> };

/** Cambia el logo y la portada del negocio (página pública y login de su panel). */
export async function PATCH(req: Request, context: Context) {
  const { response } = await requireSuperAdmin();

  if (response) {
    return response;
  }

  const parsed = BrandingSchema.safeParse(await req.json().catch(() => null));

  if (!parsed.success) {
    return invalidBody(parsed.error);
  }

  try {
    const { slug } = await context.params;
    const result = await updateBusinessBranding(slug, parsed.data);

    if (result.status === "business_not_found") {
      return NextResponse.json({ error: "No existe ese negocio." }, { status: 404 });
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("Superadmin branding error:", error);
    return NextResponse.json({ error: "No se pudo guardar la imagen." }, { status: 500 });
  }
}

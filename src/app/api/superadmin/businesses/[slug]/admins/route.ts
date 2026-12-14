import { NextResponse } from "next/server";
import { AdminAccountSchema } from "@/contracts/super-admin.contract";
import { invalidBody, PASSWORD_REQUIRED_MESSAGE, requireSuperAdmin } from "@/lib/superadmin-api";
import { addBusinessAdmin } from "@/services/super-admin";

type Context = { params: Promise<{ slug: string }> };

export async function POST(req: Request, context: Context) {
  const { response } = await requireSuperAdmin();

  if (response) {
    return response;
  }

  const parsed = AdminAccountSchema.safeParse(await req.json().catch(() => null));

  if (!parsed.success) {
    return invalidBody(parsed.error);
  }

  try {
    const { slug } = await context.params;
    const result = await addBusinessAdmin(slug, parsed.data);

    switch (result.status) {
      case "business_not_found":
        return NextResponse.json({ error: "No existe ese negocio." }, { status: 404 });
      case "password_required":
        return NextResponse.json({ error: PASSWORD_REQUIRED_MESSAGE }, { status: 400 });
      case "already_admin":
        return NextResponse.json({ error: "Ese usuario ya administra este negocio." }, { status: 409 });
      default:
        return NextResponse.json(result, { status: 201 });
    }
  } catch (error) {
    console.error("Superadmin add admin error:", error);
    return NextResponse.json({ error: "No se pudo agregar el admin." }, { status: 500 });
  }
}

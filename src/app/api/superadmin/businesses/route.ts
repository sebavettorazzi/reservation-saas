import { NextResponse } from "next/server";
import { CreateBusinessSchema } from "@/contracts/super-admin.contract";
import { invalidBody, PASSWORD_REQUIRED_MESSAGE, requireSuperAdmin } from "@/lib/superadmin-api";
import { createBusinessWithAdmin, listBusinessesForSuperAdmin } from "@/services/super-admin";

export async function GET() {
  const { response } = await requireSuperAdmin();

  if (response) {
    return response;
  }

  return NextResponse.json({ businesses: await listBusinessesForSuperAdmin() });
}

export async function POST(req: Request) {
  const { response } = await requireSuperAdmin();

  if (response) {
    return response;
  }

  const parsed = CreateBusinessSchema.safeParse(await req.json().catch(() => null));

  if (!parsed.success) {
    return invalidBody(parsed.error);
  }

  try {
    const result = await createBusinessWithAdmin(parsed.data);

    switch (result.status) {
      case "slug_taken":
        return NextResponse.json({ error: `La dirección "${result.slug}" ya está en uso.` }, { status: 409 });
      case "name_taken":
        return NextResponse.json({ error: "Ese admin ya tiene un negocio con ese nombre." }, { status: 409 });
      case "password_required":
        return NextResponse.json({ error: PASSWORD_REQUIRED_MESSAGE }, { status: 400 });
      default:
        return NextResponse.json(result, { status: 201 });
    }
  } catch (error) {
    console.error("Superadmin create business error:", error);
    return NextResponse.json({ error: "No se pudo crear el negocio." }, { status: 500 });
  }
}

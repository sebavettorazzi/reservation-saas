import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/superadmin-api";
import { removeBusinessAdmin } from "@/services/super-admin";

type Context = { params: Promise<{ slug: string; userId: string }> };

export async function DELETE(_req: Request, context: Context) {
  const { response } = await requireSuperAdmin();

  if (response) {
    return response;
  }

  const { slug, userId } = await context.params;
  const result = await removeBusinessAdmin(slug, userId);

  switch (result.status) {
    case "business_not_found":
      return NextResponse.json({ error: "No existe ese negocio." }, { status: 404 });
    case "is_owner":
      return NextResponse.json({ error: "Al dueño del negocio no se le puede quitar el acceso." }, { status: 400 });
    case "not_admin":
      return NextResponse.json({ error: "Ese usuario no administra este negocio." }, { status: 404 });
    default:
      return NextResponse.json({ ok: true });
  }
}

import { NextResponse } from "next/server";
import { SetPasswordSchema } from "@/contracts/super-admin.contract";
import { invalidBody, requireSuperAdmin } from "@/lib/superadmin-api";
import { setUserPassword } from "@/services/super-admin";

type Context = { params: Promise<{ userId: string }> };

/** Pone una contraseña nueva a un usuario y cierra sus sesiones abiertas. */
export async function PUT(req: Request, context: Context) {
  const { response } = await requireSuperAdmin();

  if (response) {
    return response;
  }

  const parsed = SetPasswordSchema.safeParse(await req.json().catch(() => null));

  if (!parsed.success) {
    return invalidBody(parsed.error);
  }

  const { userId } = await context.params;
  const result = await setUserPassword(userId, parsed.data.password);

  if (result.status === "user_not_found") {
    return NextResponse.json({ error: "No existe ese usuario." }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}

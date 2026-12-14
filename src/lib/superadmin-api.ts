import { NextResponse } from "next/server";
import { getSuperAdmin } from "./auth";

/**
 * Para las rutas /api/superadmin/*: devuelve el super admin logueado o una
 * respuesta 404 (no 403, para no confirmar que la ruta existe).
 */
export async function requireSuperAdmin() {
  const user = await getSuperAdmin();

  if (!user) {
    return { user: null, response: NextResponse.json({ error: "No encontrado." }, { status: 404 }) };
  }

  return { user, response: null };
}

export function invalidBody(error: { issues: { message: string }[] }) {
  return NextResponse.json(
    { error: error.issues[0]?.message ?? "Revisá los datos del formulario." },
    { status: 400 }
  );
}

export const PASSWORD_REQUIRED_MESSAGE = "Ese email no tiene cuenta todavía: poné una contraseña de al menos 8 caracteres.";

import { NextResponse } from "next/server";
import { getCurrentUser, getOwnedBusiness } from "@/lib/auth";
import { hasFeature } from "@/lib/plans";

/**
 * Negocio del panel si el usuario lo administra y su plan incluye torneos.
 * Si no, la respuesta de error para devolver tal cual.
 */
export async function authorizeTournaments(slug: string) {
  const user = await getCurrentUser();
  const business = user ? await getOwnedBusiness(user, slug) : null;

  if (!business) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) } as const;
  }
  if (!hasFeature(business.plan, "tournaments")) {
    return {
      error: NextResponse.json({ error: "Torneos está disponible en el plan Premium." }, { status: 403 }),
    } as const;
  }

  return { business } as const;
}

/** Primer mensaje de error de Zod, para mostrar en el formulario. */
export function invalid(issues: { message: string }[]) {
  return NextResponse.json({ error: issues[0]?.message ?? "Datos inválidos." }, { status: 400 });
}

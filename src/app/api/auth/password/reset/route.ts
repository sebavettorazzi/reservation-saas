import { NextResponse } from "next/server";
import { createUserSession, SESSION_COOKIE_NAME } from "@/lib/auth";
import { findValidPasswordResetToken, MIN_PASSWORD_LENGTH, resetPasswordWithToken } from "@/lib/password-reset";
import { prisma } from "@/lib/prisma";

const INVALID_TOKEN = "El enlace no es válido o ya venció. Pedí uno nuevo.";

/** Lets the reset page tell the user early that a link is no longer usable. */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  const record = token ? await findValidPasswordResetToken(token) : null;

  return NextResponse.json({ valid: Boolean(record) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { token?: unknown; password?: unknown };
    const token = typeof body.token === "string" ? body.token : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!token) {
      return NextResponse.json({ error: INVALID_TOKEN }, { status: 400 });
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      return NextResponse.json(
        { error: `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.` },
        { status: 400 }
      );
    }

    const userId = await resetPasswordWithToken(token, password);

    if (!userId) {
      return NextResponse.json({ error: INVALID_TOKEN }, { status: 400 });
    }

    const business = await prisma.business.findFirst({
      where: { ownerId: userId },
      orderBy: { createdAt: "asc" },
      select: { slug: true },
    });
    const redirectTo = business?.slug ? `/business/${business.slug}/dashboard` : "/";
    const { token: sessionToken, expiresAt } = await createUserSession(userId);
    const response = NextResponse.json({ ok: true, redirectTo });

    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: sessionToken,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      expires: expiresAt,
      path: "/",
    });

    return response;
  } catch (error) {
    console.error("Reset password error:", error);
    return NextResponse.json({ error: "No se pudo restablecer la contraseña." }, { status: 500 });
  }
}

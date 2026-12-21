import { NextResponse } from "next/server";
import { getClientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { createUserSession, getHomePath, isLockedBySuspension, SESSION_COOKIE_NAME } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import { bootstrapSuperAdmin } from "@/lib/superadmin";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { email?: string; password?: string };
    const email = body.email?.trim().toLowerCase();

    if (!email || !body.password) {
      return NextResponse.json({ error: "Email y contraseña son obligatorios." }, { status: 400 });
    }

    const ip = getClientIp(req);
    const byIp = rateLimit(`login:ip:${ip}`, 30, 15 * 60 * 1000);
    const byEmail = rateLimit(`login:email:${email}`, 10, 15 * 60 * 1000);

    if (!byIp.allowed || !byEmail.allowed) {
      return tooManyRequests(Math.max(byIp.retryAfterSeconds, byEmail.retryAfterSeconds));
    }

    const user =
      (await prisma.user.findUnique({ where: { email } })) ??
      (await bootstrapSuperAdmin(email, body.password));

    if (!user || !verifyPassword(body.password, user.passwordHash)) {
      return NextResponse.json({ error: "Credenciales inválidas." }, { status: 401 });
    }

    if (await isLockedBySuspension(user)) {
      return NextResponse.json(
        { error: "El servicio de este negocio está suspendido. Escribinos si querés volver a usarlo." },
        { status: 403 }
      );
    }

    if (!user.passwordHash.includes(":")) {
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: hashPassword(body.password) },
      });
    }

    const redirectTo = await getHomePath(user);
    const { token, expiresAt } = await createUserSession(user.id);
    const response = NextResponse.json({ name: user.name, email: user.email, redirectTo });

    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      expires: expiresAt,
      path: "/",
    });

    return response;
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json({ error: "No se pudo iniciar sesión." }, { status: 500 });
  }
}

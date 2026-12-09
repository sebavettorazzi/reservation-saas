import { NextResponse } from "next/server";
import { getClientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/email";
import { buildAppUrl, createPasswordResetToken } from "@/lib/password-reset";
import { prisma } from "@/lib/prisma";

const GENERIC_RESPONSE = {
  message: "Si el email corresponde a una cuenta, te enviamos un enlace para restablecer la contraseña.",
};

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { email?: unknown };
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

    if (!email) {
      return NextResponse.json({ error: "El email es obligatorio." }, { status: 400 });
    }

    const byIp = rateLimit(`forgot:ip:${getClientIp(req)}`, 10, 60 * 60 * 1000);
    const byEmail = rateLimit(`forgot:email:${email}`, 3, 60 * 60 * 1000);

    if (!byIp.allowed || !byEmail.allowed) {
      return tooManyRequests(Math.max(byIp.retryAfterSeconds, byEmail.retryAfterSeconds));
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, name: true, email: true },
    });

    // Same answer whether or not the account exists, so emails cannot be enumerated.
    if (!user) {
      return NextResponse.json(GENERIC_RESPONSE);
    }

    const reset = await createPasswordResetToken(user.id);

    if (reset) {
      const link = buildAppUrl(`/admin/reset-password?token=${encodeURIComponent(reset.token)}`, req);

      await sendEmail({
        to: user.email,
        subject: "Restablecer tu contraseña",
        text: [
          `Hola ${user.name},`,
          "",
          "Recibimos un pedido para restablecer la contraseña de tu panel de administración.",
          "Abrí este enlace para elegir una nueva (vence en 1 hora y se puede usar una sola vez):",
          "",
          link,
          "",
          "Si no lo pediste, ignorá este email: tu contraseña no cambia.",
        ].join("\n"),
      });
    }

    return NextResponse.json(GENERIC_RESPONSE);
  } catch (error) {
    console.error("Forgot password error:", error);
    return NextResponse.json({ error: "No se pudo procesar el pedido." }, { status: 500 });
  }
}

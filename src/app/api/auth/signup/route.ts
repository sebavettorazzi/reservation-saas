import { NextResponse } from "next/server";
import { getClientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { createUserSession, SESSION_COOKIE_NAME } from "@/lib/auth";
import { BusinessSignupSchema } from "@/contracts/signup.contract";
import { signUpBusiness } from "@/services/business-signup";

/**
 * En producción el alta pública queda cerrada salvo SIGNUP_ENABLED=true, para
 * que nadie cree negocios en la instancia del piloto. En desarrollo está abierta.
 */
function isSignupEnabled() {
  const flag = process.env.SIGNUP_ENABLED?.trim().toLowerCase();

  if (flag) {
    return flag === "true";
  }

  return process.env.NODE_ENV !== "production";
}

export async function POST(req: Request) {
  try {
    if (!isSignupEnabled()) {
      return NextResponse.json(
        { error: "El alta de negocios está deshabilitada por ahora." },
        { status: 403 }
      );
    }

    const limit = rateLimit(`signup:ip:${getClientIp(req)}`, 5, 60 * 60 * 1000);

    if (!limit.allowed) {
      return tooManyRequests(limit.retryAfterSeconds);
    }

    const body = await req.json().catch(() => null);
    const parsed = BusinessSignupSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Revisá los datos del formulario.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = await signUpBusiness(parsed.data);

    if (result.status === "email_taken") {
      return NextResponse.json(
        { error: "Ya existe una cuenta con ese email." },
        { status: 409 }
      );
    }

    if (result.status === "slug_taken") {
      return NextResponse.json(
        { error: `La dirección "${result.slug}" ya está en uso.` },
        { status: 409 }
      );
    }

    const { token, expiresAt } = await createUserSession(result.user.id);
    const response = NextResponse.json(
      {
        name: result.user.name,
        email: result.user.email,
        business: result.business,
        redirectTo: `/business/${result.business.slug}/dashboard`,
      },
      { status: 201 }
    );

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
    console.error("Signup error:", error);
    return NextResponse.json({ error: "No se pudo crear la cuenta." }, { status: 500 });
  }
}

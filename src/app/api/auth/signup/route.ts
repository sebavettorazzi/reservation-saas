import { NextResponse } from "next/server";
import { createUserSession, SESSION_COOKIE_NAME } from "@/lib/auth";
import { BusinessSignupSchema } from "@/contracts/signup.contract";
import { signUpBusiness } from "@/services/business-signup";

export async function POST(req: Request) {
  try {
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

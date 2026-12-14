import { NextResponse } from "next/server";
import { getCurrentUser, getOwnedBusiness } from "@/lib/auth";
import { UpdateCourtSchema } from "@/contracts/court.contract";
import { updateBusinessCourt } from "@/services/business-courts";

type Context = { params: Promise<{ slug: string; courtId: string }> };

function formatArgentinaDateTime(value: Date) {
  return value.toLocaleString("es-AR", {
    weekday: "short",
    day: "numeric",
    month: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "America/Argentina/Cordoba",
  });
}

/** Renombra, desactiva o reactiva una cancha. */
export async function PATCH(req: Request, context: Context) {
  const { slug, courtId } = await context.params;
  const user = await getCurrentUser();
  const business = user ? await getOwnedBusiness(user, slug) : null;
  if (!business) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = UpdateCourtSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Datos inválidos.";
    return NextResponse.json({ error: message, details: parsed.error.flatten() }, { status: 400 });
  }

  const result = await updateBusinessCourt(business.id, courtId, parsed.data);

  switch (result.status) {
    case "not_found":
      return NextResponse.json({ error: "Cancha no encontrada." }, { status: 404 });
    case "name_taken":
      return NextResponse.json({ error: "Ya hay una cancha con ese nombre." }, { status: 409 });
    case "has_upcoming_appointments":
      return NextResponse.json(
        {
          error:
            `Tiene ${result.count} ${result.count === 1 ? "reserva" : "reservas"} por delante ` +
            `(la próxima: ${formatArgentinaDateTime(result.next)}). ` +
            "Cancelalas desde la Agenda o esperá a que pasen para desactivarla.",
          upcomingAppointments: result.count,
        },
        { status: 409 }
      );
    case "ok":
      return NextResponse.json(result.court);
  }
}

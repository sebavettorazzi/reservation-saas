import { NextResponse } from "next/server";
import { getClientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { ScorerActionSchema } from "@/contracts/tournament.contract";
import { getScorerMatch, scoreMatchByToken } from "@/services/tournaments";

type Context = { params: Promise<{ token: string }> };

const NOT_FOUND = () =>
  NextResponse.json({ error: "Este link ya no sirve. Pedile uno nuevo al organizador." }, { status: 404 });

/** Estado del partido del link, para refrescar la pantalla del marcador. */
export async function GET(_req: Request, context: Context) {
  const { token } = await context.params;
  const data = await getScorerMatch(token);
  return data ? NextResponse.json(data) : NOT_FOUND();
}

/** Punto, game, saque o deshacer, desde el link del partido (sin login). */
export async function POST(req: Request, context: Context) {
  const limit = rateLimit(`scorer:ip:${getClientIp(req)}`, 240, 60 * 1000);
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds, "Demasiados toques seguidos. Esperá un momento.");

  const { token } = await context.params;
  if (!(await getScorerMatch(token))) return NOT_FOUND();

  const parsed = ScorerActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Acción inválida." }, { status: 400 });

  const result = await scoreMatchByToken(token, parsed.data);
  switch (result.status) {
    case "ok": {
      return NextResponse.json(await getScorerMatch(token));
    }
    case "not_found":
      return NOT_FOUND();
    case "not_ready":
      return NextResponse.json({ error: "Todavía no se sabe quiénes juegan este partido." }, { status: 409 });
    case "finished":
      return NextResponse.json({ error: "El partido terminó. Deshacé el último punto para corregir." }, { status: 409 });
    case "manual_result":
      return NextResponse.json({ error: "El organizador cargó el resultado a mano." }, { status: 409 });
    case "invalid_result":
      return NextResponse.json({ error: "Resultado inválido." }, { status: 400 });
    case "rejected":
      return NextResponse.json({ error: result.message }, { status: 409 });
    case "blocked":
      return NextResponse.json({ error: `No se puede cambiar: ${result.by} ya empezó.` }, { status: 409 });
  }
}

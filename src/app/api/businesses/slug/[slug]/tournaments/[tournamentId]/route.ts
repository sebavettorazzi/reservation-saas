import { NextResponse } from "next/server";
import { TournamentActionSchema } from "@/contracts/tournament.contract";
import {
  clearFixture,
  drawUnzonedGroups,
  clearTournamentSchedule,
  deleteTournament,
  generateFixture,
  getTournamentForAdmin,
  scheduleTournament,
  setRegistrationOpen,
  updateTournamentSettings,
} from "@/services/tournaments";
import { simulateTournamentResults } from "@/services/tournament-simulate";
import { fillExampleTeams } from "@/services/tournament-football-sim";
import { getSuperAdmin } from "@/lib/auth";
import { authorizeTournaments, invalid } from "../authorize";

type Context = { params: Promise<{ slug: string; tournamentId: string }> };

const NOT_FOUND = () => NextResponse.json({ error: "Torneo no encontrado." }, { status: 404 });

export async function GET(_req: Request, context: Context) {
  const { slug, tournamentId } = await context.params;
  const auth = await authorizeTournaments(slug);
  if ("error" in auth) return auth.error;

  const tournament = await getTournamentForAdmin(auth.business.id, tournamentId);
  if (!tournament) return NOT_FOUND();
  // Simular resultados es para probar: solo lo ve el super admin.
  return NextResponse.json({ ...tournament, canSimulate: Boolean(await getSuperAdmin()) });
}

/** Abrir o cerrar la inscripción, y armar o borrar el fixture de una categoría. */
export async function POST(req: Request, context: Context) {
  const { slug, tournamentId } = await context.params;
  const auth = await authorizeTournaments(slug);
  if ("error" in auth) return auth.error;

  const parsed = TournamentActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return invalid(parsed.error.issues);
  const input = parsed.data;
  const businessId = auth.business.id;

  switch (input.action) {
    case "open_registration":
    case "close_registration": {
      const result = await setRegistrationOpen(businessId, tournamentId, input.action === "open_registration");
      if (result === "not_found") return NOT_FOUND();
      return NextResponse.json({ ok: true });
    }
    case "generate_fixture": {
      const result = await generateFixture(businessId, input.categoryId, input);
      switch (result.status) {
        case "not_found":
          return NextResponse.json({ error: "Categoría no encontrada." }, { status: 404 });
        case "registration_open":
          return NextResponse.json({ error: "Cerrá la inscripción antes de armar el fixture." }, { status: 409 });
        case "not_enough_teams":
          return NextResponse.json({ error: "Hacen falta al menos 3 parejas." }, { status: 409 });
        case "invalid_format":
          return NextResponse.json({ error: "Ese formato no sirve para esta cantidad de parejas." }, { status: 400 });
        case "ok":
          return NextResponse.json(result);
      }
    }
    case "update_settings": {
      const ok = await updateTournamentSettings(businessId, tournamentId, {
        askAvailability: input.askAvailability,
        goldenPoint: input.goldenPoint,
        superTiebreak: input.superTiebreak,
      });
      return ok ? NextResponse.json({ ok: true }) : NOT_FOUND();
    }
    case "schedule_matches": {
      const result = await scheduleTournament(businessId, tournamentId);
      if (result.status === "not_found") return NOT_FOUND();
      if (result.status === "nothing_to_schedule") {
        return NextResponse.json({ error: "No hay partidos de zona sin horario." }, { status: 409 });
      }
      return NextResponse.json(result);
    }
    case "clear_schedule": {
      const count = await clearTournamentSchedule(businessId, tournamentId);
      return NextResponse.json({ ok: true, count });
    }
    case "simulate_results": {
      if (!(await getSuperAdmin())) return NextResponse.json({ error: "Solo para el super admin." }, { status: 403 });
      const result = await simulateTournamentResults(businessId, tournamentId);
      if (!result) return NOT_FOUND();
      if (result.status === "not_padel") {
        return NextResponse.json({ error: "Simular resultados es solo para torneos de pádel." }, { status: 409 });
      }
      return NextResponse.json({ ok: true, count: result.filled.length, remaining: result.remaining });
    }
    case "fill_example": {
      if (!(await getSuperAdmin())) return NextResponse.json({ error: "Solo para el super admin." }, { status: 403 });
      const result = await fillExampleTeams(businessId, tournamentId);
      switch (result.status) {
        case "ok":
          return NextResponse.json({ ok: true, teams: result.teams });
        case "not_found":
          return NOT_FOUND();
        case "not_football":
          return NextResponse.json({ error: "Los equipos de ejemplo son para torneos de fútbol." }, { status: 409 });
        case "closed":
          return NextResponse.json({ error: "Reabrí la inscripción para cargar equipos." }, { status: 409 });
        case "full":
          return NextResponse.json({ error: "El cupo ya está completo." }, { status: 409 });
      }
    }
    case "clear_fixture": {
      const ok = await clearFixture(businessId, input.categoryId);
      return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Categoría no encontrada." }, { status: 404 });
    }
    case "draw_unzoned": {
      const result = await drawUnzonedGroups(businessId, input.categoryId, input.groupSize);
      switch (result.status) {
        case "not_found":
          return NextResponse.json({ error: "Categoría no encontrada." }, { status: 404 });
        case "no_fixture":
          return NextResponse.json({ error: "Primero armá el fixture de la categoría." }, { status: 409 });
        case "not_enough_teams":
          return NextResponse.json(
            { error: "Hacen falta al menos 3 sin zona. Con menos, ubicalas una por una con \"Elegir zona o editar\"." },
            { status: 409 }
          );
        case "ok":
          return NextResponse.json(result);
      }
    }
  }
}

/** Borra el torneo con sus parejas y fixture, y libera las canchas. */
export async function DELETE(_req: Request, context: Context) {
  const { slug, tournamentId } = await context.params;
  const auth = await authorizeTournaments(slug);
  if ("error" in auth) return auth.error;

  return (await deleteTournament(auth.business.id, tournamentId)) ? NextResponse.json({ ok: true }) : NOT_FOUND();
}

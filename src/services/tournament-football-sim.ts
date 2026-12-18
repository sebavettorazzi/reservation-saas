/**
 * Torneo de fútbol de ejemplo, para mostrar o probar: equipos con listas de
 * buena fe verosímiles (nombres inventados) y resultados con goles, autores,
 * asistencias, tarjetas y penales. No manda WhatsApp. Solo lo usa el super
 * admin desde el panel.
 */
import { prisma } from "../lib/prisma";
import { getTournamentForAdmin } from "./tournaments";
import { cardsByPlayer, FOOTBALL_HALVES } from "./tournament-football";

const FIRST_NAMES = [
  "Juan", "Martín", "Lucas", "Matías", "Nicolás", "Facundo", "Gonzalo", "Santiago", "Agustín", "Franco",
  "Diego", "Pablo", "Sebastián", "Federico", "Ezequiel", "Tomás", "Joaquín", "Maximiliano", "Leandro", "Rodrigo",
  "Emiliano", "Lautaro", "Gastón", "Cristian", "Damián", "Hernán", "Mariano", "Ignacio", "Julián", "Bruno",
  "Germán", "Walter", "Marcos", "Alejandro", "Fernando", "Ramiro", "Nahuel", "Thiago", "Valentín", "Iván",
];

const LAST_NAMES = [
  "González", "Rodríguez", "Gómez", "Fernández", "López", "Díaz", "Martínez", "Pérez", "García", "Sánchez",
  "Romero", "Sosa", "Álvarez", "Torres", "Ruiz", "Ramírez", "Flores", "Acosta", "Benítez", "Medina",
  "Suárez", "Herrera", "Aguirre", "Pereyra", "Gutiérrez", "Giménez", "Molina", "Silva", "Castro", "Rojas",
  "Ortiz", "Núñez", "Luna", "Juárez", "Cabrera", "Ríos", "Ferreyra", "Godoy", "Morales", "Domínguez",
  "Moreno", "Peralta", "Vega", "Carrizo", "Quiroga", "Castillo", "Ledesma", "Muñoz", "Ojeda", "Ponce",
  "Vera", "Vázquez", "Villalba", "Cardozo", "Navarro", "Coronel", "Figueroa", "Correa", "Cáceres", "Paz",
];

const TEAM_NAMES = [
  "Los Halcones", "Atlético Norte", "Sportivo Sur", "Juventud Unida", "Defensores del Oeste", "Real Potrero",
  "Los Cóndores", "Unión Vecinal", "La Banda FC", "Deportivo Malvinas", "Los Pumas", "Villa Esperanza",
  "Club Amigos", "Fénix FC", "Los Tigres", "San Martín del Barrio", "La Doce FC", "Los Gauchos",
  "Estudiantes del Centro", "Tiro Libre", "Los de Siempre", "Barrio Parque", "Club Olimpo", "Rayo Celeste",
];

type Random = () => number;

const pick = <T>(items: readonly T[], random: Random) => items[Math.floor(random() * items.length)];

function shuffled<T>(items: readonly T[], random: Random) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

/** Cantidad al azar con media `mean` (Poisson). */
function poisson(mean: number, random: Random) {
  const limit = Math.exp(-mean);
  let count = 0;
  let product = random();
  while (product > limit) {
    count++;
    product *= random();
  }
  return count;
}

export type FillExampleResult =
  | { status: "ok"; teams: number }
  | { status: "not_found" }
  | { status: "not_football" }
  | { status: "closed" }
  | { status: "full" };

/**
 * Inscribe equipos de ejemplo hasta completar el cupo: nombre, delegado con
 * teléfono ficticio (+54 9 11 0000-xxxx) y lista de 10 a 14 jugadores con DNI
 * y número. Marca como pagados a la mayoría.
 */
export async function fillExampleTeams(
  businessId: string,
  tournamentId: string,
  random: Random = Math.random
): Promise<FillExampleResult> {
  const tournament = await prisma.tournament.findFirst({
    where: { id: tournamentId, businessId },
    select: {
      sport: true,
      status: true,
      categories: {
        orderBy: { createdAt: "asc" },
        take: 1,
        select: {
          id: true,
          maxTeams: true,
          teams: { select: { teamName: true, player1Phone: true, players: { select: { dni: true } } } },
        },
      },
    },
  });
  if (!tournament) return { status: "not_found" };
  if (tournament.sport !== "FOOTBALL") return { status: "not_football" };
  if (tournament.status !== "REGISTRATION") return { status: "closed" };
  const category = tournament.categories[0];
  if (!category) return { status: "not_found" };
  const missing = category.maxTeams - category.teams.length;
  if (missing <= 0) return { status: "full" };

  const usedNames = new Set(category.teams.map((team) => (team.teamName ?? "").toLowerCase()));
  const usedDnis = new Set(category.teams.flatMap((team) => team.players.map((player) => player.dni)));
  const usedPhones = new Set(category.teams.map((team) => team.player1Phone));
  const teamNames = shuffled(TEAM_NAMES, random).filter((name) => !usedNames.has(name.toLowerCase()));

  const newDni = () => {
    for (;;) {
      const dni = String(28_000_000 + Math.floor(random() * 18_000_000));
      if (!usedDnis.has(dni)) {
        usedDnis.add(dni);
        return dni;
      }
    }
  };
  const newPhone = () => {
    for (let index = 0; ; index++) {
      const phone = `+54 9 11 0000-${String(1000 + Math.floor(random() * 9000) + index).slice(-4)}`;
      if (!usedPhones.has(phone)) {
        usedPhones.add(phone);
        return phone;
      }
    }
  };
  const newPerson = (taken: Set<string>) => {
    for (;;) {
      const name = `${pick(FIRST_NAMES, random)} ${pick(LAST_NAMES, random)}`;
      if (!taken.has(name)) {
        taken.add(name);
        return name;
      }
    }
  };

  for (let index = 0; index < missing; index++) {
    const teamName = teamNames[index] ?? `Equipo ${category.teams.length + index + 1}`;
    const names = new Set<string>();
    const size = 10 + Math.floor(random() * 5);
    const numbers = shuffled(
      Array.from({ length: 30 }, (_, number) => number + 1),
      random
    ).slice(0, size).sort((left, right) => left - right);
    const players = numbers.map((number) => ({ name: newPerson(names), dni: newDni(), number }));
    const paid = random() < 0.75;

    await prisma.tournamentTeam.create({
      data: {
        categoryId: category.id,
        teamName,
        // El delegado es uno de los jugadores.
        player1Name: players[0].name,
        player1Phone: newPhone(),
        player2Name: "",
        player2Phone: "",
        paid,
        paidAt: paid ? new Date() : null,
        players: { create: players },
      },
    });
  }

  return { status: "ok", teams: missing };
}

/**
 * Completa con resultados inventados los partidos de fútbol listos para jugar,
 * ronda por ronda hasta la final: goles (con autor y, a veces, asistencia),
 * algún gol en contra, amarillas, alguna roja y penales si el cuadro termina
 * empatado. Respeta suspendidos y expulsados.
 */
export async function simulateFootballResults(businessId: string, tournamentId: string, random: Random = Math.random) {
  // Cada equipo tiene un nivel, así los resultados son coherentes entre zona y cuadro.
  const level = new Map<string, number>();
  const levelOf = (teamId: string | null) => {
    if (!teamId) return 0.5;
    if (!level.has(teamId)) level.set(teamId, random());
    return level.get(teamId)!;
  };

  const filled: { title: string; sideA: string; sideB: string; score: string }[] = [];
  for (;;) {
    const view = await getTournamentForAdmin(businessId, tournamentId);
    if (!view) return null;
    // De a un partido, en orden de juego (por horario si tiene, si no por fecha de zona), y se vuelve
    // a leer: así las tarjetas de un partido ya suspenden en el siguiente.
    const ready = view.matches
      .filter((match) => match.ready && match.status === "PENDING" && match.football && match.football.events.length === 0)
      .sort((left, right) => {
        const stage = (left.stage === "GROUP" ? 0 : 1) - (right.stage === "GROUP" ? 0 : 1);
        if (stage) return stage;
        if (left.startTime && right.startTime) return left.startTime.localeCompare(right.startTime);
        return 0;
      })
      .slice(0, 1);
    if (!ready.length) break;

    const halfSeconds = view.halfMinutes * 60;
    for (const match of ready) {
      const football = match.football!;
      const unavailable = new Set(football.suspended.map((item) => item.playerId));
      const squad = (side: "A" | "B") => football.players[side].filter((player) => !unavailable.has(player.id));
      // Los primeros de la lista hacen más goles: así la tabla de goleadores tiene figuras.
      const scorerOf = (side: "A" | "B") => {
        const players = squad(side);
        const weighted = players.flatMap((player, index) => Array(Math.max(1, 6 - index)).fill(player));
        return weighted.length ? pick(weighted, random) : null;
      };

      const edge = levelOf(match.teamAId) - levelOf(match.teamBId);
      const mean = (view.halfMinutes / 25) * 2.2;
      const goals = { A: poisson(mean * (1 + edge * 0.6), random), B: poisson(mean * (1 - edge * 0.6), random) };

      type NewEvent = {
        type: "GOAL" | "OWN_GOAL" | "YELLOW" | "RED";
        side: "A" | "B";
        playerId: string | null;
        assistId: string | null;
        period: number;
        second: number;
      };
      const events: NewEvent[] = [];
      const moment = () => ({
        period: 1 + Math.floor(random() * FOOTBALL_HALVES),
        second: Math.floor(random() * (halfSeconds + 90)),
      });

      for (const side of ["A", "B"] as const) {
        const rival = side === "A" ? "B" : "A";
        for (let goal = 0; goal < goals[side]; goal++) {
          if (random() < 0.05) {
            const author = pick(squad(rival), random);
            events.push({ type: "OWN_GOAL", side, playerId: author?.id ?? null, assistId: null, ...moment() });
            continue;
          }
          const scorer = scorerOf(side);
          const mates = squad(side).filter((player) => player.id !== scorer?.id);
          const assist = random() < 0.6 && mates.length ? pick(mates, random) : null;
          events.push({ type: "GOAL", side, playerId: scorer?.id ?? null, assistId: assist?.id ?? null, ...moment() });
        }
        for (let card = poisson(1.1, random); card > 0; card--) {
          const player = pick(squad(side), random);
          if (player) events.push({ type: "YELLOW", side, playerId: player.id, assistId: null, ...moment() });
        }
        if (random() < 0.08) {
          const player = pick(squad(side), random);
          if (player) events.push({ type: "RED", side, playerId: player.id, assistId: null, ...moment() });
        }
      }

      // Un expulsado (roja o doble amarilla) no hace nada después de su expulsión.
      events.sort((left, right) => left.period - right.period || left.second - right.second);
      const kept: NewEvent[] = [];
      for (const event of events) {
        const { players } = cardsByPlayer(kept.map((item, index) => ({ ...item, id: String(index) })));
        const out = (id: string | null) => !!id && players.get(id)?.sentOff;
        if (out(event.playerId) || out(event.assistId)) continue;
        kept.push(event);
      }

      const goalsA = kept.filter((event) => (event.type === "GOAL" || event.type === "OWN_GOAL") && event.side === "A").length;
      const goalsB = kept.filter((event) => (event.type === "GOAL" || event.type === "OWN_GOAL") && event.side === "B").length;
      let penalties: { penaltiesA: number; penaltiesB: number } | null = null;
      if (match.stage === "KNOCKOUT" && goalsA === goalsB) {
        const shots = 3 + Math.floor(random() * 3);
        const winner = random() < 0.5 + edge * 0.3 ? "A" : "B";
        penalties = winner === "A" ? { penaltiesA: shots, penaltiesB: shots - 1 } : { penaltiesA: shots - 1, penaltiesB: shots };
      }

      await prisma.$transaction([
        prisma.tournamentMatchEvent.createMany({ data: kept.map((event) => ({ ...event, matchId: match.id })) }),
        prisma.tournamentMatch.update({
          where: { id: match.id },
          data: {
            status: "FINISHED",
            period: FOOTBALL_HALVES,
            periodOver: true,
            clockSeconds: halfSeconds + Math.floor(random() * 120),
            clockStartedAt: null,
            ...(penalties ?? {}),
            scoreUpdatedAt: new Date(),
          },
        }),
      ]);
      filled.push({
        title: match.title,
        sideA: match.sideA,
        sideB: match.sideB,
        score: `${goalsA}-${goalsB}` + (penalties ? ` (penales ${penalties.penaltiesA}-${penalties.penaltiesB})` : ""),
      });
    }
  }

  const final = await getTournamentForAdmin(businessId, tournamentId);
  const remaining = (final?.matches ?? []).filter((match) => match.status !== "FINISHED").length;
  return { filled, remaining };
}

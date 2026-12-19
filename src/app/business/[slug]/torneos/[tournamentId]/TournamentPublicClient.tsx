"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { useTournamentVersion } from "@/lib/use-tournament-version";
import { useRouter } from "next/navigation";
import FixtureView, { type FixtureMatch, type GroupTableView } from "../FixtureView";
import MatchScore from "../MatchScore";
import ScheduleView from "../ScheduleView";
import FootballRegisterForm from "./FootballRegisterForm";
import FootballBoard, { type FootballBoardMatch } from "../FootballBoard";
import { ScorersTable, type ScorerRow } from "../../premium/FootballTournament";
import styles from "./page.module.css";

type Match = FixtureMatch & {
  categoryId: string;
  startTime: string | null;
  court: string | null;
  football?: FootballBoardMatch["football"];
};

type Tournament = {
  name: string;
  description: string | null;
  status: "REGISTRATION" | "CLOSED";
  startDate: string;
  endDate: string;
  dayStartMinute: number;
  dayEndMinute: number;
  askAvailability: boolean;
  sport: "PADEL" | "FOOTBALL";
  halfMinutes: number;
  scorers: ScorerRow[];
  categories: {
    id: string;
    name: string;
    price: number;
    maxTeams: number;
    spotsLeft: number;
    qualifiersPerGroup: number;
    teams: { name: string; groupLabel: string | null; players: number }[];
    tables: GroupTableView[];
  }[];
  matches: Match[];
};

type Form = { categoryId: string; player1Name: string; player1Phone: string; player2Name: string; player2Phone: string };

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(amount);
}

function formatDay(date: string) {
  return new Date(`${date}T12:00:00-03:00`).toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Argentina/Cordoba",
  });
}

function tournamentDays(start: string, end: string) {
  const days: string[] = [];
  for (let date = new Date(`${start}T12:00:00Z`); date.toISOString().slice(0, 10) <= end; date.setUTCDate(date.getUTCDate() + 1)) {
    days.push(date.toISOString().slice(0, 10));
  }
  return days;
}

function formatMinutes(minutes: number) {
  return `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export default function TournamentPublicClient({
  slug,
  business,
  tournament,
  tournamentId,
  organizer = false,
}: {
  slug: string;
  business: { name: string; logoUrl: string | null };
  tournament: Tournament;
  tournamentId: string;
  /** Admin del complejo logueado: el teléfono es opcional. */
  organizer?: boolean;
}) {
  const router = useRouter();
  // El organizador logueado puede seguir inscribiendo con la inscripción cerrada (parejas que llegan tarde).
  const registrationOpen = tournament.status === "REGISTRATION";
  const open = registrationOpen || organizer;
  const firstAvailable =
    tournament.categories.find((category) => category.spotsLeft > 0) ?? (organizer ? tournament.categories[0] : undefined);
  const [form, setForm] = useState<Form>({
    categoryId: firstAvailable?.id ?? "",
    player1Name: "",
    player1Phone: "",
    player2Name: "",
    player2Phone: "",
  });
  const days = tournamentDays(tournament.startDate, tournament.endDate);
  const lastStart = tournament.dayEndMinute - 60;
  const startOptions: number[] = [];
  for (let minute = tournament.dayStartMinute; minute <= lastStart; minute += 30) startOptions.push(minute);
  const [availability, setAvailability] = useState<Record<string, { on: boolean; from: number }>>(() =>
    Object.fromEntries(days.map((day) => [day, { on: true, from: tournament.dayStartMinute }]))
  );
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ name: string; category: string; price: number } | null>(null);

  const football = tournament.sport === "FOOTBALL";
  const word = football ? "equipos" : "parejas";
  const liveMatches = tournament.matches.filter((match) => match.status === "LIVE");

  // En vivo: se fija si algo cambió (cada 3 s con partidos en juego, si no cada 10 s, y al volver a
  // la pestaña) y recarga solo entonces, así todos los celulares ven cada punto casi al instante.
  const refresh = useCallback(() => router.refresh(), [router]);
  useTournamentVersion(slug, tournamentId, liveMatches.length > 0 ? 3000 : 10000, refresh);

  const availabilityFields = tournament.askAvailability ? (
    <fieldset className={styles.player}>
      <legend>¿Cuándo pueden jugar?</legend>
      <p className={styles.hintSmall}>Marcá los días y desde qué hora. Lo usamos para armar los horarios.</p>
      {days.map((day) => (
        <div key={day} className={styles.availabilityRow}>
          <label className={styles.dayCheck}>
            <input
              type="checkbox"
              checked={availability[day]?.on ?? false}
              onChange={(event) =>
                setAvailability((current) => ({
                  ...current,
                  [day]: { ...current[day], on: event.target.checked },
                }))
              }
            />
            {new Date(`${day}T12:00:00-03:00`).toLocaleDateString("es-AR", {
              weekday: "long",
              day: "numeric",
              month: "numeric",
              timeZone: "America/Argentina/Cordoba",
            })}
          </label>
          <select
            disabled={!availability[day]?.on}
            value={availability[day]?.from}
            onChange={(event) =>
              setAvailability((current) => ({
                ...current,
                [day]: { ...current[day], from: Number(event.target.value) },
              }))
            }
          >
            {startOptions.map((minute) => (
              <option key={minute} value={minute}>
                desde las {formatMinutes(minute)}
              </option>
            ))}
          </select>
        </div>
      ))}
    </fieldset>
  ) : null;

  function availabilityPayload() {
    return tournament.askAvailability
      ? {
          days: days
            .filter((day) => availability[day]?.on)
            .map((day) => ({ date: day, fromMinute: availability[day].from })),
        }
      : undefined;
  }

  function update(patch: Partial<Form>) {
    setForm((current) => ({ ...current, ...patch }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSending(true);
    setError(null);
    const response = await fetch(
      `/api/businesses/slug/${encodeURIComponent(slug)}/tournaments/${tournamentId}/register`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          availability: availabilityPayload(),
        }),
      }
    );
    setSending(false);
    const payload = (await response.json().catch(() => null)) as
      | { error?: string; name: string; category: string; price: number }
      | null;

    if (!response.ok || !payload) {
      setError(payload?.error ?? "No se pudo inscribir. Probá de nuevo.");
      return;
    }
    setDone(payload);
    router.refresh();
  }

  const dates =
    tournament.startDate === tournament.endDate
      ? formatDay(tournament.startDate)
      : `Del ${formatDay(tournament.startDate)} al ${formatDay(tournament.endDate)}`;

  // Formulario de inscripción: arriba para el público mientras está abierta; con la inscripción
  // cerrada solo lo ve el organizador logueado, plegado al final (parejas que llegan tarde).
  const registration = (
    <>
      {open && football && firstAvailable && (
        <section className={styles.card}>
          <FootballRegisterForm
            registerUrl={`/api/businesses/slug/${encodeURIComponent(slug)}/tournaments/${tournamentId}/register`}
            categoryId={firstAvailable.id}
            price={firstAvailable.price}
            availabilityFields={availabilityFields}
            availability={availabilityPayload}
          />
        </section>
      )}

      {open && football && !firstAvailable && (
        <section className={styles.card}>
          <p className={styles.lead}>El cupo de equipos está completo.</p>
        </section>
      )}

      {open && !football && (
        <section className={styles.card}>
          {done ? (
            <div className={styles.done}>
              <p className={styles.eyebrow}>Inscripción recibida</p>
              <h2>{done.name}</h2>
              <p className={styles.lead}>
                Quedaron anotados en {done.category}. La inscripción es de {formatCurrency(done.price)} por pareja: abonala en
                el club para confirmar el lugar.
              </p>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => {
                  setDone(null);
                  setForm((current) => ({ ...current, player1Name: "", player1Phone: "", player2Name: "", player2Phone: "" }));
                }}
              >
                Inscribir otra pareja
              </button>
            </div>
          ) : !firstAvailable ? (
            <p className={styles.lead}>Todas las categorías están completas.</p>
          ) : (
            <form onSubmit={submit} className={styles.form}>
              <p className={styles.eyebrow}>Inscribite</p>
              <label className={styles.field}>
                <span>Categoría</span>
                <select value={form.categoryId} onChange={(event) => update({ categoryId: event.target.value })}>
                  {tournament.categories.map((category) => (
                    <option key={category.id} value={category.id} disabled={category.spotsLeft === 0 && !organizer}>
                      {category.name} {category.spotsLeft === 0 ? "(completo)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              {([1, 2] as const).map((player) => (
                <fieldset key={player} className={styles.player}>
                  <legend>Jugador {player}</legend>
                  <label className={styles.field}>
                    <span>Nombre y apellido</span>
                    <input
                      required
                      autoComplete="off"
                      value={form[`player${player}Name`]}
                      onChange={(event) => update({ [`player${player}Name`]: event.target.value })}
                    />
                  </label>
                  <label className={styles.field}>
                    <span>{organizer ? "Teléfono (opcional)" : "Teléfono (WhatsApp)"}</span>
                    <input
                      required={!organizer}
                      type="tel"
                      inputMode="tel"
                      placeholder="Ej. 351 555 1234"
                      value={form[`player${player}Phone`]}
                      onChange={(event) => update({ [`player${player}Phone`]: event.target.value })}
                    />
                  </label>
                </fieldset>
              ))}
              {availabilityFields}
              {error && <p className={styles.error}>{error}</p>}
              <button type="submit" className={styles.primaryButton} disabled={sending}>
                {sending ? "Enviando..." : "Inscribir pareja"}
              </button>
            </form>
          )}
        </section>
      )}
    </>
  );

  return (
    <main className={styles.page}>
      {business.logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- logo propio de cada negocio (ruta o URL)
        <img className={styles.logo} src={business.logoUrl} alt={business.name} />
      )}

      <Link className={styles.backLink} href={`/business/${slug}/torneos`}>
        ← Todos los torneos
      </Link>

      <section className={styles.card}>
        <p className={styles.eyebrow}>{business.name} · Torneo</p>
        <h1>{tournament.name}</h1>
        <p className={styles.lead}>
          {dates} · de {formatMinutes(tournament.dayStartMinute)} a {formatMinutes(tournament.dayEndMinute)}
        </p>
        {tournament.description && <p className={styles.description}>{tournament.description}</p>}

        <ul className={styles.categories}>
          {tournament.categories.map((category) => (
            <li key={category.id}>
              <strong>{football ? "Fútbol" : category.name}</strong>
              <span>
                {registrationOpen
                  ? `${formatCurrency(category.price)} por ${football ? "equipo" : "pareja"} · ${
                      category.spotsLeft > 0 ? `quedan ${category.spotsLeft} lugares` : "completo"
                    }`
                  : `${category.teams.length} ${word}`}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {liveMatches.length > 0 && (
        <section className={styles.card}>
          <p className={styles.eyebrow}>En vivo</p>
          <div className={styles.liveList}>
            {liveMatches.map((match) =>
              match.football ? (
                <div key={match.id} className={styles.liveFootball}>
                  <p className={styles.hintSmall}>
                    {match.title}
                    {match.court ? ` · ${match.court}` : ""}
                  </p>
                  <FootballBoard match={{ ...match, football: match.football }} />
                </div>
              ) : (
              <MatchScore
                key={match.id}
                match={{
                  ...match,
                  title: football
                    ? match.title
                    : `${tournament.categories.find((category) => category.id === match.categoryId)?.name ?? ""} · ${match.title}`,
                }}
              />
              )
            )}
          </div>
        </section>
      )}

      {registrationOpen && registration}

      {tournament.matches.some((match) => match.startTime) && (
        <section className={styles.card}>
          <p className={styles.eyebrow}>Programación</p>
          <ScheduleView
            matches={tournament.matches.map((match) => ({
              ...match,
              title: football
                ? match.title
                : `${tournament.categories.find((category) => category.id === match.categoryId)?.name ?? ""} · ${match.title}`,
            }))}
          />
        </section>
      )}

      {tournament.categories.map((category) => {
        const matches = tournament.matches.filter((match) => match.categoryId === category.id);
        if (category.teams.length === 0) return null;

        return (
          <section key={category.id} className={styles.card}>
            <p className={styles.eyebrow}>{football ? "Equipos" : category.name}</p>
            {matches.length === 0 ? (
              <>
                <h2>{football ? "Equipos inscriptos" : "Parejas inscriptas"}</h2>
                <ol className={styles.teams}>
                  {category.teams.map((team) => (
                    <li key={team.name}>
                      {team.name}
                      {football ? ` (${team.players} jugadores)` : ""}
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <FixtureView
                tables={category.tables}
                matches={matches}
                qualifiersPerGroup={category.qualifiersPerGroup}
              />
            )}
          </section>
        );
      })}

      {football && tournament.scorers.length > 0 && (
        <section className={styles.card}>
          <p className={styles.eyebrow}>Goleadores y asistencias</p>
          <ScorersTable rows={tournament.scorers} />
        </section>
      )}

      {!registrationOpen && organizer && (
        <details className={styles.card}>
          <summary className={styles.eyebrow}>
            Inscribir {football ? "un equipo" : "una pareja"} tarde (solo vos lo ves, como organizador)
          </summary>
          {registration}
        </details>
      )}
    </main>
  );
}

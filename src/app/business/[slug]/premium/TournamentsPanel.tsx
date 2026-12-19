"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { useTournamentVersion } from "@/lib/use-tournament-version";
import { setUrlQuery } from "@/lib/url-query";
import { surname } from "@/services/tournament-names";
import styles from "./TournamentsPanel.module.css";
import FixtureView, { type FixtureMatch, type GroupTableView } from "../torneos/FixtureView";
import ScheduleView from "../torneos/ScheduleView";
import MatchScorer from "./MatchScorer";
import ShareLink from "./ShareLink";
import type { FootballBoardMatch } from "../torneos/FootballBoard";
import { FootballRoster, ScorersTable, type FootballTeamPlayer, type ScorerRow } from "./FootballTournament";

type Court = { id: string; name: string; type: string | null };

type TournamentSummary = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: "REGISTRATION" | "CLOSED";
  sport: Sport;
  teams: number;
  maxTeams: number;
};

type Sport = "PADEL" | "FOOTBALL";

type FormatOption = {
  groupSize: 3 | 4;
  qualifiersPerGroup: number;
  groups: number[];
  qualifiers: number;
  groupMatches: number;
  knockoutMatches: number;
  minMatchesPerTeam: number;
  recommended: boolean;
  summary: string;
};

type Team = {
  id: string;
  name: string;
  player1Name: string;
  player1Phone: string;
  player2Name: string;
  player2Phone: string;
  paid: boolean;
  /** Pádel: pago de cada jugador. */
  player1Paid: boolean;
  player2Paid: boolean;
  groupLabel: string | null;
  availability: Availability;
  /** Fútbol: nombre del equipo y lista de buena fe. */
  teamName: string | null;
  players: FootballTeamPlayer[];
};

type Category = {
  id: string;
  name: string;
  maxTeams: number;
  price: number;
  groupSize: number;
  qualifiersPerGroup: number;
  hasFixture: boolean;
  formatOptions: FormatOption[];
  tables: GroupTableView[];
  teams: Team[];
};

type Match = FixtureMatch & {
  categoryId: string;
  teamAId: string | null;
  teamBId: string | null;
  ready: boolean;
  manual: boolean;
  staffId: string | null;
  startTime: string | null;
  court: string | null;
  warnings: string[];
  scorerToken: string | null;
  football?: FootballBoardMatch["football"];
};

type Availability = { days: { date: string; fromMinute: number }[] } | null;

type TournamentDetail = {
  id: string;
  name: string;
  description: string | null;
  status: "REGISTRATION" | "CLOSED";
  startDate: string;
  endDate: string;
  dayStartMinute: number;
  dayEndMinute: number;
  courts: { id: string; name: string }[];
  categories: Category[];
  matches: Match[];
  conflictingAppointments: number;
  goldenPoint: boolean;
  superTiebreak: boolean;
  askAvailability: boolean;
  sport: Sport;
  halfMinutes: number;
  yellowsForSuspension: number;
  scorers: ScorerRow[];
  /** Solo el super admin: completar el torneo con resultados inventados para probar. */
  canSimulate?: boolean;
};

type CategoryForm = { name: string; maxTeams: string; price: string };

/** Categorías habituales de pádel, como sugerencia (se puede escribir cualquier otra). */
const CATEGORY_SUGGESTIONS = [
  "8va", "7ma", "6ta", "5ta", "4ta", "3ra",
  "Suma 13", "Suma 12", "Suma 11", "Suma 10",
  "Damas", "Caballeros", "Mixto",
];
const DEFAULT_PRICE = "40000";
const DEFAULT_TEAMS = "16";
const FOOTBALL_DEFAULT_PRICE = "300000";
const FOOTBALL_DEFAULT_TEAMS = "8";

/** "parejas" o "equipos", según el deporte. */
function teamsWord(sport: Sport, count = 2) {
  if (sport === "FOOTBALL") return count === 1 ? "equipo" : "equipos";
  return count === 1 ? "pareja" : "parejas";
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(amount);
}

function formatDay(date: string) {
  return new Date(`${date}T12:00:00-03:00`).toLocaleDateString("es-AR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "America/Argentina/Cordoba",
  });
}

function formatRange(start: string, end: string) {
  return start === end ? formatDay(start) : `${formatDay(start)} al ${formatDay(end)}`;
}

function formatMinutes(minutes: number) {
  return `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function todayInput() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Cordoba" });
}

/** Días del torneo, "YYYY-MM-DD". */
function tournamentDays(start: string, end: string) {
  const days: string[] = [];
  for (let date = new Date(`${start}T12:00:00Z`); date.toISOString().slice(0, 10) <= end; date.setUTCDate(date.getUTCDate() + 1)) {
    days.push(date.toISOString().slice(0, 10));
  }
  return days;
}

function availabilityText(availability: Availability) {
  if (!availability) return "";
  return availability.days.map((day) => `${formatDay(day.date)} desde ${formatMinutes(day.fromMinute)}`).join(", ");
}

function isPadel(court: Court) {
  return /p[aá]del/i.test(`${court.name} ${court.type ?? ""}`);
}

function sportsText(sports: Sport[]) {
  if (sports.length > 1) return "Pádel por parejas o fútbol por equipos";
  return sports[0] === "PADEL" ? "Pádel por parejas" : "Fútbol por equipos";
}

/**
 * Deportes de torneo que tiene el negocio, según sus canchas: pádel si hay
 * canchas de pádel, fútbol si hay otras. Sin canchas, los dos.
 */
function availableSports(courts: Court[]): Sport[] {
  const sports: Sport[] = [];
  if (courts.some(isPadel)) sports.push("PADEL");
  if (courts.some((court) => !isPadel(court))) sports.push("FOOTBALL");
  return sports.length > 0 ? sports : ["PADEL", "FOOTBALL"];
}

function courtsFor(courts: Court[], sport: Sport) {
  return courts.filter((court) => (sport === "PADEL" ? isPadel(court) : !isPadel(court)));
}

async function readError(response: Response) {
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  return payload?.error ?? "No se pudo guardar. Probá de nuevo.";
}

/**
 * Pestaña Torneos (Premium): crear torneos con canchas bloqueadas, ver
 * inscriptos, marcar pagos y armar el fixture de cada categoría.
 */
export default function TournamentsPanel({
  slug,
  initialTournamentId = null,
}: {
  slug: string;
  /** Torneo abierto según la dirección (?torneo=), para que recargar no lo cierre. */
  initialTournamentId?: string | null;
}) {
  const apiBase = `/api/businesses/slug/${encodeURIComponent(slug)}/tournaments`;
  const [tournaments, setTournaments] = useState<TournamentSummary[] | null>(null);
  const [courts, setCourts] = useState<Court[]>([]);
  const [selectedId, setSelectedIdState] = useState<string | null>(initialTournamentId);
  const setSelectedId = (id: string | null) => {
    setSelectedIdState(id);
    setUrlQuery({ torneo: id });
  };
  // Se arma en el navegador para usar el dominio con el que entró el organizador.
  const listUrl = typeof window === "undefined" ? "" : `${window.location.origin}/business/${slug}/torneos`;
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    const response = await fetch(apiBase);
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    const payload = (await response.json()) as { tournaments: TournamentSummary[]; courts: Court[] };
    setTournaments(payload.tournaments);
    setCourts(payload.courts);
  }, [apiBase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    void loadList();
  }, [loadList]);

  if (selectedId) {
    return (
      <TournamentDetailView
        slug={slug}
        apiBase={apiBase}
        tournamentId={selectedId}
        onBack={() => {
          setSelectedId(null);
          void loadList();
        }}
      />
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div>
          <p className={styles.eyebrow}>Torneos</p>
          <h1>Torneos</h1>
          <p className={styles.lead}>
            {sportsText(availableSports(courts))}: inscripción online, pagos, fixture y resultados en vivo. Las canchas
            del torneo quedan bloqueadas en la Agenda.
          </p>
        </div>
        {!creating && tournaments !== null && (
          <button type="button" className={styles.primaryButton} onClick={() => setCreating(true)}>
            Nuevo torneo
          </button>
        )}
      </header>

      {error && <p className={styles.error}>{error}</p>}

      {tournaments !== null && tournaments.length > 0 && listUrl && (
        <section className={styles.card}>
          <p className={styles.eyebrow}>Link con todos los torneos</p>
          <ShareLink url={listUrl} message="Torneos y resultados en vivo:" showOpen />
          <p className={styles.hint}>
            Un solo link para el público: ve la lista de torneos (en juego, próximos y terminados) y elige cuál mirar.
          </p>
        </section>
      )}

      {creating && (
        <CreateTournamentForm
          apiBase={apiBase}
          courts={courts}
          onCancel={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            setSelectedId(id);
          }}
        />
      )}

      <section className={styles.card}>
        {tournaments === null ? (
          <p className={styles.muted}>Cargando...</p>
        ) : tournaments.length === 0 ? (
          <p className={styles.muted}>Todavía no hay torneos. Creá el primero con el botón Nuevo torneo.</p>
        ) : (
          <div className={styles.list}>
            {tournaments.map((tournament) => (
              <button
                key={tournament.id}
                type="button"
                className={styles.listItem}
                onClick={() => setSelectedId(tournament.id)}
              >
                <span>
                  <strong>{tournament.name}</strong>
                  <small>{formatRange(tournament.startDate, tournament.endDate)}</small>
                </span>
                <span className={styles.listMeta}>
                  <span className={tournament.status === "REGISTRATION" ? styles.badgeOpen : styles.badge}>
                    {tournament.status === "REGISTRATION" ? "Inscripción abierta" : "Inscripción cerrada"}
                  </span>
                  <small>
                    {availableSports(courts).length > 1 && (tournament.sport === "FOOTBALL" ? "Fútbol · " : "Pádel · ")}
                    {tournament.teams} de {tournament.maxTeams} {teamsWord(tournament.sport)}
                  </small>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function CreateTournamentForm({
  apiBase,
  courts,
  onCancel,
  onCreated,
}: {
  apiBase: string;
  courts: Court[];
  onCancel: () => void;
  onCreated: (id: string) => void;
}) {
  const sports = availableSports(courts);
  const [sport, setSport] = useState<Sport>(sports[0]);
  const football = sport === "FOOTBALL";
  const [halfMinutes, setHalfMinutes] = useState("25");
  const [yellowsForSuspension, setYellowsForSuspension] = useState("0");
  const [footballTeams, setFootballTeams] = useState(FOOTBALL_DEFAULT_TEAMS);
  const [footballPrice, setFootballPrice] = useState(FOOTBALL_DEFAULT_PRICE);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState(todayInput());
  const [endDate, setEndDate] = useState(todayInput());
  const [dayStart, setDayStart] = useState("09:00");
  const [dayEnd, setDayEnd] = useState("23:00");
  // Por defecto, las canchas del deporte elegido.
  const [courtIds, setCourtIds] = useState<string[]>(courtsFor(courts, sports[0]).map((court) => court.id));

  function chooseSport(next: Sport) {
    setSport(next);
    setCourtIds(courtsFor(courts, next).map((court) => court.id));
  }
  const [categories, setCategories] = useState<CategoryForm[]>([
    { name: "", maxTeams: DEFAULT_TEAMS, price: DEFAULT_PRICE },
  ]);
  const [askAvailability, setAskAvailability] = useState(false);
  const [goldenPoint, setGoldenPoint] = useState(true);
  const [superTiebreak, setSuperTiebreak] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateCategory(index: number, patch: Partial<CategoryForm>) {
    setCategories((current) => current.map((category, i) => (i === index ? { ...category, ...patch } : category)));
  }

  async function submit() {
    setSaving(true);
    setError(null);
    const response = await fetch(apiBase, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        description,
        startDate,
        endDate,
        dayStart,
        dayEnd,
        courtIds,
        categories: football ? [{ name: "General", maxTeams: footballTeams, price: footballPrice }] : categories,
        goldenPoint,
        superTiebreak,
        askAvailability,
        sport,
        halfMinutes,
        yellowsForSuspension,
      }),
    });
    setSaving(false);

    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    const payload = (await response.json()) as { id: string };
    onCreated(payload.id);
  }

  return (
    <section className={styles.card}>
      <p className={styles.eyebrow}>Nuevo torneo</p>
      <div className={styles.formGrid}>
        {sports.length > 1 && (
        <div className={styles.chips} role="radiogroup" aria-label="Deporte">
          {(["PADEL", "FOOTBALL"] as const).map((option) => (
            <label key={option} className={sport === option ? styles.chipOn : styles.chip}>
              <input type="radio" name="sport" checked={sport === option} onChange={() => chooseSport(option)} />
              {option === "PADEL" ? "Pádel (parejas)" : "Fútbol (equipos)"}
            </label>
          ))}
        </div>
        )}
        <label className={styles.field}>
          <span>Nombre</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={football ? "Ej. Copa de verano F5" : "Ej. Torneo de verano"}
          />
        </label>
        <div className={styles.fieldRow}>
          <label className={styles.field}>
            <span>Desde</span>
            <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
          </label>
          <label className={styles.field}>
            <span>Hasta</span>
            <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
          </label>
        </div>
        <div className={styles.fieldRow}>
          <label className={styles.field}>
            <span>Juegan desde las</span>
            <input type="time" step="1800" value={dayStart} onChange={(event) => setDayStart(event.target.value)} />
          </label>
          <label className={styles.field}>
            <span>Hasta las</span>
            <input type="time" step="1800" value={dayEnd} onChange={(event) => setDayEnd(event.target.value)} />
          </label>
        </div>

        <fieldset className={styles.fieldset}>
          <legend>Canchas del torneo</legend>
          <p className={styles.hint}>Quedan bloqueadas todos los días del torneo en ese horario: no se pueden reservar.</p>
          <div className={styles.chips}>
            {courts.map((court) => (
              <label key={court.id} className={courtIds.includes(court.id) ? styles.chipOn : styles.chip}>
                <input
                  type="checkbox"
                  checked={courtIds.includes(court.id)}
                  onChange={(event) =>
                    setCourtIds((current) =>
                      event.target.checked ? [...current, court.id] : current.filter((id) => id !== court.id)
                    )
                  }
                />
                {court.name}
              </label>
            ))}
          </div>
        </fieldset>

        {football ? (
          <fieldset className={styles.fieldset}>
            <legend>Equipos y partidos</legend>
            <div className={styles.footballRow}>
              <label className={styles.field}>
                <span>Cupo (equipos)</span>
                <input
                  type="number"
                  min="3"
                  max="64"
                  value={footballTeams}
                  onChange={(event) => setFootballTeams(event.target.value)}
                />
              </label>
              <label className={styles.field}>
                <span>Inscripción por equipo</span>
                <input
                  type="number"
                  min="0"
                  step="1000"
                  value={footballPrice}
                  onChange={(event) => setFootballPrice(event.target.value)}
                />
              </label>
            </div>
            <div className={styles.footballRow}>
              <label className={styles.field}>
                <span>Minutos de cada tiempo</span>
                <input
                  type="number"
                  min="5"
                  max="60"
                  value={halfMinutes}
                  onChange={(event) => setHalfMinutes(event.target.value)}
                />
              </label>
              <label className={styles.field}>
                <span>Suspensión por amarillas</span>
                <select value={yellowsForSuspension} onChange={(event) => setYellowsForSuspension(event.target.value)}>
                  <option value="0">No se acumulan</option>
                  {[2, 3, 4, 5].map((count) => (
                    <option key={count} value={count}>
                      {count} amarillas = 1 fecha
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className={styles.hint}>
              2 tiempos. En la zona: 3 puntos ganar, 1 empatar. En el cuadro, empate = penales. Doble amarilla en un
              partido = roja, y la roja suspende la fecha siguiente. Cada equipo se inscribe con una lista de buena fe
              de 7 a 14 jugadores.
            </p>
            <label className={askAvailability ? styles.chipOn : styles.chip}>
              <input
                type="checkbox"
                checked={askAvailability}
                onChange={(event) => setAskAvailability(event.target.checked)}
              />
              Pedir a los equipos qué días y desde qué hora pueden
            </label>
          </fieldset>
        ) : (
        <>
        <fieldset className={styles.fieldset}>
          <legend>Categorías</legend>
          <datalist id="tournament-category-suggestions">
            {CATEGORY_SUGGESTIONS.map((suggestion) => (
              <option key={suggestion} value={suggestion} />
            ))}
          </datalist>
          {categories.map((category, index) => (
            <div key={index} className={styles.categoryRow}>
              <label className={styles.field}>
                <span>Categoría</span>
                <input
                  list="tournament-category-suggestions"
                  value={category.name}
                  onChange={(event) => updateCategory(index, { name: event.target.value })}
                  placeholder="Ej. 6ta Caballeros"
                />
              </label>
              <label className={styles.field}>
                <span>Cupo (parejas)</span>
                <input
                  type="number"
                  min="3"
                  max="64"
                  value={category.maxTeams}
                  onChange={(event) => updateCategory(index, { maxTeams: event.target.value })}
                />
              </label>
              <label className={styles.field}>
                <span>Inscripción por pareja</span>
                <input
                  type="number"
                  min="0"
                  step="1000"
                  value={category.price}
                  onChange={(event) => updateCategory(index, { price: event.target.value })}
                />
              </label>
              {categories.length > 1 && (
                <button
                  type="button"
                  className={styles.linkDanger}
                  onClick={() => setCategories((current) => current.filter((_, i) => i !== index))}
                >
                  Quitar
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() =>
              setCategories((current) => [
                ...current,
                { name: "", maxTeams: DEFAULT_TEAMS, price: current.at(-1)?.price ?? DEFAULT_PRICE },
              ])
            }
          >
            Agregar categoría
          </button>
        </fieldset>

        <fieldset className={styles.fieldset}>
          <legend>Partidos</legend>
          <p className={styles.hint}>Al mejor de 3 sets, con tie-break en 6-6.</p>
          <div className={styles.chips}>
            <label className={askAvailability ? styles.chipOn : styles.chip}>
              <input
                type="checkbox"
                checked={askAvailability}
                onChange={(event) => setAskAvailability(event.target.checked)}
              />
              Pedir a las parejas qué días y desde qué hora pueden
            </label>
            <label className={goldenPoint ? styles.chipOn : styles.chip}>
              <input type="checkbox" checked={goldenPoint} onChange={(event) => setGoldenPoint(event.target.checked)} />
              Punto de oro en 40-40
            </label>
            <label className={superTiebreak ? styles.chipOn : styles.chip}>
              <input
                type="checkbox"
                checked={superTiebreak}
                onChange={(event) => setSuperTiebreak(event.target.checked)}
              />
              Tercer set: super tie-break a 10
            </label>
          </div>
        </fieldset>
        </>
        )}

        <label className={styles.field}>
          <span>Info para los jugadores (opcional)</span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={football ? "Ej. Premios, reglamento, formas de pago..." : "Ej. Premios, pelotas, formas de pago..."}
          />
        </label>
      </div>

      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.actions}>
        <button type="button" className={styles.secondaryButton} onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" className={styles.primaryButton} disabled={saving} onClick={submit}>
          {saving ? "Creando..." : "Crear torneo"}
        </button>
      </div>
    </section>
  );
}

function TournamentDetailView({
  slug,
  apiBase,
  tournamentId,
  onBack,
}: {
  slug: string;
  apiBase: string;
  tournamentId: string;
  onBack: () => void;
}) {
  const url = `${apiBase}/${tournamentId}`;
  const [tournament, setTournament] = useState<TournamentDetail | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [publicUrl, setPublicUrl] = useState(`/business/${slug}/torneos/${tournamentId}`);
  const [scoringId, setScoringId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const response = await fetch(url);
    if (!response.ok) {
      setFeedback({ tone: "error", text: await readError(response) });
      return;
    }
    setTournament((await response.json()) as TournamentDetail);
  }, [url]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
    void load();
    setPublicUrl(`${window.location.origin}/business/${slug}/torneos/${tournamentId}`);
  }, [load, slug, tournamentId]);

  // Lo que se carga desde los links de marcador (u otro admin) aparece solo.
  const live = tournament?.matches.some((match) => match.status === "LIVE") ?? false;
  useTournamentVersion(slug, tournamentId, live ? 3000 : 10000, load);

  async function send(input: RequestInfo, init: RequestInit, okText?: string) {
    setBusy(true);
    setFeedback(null);
    const response = await fetch(input, { headers: { "Content-Type": "application/json" }, ...init });
    setBusy(false);
    if (!response.ok) {
      setFeedback({ tone: "error", text: await readError(response) });
      return false;
    }
    if (okText) setFeedback({ tone: "ok", text: okText });
    await load();
    return true;
  }

  function action(body: object, okText?: string) {
    return send(url, { method: "POST", body: JSON.stringify(body) }, okText);
  }

  async function scheduleMatches() {
    setBusy(true);
    setFeedback(null);
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "schedule_matches" }),
    });
    setBusy(false);
    if (!response.ok) {
      setFeedback({ tone: "error", text: await readError(response) });
      return;
    }
    const result = (await response.json()) as { scheduled: number; unscheduled: number };
    setFeedback(
      result.unscheduled > 0
        ? {
            tone: "error",
            text:
              `Se armaron ${result.scheduled} partidos, pero ${result.unscheduled} no entraron. ` +
              "Ampliá la franja o los días, sumá canchas, bajá la duración o revisá las restricciones de las parejas.",
          }
        : { tone: "ok", text: `Listo: ${result.scheduled} partidos con día, hora y cancha.` }
    );
    await load();
  }

  async function removeTournament() {
    if (!tournament) return;
    if (!window.confirm(`¿Borrar ${tournament.name}? Se pierden los inscriptos y se liberan las canchas.`)) return;
    const response = await fetch(url, { method: "DELETE" });
    if (response.ok) onBack();
    else setFeedback({ tone: "error", text: await readError(response) });
  }

  if (!tournament) {
    return (
      <div className={styles.page}>
        <button type="button" className={styles.backButton} onClick={onBack}>
          ← Torneos
        </button>
        {feedback ? <p className={styles.error}>{feedback.text}</p> : <p className={styles.muted}>Cargando...</p>}
      </div>
    );
  }

  const open = tournament.status === "REGISTRATION";
  const football = tournament.sport === "FOOTBALL";
  const anyFixture = tournament.categories.some((category) => category.hasFixture);

  return (
    <div className={styles.page}>
      <button type="button" className={styles.backButton} onClick={onBack}>
        ← Torneos
      </button>

      <header className={styles.hero}>
        <div>
          <p className={styles.eyebrow}>{open ? "Inscripción abierta" : "Inscripción cerrada"}</p>
          <h1>{tournament.name}</h1>
          <p className={styles.lead}>
            {formatRange(tournament.startDate, tournament.endDate)} · {formatMinutes(tournament.dayStartMinute)} a{" "}
            {formatMinutes(tournament.dayEndMinute)} · {tournament.courts.map((court) => court.name).join(", ")}
            {football &&
              ` · Fútbol, 2 tiempos de ${tournament.halfMinutes}'` +
                (tournament.yellowsForSuspension > 0 ? ` · ${tournament.yellowsForSuspension} amarillas = 1 fecha` : "")}
          </p>
        </div>
        <div className={styles.heroActions}>
          {open ? (
            <button
              type="button"
              className={styles.primaryButton}
              disabled={busy}
              onClick={() => action({ action: "close_registration" }, "Inscripción cerrada. Ya podés armar el fixture.")}
            >
              Cerrar inscripción
            </button>
          ) : (
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={busy}
              onClick={() => {
                if (
                  anyFixture &&
                  !window.confirm(
                    "El fixture queda como está. Quienes se inscriban ahora aparecen \"Sin zona\" y los ubicás vos con el selector de zona de cada pareja. ¿Reabrir la inscripción?"
                  )
                )
                  return;
                void action(
                  { action: "open_registration" },
                  anyFixture
                    ? "Inscripción abierta de nuevo. Las parejas nuevas aparecen sin zona: ubicalas con el selector."
                    : "Inscripción abierta de nuevo."
                );
              }}
            >
              Reabrir inscripción
            </button>
          )}
        </div>
      </header>

      {feedback && <p className={feedback.tone === "ok" ? styles.feedback : styles.error}>{feedback.text}</p>}

      {tournament.conflictingAppointments > 0 && (
        <p className={styles.warning}>
          Hay {tournament.conflictingAppointments}{" "}
          {tournament.conflictingAppointments === 1 ? "reserva tomada" : "reservas tomadas"} en las canchas y el horario
          del torneo. No se cancelan solas: movelas o cancelalas desde la Agenda.
        </p>
      )}

      <section className={styles.card}>
        <p className={styles.eyebrow}>Link del torneo (inscripción y resultados en vivo)</p>
        <ShareLink url={publicUrl} message={`Inscripción y resultados en vivo de ${tournament.name}:`} showOpen />
        <p className={styles.hint}>Compartilo por WhatsApp o redes. Ahí también se ven las zonas y el cuadro cuando los armes.</p>
        {tournament.canSimulate &&
          football &&
          open &&
          tournament.categories[0] &&
          tournament.categories[0].teams.length < tournament.categories[0].maxTeams && (
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.secondaryButton}
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "¿Completar el cupo con equipos de ejemplo (nombres inventados, listas de buena fe de 10 a 14 jugadores)? No manda WhatsApp."
                    )
                  ) {
                    void action({ action: "fill_example" }, "Listo: se cargaron equipos de ejemplo hasta completar el cupo.");
                  }
                }}
              >
                Cargar equipos de ejemplo (prueba)
              </button>
            </div>
          )}
      </section>

      {!football && (
        <section className={styles.card}>
          <p className={styles.eyebrow}>Reglas de los partidos</p>
          <p className={styles.hint}>
            Al mejor de 3 sets, con tie-break en 6-6.{" "}
            {tournament.superTiebreak
              ? "Si quedan un set por lado, el tercero es un super tie-break a 10."
              : "Si quedan un set por lado, se juega un tercer set completo."}
          </p>
          <div className={styles.settingsRow}>
            <label className={!tournament.superTiebreak ? styles.chipOn : styles.chip}>
              <input
                type="radio"
                name="third-set"
                checked={!tournament.superTiebreak}
                disabled={busy}
                onChange={() =>
                  window.confirm(
                    "¿Jugar el tercer set completo? Los partidos que ya estén en el tercer set se recalculan con esta regla."
                  ) && action({ action: "update_settings", superTiebreak: false }, "Listo: el tercer set se juega completo.")
                }
              />
              Tercer set completo
            </label>
            <label className={tournament.superTiebreak ? styles.chipOn : styles.chip}>
              <input
                type="radio"
                name="third-set"
                checked={tournament.superTiebreak}
                disabled={busy}
                onChange={() =>
                  window.confirm(
                    "¿Definir con super tie-break a 10? Los partidos que ya estén en el tercer set se recalculan con esta regla."
                  ) && action({ action: "update_settings", superTiebreak: true }, "Listo: el tercer set es un super tie-break a 10.")
                }
              />
              Super tie-break a 10
            </label>
            <label className={tournament.goldenPoint ? styles.chipOn : styles.chip}>
              <input
                type="checkbox"
                checked={tournament.goldenPoint}
                disabled={busy}
                onChange={(event) =>
                  action(
                    { action: "update_settings", goldenPoint: event.target.checked },
                    event.target.checked ? "Punto de oro en 40-40 activado." : "Sin punto de oro: en 40-40 se juega ventaja."
                  )
                }
              />
              Punto de oro en 40-40
            </label>
          </div>
        </section>
      )}

      <section className={styles.card}>
        <p className={styles.eyebrow}>Horarios</p>
        <div className={styles.settingsRow}>
          <label className={tournament.askAvailability ? styles.chipOn : styles.chip}>
            <input
              type="checkbox"
              checked={tournament.askAvailability}
              disabled={busy}
              onChange={(event) =>
                action(
                  { action: "update_settings", askAvailability: event.target.checked },
                  event.target.checked
                    ? `Los ${football ? "equipos" : "parejas"} que se inscriban desde ahora van a marcar qué días y desde qué hora pueden.`
                    : "Ya no se piden días y horarios al inscribirse."
                )
              }
            />
            Pedir días y horarios al inscribirse
          </label>
        </div>
        {anyFixture ? (
          <>
            <p className={styles.hint}>
              Tocá un partido para elegirle día, hora y cancha. En una misma cancha tiene que haber al menos 60
              minutos entre partidos. Si querés, &quot;Sugerir horarios&quot; reparte los que falten
              {tournament.askAvailability ? ` respetando los días y horas que marcó cada ${teamsWord(tournament.sport, 1)}` : ""}, y después los
              movés como quieras.
            </p>
            <div className={styles.actions}>
              {tournament.matches.some((match) => match.startTime) && (
                <button
                  type="button"
                  className={styles.secondaryButton}
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("¿Sacar los horarios de todos los partidos que no empezaron?")) {
                      void action({ action: "clear_schedule" }, "Horarios borrados.");
                    }
                  }}
                >
                  Sacar horarios
                </button>
              )}
              <button type="button" className={styles.primaryButton} disabled={busy} onClick={scheduleMatches}>
                Sugerir horarios
              </button>
            </div>
            <ScheduleView matches={tournament.matches} onMatchClick={(match) => setScoringId(match.id)} />
          </>
        ) : (
          <p className={styles.hint}>Armá el fixture de alguna categoría para repartir los partidos en días y horarios.</p>
        )}
      </section>

      {tournament.categories.map((category) => (
        <CategoryCard
          key={category.id}
          category={category}
          sport={tournament.sport}
          onRosterChange={(path, init, okText) => send(`${url}/teams/${path}`, init, okText)}
          matches={tournament.matches.filter((match) => match.categoryId === category.id)}
          registrationOpen={open}
          busy={busy}
          onTogglePlayerPaid={(team, player) =>
            send(`${url}/teams/${team.id}`, {
              method: "PATCH",
              body: JSON.stringify({ playerPaid: player, paid: !(player === 1 ? team.player1Paid : team.player2Paid) }),
            })
          }
          onTogglePaid={(team) =>
            send(`${url}/teams/${team.id}`, { method: "PATCH", body: JSON.stringify({ paid: !team.paid }) })
          }
          onEditTeam={(team, body, okText) =>
            send(`${url}/teams/${team.id}`, { method: "PATCH", body: JSON.stringify(body) }, okText)
          }
          onDrawUnzoned={(groupSize) =>
            action(
              { action: "draw_unzoned", categoryId: category.id, groupSize },
              `Zonas nuevas armadas en ${category.name}. Las que ya estaban quedaron igual.`
            )
          }
          onAddTeam={(body, okText) => send(`${url}/register`, { method: "POST", body: JSON.stringify(body) }, okText)}
          onRemoveTeam={(team) => {
            if (window.confirm(`¿Dar de baja a ${team.name}?`)) {
              void send(`${url}/teams/${team.id}`, { method: "DELETE" }, football ? "Equipo dado de baja." : "Pareja dada de baja.");
            }
          }}
          onGenerate={(option) =>
            action(
              {
                action: "generate_fixture",
                categoryId: category.id,
                groupSize: option.groupSize,
                qualifiersPerGroup: option.qualifiersPerGroup,
              },
              `Fixture de ${category.name} armado.`
            )
          }
          onMatchClick={(match) => setScoringId(match.id)}
          onClear={() => {
            if (window.confirm(`¿Borrar el fixture de ${category.name}? Se pierden los resultados cargados.`)) {
              void action({ action: "clear_fixture", categoryId: category.id }, "Fixture borrado.");
            }
          }}
        />
      ))}

      {football && tournament.scorers.length > 0 && (
        <section className={styles.card}>
          <p className={styles.eyebrow}>Goleadores y asistencias</p>
          <ScorersTable rows={tournament.scorers} />
        </section>
      )}

      {scoringId && tournament.matches.some((match) => match.id === scoringId) && (
        <MatchScorer
          match={tournament.matches.find((match) => match.id === scoringId)!}
          superTiebreak={tournament.superTiebreak}
          days={tournamentDays(tournament.startDate, tournament.endDate)}
          courts={tournament.courts}
          teams={
            tournament.categories.find(
              (category) => category.id === tournament.matches.find((match) => match.id === scoringId)!.categoryId
            )?.teams ?? []
          }
          publicUrl={publicUrl}
          busy={busy}
          error={feedback?.tone === "error" ? feedback.text : null}
          onScore={(body) => send(`${url}/matches/${scoringId}`, { method: "POST", body: JSON.stringify(body) })}
          onClose={() => {
            setScoringId(null);
            setFeedback(null);
          }}
        />
      )}

      <div className={styles.dangerZone}>
        <button type="button" className={styles.linkDanger} onClick={removeTournament}>
          Borrar torneo
        </button>
      </div>
    </div>
  );
}

function CategoryCard({
  category,
  sport,
  onRosterChange,
  matches,
  registrationOpen,
  busy,
  onTogglePaid,
  onTogglePlayerPaid,
  onEditTeam,
  onRemoveTeam,
  onAddTeam,
  onDrawUnzoned,
  onGenerate,
  onClear,
  onMatchClick,
}: {
  category: Category;
  sport: Sport;
  onRosterChange: (path: string, init: RequestInit, okText?: string) => Promise<boolean>;
  matches: Match[];
  registrationOpen: boolean;
  busy: boolean;
  onTogglePaid: (team: Team) => void;
  /** Pádel: pago de un jugador (cada uno paga la mitad). */
  onTogglePlayerPaid: (team: Team, player: 1 | 2) => void;
  onEditTeam: (team: Team, body: object, okText: string) => Promise<boolean>;
  onRemoveTeam: (team: Team) => void;
  /** Inscribe una pareja desde el panel (padel). */
  onAddTeam: (body: object, okText: string) => Promise<boolean>;
  /** Arma zonas nuevas con las parejas sin zona (fixture ya armado). */
  onDrawUnzoned: (groupSize: 3 | 4) => void;
  onGenerate: (option: FormatOption) => void;
  onClear: () => void;
  onMatchClick: (match: Match) => void;
}) {
  const paid = category.teams.filter((team) => team.paid).length;
  // En pádel se cobra por jugador: cada uno paga la mitad de la inscripción.
  const playersPaid = category.teams.reduce(
    (total, team) => total + (team.player1Paid ? 1 : 0) + (team.player2Paid ? 1 : 0),
    0
  );
  const currentFormat =
    category.formatOptions.find(
      (option) => option.groupSize === category.groupSize && option.qualifiersPerGroup === category.qualifiersPerGroup
    ) ?? null;
  const [chosen, setChosen] = useState(0);
  const [openRoster, setOpenRoster] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const football = sport === "FOOTBALL";
  const word = teamsWord(sport);
  const unzoned = category.hasFixture ? category.teams.filter((team) => !team.groupLabel).length : 0;

  return (
    <section className={styles.card}>
      <div className={styles.cardHeader}>
        <div>
          <p className={styles.eyebrow}>{football ? "Inscriptos" : "Categoría"}</p>
          <h2>{football ? "Equipos" : category.name}</h2>
        </div>
        <div className={styles.stats}>
          <span>
            <strong>
              {category.teams.length}/{category.maxTeams}
            </strong>
            {word}
          </span>
          <span>
            <strong>
              {football ? `${paid}/${category.teams.length}` : `${playersPaid}/${category.teams.length * 2}`}
            </strong>
            {football ? "pagaron" : "jugadores pagaron"}
          </span>
          <span>
            <strong>{formatCurrency(football ? paid * category.price : (playersPaid * category.price) / 2)}</strong>
            cobrado
          </span>
        </div>
      </div>

      {category.teams.length === 0 ? (
        <p className={styles.muted}>Todavía no hay {word} inscriptos.</p>
      ) : (
        <ol className={styles.teamList}>
          {category.teams.map((team) => (
            <li key={team.id} className={styles.teamRow}>
              <span className={styles.teamName}>
                <strong>{team.name}</strong>
                <small>
                  {football
                    ? `${team.player1Name} · ${team.player1Phone} · ${team.players.length} jugadores`
                    : `${team.player1Phone || "sin tel."} · ${team.player2Phone || "sin tel."}`}
                  {team.groupLabel ? ` · Zona ${team.groupLabel}` : category.hasFixture ? " · Sin zona todavía" : ""}
                </small>
                {football && (
                  <button
                    type="button"
                    className={styles.linkButton}
                    onClick={() => setOpenRoster((current) => (current === team.id ? null : team.id))}
                  >
                    {openRoster === team.id ? "Ocultar lista" : "Ver lista de buena fe"}
                  </button>
                )}
                {!football && (
                  <button
                    type="button"
                    className={styles.linkButton}
                    onClick={() => setEditingId((current) => (current === team.id ? null : team.id))}
                  >
                    {editingId === team.id
                      ? "Cerrar"
                      : category.hasFixture && !team.groupLabel
                        ? "Elegir zona o editar"
                        : category.hasFixture
                          ? "Editar o cambiar de zona"
                          : "Editar"}
                  </button>
                )}
                {team.availability && <small className={styles.availability}>Puede: {availabilityText(team.availability)}</small>}
              </span>
              {football ? (
                <button
                  type="button"
                  className={team.paid ? styles.paidOn : styles.paidOff}
                  disabled={busy}
                  onClick={() => onTogglePaid(team)}
                  aria-pressed={team.paid}
                >
                  {team.paid ? "Pagó" : "No pagó"}
                </button>
              ) : (
                <span className={styles.playerPayments}>
                  {([1, 2] as const).map((player) => {
                    const done = player === 1 ? team.player1Paid : team.player2Paid;
                    const name = surname(player === 1 ? team.player1Name : team.player2Name);
                    return (
                      <button
                        key={player}
                        type="button"
                        className={done ? styles.paidOn : styles.paidOff}
                        disabled={busy}
                        onClick={() => onTogglePlayerPaid(team, player)}
                        aria-pressed={done}
                        title={done ? "Tocá para marcar que no pagó" : "Tocá para marcar que pagó"}
                      >
                        {done ? "✓ " : ""}
                        {name}
                      </button>
                    );
                  })}
                </span>
              )}
              {!category.hasFixture && (
                <button type="button" className={styles.linkDanger} disabled={busy} onClick={() => onRemoveTeam(team)}>
                  Baja
                </button>
              )}
              {!football && editingId === team.id && (
                <div className={styles.rosterRow}>
                  <TeamEditor
                    team={team}
                    others={category.teams.filter((other) => other.groupLabel && other.groupLabel !== team.groupLabel)}
                    canSwap={category.hasFixture && Boolean(team.groupLabel)}
                    groups={
                      category.hasFixture
                        ? [...new Set(category.teams.map((other) => other.groupLabel).filter((label): label is string => !!label))].sort()
                        : null
                    }
                    busy={busy}
                    onSave={async (body, okText) => {
                      if (await onEditTeam(team, body, okText)) setEditingId(null);
                    }}
                  />
                </div>
              )}
              {football && openRoster === team.id && (
                <div className={styles.rosterRow}>
                  <FootballRoster team={team} busy={busy} onChange={onRosterChange} />
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      {unzoned >= 3 && (
        <div className={styles.teamEditor}>
          <p className={styles.hint}>
            Hay {unzoned} {word} sin zona. Podés armarles zonas nuevas por sorteo: las zonas que ya existen y sus
            resultados no se tocan.
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.primaryButton} disabled={busy} onClick={() => onDrawUnzoned(3)}>
              Armar zonas de 3
            </button>
            {unzoned >= 4 && (
              <button type="button" className={styles.secondaryButton} disabled={busy} onClick={() => onDrawUnzoned(4)}>
                Armar zonas de 4
              </button>
            )}
          </div>
        </div>
      )}

      {!football && (
        <AddTeamForm
          busy={busy}
          hasFixture={category.hasFixture}
          onAdd={(form) =>
            onAddTeam(
              { categoryId: category.id, ...form },
              category.hasFixture
                ? "Pareja inscripta. Quedó sin zona: tocá \"Elegir zona o editar\" para ubicarla."
                : "Pareja inscripta."
            )
          }
        />
      )}

      <div className={styles.fixture}>
        <p className={styles.eyebrow}>Fixture</p>
        {category.hasFixture ? (
          <>
            {currentFormat && <p className={styles.hint}>{currentFormat.summary}</p>}
            <p className={styles.hint}>Tocá un partido para cargar el marcador.</p>
            <FixtureView
              tables={category.tables}
              matches={matches}
              qualifiersPerGroup={category.qualifiersPerGroup}
              onMatchClick={(match) => onMatchClick(match as Match)}
            />
            <div className={styles.actions}>
              <button type="button" className={styles.secondaryButton} disabled={busy} onClick={onClear}>
                Borrar fixture
              </button>
              {currentFormat && (
                <button
                  type="button"
                  className={styles.secondaryButton}
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("¿Volver a sortear? Se pierden los resultados cargados.")) onGenerate(currentFormat);
                  }}
                >
                  Volver a sortear
                </button>
              )}
            </div>
          </>
        ) : registrationOpen ? (
          <p className={styles.muted}>Cerrá la inscripción para armar el fixture.</p>
        ) : category.formatOptions.length === 0 ? (
          <p className={styles.muted}>Hacen falta al menos 3 {word} para armar el fixture.</p>
        ) : (
          <>
            <p className={styles.hint}>
              Con {category.teams.length} {word} estos son los formatos posibles. Elegí uno y el sistema sortea las zonas.
            </p>
            <div className={styles.options}>
              {category.formatOptions.map((option, index) => (
                <label key={option.summary} className={chosen === index ? styles.optionOn : styles.option}>
                  <input type="radio" checked={chosen === index} onChange={() => setChosen(index)} />
                  <span>
                    <strong>
                      {option.summary}
                      {option.recommended && <em className={styles.recommended}>Recomendado</em>}
                    </strong>
                    <small>
                      {option.groupMatches + option.knockoutMatches} partidos en total · cada {teamsWord(sport, 1)} juega al menos{" "}
                      {option.minMatchesPerTeam}
                    </small>
                  </span>
                </label>
              ))}
            </div>
            <button
              type="button"
              className={styles.primaryButton}
              disabled={busy}
              onClick={() => onGenerate(category.formatOptions[chosen])}
            >
              Armar fixture
            </button>
          </>
        )}
      </div>
    </section>
  );
}

/** Cambiar jugadores o teléfonos de una pareja, o intercambiarla de zona con otra que no haya jugado. */
const EMPTY_TEAM = { player1Name: "", player1Phone: "", player2Name: "", player2Phone: "" };

/** Inscripción desde el panel: sin teléfono, con la inscripción cerrada o el cupo lleno. */
function AddTeamForm({
  busy,
  hasFixture,
  onAdd,
}: {
  busy: boolean;
  hasFixture: boolean;
  onAdd: (form: typeof EMPTY_TEAM) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_TEAM);
  const update = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));

  if (!open) {
    return (
      <div className={styles.actions}>
        <button type="button" className={styles.secondaryButton} onClick={() => setOpen(true)}>
          + Inscribir pareja
        </button>
      </div>
    );
  }

  return (
    <div className={styles.teamEditor}>
      <p className={styles.hint}>
        La anotás vos: el teléfono es opcional y no importa si la inscripción está cerrada o el cupo lleno.
        {hasFixture ? " Como el fixture ya está armado, queda sin zona y la ubicás vos." : ""}
      </p>
      <form
        className={styles.teamEditorGrid}
        onSubmit={async (event) => {
          event.preventDefault();
          if (await onAdd(form)) {
            setForm(EMPTY_TEAM);
            setOpen(false);
          }
        }}
      >
        {([1, 2] as const).map((player) => (
          <Fragment key={player}>
            <label className={styles.field}>
              <span>Jugador {player}</span>
              <input
                required
                minLength={2}
                placeholder="Nombre y apellido"
                value={form[`player${player}Name`]}
                onChange={(event) => update({ [`player${player}Name`]: event.target.value })}
              />
            </label>
            <label className={styles.field}>
              <span>Teléfono (opcional)</span>
              <input
                type="tel"
                inputMode="tel"
                value={form[`player${player}Phone`]}
                onChange={(event) => update({ [`player${player}Phone`]: event.target.value })}
              />
            </label>
          </Fragment>
        ))}
        <button type="submit" className={styles.primaryButton} disabled={busy}>
          Inscribir
        </button>
        <button type="button" className={styles.secondaryButton} disabled={busy} onClick={() => setOpen(false)}>
          Cancelar
        </button>
      </form>
    </div>
  );
}

function TeamEditor({
  team,
  others,
  canSwap,
  groups,
  busy,
  onSave,
}: {
  team: Team;
  others: Team[];
  canSwap: boolean;
  /** Zonas existentes, si hay fixture armado: el organizador elige la zona de la pareja. */
  groups: string[] | null;
  busy: boolean;
  onSave: (body: object, okText: string) => Promise<void>;
}) {
  const [form, setForm] = useState({
    player1Name: team.player1Name,
    player1Phone: team.player1Phone,
    player2Name: team.player2Name,
    player2Phone: team.player2Phone,
  });
  const [swapWith, setSwapWith] = useState("");
  const [zone, setZone] = useState(team.groupLabel ?? "none");
  const update = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));

  return (
    <div className={styles.teamEditor}>
      <form
        className={styles.teamEditorGrid}
        onSubmit={(event) => {
          event.preventDefault();
          void onSave(form, "Pareja actualizada.");
        }}
      >
        {([1, 2] as const).map((player) => (
          <Fragment key={player}>
            <label className={styles.field}>
              <span>Jugador {player}</span>
              <input
                required
                value={form[`player${player}Name`]}
                onChange={(event) => update({ [`player${player}Name`]: event.target.value })}
              />
            </label>
            <label className={styles.field}>
              <span>Teléfono (opcional)</span>
              <input
                type="tel"
                inputMode="tel"
                value={form[`player${player}Phone`]}
                onChange={(event) => update({ [`player${player}Phone`]: event.target.value })}
              />
            </label>
          </Fragment>
        ))}
        <button type="submit" className={styles.primaryButton} disabled={busy}>
          Guardar cambios
        </button>
      </form>
      {groups && (
        <div className={styles.teamEditorSwap}>
          <label className={styles.field}>
            <span>Zona</span>
            <select value={zone} onChange={(event) => setZone(event.target.value)}>
              {groups.map((label) => (
                <option key={label} value={label}>
                  Zona {label}
                </option>
              ))}
              <option value="new">Zona nueva</option>
              <option value="none">Sin zona</option>
            </select>
          </label>
          <button
            type="button"
            className={styles.primaryButton}
            disabled={busy || zone === (team.groupLabel ?? "none")}
            onClick={() => {
              const where = zone === "new" ? "una zona nueva" : zone === "none" ? "Sin zona" : `la Zona ${zone}`;
              const detail =
                zone === "none"
                  ? "Se borran sus partidos de zona que no se jugaron."
                  : "Se borran sus partidos de zona sin jugar y se crean los nuevos contra cada pareja de esa zona.";
              if (window.confirm(`¿Pasar ${team.name} a ${where}? ${detail} Si el cuadro no empezó, se rearma.`)) {
                void onSave({ setGroup: zone === "none" ? null : zone }, `${team.name}: ${where}.`);
              }
            }}
          >
            Mover
          </button>
        </div>
      )}
      {canSwap && (
        <div className={styles.teamEditorSwap}>
          <label className={styles.field}>
            <span>Cambiar de zona con</span>
            <select value={swapWith} onChange={(event) => setSwapWith(event.target.value)}>
              <option value="">Elegí una pareja de otra zona</option>
              {others.map((other) => (
                <option key={other.id} value={other.id}>
                  Zona {other.groupLabel} · {other.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={styles.secondaryButton}
            disabled={busy || !swapWith}
            onClick={() => {
              const other = others.find((item) => item.id === swapWith);
              if (
                other &&
                window.confirm(
                  `¿Pasar ${team.name} a la Zona ${other.groupLabel} y ${other.name} a la Zona ${team.groupLabel}? Cada una toma los partidos y horarios de la otra.`
                )
              ) {
                void onSave({ swapWithTeamId: other.id }, "Parejas intercambiadas de zona.");
              }
            }}
          >
            Intercambiar
          </button>
        </div>
      )}
    </div>
  );
}

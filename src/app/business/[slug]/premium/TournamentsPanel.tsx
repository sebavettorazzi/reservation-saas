"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./TournamentsPanel.module.css";
import FixtureView, { type FixtureMatch, type GroupTableView } from "../torneos/FixtureView";
import ScheduleView from "../torneos/ScheduleView";
import MatchScorer from "./MatchScorer";

type Court = { id: string; name: string; type: string | null };

type TournamentSummary = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: "REGISTRATION" | "CLOSED";
  teams: number;
  maxTeams: number;
};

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
  groupLabel: string | null;
  availability: Availability;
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
  ready: boolean;
  manual: boolean;
  staffId: string | null;
  startTime: string | null;
  court: string | null;
  warnings: string[];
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
  matchMinutes: number;
  askAvailability: boolean;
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

async function readError(response: Response) {
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  return payload?.error ?? "No se pudo guardar. Probá de nuevo.";
}

/**
 * Pestaña Torneos (Premium): crear torneos con canchas bloqueadas, ver
 * inscriptos, marcar pagos y armar el fixture de cada categoría.
 */
export default function TournamentsPanel({ slug }: { slug: string }) {
  const apiBase = `/api/businesses/slug/${encodeURIComponent(slug)}/tournaments`;
  const [tournaments, setTournaments] = useState<TournamentSummary[] | null>(null);
  const [courts, setCourts] = useState<Court[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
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
          <h1>Torneos de pádel</h1>
          <p className={styles.lead}>
            Inscripción online por pareja, pagos y fixture por categoría. Las canchas del torneo quedan bloqueadas en la Agenda.
          </p>
        </div>
        {!creating && tournaments !== null && (
          <button type="button" className={styles.primaryButton} onClick={() => setCreating(true)}>
            Nuevo torneo
          </button>
        )}
      </header>

      {error && <p className={styles.error}>{error}</p>}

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
                    {tournament.teams} de {tournament.maxTeams} parejas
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
  const padelCourts = courts.filter(isPadel);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState(todayInput());
  const [endDate, setEndDate] = useState(todayInput());
  const [dayStart, setDayStart] = useState("09:00");
  const [dayEnd, setDayEnd] = useState("23:00");
  // Por defecto, las canchas de pádel (en un complejo sin pádel, ninguna).
  const [courtIds, setCourtIds] = useState<string[]>(padelCourts.map((court) => court.id));
  const [categories, setCategories] = useState<CategoryForm[]>([
    { name: "", maxTeams: DEFAULT_TEAMS, price: DEFAULT_PRICE },
  ]);
  const [matchMinutes, setMatchMinutes] = useState("90");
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
        categories,
        goldenPoint,
        superTiebreak,
        matchMinutes: Number(matchMinutes),
        askAvailability,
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
        <label className={styles.field}>
          <span>Nombre</span>
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ej. Torneo de verano" />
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
          <label className={styles.field}>
            <span>Duración de cada partido en la grilla</span>
            <select className={styles.select} value={matchMinutes} onChange={(event) => setMatchMinutes(event.target.value)}>
              <option value="60">60 minutos</option>
              <option value="90">90 minutos</option>
            </select>
          </label>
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

        <label className={styles.field}>
          <span>Info para los jugadores (opcional)</span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Ej. Premios, pelotas, formas de pago..."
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
  const [copied, setCopied] = useState(false);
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
    if (!window.confirm(`¿Borrar ${tournament.name}? Se pierden las parejas inscriptas y se liberan las canchas.`)) return;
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
              disabled={busy || anyFixture}
              title={anyFixture ? "Borrá los fixtures para reabrir la inscripción" : undefined}
              onClick={() => action({ action: "open_registration" }, "Inscripción abierta de nuevo.")}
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
        <p className={styles.eyebrow}>Link de inscripción</p>
        <div className={styles.linkRow}>
          <input readOnly value={publicUrl} onFocus={(event) => event.target.select()} />
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={async () => {
              await navigator.clipboard?.writeText(publicUrl);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            {copied ? "Copiado" : "Copiar"}
          </button>
          <a className={styles.secondaryButton} href={publicUrl} target="_blank" rel="noreferrer">
            Ver
          </a>
        </div>
        <p className={styles.hint}>Compartilo por WhatsApp o redes. Ahí también se ven las zonas y el cuadro cuando los armes.</p>
      </section>

      <section className={styles.card}>
        <p className={styles.eyebrow}>Horarios</p>
        <div className={styles.settingsRow}>
          <label className={styles.field}>
            <span>Duración de cada partido</span>
            <select
              className={styles.select}
              value={tournament.matchMinutes}
              disabled={busy}
              onChange={(event) => action({ action: "update_settings", matchMinutes: Number(event.target.value) })}
            >
              <option value={60}>60 minutos</option>
              <option value={90}>90 minutos</option>
            </select>
          </label>
          <label className={tournament.askAvailability ? styles.chipOn : styles.chip}>
            <input
              type="checkbox"
              checked={tournament.askAvailability}
              disabled={busy}
              onChange={(event) =>
                action(
                  { action: "update_settings", askAvailability: event.target.checked },
                  event.target.checked
                    ? "Las parejas que se inscriban desde ahora van a marcar qué días y desde qué hora pueden."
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
              Reparte los partidos de zona sin horario en las canchas y la franja del torneo: ninguna pareja juega dos
              partidos a la vez y descansan al menos 30 minutos entre uno y otro
              {tournament.askAvailability ? ", respetando los días y horas que marcó cada pareja" : ""}. Después podés
              mover cualquiera tocándolo.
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
                Armar horarios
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
          matches={tournament.matches.filter((match) => match.categoryId === category.id)}
          registrationOpen={open}
          busy={busy}
          onTogglePaid={(team) =>
            send(`${url}/teams/${team.id}`, { method: "PATCH", body: JSON.stringify({ paid: !team.paid }) })
          }
          onRemoveTeam={(team) => {
            if (window.confirm(`¿Dar de baja a ${team.name}?`)) {
              void send(`${url}/teams/${team.id}`, { method: "DELETE" }, "Pareja dada de baja.");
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

      {scoringId && tournament.matches.some((match) => match.id === scoringId) && (
        <MatchScorer
          match={tournament.matches.find((match) => match.id === scoringId)!}
          superTiebreak={tournament.superTiebreak}
          days={tournamentDays(tournament.startDate, tournament.endDate)}
          courts={tournament.courts}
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
  matches,
  registrationOpen,
  busy,
  onTogglePaid,
  onRemoveTeam,
  onGenerate,
  onClear,
  onMatchClick,
}: {
  category: Category;
  matches: Match[];
  registrationOpen: boolean;
  busy: boolean;
  onTogglePaid: (team: Team) => void;
  onRemoveTeam: (team: Team) => void;
  onGenerate: (option: FormatOption) => void;
  onClear: () => void;
  onMatchClick: (match: Match) => void;
}) {
  const paid = category.teams.filter((team) => team.paid).length;
  const currentFormat =
    category.formatOptions.find(
      (option) => option.groupSize === category.groupSize && option.qualifiersPerGroup === category.qualifiersPerGroup
    ) ?? null;
  const [chosen, setChosen] = useState(0);

  return (
    <section className={styles.card}>
      <div className={styles.cardHeader}>
        <div>
          <p className={styles.eyebrow}>Categoría</p>
          <h2>{category.name}</h2>
        </div>
        <div className={styles.stats}>
          <span>
            <strong>
              {category.teams.length}/{category.maxTeams}
            </strong>
            parejas
          </span>
          <span>
            <strong>
              {paid}/{category.teams.length}
            </strong>
            pagaron
          </span>
          <span>
            <strong>{formatCurrency(paid * category.price)}</strong>
            cobrado
          </span>
        </div>
      </div>

      {category.teams.length === 0 ? (
        <p className={styles.muted}>Todavía no hay parejas inscriptas.</p>
      ) : (
        <ol className={styles.teamList}>
          {category.teams.map((team) => (
            <li key={team.id} className={styles.teamRow}>
              <span className={styles.teamName}>
                <strong>{team.name}</strong>
                <small>
                  {team.player1Phone} · {team.player2Phone}
                  {team.groupLabel ? ` · Zona ${team.groupLabel}` : ""}
                </small>
                {team.availability && <small className={styles.availability}>Puede: {availabilityText(team.availability)}</small>}
              </span>
              <button
                type="button"
                className={team.paid ? styles.paidOn : styles.paidOff}
                disabled={busy}
                onClick={() => onTogglePaid(team)}
                aria-pressed={team.paid}
              >
                {team.paid ? "Pagó" : "No pagó"}
              </button>
              {!category.hasFixture && (
                <button type="button" className={styles.linkDanger} disabled={busy} onClick={() => onRemoveTeam(team)}>
                  Baja
                </button>
              )}
            </li>
          ))}
        </ol>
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
          <p className={styles.muted}>Hacen falta al menos 3 parejas para armar el fixture.</p>
        ) : (
          <>
            <p className={styles.hint}>
              Con {category.teams.length} parejas estos son los formatos posibles. Elegí uno y el sistema sortea las zonas.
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
                      {option.groupMatches + option.knockoutMatches} partidos en total · cada pareja juega al menos{" "}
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

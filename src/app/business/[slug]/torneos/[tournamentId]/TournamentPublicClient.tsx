"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./page.module.css";

type Match = {
  id: string;
  categoryId: string;
  stage: "GROUP" | "KNOCKOUT";
  title: string;
  groupLabel: string | null;
  round: number | null;
  sideA: string;
  sideB: string;
};

type Tournament = {
  name: string;
  description: string | null;
  status: "REGISTRATION" | "CLOSED";
  startDate: string;
  endDate: string;
  dayStartMinute: number;
  dayEndMinute: number;
  categories: {
    id: string;
    name: string;
    price: number;
    maxTeams: number;
    spotsLeft: number;
    teams: { name: string; groupLabel: string | null }[];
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

function formatMinutes(minutes: number) {
  return `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export default function TournamentPublicClient({
  slug,
  business,
  tournament,
  tournamentId,
}: {
  slug: string;
  business: { name: string; logoUrl: string | null };
  tournament: Tournament;
  tournamentId: string;
}) {
  const router = useRouter();
  const open = tournament.status === "REGISTRATION";
  const firstAvailable = tournament.categories.find((category) => category.spotsLeft > 0);
  const [form, setForm] = useState<Form>({
    categoryId: firstAvailable?.id ?? "",
    player1Name: "",
    player1Phone: "",
    player2Name: "",
    player2Phone: "",
  });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ name: string; category: string; price: number } | null>(null);

  function update(patch: Partial<Form>) {
    setForm((current) => ({ ...current, ...patch }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSending(true);
    setError(null);
    const response = await fetch(
      `/api/businesses/slug/${encodeURIComponent(slug)}/tournaments/${tournamentId}/register`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) }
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

  return (
    <main className={styles.page}>
      {business.logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- logo propio de cada negocio (ruta o URL)
        <img className={styles.logo} src={business.logoUrl} alt={business.name} />
      )}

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
              <strong>{category.name}</strong>
              <span>
                {formatCurrency(category.price)} por pareja ·{" "}
                {category.spotsLeft > 0 ? `quedan ${category.spotsLeft} lugares` : "completo"}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {open && (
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
                    <option key={category.id} value={category.id} disabled={category.spotsLeft === 0}>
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
                    <span>Teléfono (WhatsApp)</span>
                    <input
                      required
                      type="tel"
                      inputMode="tel"
                      placeholder="Ej. 351 555 1234"
                      value={form[`player${player}Phone`]}
                      onChange={(event) => update({ [`player${player}Phone`]: event.target.value })}
                    />
                  </label>
                </fieldset>
              ))}
              {error && <p className={styles.error}>{error}</p>}
              <button type="submit" className={styles.primaryButton} disabled={sending}>
                {sending ? "Enviando..." : "Inscribir pareja"}
              </button>
            </form>
          )}
        </section>
      )}

      {tournament.categories.map((category) => {
        const matches = tournament.matches.filter((match) => match.categoryId === category.id);
        const groups = [...new Set(category.teams.map((team) => team.groupLabel).filter(Boolean))].sort() as string[];
        const knockout = matches.filter((match) => match.stage === "KNOCKOUT");
        const rounds = [...new Set(knockout.map((match) => match.round ?? 2))].sort((left, right) => right - left);

        if (category.teams.length === 0) return null;

        return (
          <section key={category.id} className={styles.card}>
            <p className={styles.eyebrow}>{category.name}</p>
            {groups.length === 0 ? (
              <>
                <h2>Parejas inscriptas</h2>
                <ol className={styles.teams}>
                  {category.teams.map((team) => (
                    <li key={team.name}>{team.name}</li>
                  ))}
                </ol>
              </>
            ) : (
              <>
                <h2>Zonas</h2>
                <div className={styles.groups}>
                  {groups.map((label) => (
                    <div key={label} className={styles.group}>
                      <strong>Zona {label}</strong>
                      <ul>
                        {category.teams
                          .filter((team) => team.groupLabel === label)
                          .map((team) => (
                            <li key={team.name}>{team.name}</li>
                          ))}
                      </ul>
                    </div>
                  ))}
                </div>
                {rounds.length > 0 && (
                  <>
                    <h2>Cuadro</h2>
                    <div className={styles.bracket}>
                      {rounds.map((round) => (
                        <div key={round} className={styles.round}>
                          {knockout
                            .filter((match) => (match.round ?? 2) === round)
                            .map((match) => (
                              <div key={match.id} className={styles.bracketMatch}>
                                <small>{match.title}</small>
                                <span>{match.sideA}</span>
                                <span>{match.sideB}</span>
                              </div>
                            ))}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </>
            )}
          </section>
        );
      })}
    </main>
  );
}

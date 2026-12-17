"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./page.module.css";
import football from "./FootballRegisterForm.module.css";

const MIN_PLAYERS = 7;
const MAX_PLAYERS = 14;

type PlayerRow = { name: string; dni: string; number: string };

const emptyPlayers = () => Array.from({ length: MIN_PLAYERS }, () => ({ name: "", dni: "", number: "" }));

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(amount);
}

/**
 * Inscripción de un equipo de fútbol: nombre, delegado (nombre y WhatsApp) y
 * lista de buena fe de 7 a 14 jugadores con DNI. `availability` es lo que
 * arma la página si el torneo pide días y horarios.
 */
export default function FootballRegisterForm({
  registerUrl,
  categoryId,
  price,
  availabilityFields,
  availability,
}: {
  registerUrl: string;
  categoryId: string;
  price: number;
  availabilityFields?: React.ReactNode;
  availability: () => { days: { date: string; fromMinute: number }[] } | undefined;
}) {
  const router = useRouter();
  const [teamName, setTeamName] = useState("");
  const [captainName, setCaptainName] = useState("");
  const [captainPhone, setCaptainPhone] = useState("");
  const [players, setPlayers] = useState<PlayerRow[]>(emptyPlayers);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ name: string; price: number } | null>(null);

  function updatePlayer(index: number, patch: Partial<PlayerRow>) {
    setPlayers((current) => current.map((player, i) => (i === index ? { ...player, ...patch } : player)));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const filled = players.filter((player) => player.name.trim() || player.dni.trim());
    if (filled.length < MIN_PLAYERS) {
      setError(`La lista de buena fe tiene que tener al menos ${MIN_PLAYERS} jugadores.`);
      return;
    }
    setSending(true);
    setError(null);
    const response = await fetch(registerUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoryId,
        teamName,
        captainName,
        captainPhone,
        players: filled.map((player) => ({ name: player.name, dni: player.dni, number: player.number })),
        availability: availability(),
      }),
    });
    setSending(false);
    const payload = (await response.json().catch(() => null)) as { error?: string; name: string; price: number } | null;
    if (!response.ok || !payload) {
      setError(payload?.error ?? "No se pudo inscribir. Probá de nuevo.");
      return;
    }
    setDone(payload);
    router.refresh();
  }

  if (done) {
    return (
      <div className={styles.done}>
        <p className={styles.eyebrow}>Inscripción recibida</p>
        <h2>{done.name}</h2>
        <p className={styles.lead}>
          El equipo quedó anotado con su lista de buena fe. La inscripción es de {formatCurrency(done.price)} por equipo:
          abonala en el club para confirmar el lugar.
        </p>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={() => {
            setDone(null);
            setTeamName("");
            setCaptainName("");
            setCaptainPhone("");
            setPlayers(emptyPlayers());
          }}
        >
          Inscribir otro equipo
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className={styles.form}>
      <p className={styles.eyebrow}>Inscribí a tu equipo · {formatCurrency(price)} por equipo</p>
      <label className={styles.field}>
        <span>Nombre del equipo</span>
        <input required autoComplete="off" value={teamName} onChange={(event) => setTeamName(event.target.value)} />
      </label>
      <fieldset className={styles.player}>
        <legend>Delegado o capitán</legend>
        <label className={styles.field}>
          <span>Nombre y apellido</span>
          <input required autoComplete="off" value={captainName} onChange={(event) => setCaptainName(event.target.value)} />
        </label>
        <label className={styles.field}>
          <span>Teléfono (WhatsApp)</span>
          <input
            required
            type="tel"
            inputMode="tel"
            placeholder="Ej. 351 555 1234"
            value={captainPhone}
            onChange={(event) => setCaptainPhone(event.target.value)}
          />
        </label>
      </fieldset>

      <fieldset className={styles.player}>
        <legend>Lista de buena fe</legend>
        <p className={styles.hintSmall}>
          De {MIN_PLAYERS} a {MAX_PLAYERS} jugadores, con DNI. Solo pueden jugar los que estén en la lista. El número de
          camiseta es opcional.
        </p>
        <div className={football.rows}>
          <span className={football.head}>Jugador</span>
          <span className={football.head}>DNI</span>
          <span className={football.head}>N°</span>
          <span />
          {players.map((player, index) => (
            <div key={index} className={football.row}>
              <input
                aria-label={`Jugador ${index + 1}`}
                placeholder={`Jugador ${index + 1}`}
                autoComplete="off"
                value={player.name}
                onChange={(event) => updatePlayer(index, { name: event.target.value })}
              />
              <input
                aria-label={`DNI del jugador ${index + 1}`}
                inputMode="numeric"
                placeholder="DNI"
                autoComplete="off"
                value={player.dni}
                onChange={(event) => updatePlayer(index, { dni: event.target.value })}
              />
              <input
                aria-label={`Número del jugador ${index + 1}`}
                inputMode="numeric"
                placeholder="N°"
                value={player.number}
                onChange={(event) => updatePlayer(index, { number: event.target.value })}
              />
              {players.length > MIN_PLAYERS ? (
                <button
                  type="button"
                  className={football.remove}
                  aria-label="Quitar jugador"
                  onClick={() => setPlayers((current) => current.filter((_, i) => i !== index))}
                >
                  ✕
                </button>
              ) : (
                <span />
              )}
            </div>
          ))}
        </div>
        {players.length < MAX_PLAYERS && (
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setPlayers((current) => [...current, { name: "", dni: "", number: "" }])}
          >
            Agregar jugador ({players.length}/{MAX_PLAYERS})
          </button>
        )}
      </fieldset>

      {availabilityFields}

      {error && <p className={styles.error}>{error}</p>}
      <button type="submit" className={styles.primaryButton} disabled={sending}>
        {sending ? "Enviando..." : "Inscribir equipo"}
      </button>
    </form>
  );
}

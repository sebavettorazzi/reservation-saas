"use client";

import { useState } from "react";
import MatchScore, { type MatchScoreView } from "../torneos/MatchScore";
import ScoreBoard from "../torneos/ScoreBoard";
import styles from "./MatchScorer.module.css";

type ScorerMatch = MatchScoreView & {
  ready: boolean;
  manual: boolean;
  staffId: string | null;
  startTime: string | null;
  scorerToken: string | null;
};

type ScoreBody =
  | { action: "point"; side: "A" | "B" }
  | { action: "game"; side: "A" | "B" }
  | { action: "serve"; side: "A" | "B" }
  | { action: "clock_start" }
  | { action: "clock_pause" }
  | { action: "create_link" }
  | { action: "revoke_link" }
  | { action: "undo" }
  | { action: "manual"; sets: { a: number; b: number }[] }
  | { action: "reset" }
  | { action: "schedule"; date: string; time: string; courtId: string }
  | { action: "unschedule" };

function localDate(value: string) {
  return new Date(value).toLocaleDateString("en-CA", { timeZone: "America/Argentina/Cordoba" });
}

function localTime(value: string) {
  return new Date(value).toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "America/Argentina/Cordoba",
  });
}

function dayOption(date: string) {
  return new Date(`${date}T12:00:00-03:00`).toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "America/Argentina/Cordoba",
  });
}

/**
 * Carga del marcador de un partido: punto a punto (con deshacer) o el
 * resultado final set por set. Se ve en vivo en el link público.
 */
export default function MatchScorer({
  match,
  superTiebreak,
  days,
  courts,
  busy,
  error,
  onScore,
  onClose,
}: {
  match: ScorerMatch;
  superTiebreak: boolean;
  days: string[];
  courts: { id: string; name: string }[];
  busy: boolean;
  error: string | null;
  onScore: (body: ScoreBody) => Promise<boolean>;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"live" | "final">(match.manual ? "final" : "live");
  const [sets, setSets] = useState<{ a: string; b: string }[]>(() => {
    const filled = match.sets.map((set) => ({ a: String(set.a), b: String(set.b) }));
    while (filled.length < 3) filled.push({ a: "", b: "" });
    return filled.slice(0, 3);
  });

  const [date, setDate] = useState(match.startTime ? localDate(match.startTime) : days[0]);
  const [time, setTime] = useState(match.startTime ? localTime(match.startTime) : "18:00");
  const [courtId, setCourtId] = useState(match.staffId ?? courts[0]?.id ?? "");

  function updateSet(index: number, side: "a" | "b", value: string) {
    setSets((current) => current.map((set, i) => (i === index ? { ...set, [side]: value } : set)));
  }

  async function saveFinal() {
    const parsed = sets
      .filter((set) => set.a !== "" || set.b !== "")
      .map((set) => ({ a: Number(set.a) || 0, b: Number(set.b) || 0 }));
    await onScore({ action: "manual", sets: parsed });
  }

  return (
    <div className={styles.backdrop} role="dialog" aria-modal="true" aria-label={`Marcador ${match.title}`}>
      <div className={styles.sheet}>
        <div className={styles.top}>
          <p className={styles.eyebrow}>{match.title}</p>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>

        <MatchScore match={match} />

        {match.status === "PENDING" && (
          <div className={styles.schedule}>
            <p className={styles.label}>Día, hora y cancha</p>
            <div className={styles.scheduleRow}>
              <select value={date} onChange={(event) => setDate(event.target.value)}>
                {days.map((day) => (
                  <option key={day} value={day}>
                    {dayOption(day)}
                  </option>
                ))}
              </select>
              <input type="time" step="1800" value={time} onChange={(event) => setTime(event.target.value)} />
              <select value={courtId} onChange={(event) => setCourtId(event.target.value)}>
                {courts.map((court) => (
                  <option key={court.id} value={court.id}>
                    {court.name}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.scheduleActions}>
              {match.startTime && (
                <button type="button" className={styles.danger} disabled={busy} onClick={() => onScore({ action: "unschedule" })}>
                  Sacar horario
                </button>
              )}
              <button
                type="button"
                className={styles.secondary}
                disabled={busy || !courtId}
                onClick={() => onScore({ action: "schedule", date, time, courtId })}
              >
                {match.startTime ? "Mover partido" : "Asignar horario"}
              </button>
            </div>
          </div>
        )}

        {match.ready && !match.manual && match.winner === null && (
          <div className={styles.schedule}>
            <p className={styles.label}>Link para cargar este partido en vivo</p>
            {match.scorerToken ? (
              <>
                <div className={styles.linkRow}>
                  <input
                    readOnly
                    value={`${typeof window === "undefined" ? "" : window.location.origin}/marcador/${match.scorerToken}`}
                    onFocus={(event) => event.target.select()}
                  />
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={() =>
                      void navigator.clipboard?.writeText(`${window.location.origin}/marcador/${match.scorerToken}`)
                    }
                  >
                    Copiar
                  </button>
                </div>
                <p className={styles.hint}>
                  Quien lo tenga puede cargar solo este partido, sin entrar al panel. Si se lo pasaste a alguien por
                  error, cambialo o anulalo.
                </p>
                <div className={styles.scheduleActions}>
                  <button type="button" className={styles.danger} disabled={busy} onClick={() => onScore({ action: "revoke_link" })}>
                    Anular link
                  </button>
                  <button type="button" className={styles.secondary} disabled={busy} onClick={() => onScore({ action: "create_link" })}>
                    Cambiar link
                  </button>
                </div>
              </>
            ) : (
              <div className={styles.scheduleActions}>
                <p className={styles.hint}>Pasáselo a quien vaya a cargar el partido desde la cancha.</p>
                <button type="button" className={styles.secondary} disabled={busy} onClick={() => onScore({ action: "create_link" })}>
                  Crear link
                </button>
              </div>
            )}
          </div>
        )}

        {!match.ready ? (
          <p className={styles.hint}>Todavía no se sabe quiénes juegan: se define con los resultados anteriores.</p>
        ) : (
          <>
            <div className={styles.modes}>
              <button
                type="button"
                className={mode === "live" ? styles.modeOn : styles.mode}
                onClick={() => setMode("live")}
              >
                Punto a punto
              </button>
              <button
                type="button"
                className={mode === "final" ? styles.modeOn : styles.mode}
                onClick={() => setMode("final")}
              >
                Resultado final
              </button>
            </div>

            {mode === "live" ? (
              match.manual ? (
                <p className={styles.hint}>
                  Este partido tiene el resultado cargado a mano. Borralo para seguirlo punto a punto.
                </p>
              ) : (
                <ScoreBoard match={match} busy={busy} onAction={(body) => void onScore(body)} />
              )
            ) : (
              <>
                <div className={styles.setGrid}>
                  <span />
                  {sets.map((_, index) => (
                    <span key={index} className={styles.setHead}>
                      {index === 2 && superTiebreak ? "Super TB" : `Set ${index + 1}`}
                    </span>
                  ))}
                  {(["a", "b"] as const).map((side) => (
                    <div key={side} className={styles.setRow}>
                      <span className={styles.setName}>{side === "a" ? match.sideA : match.sideB}</span>
                      {sets.map((set, index) => (
                        <input
                          key={index}
                          type="number"
                          inputMode="numeric"
                          min="0"
                          max="99"
                          value={set[side]}
                          onChange={(event) => updateSet(index, side, event.target.value)}
                        />
                      ))}
                    </div>
                  ))}
                </div>
                {superTiebreak && (
                  <p className={styles.hint}>Si hubo super tie-break, cargá sus puntos (ej. 10 y 8) en la tercera columna.</p>
                )}
                <button type="button" className={styles.primary} disabled={busy} onClick={saveFinal}>
                  Guardar resultado
                </button>
              </>
            )}

            {error && <p className={styles.error}>{error}</p>}

            {match.status !== "PENDING" && (
              <button
                type="button"
                className={styles.danger}
                disabled={busy}
                onClick={() => {
                  if (window.confirm("¿Borrar el resultado de este partido?")) void onScore({ action: "reset" });
                }}
              >
                Borrar resultado
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

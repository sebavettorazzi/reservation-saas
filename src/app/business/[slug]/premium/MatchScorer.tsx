"use client";

import { useState } from "react";
import MatchScore, { type MatchScoreView } from "../torneos/MatchScore";
import styles from "./MatchScorer.module.css";

type ScorerMatch = MatchScoreView & { ready: boolean; manual: boolean };

type ScoreBody =
  | { action: "point"; side: "A" | "B" }
  | { action: "undo" }
  | { action: "manual"; sets: { a: number; b: number }[] }
  | { action: "reset" };

/**
 * Carga del marcador de un partido: punto a punto (con deshacer) o el
 * resultado final set por set. Se ve en vivo en el link público.
 */
export default function MatchScorer({
  match,
  superTiebreak,
  busy,
  error,
  onScore,
  onClose,
}: {
  match: ScorerMatch;
  superTiebreak: boolean;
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
                <>
                  <div className={styles.pointButtons}>
                    <button
                      type="button"
                      className={styles.pointButton}
                      disabled={busy || match.winner !== null}
                      onClick={() => onScore({ action: "point", side: "A" })}
                    >
                      <small>Punto para</small>
                      {match.sideA}
                    </button>
                    <button
                      type="button"
                      className={styles.pointButton}
                      disabled={busy || match.winner !== null}
                      onClick={() => onScore({ action: "point", side: "B" })}
                    >
                      <small>Punto para</small>
                      {match.sideB}
                    </button>
                  </div>
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy || (match.status === "PENDING" && match.sets.length === 0)}
                    onClick={() => onScore({ action: "undo" })}
                  >
                    ↶ Deshacer último punto
                  </button>
                </>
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

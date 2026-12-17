"use client";

import { useEffect, useState } from "react";
import { formatClock, formatDuration, type MatchScoreView } from "./MatchScore";
import styles from "./ScoreBoard.module.css";

export type ScoreBoardAction =
  | { action: "point"; side: "A" | "B" }
  | { action: "game"; side: "A" | "B" }
  | { action: "serve"; side: "A" | "B" }
  | { action: "clock_start" }
  | { action: "clock_pause" }
  | { action: "undo" };

/** Segundos del cronómetro ahora, contando lo que corre desde `runningSince`. */
function useClockSeconds(clock: MatchScoreView["clock"]) {
  const [now, setNow] = useState(() => Date.now());
  const running = clock?.runningSince ?? null;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  if (!clock) return 0;
  return clock.seconds + (running ? Math.max(0, Math.round((now - new Date(running).getTime()) / 1000)) : 0);
}

type BoardMatch = MatchScoreView & {
  current: (NonNullable<MatchScoreView["current"]> & { server?: "A" | "B" | null; goldenPoint?: boolean }) | null;
};

function setCell(set: MatchScoreView["sets"][number], side: "a" | "b") {
  return set.tiebreak && set.a + set.b === 1 ? set.tiebreak[side] : set[side];
}

/**
 * Marcador tipo transmisión de TV: parejas, sets, games y puntos, con la
 * pelotita en la pareja que saca. Con `onAction` muestra los botones para
 * cargar: +punto, +game, saque y deshacer.
 */
export default function ScoreBoard({
  match,
  onAction,
  busy = false,
}: {
  match: BoardMatch;
  onAction?: (action: ScoreBoardAction) => void;
  busy?: boolean;
}) {
  const current = match.current;
  const finished = match.winner !== null;
  const started = match.status !== "PENDING" || match.sets.length > 0;
  const server = current?.server ?? null;
  const clockSeconds = useClockSeconds(match.clock);
  const clockRunning = Boolean(match.clock?.runningSince);

  const rows = (["A", "B"] as const).map((side) => {
    const key = side === "A" ? "a" : "b";
    return {
      side,
      name: side === "A" ? match.sideA : match.sideB,
      sets: match.sets.map((set) => setCell(set, key)),
      games: current ? current.games[key] : null,
      points: current ? current.points[key] : null,
      serving: server === side,
      won: match.winner === side,
    };
  });

  return (
    <div className={styles.wrap}>
      <div className={styles.board}>
        {rows.map((row) => (
          <div key={row.side} className={`${styles.row} ${row.won ? styles.won : ""}`}>
            <span className={styles.serve} aria-label={row.serving ? "Saca" : undefined}>
              {row.serving ? "●" : ""}
            </span>
            <span className={styles.name}>{row.name}</span>
            {row.sets.map((value, index) => (
              <span key={index} className={styles.set}>
                {value}
              </span>
            ))}
            {row.games !== null && <span className={styles.games}>{row.games}</span>}
            {row.points !== null && <span className={styles.points}>{row.points}</span>}
          </div>
        ))}
      </div>

      {match.clock && (clockRunning || clockSeconds > 0 || onAction) && (
        <div className={styles.clock}>
          <span className={clockRunning ? styles.clockRunning : styles.clockTime}>
            ⏱ {finished ? formatDuration(clockSeconds) : formatClock(clockSeconds)}
          </span>
          {onAction && !finished && (
            <button
              type="button"
              className={styles.clockButton}
              disabled={busy}
              onClick={() => onAction({ action: clockRunning ? "clock_pause" : "clock_start" })}
            >
              {clockRunning ? "Pausar" : clockSeconds > 0 ? "Seguir" : "Iniciar cronómetro"}
            </button>
          )}
        </div>
      )}

      {current?.goldenPoint && <p className={styles.golden}>Punto de oro: el próximo punto gana el game</p>}
      {current?.superTiebreak && <p className={styles.tag}>Super tie-break a 10</p>}
      {current?.tiebreak && !current.superTiebreak && <p className={styles.tag}>Tie-break a 7</p>}
      {finished && <p className={styles.tag}>Partido terminado</p>}

      {onAction && (
        <div className={styles.controls}>
          {!finished && (
            <>
              <div className={styles.pointGrid}>
                {rows.map((row) => (
                  <button
                    key={row.side}
                    type="button"
                    className={styles.pointButton}
                    disabled={busy}
                    onClick={() => onAction({ action: "point", side: row.side })}
                  >
                    <small>+ Punto</small>
                    <span>{row.name}</span>
                  </button>
                ))}
              </div>
              <div className={styles.smallGrid}>
                {rows.map((row) => (
                  <button
                    key={row.side}
                    type="button"
                    className={styles.small}
                    disabled={busy}
                    onClick={() => onAction({ action: "game", side: row.side })}
                  >
                    + Game {row.side === "A" ? "arriba" : "abajo"}
                  </button>
                ))}
                {rows.map((row) => (
                  <button
                    key={`serve-${row.side}`}
                    type="button"
                    className={row.serving ? styles.smallOn : styles.small}
                    disabled={busy}
                    onClick={() => onAction({ action: "serve", side: row.side })}
                  >
                    ● Saca {row.side === "A" ? "arriba" : "abajo"}
                  </button>
                ))}
              </div>
            </>
          )}
          <button
            type="button"
            className={styles.undo}
            disabled={busy || !started}
            onClick={() => onAction({ action: "undo" })}
          >
            ↶ Deshacer
          </button>
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { clockNow, formatClock, type MatchScoreView } from "./MatchScore";
import styles from "./FootballBoard.module.css";

export type FootballPlayer = { id: string; name: string; number: number | null };

export type FootballEventView = {
  id: string;
  type: "GOAL" | "OWN_GOAL" | "YELLOW" | "RED";
  side: "A" | "B";
  minute: string;
  player: string | null;
  assist: string | null;
  secondYellow: boolean;
};

export type FootballBoardMatch = MatchScoreView & {
  stage: "GROUP" | "KNOCKOUT";
  manual?: boolean;
  football: NonNullable<MatchScoreView["football"]> & {
    events: FootballEventView[];
    players: { A: FootballPlayer[]; B: FootballPlayer[] };
    sentOff: string[];
    suspended: { side: "A" | "B"; playerId: string; name: string; reason: string }[];
  };
};

export type FootballAction =
  | { action: "period_start" }
  | { action: "period_end" }
  | { action: "clock_start" }
  | { action: "clock_pause" }
  | { action: "goal"; side: "A" | "B"; playerId: string | null; assistId: string | null; ownGoal: boolean }
  | { action: "card"; side: "A" | "B"; playerId: string; color: "YELLOW" | "RED" }
  | { action: "delete_event"; eventId: string }
  | { action: "undo" }
  | { action: "penalties"; a: number; b: number };

const EVENT_ICON: Record<FootballEventView["type"], string> = { GOAL: "⚽", OWN_GOAL: "⚽", YELLOW: "🟨", RED: "🟥" };

function playerLabel(player: FootballPlayer) {
  return player.number !== null ? `${player.number} · ${player.name}` : player.name;
}

/**
 * Pantalla de un partido de fútbol: marcador, reloj de cada tiempo, goles con
 * autor y asistencia, tarjetas y penales. Sin `onAction` es solo lectura.
 * La usan el panel y el link del partido.
 */
export default function FootballBoard({
  match,
  onAction,
  busy = false,
}: {
  match: FootballBoardMatch;
  onAction?: (action: FootballAction) => void;
  busy?: boolean;
}) {
  const { football } = match;
  // Null hasta montar: el server y el navegador no tienen la misma hora y el reloj no coincidiría.
  const [now, setNow] = useState<number | null>(null);
  const [picker, setPicker] = useState<{ kind: "goal" | "card"; side: "A" | "B" } | null>(null);
  const [penalties, setPenalties] = useState({ a: "", b: "" });
  const running = match.clock?.runningSince != null;

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    if (!running) return () => clearTimeout(first);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [running]);

  const finished = match.status === "FINISHED";
  const seconds = now === null ? (match.clock?.seconds ?? 0) : clockNow(match.clock, now);
  const overtime = Math.max(0, seconds - football.halfMinutes * 60);
  const lastPeriod = football.period >= 2;
  const needsPenalties = !finished && lastPeriod && football.periodOver && match.stage === "KNOCKOUT";
  const canEdit = !!onAction && !finished && !match.manual;
  const inPlay = football.period > 0 && !football.periodOver;

  const stateText = finished
    ? "Final"
    : football.period === 0
      ? "No empezó"
      : football.periodOver
        ? lastPeriod
          ? "Terminó: empate, van penales"
          : "Entretiempo"
        : `${football.period}° tiempo${running ? "" : " · pausado"}`;

  const act = (action: FootballAction) => onAction?.(action);

  return (
    <div className={styles.board}>
      <div className={styles.score}>
        <span className={`${styles.team} ${match.winner === "A" ? styles.winner : ""}`}>{match.sideA}</span>
        <span className={styles.goals}>
          {football.goals.a} - {football.goals.b}
          {football.penalties && (
            <small>
              Penales {football.penalties.a} - {football.penalties.b}
            </small>
          )}
        </span>
        <span className={`${styles.team} ${match.winner === "B" ? styles.winner : ""}`}>{match.sideB}</span>
      </div>

      <div className={styles.clockRow}>
        <span className={`${styles.clock} ${running ? styles.running : ""}`}>
          {football.period > 0 ? formatClock(seconds) : "0:00"}
        </span>
        <span className={styles.state}>
          {stateText}
          {inPlay && overtime > 0 && <em> · +{Math.ceil(overtime / 60)}&apos; de descuento</em>}
          {football.period > 0 && <small> · tiempos de {football.halfMinutes}&apos;</small>}
        </span>
      </div>

      {football.suspended.length > 0 && (
        <p className={styles.suspended}>
          Suspendidos para este partido:{" "}
          {football.suspended
            .map((item) => `${item.name} (${item.side === "A" ? match.sideA : match.sideB}, ${item.reason.toLowerCase()})`)
            .join(", ")}
        </p>
      )}

      {canEdit && (
        <div className={styles.controls}>
          {(football.period === 0 || (football.periodOver && !lastPeriod)) && (
            <button type="button" className={styles.primary} disabled={busy} onClick={() => act({ action: "period_start" })}>
              Arrancar {football.period === 0 ? "1°" : "2°"} tiempo
            </button>
          )}
          {inPlay && (
            <>
              <button
                type="button"
                className={styles.secondary}
                disabled={busy}
                onClick={() => act({ action: running ? "clock_pause" : "clock_start" })}
              >
                {running ? "Pausar reloj" : "Seguir reloj"}
              </button>
              <button
                type="button"
                className={styles.primary}
                disabled={busy}
                onClick={() => {
                  const text = lastPeriod ? "¿Terminar el partido?" : "¿Terminar el primer tiempo?";
                  if (window.confirm(text)) act({ action: "period_end" });
                }}
              >
                {lastPeriod ? "Terminar partido" : "Terminar 1° tiempo"}
              </button>
            </>
          )}
        </div>
      )}

      {canEdit && needsPenalties && (
        <div className={styles.penalties}>
          <p className={styles.label}>Penales</p>
          <div className={styles.penaltyRow}>
            <label>
              <span>{match.sideA}</span>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                value={penalties.a}
                onChange={(event) => setPenalties((current) => ({ ...current, a: event.target.value }))}
              />
            </label>
            <label>
              <span>{match.sideB}</span>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                value={penalties.b}
                onChange={(event) => setPenalties((current) => ({ ...current, b: event.target.value }))}
              />
            </label>
          </div>
          <button
            type="button"
            className={styles.primary}
            disabled={busy || penalties.a === "" || penalties.b === "" || penalties.a === penalties.b}
            onClick={() => act({ action: "penalties", a: Number(penalties.a), b: Number(penalties.b) })}
          >
            Guardar penales
          </button>
        </div>
      )}

      {canEdit && football.period > 0 && !needsPenalties && (
        <div className={styles.sides}>
          {(["A", "B"] as const).map((side) => (
            <div key={side} className={styles.side}>
              <strong>{side === "A" ? match.sideA : match.sideB}</strong>
              <div className={styles.sideButtons}>
                <button type="button" className={styles.goalButton} disabled={busy} onClick={() => setPicker({ kind: "goal", side })}>
                  ⚽ Gol
                </button>
                <button type="button" className={styles.cardButton} disabled={busy} onClick={() => setPicker({ kind: "card", side })}>
                  🟨 Tarjeta
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {canEdit && picker && (
        <EventPicker
          key={`${picker.kind}-${picker.side}`}
          match={match}
          kind={picker.kind}
          side={picker.side}
          busy={busy}
          onCancel={() => setPicker(null)}
          onSave={(action) => {
            act(action);
            setPicker(null);
          }}
        />
      )}

      {football.events.length > 0 ? (
        <ol className={styles.events}>
          {football.events.map((event) => (
            <li key={event.id} className={event.side === "B" ? styles.eventB : styles.eventA}>
              <span className={styles.minute}>{event.minute}</span>
              <span>{event.secondYellow ? "🟨🟥" : EVENT_ICON[event.type]}</span>
              <span className={styles.eventText}>
                <strong>{event.player ?? (event.type === "GOAL" || event.type === "OWN_GOAL" ? "Gol" : "Sin dato")}</strong>
                {event.type === "OWN_GOAL" && " (en contra)"}
                {event.secondYellow && " (doble amarilla)"}
                {event.assist && <small> · asistencia de {event.assist}</small>}
                <small> · {event.side === "A" ? match.sideA : match.sideB}</small>
              </span>
              {canEdit && (
                <button
                  type="button"
                  className={styles.remove}
                  disabled={busy}
                  aria-label="Borrar"
                  onClick={() => {
                    if (window.confirm("¿Borrar este evento?")) act({ action: "delete_event", eventId: event.id });
                  }}
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ol>
      ) : (
        football.period > 0 && <p className={styles.muted}>Todavía no hay goles ni tarjetas.</p>
      )}
    </div>
  );
}

function EventPicker({
  match,
  kind,
  side,
  busy,
  onCancel,
  onSave,
}: {
  match: FootballBoardMatch;
  kind: "goal" | "card";
  side: "A" | "B";
  busy: boolean;
  onCancel: () => void;
  onSave: (action: FootballAction) => void;
}) {
  const { football } = match;
  const [ownGoal, setOwnGoal] = useState(false);
  const [playerId, setPlayerId] = useState("");
  const [assistId, setAssistId] = useState("");
  const [color, setColor] = useState<"YELLOW" | "RED">("YELLOW");

  const rival = side === "A" ? "B" : "A";
  const authorSide = kind === "goal" && ownGoal ? rival : side;
  const unavailable = new Set([
    ...football.sentOff,
    ...football.suspended.filter((item) => item.side === authorSide).map((item) => item.playerId),
  ]);
  const players = football.players[authorSide];
  const teamName = side === "A" ? match.sideA : match.sideB;

  return (
    <div className={styles.picker}>
      <p className={styles.label}>
        {kind === "goal" ? `Gol de ${teamName}` : `Tarjeta para ${teamName}`}
      </p>

      {kind === "card" && (
        <div className={styles.colors}>
          <button type="button" className={color === "YELLOW" ? styles.yellowOn : styles.yellow} onClick={() => setColor("YELLOW")}>
            🟨 Amarilla
          </button>
          <button type="button" className={color === "RED" ? styles.redOn : styles.red} onClick={() => setColor("RED")}>
            🟥 Roja
          </button>
        </div>
      )}

      {kind === "goal" && (
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={ownGoal}
            onChange={(event) => {
              setOwnGoal(event.target.checked);
              setPlayerId("");
              setAssistId("");
            }}
          />
          Gol en contra (lo hizo un jugador de {side === "A" ? match.sideB : match.sideA})
        </label>
      )}

      <label className={styles.field}>
        <span>{kind === "goal" ? "¿Quién lo hizo?" : "¿A quién?"}</span>
        <select value={playerId} onChange={(event) => setPlayerId(event.target.value)}>
          <option value="">{kind === "goal" ? "Sin dato" : "Elegí el jugador"}</option>
          {players.map((player) => (
            <option key={player.id} value={player.id} disabled={unavailable.has(player.id)}>
              {playerLabel(player)}
              {football.sentOff.includes(player.id) ? " (expulsado)" : unavailable.has(player.id) ? " (suspendido)" : ""}
            </option>
          ))}
        </select>
      </label>

      {kind === "goal" && !ownGoal && (
        <label className={styles.field}>
          <span>Asistencia</span>
          <select value={assistId} onChange={(event) => setAssistId(event.target.value)}>
            <option value="">Sin asistencia</option>
            {football.players[side]
              .filter((player) => player.id !== playerId && !unavailable.has(player.id))
              .map((player) => (
                <option key={player.id} value={player.id}>
                  {playerLabel(player)}
                </option>
              ))}
          </select>
        </label>
      )}

      <div className={styles.controls}>
        <button type="button" className={styles.secondary} onClick={onCancel}>
          Cancelar
        </button>
        <button
          type="button"
          className={styles.primary}
          disabled={busy || (kind === "card" && !playerId)}
          onClick={() =>
            onSave(
              kind === "goal"
                ? { action: "goal", side, playerId: playerId || null, assistId: assistId || null, ownGoal }
                : { action: "card", side, playerId, color }
            )
          }
        >
          {kind === "goal" ? "Guardar gol" : "Guardar tarjeta"}
        </button>
      </div>
    </div>
  );
}

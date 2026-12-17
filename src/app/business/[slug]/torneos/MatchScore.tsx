import styles from "./MatchScore.module.css";

export type SetScoreView = { a: number; b: number; tiebreak?: { a: number; b: number } };

export type MatchScoreView = {
  title: string;
  sideA: string;
  sideB: string;
  status: "PENDING" | "LIVE" | "FINISHED";
  sets: SetScoreView[];
  current: {
    games: { a: number; b: number };
    points: { a: string; b: string };
    tiebreak: boolean;
    superTiebreak: boolean;
    server?: "A" | "B" | null;
    goldenPoint?: boolean;
  } | null;
  winner: "A" | "B" | null;
  /** Horario asignado, si tiene. */
  startTime?: string | null;
  court?: string | null;
  /** Choques de horario (solo en el panel). */
  warnings?: string[];
  /** Cronómetro: segundos acumulados y desde cuándo corre. */
  clock?: { seconds: number; runningSince: string | null };
  /** Fútbol: goles, penales y tiempo en juego. */
  football?: {
    goals: { a: number; b: number };
    penalties: { a: number; b: number } | null;
    period: number;
    periodOver: boolean;
    halfMinutes: number;
  };
};

/** Segundos que marca el cronómetro ahora. */
export function clockNow(clock: { seconds: number; runningSince: string | null } | undefined, now = Date.now()) {
  if (!clock) return 0;
  return clock.seconds + (clock.runningSince ? Math.max(0, Math.round((now - new Date(clock.runningSince).getTime()) / 1000)) : 0);
}

/** Estado de un partido de fútbol en juego: "1T 12'", "Entretiempo", "Penales". */
export function footballStatus(match: MatchScoreView, now = Date.now()) {
  const football = match.football;
  if (!football || match.status !== "LIVE") return null;
  if (football.periodOver) return football.period >= 2 ? "Penales" : "Entretiempo";
  const minute = Math.floor(clockNow(match.clock, now) / 60) + 1;
  const shown =
    minute > football.halfMinutes
      ? `${football.halfMinutes * football.period}+${minute - football.halfMinutes}`
      : `${football.halfMinutes * (football.period - 1) + minute}`;
  return `${football.period}T ${shown}'`;
}

/** Segundos del cronómetro a "1:05:09" o "45:09". */
export function formatClock(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

/** Duración "1 h 12 min" o "48 min". */
export function formatDuration(totalSeconds: number) {
  const minutes = Math.round(totalSeconds / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`;
}

export function formatMatchTime(value: string) {
  const date = new Date(value);
  const day = date.toLocaleDateString("es-AR", {
    weekday: "short",
    day: "numeric",
    timeZone: "America/Argentina/Cordoba",
  });
  const time = date.toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "America/Argentina/Cordoba",
  });
  return `${day} · ${time}`;
}

/** El super tie-break se guarda como un set 1-0: se muestran sus puntos. */
function setCell(set: SetScoreView, side: "a" | "b") {
  return set.tiebreak && set.a + set.b === 1 ? set.tiebreak[side] : set[side];
}

/** Tarjeta de un partido con su marcador: sets, games del set en juego y puntos (o goles, en fútbol). */
export default function MatchScore({
  match,
  onClick,
  compact = false,
  hideTime = false,
}: {
  match: MatchScoreView;
  onClick?: () => void;
  compact?: boolean;
  /** No mostrar día y hora (en la programación, que ya los muestra). */
  hideTime?: boolean;
}) {
  const live = match.status === "LIVE";
  const football = match.football;
  const rows = (["A", "B"] as const).map((side) => {
    const key = side === "A" ? "a" : "b";
    return {
      side,
      name: side === "A" ? match.sideA : match.sideB,
      sets: match.sets.map((set) => setCell(set, key)),
      games: live && match.current ? match.current.games[key] : null,
      points: live && match.current ? match.current.points[key] : null,
      won: match.winner === side,
      goals: football ? football.goals[key] : null,
      penalties: football?.penalties ? football.penalties[key] : null,
    };
  });
  const Tag = onClick ? "button" : "div";

  return (
    <Tag
      type={onClick ? "button" : undefined}
      className={`${styles.card} ${live ? styles.live : ""} ${compact ? styles.compact : ""} ${onClick ? styles.clickable : ""}`}
      onClick={onClick}
    >
      <span className={styles.header}>
        <small>{match.title}</small>
        {live && (
          <em className={styles.liveBadge} suppressHydrationWarning>
            {football
              ? footballStatus(match)
              : match.current?.superTiebreak
                ? "Super tie-break"
                : match.current?.tiebreak
                  ? "Tie-break"
                  : "En vivo"}
          </em>
        )}
        {!hideTime && match.startTime && match.status === "PENDING" && (
          <span className={styles.time}>
            {formatMatchTime(match.startTime)}
            {match.court ? ` · ${match.court}` : ""}
          </span>
        )}
        {match.status === "FINISHED" && (
          <em className={styles.doneBadge}>
            Final{match.clock && match.clock.seconds > 0 ? ` · ${formatDuration(match.clock.seconds)}` : ""}
          </em>
        )}
      </span>
      {rows.map((row) => (
        <span key={row.side} className={`${styles.row} ${row.won ? styles.winner : ""}`}>
          <span className={styles.name}>
            {live && match.current?.server === row.side && <span className={styles.ball}>● </span>}
            {row.name}
          </span>
          {row.sets.map((value, index) => (
            <span key={index} className={styles.set}>
              {value}
            </span>
          ))}
          {row.goals !== null && match.status !== "PENDING" && <span className={styles.goals}>{row.goals}</span>}
          {row.penalties !== null && <span className={styles.penalties}>({row.penalties})</span>}
          {row.games !== null && <span className={styles.games}>{row.games}</span>}
          {row.points !== null && <span className={styles.points}>{row.points}</span>}
        </span>
      ))}
      {match.warnings?.map((warning) => (
        <span key={warning} className={styles.warning}>
          ⚠ {warning}
        </span>
      ))}
    </Tag>
  );
}

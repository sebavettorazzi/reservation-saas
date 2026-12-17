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
  } | null;
  winner: "A" | "B" | null;
};

/** El super tie-break se guarda como un set 1-0: se muestran sus puntos. */
function setCell(set: SetScoreView, side: "a" | "b") {
  return set.tiebreak && set.a + set.b === 1 ? set.tiebreak[side] : set[side];
}

/** Tarjeta de un partido con su marcador: sets, games del set en juego y puntos. */
export default function MatchScore({
  match,
  onClick,
  compact = false,
}: {
  match: MatchScoreView;
  onClick?: () => void;
  compact?: boolean;
}) {
  const live = match.status === "LIVE";
  const rows = (["A", "B"] as const).map((side) => {
    const key = side === "A" ? "a" : "b";
    return {
      side,
      name: side === "A" ? match.sideA : match.sideB,
      sets: match.sets.map((set) => setCell(set, key)),
      games: live && match.current ? match.current.games[key] : null,
      points: live && match.current ? match.current.points[key] : null,
      won: match.winner === side,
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
          <em className={styles.liveBadge}>
            {match.current?.superTiebreak ? "Super tie-break" : match.current?.tiebreak ? "Tie-break" : "En vivo"}
          </em>
        )}
        {match.status === "FINISHED" && <em className={styles.doneBadge}>Final</em>}
      </span>
      {rows.map((row) => (
        <span key={row.side} className={`${styles.row} ${row.won ? styles.winner : ""}`}>
          <span className={styles.name}>{row.name}</span>
          {row.sets.map((value, index) => (
            <span key={index} className={styles.set}>
              {value}
            </span>
          ))}
          {row.games !== null && <span className={styles.games}>{row.games}</span>}
          {row.points !== null && <span className={styles.points}>{row.points}</span>}
        </span>
      ))}
    </Tag>
  );
}

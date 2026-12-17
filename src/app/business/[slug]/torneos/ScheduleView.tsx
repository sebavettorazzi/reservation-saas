import MatchScore, { type MatchScoreView } from "./MatchScore";
import styles from "./ScheduleView.module.css";

type ScheduledMatch = MatchScoreView & { id: string; startTime?: string | null; court?: string | null };

function dayKey(value: string) {
  return new Date(value).toLocaleDateString("en-CA", { timeZone: "America/Argentina/Cordoba" });
}

function dayLabel(value: string) {
  return new Date(value).toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Argentina/Cordoba",
  });
}

function timeLabel(value: string) {
  return new Date(value).toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "America/Argentina/Cordoba",
  });
}

/** Programación del torneo: partidos con horario, por día y hora. */
export default function ScheduleView<T extends ScheduledMatch>({
  matches,
  onMatchClick,
}: {
  matches: T[];
  onMatchClick?: (match: T) => void;
}) {
  const scheduled = matches
    .filter((match) => match.startTime)
    .sort((left, right) => left.startTime!.localeCompare(right.startTime!) || (left.court ?? "").localeCompare(right.court ?? ""));
  const days = [...new Set(scheduled.map((match) => dayKey(match.startTime!)))];

  if (scheduled.length === 0) return null;

  return (
    <div className={styles.days}>
      {days.map((day) => (
        <div key={day} className={styles.day}>
          <p className={styles.dayName}>{dayLabel(`${day}T12:00:00-03:00`)}</p>
          {scheduled
            .filter((match) => dayKey(match.startTime!) === day)
            .map((match) => (
              <div key={match.id} className={styles.row}>
                <span className={styles.when}>
                  <strong>{timeLabel(match.startTime!)}</strong>
                  <small>{match.court}</small>
                </span>
                <MatchScore
                  match={match}
                  compact
                  hideTime
                  onClick={onMatchClick ? () => onMatchClick(match) : undefined}
                />
              </div>
            ))}
        </div>
      ))}
    </div>
  );
}

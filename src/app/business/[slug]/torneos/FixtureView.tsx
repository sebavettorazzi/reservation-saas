import MatchScore, { type MatchScoreView } from "./MatchScore";
import styles from "./FixtureView.module.css";

export type FixtureMatch = MatchScoreView & {
  id: string;
  stage: "GROUP" | "KNOCKOUT";
  groupLabel: string | null;
  round: number | null;
};

export type GroupTableView = {
  groupLabel: string;
  complete: boolean;
  rows: {
    teamId: string;
    name: string;
    played: number;
    won: number;
    lost: number;
    setsFor: number;
    setsAgainst: number;
    gamesFor: number;
    gamesAgainst: number;
    /** Fútbol. */
    drawn?: number;
    goalsFor?: number;
    goalsAgainst?: number;
    points?: number;
  }[];
};

const ROUND_NAMES: Record<number, string> = { 2: "Final", 4: "Semifinales", 8: "Cuartos", 16: "Octavos" };

/**
 * Zonas (tabla y partidos) y cuadro de una categoría, con marcadores. Lo usan
 * el panel (con `onMatchClick` para cargar el resultado) y la página pública.
 */
export default function FixtureView({
  tables,
  matches,
  qualifiersPerGroup,
  onMatchClick,
}: {
  tables: GroupTableView[];
  matches: FixtureMatch[];
  qualifiersPerGroup: number;
  onMatchClick?: (match: FixtureMatch) => void;
}) {
  const knockout = matches.filter((match) => match.stage === "KNOCKOUT");
  const rounds = [...new Set(knockout.map((match) => match.round ?? 2))].sort((left, right) => right - left);
  const click = (match: FixtureMatch) => (onMatchClick ? () => onMatchClick(match) : undefined);

  return (
    <>
      <div className={styles.groups}>
        {tables.map((table) => (
          <div key={table.groupLabel} className={styles.group}>
            <strong>
              Zona {table.groupLabel}
              {table.complete && <small> · terminada</small>}
            </strong>
            {table.rows.some((row) => row.points !== undefined) ? (
              <FootballTable table={table} qualifiersPerGroup={qualifiersPerGroup} />
            ) : (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Pareja</th>
                  <th title="Partidos jugados">PJ</th>
                  <th title="Partidos ganados">PG</th>
                  <th title="Diferencia de sets">Sets</th>
                  <th title="Diferencia de games">Games</th>
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, index) => (
                  <tr key={row.teamId} className={index < qualifiersPerGroup ? styles.qualifies : undefined}>
                    <td>
                      {index + 1}. {row.name}
                    </td>
                    <td>{row.played}</td>
                    <td>{row.won}</td>
                    <td>{row.setsFor - row.setsAgainst}</td>
                    <td>{row.gamesFor - row.gamesAgainst}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            )}
            <div className={styles.matches}>
              {matches
                .filter((match) => match.stage === "GROUP" && match.groupLabel === table.groupLabel)
                .map((match) => (
                  <MatchScore key={match.id} match={match} compact onClick={click(match)} />
                ))}
            </div>
          </div>
        ))}
      </div>

      {rounds.length > 0 && (
        <div className={styles.bracket}>
          {rounds.map((round) => (
            <div key={round} className={styles.round}>
              <p className={styles.roundName}>{ROUND_NAMES[round] ?? `Ronda de ${round}`}</p>
              <div className={styles.roundMatches}>
                {knockout
                  .filter((match) => (match.round ?? 2) === round)
                  .map((match) => (
                    <MatchScore key={match.id} match={match} onClick={click(match)} />
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** Tabla de zona de fútbol: PJ, G, E, P, goles y puntos. */
function FootballTable({ table, qualifiersPerGroup }: { table: GroupTableView; qualifiersPerGroup: number }) {
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th>Equipo</th>
          <th title="Partidos jugados">PJ</th>
          <th title="Ganados">G</th>
          <th title="Empatados">E</th>
          <th title="Perdidos">P</th>
          <th title="Goles a favor">GF</th>
          <th title="Goles en contra">GC</th>
          <th title="Diferencia de gol">DG</th>
          <th title="Puntos">Pts</th>
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row, index) => {
          const goalsFor = row.goalsFor ?? 0;
          const goalsAgainst = row.goalsAgainst ?? 0;
          return (
            <tr key={row.teamId} className={index < qualifiersPerGroup ? styles.qualifies : undefined}>
              <td>
                {index + 1}. {row.name}
              </td>
              <td>{row.played}</td>
              <td>{row.won}</td>
              <td>{row.drawn ?? 0}</td>
              <td>{row.lost}</td>
              <td>{goalsFor}</td>
              <td>{goalsAgainst}</td>
              <td>{goalsFor - goalsAgainst > 0 ? `+${goalsFor - goalsAgainst}` : goalsFor - goalsAgainst}</td>
              <td>
                <strong>{row.points ?? 0}</strong>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

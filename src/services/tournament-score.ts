/**
 * Marcador de pádel, sin base de datos. El partido se guarda como la lista de
 * puntos ganados ("ABBA...": A = pareja de arriba, B = la de abajo) y el
 * marcador se recalcula desde ahí, así deshacer es sacar el último punto.
 * También se puede cargar el resultado final a mano, set por set.
 */

export type Side = "A" | "B";

export type ScoreRules = {
  /** Al mejor de 3 sets. */
  setsToWin: number;
  /** Games para ganar un set (con 2 de diferencia; tie-break en 6-6). */
  gamesPerSet: number;
  /** Punto de oro: en 40-40 el siguiente punto gana el game. */
  goldenPoint: boolean;
  /** El tercer set se juega como super tie-break a 10. */
  superTiebreak: boolean;
};

export const DEFAULT_RULES: ScoreRules = { setsToWin: 2, gamesPerSet: 6, goldenPoint: true, superTiebreak: true };

export type SetScore = {
  a: number;
  b: number;
  /** Puntos del tie-break, si el set se definió así (o fue super tie-break). */
  tiebreak?: { a: number; b: number };
};

export type LiveScore = {
  sets: SetScore[];
  /** Set en juego (null si terminó el partido). */
  current: {
    games: { a: number; b: number };
    /** Puntos del game: "0", "15", "30", "40", "AD", o el número en tie-break. */
    points: { a: string; b: string };
    tiebreak: boolean;
    superTiebreak: boolean;
  } | null;
  winner: Side | null;
};

const GAME_POINTS = ["0", "15", "30", "40"];

function setWinner(set: { a: number; b: number }): Side | null {
  if (set.a > set.b) return "A";
  if (set.b > set.a) return "B";
  return null;
}

function setsWon(sets: SetScore[], side: Side) {
  return sets.filter((set) => setWinner(set) === side).length;
}

/** Ganador de un tie-break a `target` puntos con 2 de diferencia. */
function tiebreakWinner(points: { a: number; b: number }, target: number): Side | null {
  if (points.a >= target && points.a - points.b >= 2) return "A";
  if (points.b >= target && points.b - points.a >= 2) return "B";
  return null;
}

/** Recalcula el marcador desde la lista de puntos. Los puntos de más, después de terminado, se ignoran. */
export function scoreFromPoints(log: string, rules: ScoreRules = DEFAULT_RULES): LiveScore {
  const sets: SetScore[] = [];
  let games = { a: 0, b: 0 };
  let points = { a: 0, b: 0 };
  let winner: Side | null = null;

  const isSuper = () =>
    rules.superTiebreak && sets.length === rules.setsToWin * 2 - 2 && setsWon(sets, "A") === setsWon(sets, "B");
  const isTiebreak = () => isSuper() || (games.a === rules.gamesPerSet && games.b === rules.gamesPerSet);

  for (const char of log) {
    if (winner) break;
    if (char !== "A" && char !== "B") continue;
    const key = char === "A" ? "a" : "b";
    points = { ...points, [key]: points[key] + 1 };

    let gameWinner: Side | null = null;
    if (isTiebreak()) {
      const target = isSuper() ? 10 : 7;
      gameWinner = tiebreakWinner(points, target);
      if (gameWinner) {
        const tiebreak = { ...points };
        if (isSuper()) {
          sets.push({ a: gameWinner === "A" ? 1 : 0, b: gameWinner === "B" ? 1 : 0, tiebreak });
        } else {
          const final = { ...games, [gameWinner === "A" ? "a" : "b"]: rules.gamesPerSet + 1 };
          sets.push({ ...final, tiebreak });
        }
        games = { a: 0, b: 0 };
        points = { a: 0, b: 0 };
      }
    } else {
      const lead = points.a - points.b;
      const deuce = points.a >= 3 && points.b >= 3;
      if (rules.goldenPoint && deuce && points.a + points.b === 7) {
        gameWinner = lead > 0 ? "A" : "B";
      } else if ((points.a >= 4 || points.b >= 4) && Math.abs(lead) >= 2) {
        gameWinner = lead > 0 ? "A" : "B";
      }
      if (gameWinner) {
        games = { ...games, [gameWinner === "A" ? "a" : "b"]: games[gameWinner === "A" ? "a" : "b"] + 1 };
        points = { a: 0, b: 0 };
        const setWon =
          (games.a >= rules.gamesPerSet || games.b >= rules.gamesPerSet) && Math.abs(games.a - games.b) >= 2;
        if (setWon) {
          sets.push({ ...games });
          games = { a: 0, b: 0 };
        }
      }
    }

    if (setsWon(sets, "A") === rules.setsToWin) winner = "A";
    if (setsWon(sets, "B") === rules.setsToWin) winner = "B";
  }

  if (winner) return { sets, current: null, winner };

  const tiebreak = isTiebreak();
  return {
    sets,
    winner: null,
    current: {
      games,
      tiebreak,
      superTiebreak: isSuper(),
      points: tiebreak ? { a: String(points.a), b: String(points.b) } : gamePoints(points),
    },
  };
}

function gamePoints(points: { a: number; b: number }) {
  if (points.a >= 3 && points.b >= 3) {
    if (points.a === points.b) return { a: "40", b: "40" };
    return points.a > points.b ? { a: "AD", b: "40" } : { a: "40", b: "AD" };
  }
  return { a: GAME_POINTS[points.a], b: GAME_POINTS[points.b] };
}

/** Puntos válidos del log (sin los de después de terminado el partido). */
export function trimPointLog(log: string, rules: ScoreRules = DEFAULT_RULES) {
  let trimmed = "";
  for (const char of log) {
    if (scoreFromPoints(trimmed, rules).winner) break;
    trimmed += char;
  }
  return trimmed;
}

export type ManualResult = { sets: { a: number; b: number }[] };

/** Ganador de un resultado cargado a mano, o null si no está definido. */
export function manualWinner(result: ManualResult, rules: ScoreRules = DEFAULT_RULES): Side | null {
  const won = { A: 0, B: 0 };
  for (const set of result.sets) {
    const side = setWinner(set);
    if (side) won[side]++;
  }
  if (won.A === rules.setsToWin && won.B < rules.setsToWin) return "A";
  if (won.B === rules.setsToWin && won.A < rules.setsToWin) return "B";
  return null;
}

/** "6-4 3-6 10-8": el super tie-break se muestra con sus puntos. */
export function formatSets(sets: SetScore[]) {
  return sets.map((set) => (set.tiebreak && set.a + set.b === 1 ? `${set.tiebreak.a}-${set.tiebreak.b}` : `${set.a}-${set.b}`)).join(" ");
}

export type StandingMatch = { teamAId: string; teamBId: string; sets: SetScore[]; winner: Side };

export type StandingRow = {
  teamId: string;
  played: number;
  won: number;
  lost: number;
  setsFor: number;
  setsAgainst: number;
  gamesFor: number;
  gamesAgainst: number;
};

/**
 * Tabla de una zona: partidos ganados, después diferencia de sets, después
 * diferencia de games y, si siguen empatadas dos parejas, quién ganó el
 * partido entre ellas. El super tie-break cuenta como un set de 1 game.
 */
export function groupStandings(teamIds: readonly string[], matches: readonly StandingMatch[]): StandingRow[] {
  const rows = new Map<string, StandingRow>(
    teamIds.map((teamId) => [
      teamId,
      { teamId, played: 0, won: 0, lost: 0, setsFor: 0, setsAgainst: 0, gamesFor: 0, gamesAgainst: 0 },
    ])
  );

  for (const match of matches) {
    const rowA = rows.get(match.teamAId);
    const rowB = rows.get(match.teamBId);
    if (!rowA || !rowB) continue;
    rowA.played++;
    rowB.played++;
    (match.winner === "A" ? rowA : rowB).won++;
    (match.winner === "A" ? rowB : rowA).lost++;
    for (const set of match.sets) {
      const side = setWinner(set);
      if (side === "A") {
        rowA.setsFor++;
        rowB.setsAgainst++;
      } else if (side === "B") {
        rowB.setsFor++;
        rowA.setsAgainst++;
      }
      rowA.gamesFor += set.a;
      rowA.gamesAgainst += set.b;
      rowB.gamesFor += set.b;
      rowB.gamesAgainst += set.a;
    }
  }

  const headToHead = (left: string, right: string) => {
    const match = matches.find(
      (item) =>
        (item.teamAId === left && item.teamBId === right) || (item.teamAId === right && item.teamBId === left)
    );
    if (!match) return 0;
    const winnerId = match.winner === "A" ? match.teamAId : match.teamBId;
    return winnerId === left ? -1 : 1;
  };

  return [...rows.values()].sort(
    (left, right) =>
      right.won - left.won ||
      right.setsFor - right.setsAgainst - (left.setsFor - left.setsAgainst) ||
      right.gamesFor - right.gamesAgainst - (left.gamesFor - left.gamesAgainst) ||
      headToHead(left.teamId, right.teamId)
  );
}

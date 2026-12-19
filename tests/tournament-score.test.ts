import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_RULES,
  formatSets,
  groupStandings,
  manualSetsError,
  manualWinner,
  scoreFromPoints,
  trimPointLog,
} from "../src/services/tournament-score";

/** Un game ganado en blanco por `side`. */
const game = (side: "A" | "B") => side.repeat(4);
const games = (side: "A" | "B", count: number) => game(side).repeat(count);

describe("scoreFromPoints", () => {
  it("cuenta 15, 30, 40 y AD sin punto de oro", () => {
    const rules = { ...DEFAULT_RULES, goldenPoint: false };
    assert.deepEqual(scoreFromPoints("AB", rules).current!.points, { a: "15", b: "15" });
    assert.deepEqual(scoreFromPoints("AAABBB", rules).current!.points, { a: "40", b: "40" });
    assert.deepEqual(scoreFromPoints("AAABBBA", rules).current!.points, { a: "AD", b: "40" });
    assert.deepEqual(scoreFromPoints("AAABBBAB", rules).current!.points, { a: "40", b: "40" });
  });

  it("con punto de oro, en 40-40 el que gana el punto gana el game", () => {
    const score = scoreFromPoints("AAABBBB");
    assert.deepEqual(score.current!.games, { a: 0, b: 1 });
    assert.deepEqual(score.current!.points, { a: "0", b: "0" });
  });

  it("set 6-4 y tie-break en 6-6", () => {
    assert.deepEqual(scoreFromPoints(games("A", 2) + games("B", 4) + games("A", 4)).sets, [{ a: 6, b: 4 }]);
    const tied = games("A", 5) + games("B", 5) + game("A") + game("B");
    const score = scoreFromPoints(tied + "AAAAAA");
    assert.equal(score.current!.tiebreak, true);
    assert.deepEqual(score.current!.points, { a: "6", b: "0" });
    assert.deepEqual(scoreFromPoints(tied + "AAAAAAA").sets, [{ a: 7, b: 6, tiebreak: { a: 7, b: 0 } }]);
  });

  it("1-1 en sets: super tie-break a 10 y termina el partido", () => {
    const log = games("A", 6) + games("B", 6) + "A".repeat(10);
    const score = scoreFromPoints(log);
    assert.equal(score.winner, "A");
    assert.equal(formatSets(score.sets), "6-0 0-6 10-0");
    assert.equal(score.current, null);
  });

  it("2-0 termina el partido e ignora puntos de más", () => {
    const log = games("B", 12);
    assert.equal(scoreFromPoints(log).winner, "B");
    assert.equal(trimPointLog(log + "AAAA"), log);
  });
});

describe("manualWinner", () => {
  it("define el ganador por sets", () => {
    assert.equal(manualWinner({ sets: [{ a: 6, b: 4 }, { a: 6, b: 2 }] }), "A");
    assert.equal(manualWinner({ sets: [{ a: 6, b: 4 }, { a: 3, b: 6 }, { a: 1, b: 0 }] }), "A");
    assert.equal(manualWinner({ sets: [{ a: 6, b: 4 }] }), null);
  });
});

describe("groupStandings", () => {
  it("ordena por partidos ganados, después diferencia de sets y games", () => {
    const rows = groupStandings(
      ["x", "y", "z"],
      [
        { teamAId: "x", teamBId: "y", sets: [{ a: 6, b: 0 }, { a: 6, b: 0 }], winner: "A" },
        { teamAId: "y", teamBId: "z", sets: [{ a: 6, b: 4 }, { a: 6, b: 4 }], winner: "A" },
        { teamAId: "z", teamBId: "x", sets: [{ a: 6, b: 4 }, { a: 6, b: 4 }], winner: "A" },
      ]
    );
    assert.deepEqual(rows.map((row) => row.teamId), ["x", "z", "y"]);
  });
});

describe("+game y saque", () => {
  it("+game suma un game entero y cierra el set", () => {
    assert.deepEqual(scoreFromPoints("AA" + "a".repeat(6)).sets, [{ a: 6, b: 0 }]);
  });

  it("el saque cambia cada game y en el tie-break después del primer punto y cada dos", () => {
    assert.equal(scoreFromPoints("", DEFAULT_RULES, "A").current!.server, "A");
    assert.equal(scoreFromPoints("a", DEFAULT_RULES, "A").current!.server, "B");
    const tied = "ab".repeat(6);
    assert.equal(scoreFromPoints(tied, DEFAULT_RULES, "A").current!.server, "A");
    assert.equal(scoreFromPoints(tied + "A", DEFAULT_RULES, "A").current!.server, "B");
    assert.equal(scoreFromPoints(tied + "AB", DEFAULT_RULES, "A").current!.server, "B");
    assert.equal(scoreFromPoints(tied + "ABA", DEFAULT_RULES, "A").current!.server, "A");
  });

  it("marca el punto de oro en 40-40", () => {
    assert.equal(scoreFromPoints("AAABBB").current!.goldenPoint, true);
    assert.equal(scoreFromPoints("AAABBB", { ...DEFAULT_RULES, goldenPoint: false }).current!.goldenPoint, false);
  });
});

describe("cambiar la regla del tercer set con el partido en juego", () => {
  // 1-1 en sets y diez puntos seguidos para A en el tercero.
  const log = "aaaaaa" + "bbbbbb" + "A".repeat(10);

  it("con super tie-break, los diez puntos ganan el partido", () => {
    const score = scoreFromPoints(log, { ...DEFAULT_RULES, superTiebreak: true });
    assert.equal(score.winner, "A");
  });

  it("con tercer set completo, los mismos puntos son games y el partido sigue", () => {
    const score = scoreFromPoints(log, { ...DEFAULT_RULES, superTiebreak: false });
    assert.equal(score.winner, null);
    assert.deepEqual(score.current?.games, { a: 2, b: 0 });
    assert.equal(score.current?.points.a, "30");
  });
});

describe("manualSetsError: tie-breaks con 2 de diferencia", () => {
  const superRules = { ...DEFAULT_RULES, superTiebreak: true };
  const fullRules = { ...DEFAULT_RULES, superTiebreak: false };

  it("acepta sets y super tie-break bien cerrados", () => {
    assert.equal(manualSetsError([{ a: 6, b: 4 }, { a: 7, b: 6 }], superRules), null);
    assert.equal(manualSetsError([{ a: 6, b: 4 }, { a: 3, b: 6 }, { a: 10, b: 8 }], superRules), null);
    assert.equal(manualSetsError([{ a: 6, b: 4 }, { a: 3, b: 6 }, { a: 12, b: 10 }], superRules), null);
    assert.equal(manualSetsError([{ a: 6, b: 4 }, { a: 3, b: 6 }, { a: 7, b: 5 }], fullRules), null);
  });

  it("rechaza super tie-break sin 2 de diferencia o sin llegar a 10", () => {
    assert.match(manualSetsError([{ a: 6, b: 4 }, { a: 3, b: 6 }, { a: 10, b: 9 }], superRules) ?? "", /2 de diferencia/);
    assert.match(manualSetsError([{ a: 6, b: 4 }, { a: 3, b: 6 }, { a: 9, b: 7 }], superRules) ?? "", /10/);
    assert.match(manualSetsError([{ a: 6, b: 4 }, { a: 3, b: 6 }, { a: 13, b: 10 }], superRules) ?? "", /2 de diferencia/);
  });

  it("rechaza sets mal cerrados y partidos sin ganador", () => {
    assert.match(manualSetsError([{ a: 6, b: 5 }, { a: 6, b: 2 }]) ?? "", /Set 1/);
    assert.match(manualSetsError([{ a: 8, b: 6 }, { a: 6, b: 2 }]) ?? "", /Set 1/);
    assert.match(manualSetsError([{ a: 6, b: 4 }]) ?? "", /Falta un set/);
  });
});

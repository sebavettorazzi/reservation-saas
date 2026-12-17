import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cardsByPlayer,
  footballScore,
  footballStandings,
  minuteLabel,
  scorerTable,
  suspensions,
  type FootballEvent,
} from "../src/services/tournament-football";
import { resolveCategory, type ResultMatch } from "../src/services/tournament-results";
import { DEFAULT_RULES } from "../src/services/tournament-score";

let nextEvent = 0;
function event(partial: Partial<FootballEvent>): FootballEvent {
  return { id: `e${++nextEvent}`, type: "GOAL", side: "A", playerId: null, assistId: null, period: 1, second: 60, ...partial };
}

describe("footballScore", () => {
  it("cuenta goles y goles en contra para el equipo que suma", () => {
    const score = footballScore({
      status: "LIVE",
      manualSets: null,
      penaltiesA: null,
      penaltiesB: null,
      events: [event({ side: "A" }), event({ type: "OWN_GOAL", side: "B" }), event({ type: "YELLOW", side: "A" })],
    });
    assert.deepEqual(score.goals, { a: 1, b: 1 });
    assert.equal(score.winner, null);
    assert.equal(score.finished, false);
  });

  it("el empate terminado no tiene ganador; con penales, gana el de más penales", () => {
    const base = { status: "FINISHED" as const, manualSets: [{ a: 2, b: 2 }], events: [] };
    assert.equal(footballScore({ ...base, penaltiesA: null, penaltiesB: null }).winner, null);
    assert.equal(footballScore({ ...base, penaltiesA: 3, penaltiesB: 4 }).winner, "B");
    assert.equal(footballScore({ ...base, penaltiesA: null, penaltiesB: null }).manual, true);
  });
});

describe("minuteLabel", () => {
  it("el segundo tiempo sigue la cuenta y el descuento se muestra como +", () => {
    assert.equal(minuteLabel(25, 1, 0), "1'");
    assert.equal(minuteLabel(25, 1, 24 * 60 + 59), "25'");
    assert.equal(minuteLabel(25, 1, 26 * 60 + 5), "25+2'");
    assert.equal(minuteLabel(25, 2, 3 * 60), "29'");
  });
});

describe("cardsByPlayer", () => {
  it("dos amarillas son expulsión y marca la segunda", () => {
    const first = event({ type: "YELLOW", playerId: "p1" });
    const second = event({ type: "YELLOW", playerId: "p1" });
    const { players, secondYellows } = cardsByPlayer([first, second, event({ type: "YELLOW", playerId: "p2" })]);
    assert.deepEqual(players.get("p1"), { yellows: 2, sentOff: true });
    assert.deepEqual(players.get("p2"), { yellows: 1, sentOff: false });
    assert.deepEqual([...secondYellows], [second.id]);
  });
});

describe("footballStandings", () => {
  it("3 puntos ganar, 1 empatar, después diferencia de gol y goles a favor", () => {
    const rows = footballStandings(
      ["a", "b", "c"],
      [
        { teamAId: "a", teamBId: "b", goalsA: 2, goalsB: 2 },
        { teamAId: "a", teamBId: "c", goalsA: 3, goalsB: 0 },
        { teamAId: "b", teamBId: "c", goalsA: 1, goalsB: 0 },
      ]
    );
    assert.deepEqual(
      rows.map((row) => [row.teamId, row.points, row.drawn]),
      [
        ["a", 4, 1],
        ["b", 4, 1],
        ["c", 0, 0],
      ]
    );
  });

  it("si empatan en puntos, diferencia y goles, define el partido entre ellos", () => {
    const rows = footballStandings(
      ["a", "b", "c"],
      [
        { teamAId: "a", teamBId: "b", goalsA: 0, goalsB: 1 },
        { teamAId: "a", teamBId: "c", goalsA: 2, goalsB: 0 },
        { teamAId: "b", teamBId: "c", goalsA: 0, goalsB: 1 },
      ]
    );
    // Los tres con 3 puntos; a: +1 (2-1), b: 0 (1-1), c: -1 (1-2).
    assert.deepEqual(rows.map((row) => row.teamId), ["a", "b", "c"]);

    const tied = footballStandings(
      ["x", "y"],
      [{ teamAId: "x", teamBId: "y", goalsA: 1, goalsB: 1 }]
    );
    // Igualados en todo: el sorteo es fijo (no cambia entre lecturas).
    assert.deepEqual(
      tied.map((row) => row.teamId),
      footballStandings(["y", "x"], [{ teamAId: "x", teamBId: "y", goalsA: 1, goalsB: 1 }]).map((row) => row.teamId)
    );
  });
});

describe("suspensions", () => {
  const match = (id: string, teamAId: string, teamBId: string, events: FootballEvent[], status: "PENDING" | "FINISHED" = "FINISHED") => ({
    id,
    status,
    teamAId,
    teamBId,
    events,
  });

  it("la roja y la doble amarilla suspenden el partido siguiente del equipo", () => {
    const result = suspensions(
      [
        match("m1", "t1", "t2", [
          event({ type: "RED", side: "A", playerId: "p1" }),
          event({ type: "YELLOW", side: "B", playerId: "q1" }),
          event({ type: "YELLOW", side: "B", playerId: "q1" }),
        ]),
        match("m2", "t1", "t3", []),
        match("m3", "t2", "t1", [], "PENDING"),
        match("m4", "t3", "t2", [], "PENDING"),
      ],
      { yellowsForSuspension: 0 }
    );
    assert.deepEqual(result.get("m2"), [{ side: "A", playerId: "p1", reason: "Roja" }]);
    assert.deepEqual(result.get("m3"), [{ side: "A", playerId: "q1", reason: "Doble amarilla" }]);
    assert.equal(result.get("m4"), undefined);
  });

  it("acumula amarillas en partidos distintos si está configurado", () => {
    const yellow = () => event({ type: "YELLOW", side: "A", playerId: "p1" });
    const matches = [
      match("m1", "t1", "t2", [yellow()]),
      match("m2", "t1", "t3", [yellow()]),
      match("m3", "t1", "t4", [], "PENDING"),
    ];
    assert.equal(suspensions(matches, { yellowsForSuspension: 0 }).get("m3"), undefined);
    assert.deepEqual(suspensions(matches, { yellowsForSuspension: 2 }).get("m3"), [
      { side: "A", playerId: "p1", reason: "2 amarillas" },
    ]);
  });
});

describe("scorerTable", () => {
  it("cuenta goles y asistencias, no los goles en contra", () => {
    const players = new Map([
      ["p1", { name: "Uno", team: "Rojo" }],
      ["p2", { name: "Dos", team: "Rojo" }],
    ]);
    const rows = scorerTable(
      [
        event({ playerId: "p1", assistId: "p2" }),
        event({ playerId: "p1" }),
        event({ type: "OWN_GOAL", playerId: "p2" }),
      ],
      players
    );
    assert.deepEqual(
      rows.map((row) => [row.name, row.goals, row.assists]),
      [
        ["Uno", 2, 0],
        ["Dos", 0, 1],
      ]
    );
  });
});

describe("resolveCategory con fútbol", () => {
  const teams = ["a1", "a2", "a3"].map((id) => ({
    id,
    name: id.toUpperCase(),
    groupLabel: "A",
    players: [{ id: `${id}-p`, name: `Jugador ${id}`, number: 10 }],
  }));
  let next = 0;
  const match = (partial: Partial<ResultMatch>): ResultMatch => ({
    id: `m${++next}`,
    categoryId: "c",
    stage: "GROUP",
    groupLabel: "A",
    round: null,
    position: 1,
    teamAId: null,
    teamBId: null,
    slotALabel: null,
    slotBLabel: null,
    status: "PENDING",
    pointLog: "",
    manualSets: null,
    scoreUpdatedAt: null,
    firstServer: null,
    clockSeconds: 0,
    clockStartedAt: null,
    staffId: null,
    startTime: null,
    endTime: null,
    events: [],
    ...partial,
  });

  it("arma la tabla por puntos con empates y lleva al 1° al cuadro", () => {
    const matches = [
      match({ teamAId: "a1", teamBId: "a2", status: "FINISHED", events: [event({ side: "A", playerId: "a1-p" })] }),
      match({ teamAId: "a1", teamBId: "a3", status: "FINISHED" }),
      match({ teamAId: "a2", teamBId: "a3", status: "FINISHED", manualSets: [{ a: 0, b: 2 }] }),
      match({ stage: "KNOCKOUT", groupLabel: null, round: 2, slotALabel: "1° Zona A", slotBLabel: "2° Zona A" }),
    ];
    const result = resolveCategory(teams, matches, DEFAULT_RULES, { halfMinutes: 20, yellowsForSuspension: 0 });
    const table = result.tables[0];
    assert.equal(table.complete, true);
    assert.deepEqual(
      table.rows.map((row) => [row.teamId, row.points]),
      // a3 le gana a a1 por diferencia de gol (+2 contra +1).
      [
        ["a3", 4],
        ["a1", 4],
        ["a2", 0],
      ]
    );
    const final = result.matches[3];
    assert.equal(final.sideA, "A3");
    assert.equal(final.sideB, "A1");
    assert.deepEqual(result.matches[0].football?.goals, { a: 1, b: 0 });
    assert.equal(result.matches[0].football?.events[0].player, "Jugador a1");
    assert.equal(result.matches[1].winner, null);
  });
});

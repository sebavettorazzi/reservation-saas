import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { blockedBy, resolveCategory, type ResultMatch } from "../src/services/tournament-results";
import { DEFAULT_RULES } from "../src/services/tournament-score";

const teams = ["a1", "a2", "a3", "b1", "b2", "b3"].map((id) => ({ id, name: id.toUpperCase(), groupLabel: id[0].toUpperCase() }));

let next = 0;
function match(partial: Partial<ResultMatch>): ResultMatch {
  return {
    id: `m${++next}`,
    categoryId: "c",
    stage: "GROUP",
    groupLabel: null,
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
    ...partial,
  };
}

const win = (a: number, b: number) => ({ status: "FINISHED" as const, manualSets: [{ a, b }, { a, b }] });

describe("resolveCategory", () => {
  const group = [
    match({ groupLabel: "A", teamAId: "a1", teamBId: "a2", ...win(6, 2) }),
    match({ groupLabel: "A", teamAId: "a2", teamBId: "a3", ...win(6, 3) }),
    match({ groupLabel: "A", teamAId: "a1", teamBId: "a3", ...win(6, 4) }),
    match({ groupLabel: "B", teamAId: "b1", teamBId: "b2", ...win(2, 6) }),
    match({ groupLabel: "B", teamAId: "b2", teamBId: "b3", ...win(6, 1) }),
    match({ groupLabel: "B", teamAId: "b1", teamBId: "b3" }),
  ];
  const final = match({ stage: "KNOCKOUT", round: 2, slotALabel: "1° Zona A", slotBLabel: "1° Zona B" });

  it("arma la tabla y ubica al 1° de una zona terminada en el cuadro", () => {
    const { matches, tables } = resolveCategory(teams, [...group, final], DEFAULT_RULES);
    assert.deepEqual(tables[0].rows.map((row) => row.teamId), ["a1", "a2", "a3"]);
    assert.equal(tables[0].complete, true);
    assert.equal(tables[1].complete, false);
    const view = matches.at(-1)!;
    assert.equal(view.sideA, "A1");
    assert.equal(view.sideB, "1° Zona B");
    assert.equal(view.ready, false);
  });

  it("no deja tocar zonas si el cuadro ya empezó", () => {
    const started = { ...final, status: "LIVE" as const };
    assert.equal(blockedBy(group[0], [...group, started]), "Final");
    assert.equal(blockedBy(group[0], [...group, final]), null);
  });
});

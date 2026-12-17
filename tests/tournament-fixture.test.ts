import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildKnockout,
  drawGroups,
  groupSizes,
  roundRobin,
  formatOptions,
  seedPositions,
  type FixtureGroup,
} from "../src/services/tournament-fixture";

function groupsOf(sizes: number[]): FixtureGroup[] {
  let team = 0;
  return sizes.map((size, index) => ({
    label: "ABCDEFGH"[index],
    teamIds: Array.from({ length: size }, () => `t${++team}`),
  }));
}

describe("groupSizes", () => {
  it("arma zonas de 4 y completa con zonas de 3", () => {
    assert.deepEqual(groupSizes(16), [4, 4, 4, 4]);
    assert.deepEqual(groupSizes(12), [4, 4, 4]);
    assert.deepEqual(groupSizes(10), [4, 3, 3]);
    assert.deepEqual(groupSizes(9), [3, 3, 3]);
    assert.deepEqual(groupSizes(7), [4, 3]);
    assert.deepEqual(groupSizes(6), [3, 3]);
  });

  it("con 5 o menos juega una sola zona y con menos de 3 no hay torneo", () => {
    assert.deepEqual(groupSizes(5), [5]);
    assert.deepEqual(groupSizes(3), [3]);
    assert.deepEqual(groupSizes(2), []);
  });

  it("el sorteo reparte a todas las parejas una sola vez", () => {
    const teams = Array.from({ length: 11 }, (_, index) => `t${index}`);
    const groups = drawGroups(teams);
    assert.deepEqual(groups.map((group) => group.label), ["A", "B", "C"]);
    assert.deepEqual(groups.flatMap((group) => group.teamIds).sort(), [...teams].sort());
  });
});

describe("roundRobin", () => {
  it("zona de 4: 6 partidos en 3 fechas, todos contra todos", () => {
    const matches = roundRobin({ label: "A", teamIds: ["a", "b", "c", "d"] });
    assert.equal(matches.length, 6);
    assert.deepEqual([...new Set(matches.map((match) => match.matchday))], [1, 2, 3]);
    const pairs = new Set(matches.map((match) => [match.teamAId, match.teamBId].sort().join("-")));
    assert.equal(pairs.size, 6);
  });

  it("zona de 3: 3 partidos", () => {
    assert.equal(roundRobin({ label: "A", teamIds: ["a", "b", "c"] }).length, 3);
  });
});

describe("buildKnockout", () => {
  it("16 parejas, pasan 2: cuartos, semis y final", () => {
    const matches = buildKnockout(groupsOf([4, 4, 4, 4]), 2);
    assert.deepEqual(matches.map((match) => match.round), [8, 8, 8, 8, 4, 4, 2]);
    for (const match of matches.filter((match) => match.round === 8)) {
      assert.notEqual(match.slotALabel.slice(-1), match.slotBLabel.slice(-1), "misma zona en cuartos");
    }
  });

  it("8 parejas, pasan 2: semis cruzadas y final", () => {
    const matches = buildKnockout(groupsOf([4, 4]), 2);
    assert.deepEqual(
      matches.map((match) => `${match.slotALabel} vs ${match.slotBLabel}`),
      ["1° Zona A vs 2° Zona B", "1° Zona B vs 2° Zona A", "Ganador Semifinal 1 vs Ganador Semifinal 2"]
    );
  });

  it("12 parejas, pasan 2: los mejores 1° pasan directo a semis", () => {
    const matches = buildKnockout(groupsOf([4, 4, 4]), 2);
    const quarters = matches.filter((match) => match.round === 8);
    assert.equal(quarters.length, 2);
    for (const match of quarters) {
      assert.notEqual(match.slotALabel.slice(-1), match.slotBLabel.slice(-1));
    }
    const semis = matches.filter((match) => match.round === 4);
    assert.ok(semis.some((match) => match.slotALabel === "1° Zona A"));
    assert.ok(semis.some((match) => match.slotALabel === "1° Zona B"));
  });

  it("una sola zona, pasan 2: final directa", () => {
    const matches = buildKnockout(groupsOf([5]), 2);
    assert.deepEqual(
      matches.map((match) => `${match.slotALabel} vs ${match.slotBLabel}`),
      ["1° Zona A vs 2° Zona A"]
    );
  });

  it("seedPositions cruza 1 con el último", () => {
    assert.deepEqual(seedPositions(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  });
});

describe("formatOptions", () => {
  it("16 parejas: recomienda zonas de 4, pasan 2, cuartos", () => {
    const [best] = formatOptions(16);
    assert.equal(best.recommended, true);
    assert.deepEqual(best.groups, [4, 4, 4, 4]);
    assert.equal(best.qualifiersPerGroup, 2);
    assert.equal(best.firstRound, 8);
    assert.equal(best.byes, 0);
    assert.equal(best.summary, "4 zonas de 4, pasan 2 por zona: cuadro desde cuartos");
  });

  it("12 parejas: ofrece zonas de 3 sin byes y zonas de 4 con byes", () => {
    const options = formatOptions(12);
    assert.deepEqual(options[0].groups, [3, 3, 3, 3]);
    assert.equal(options[0].byes, 0);
    assert.ok(options.some((option) => option.groupSize === 4 && option.byes === 2));
  });

  it("no ofrece cuadros casi vacíos", () => {
    assert.ok(formatOptions(12).every((option) => option.firstRound === 8));
  });

  it("menos de 3 parejas: sin formatos", () => {
    assert.deepEqual(formatOptions(2), []);
  });

  it("zonas de 3 prefiere zonas de 3", () => {
    assert.deepEqual(groupSizes(12, 3), [3, 3, 3, 3]);
    assert.deepEqual(groupSizes(13, 3), [4, 3, 3, 3]);
  });
});

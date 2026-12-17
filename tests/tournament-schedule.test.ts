import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { REST_MINUTES, scheduleMatches, scheduleWarnings, teamCanPlay } from "../src/services/tournament-schedule";

/** 20 de diciembre de 2026 a la hora argentina indicada. */
const at = (hour: number, minute = 0) => new Date(Date.UTC(2026, 11, 20, hour + 3, minute));
const slots = ["c1", "c2"].flatMap((staffId) =>
  [18, 19.5, 21].map((hour) => ({ staffId, start: at(Math.floor(hour), (hour % 1) * 60), end: at(Math.floor(hour) + 1, (hour % 1) * 60 + 30) }))
);

describe("scheduleMatches", () => {
  it("una pareja no juega dos partidos seguidos sin descanso", () => {
    assert.equal(REST_MINUTES, 30);
    const { assigned, unscheduled } = scheduleMatches(
      [
        { key: "m1", teamIds: ["a", "b"] },
        { key: "m2", teamIds: ["c", "d"] },
        { key: "m3", teamIds: ["a", "c"] },
      ],
      slots
    );
    assert.deepEqual(unscheduled, []);
    assert.equal(assigned.get("m1")!.start.getTime(), at(18).getTime());
    assert.equal(assigned.get("m2")!.start.getTime(), at(18).getTime());
    // 19:30 pisa el descanso (terminan 19:30), así que va a las 21.
    assert.equal(assigned.get("m3")!.start.getTime(), at(21).getTime());
  });

  it("respeta desde qué hora puede cada pareja y avisa lo que no entra", () => {
    const availability = new Map([["a", { days: [{ date: "2026-12-20", fromMinute: 21 * 60 }] }]]);
    const { assigned, unscheduled } = scheduleMatches(
      [
        { key: "m1", teamIds: ["a", "b"] },
        { key: "m2", teamIds: ["a", "c"] },
      ],
      slots,
      { availability }
    );
    assert.equal(assigned.get("m1")!.start.getTime(), at(21).getTime());
    assert.deepEqual(unscheduled, ["m2"]);
  });
});

describe("teamCanPlay y scheduleWarnings", () => {
  it("sin disponibilidad cargada, puede siempre; con días, solo esos", () => {
    assert.equal(teamCanPlay(null, at(10)), true);
    assert.equal(teamCanPlay({ days: [{ date: "2026-12-21", fromMinute: 0 }] }, at(20)), false);
  });

  it("avisa si una pareja tiene dos partidos encima", () => {
    const warnings = scheduleWarnings(
      { id: "m1", start: at(18), end: at(19, 30), teams: [{ id: "a", name: "Pareja A" }] },
      [{ id: "m2", start: at(19), end: at(20, 30), teamIds: ["a"] }],
      new Map()
    );
    assert.deepEqual(warnings, ["Pareja A tiene otro partido a esa hora"]);
  });
});

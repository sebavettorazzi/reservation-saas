import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fixtureTeamName, surname } from "../src/services/tournament-names";

describe("nombres cortos de parejas", () => {
  it("toma el apellido, con partículas", () => {
    assert.equal(surname("Juan Manuel López"), "López");
    assert.equal(surname("  Martín   de la Fuente "), "de la Fuente");
    assert.equal(surname("Lucía Del Valle"), "Del Valle");
    assert.equal(surname("Tano"), "Tano");
  });

  it("numera la pareja y deja igual el nombre de un equipo de fútbol", () => {
    assert.equal(
      fixtureTeamName({ player1Name: "Juan López", player2Name: "Martín Torres" }, 3),
      "#3 López / Torres"
    );
    assert.equal(
      fixtureTeamName({ player1Name: "Delegado", player2Name: "", teamName: "Los Halcones" }, 1),
      "Los Halcones"
    );
  });
});

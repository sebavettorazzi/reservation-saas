import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hasFeature, parsePlan } from "../src/lib/plans";

describe("hasFeature", () => {
  it("Base no incluye las funciones Premium", () => {
    assert.equal(hasFeature("BASE", "analytics"), false);
    assert.equal(hasFeature("BASE", "finances"), false);
    assert.equal(hasFeature("BASE", "whatsappConfirmation"), false);
    assert.equal(hasFeature("BASE", "tournaments"), false);
  });

  it("Premium incluye Estadísticas, Finanzas y WhatsApp", () => {
    assert.equal(hasFeature("PREMIUM", "analytics"), true);
    assert.equal(hasFeature("PREMIUM", "finances"), true);
    assert.equal(hasFeature("PREMIUM", "whatsappConfirmation"), true);
    assert.equal(hasFeature("PREMIUM", "tournaments"), true);
  });
});

describe("parsePlan", () => {
  it("acepta mayúsculas, minúsculas y espacios", () => {
    assert.equal(parsePlan("premium"), "PREMIUM");
    assert.equal(parsePlan(" Base "), "BASE");
  });

  it("rechaza valores desconocidos", () => {
    assert.equal(parsePlan("gold"), null);
    assert.equal(parsePlan(undefined), null);
  });
});

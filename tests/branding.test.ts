import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BrandingSchema } from "../src/contracts/branding.contract";

describe("BrandingSchema", () => {
  it("acepta rutas /brand/... y URLs https; vacío es sin imagen", () => {
    const parsed = BrandingSchema.parse({
      logoUrl: " /brand/tres-de-tres/logo.png ",
      coverImageUrl: "",
    });
    assert.deepEqual(parsed, { logoUrl: "/brand/tres-de-tres/logo.png", coverImageUrl: null });
    assert.equal(
      BrandingSchema.safeParse({ logoUrl: "https://example.com/logo.png", coverImageUrl: "" }).success,
      true
    );
  });

  it("rechaza lo que podría romper el CSS o salir de /brand", () => {
    for (const bad of [
      "http://example.com/logo.png",
      "/brand/../secret.png",
      "/otro/logo.png",
      'https://example.com/a.png") ; x',
      "https://example.com/a b.png",
      "javascript:alert(1)",
    ]) {
      assert.equal(BrandingSchema.safeParse({ logoUrl: bad, coverImageUrl: "" }).success, false, bad);
    }
  });
});

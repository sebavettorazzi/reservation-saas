import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { getSuperAdminEmails, isSuperAdminEmail } from "../src/lib/superadmin";

describe("isSuperAdminEmail", () => {
  const original = process.env.SUPERADMIN_EMAILS;

  afterEach(() => {
    process.env.SUPERADMIN_EMAILS = original;
  });

  it("sin la variable nadie es super admin", () => {
    delete process.env.SUPERADMIN_EMAILS;
    assert.deepEqual(getSuperAdminEmails(), []);
    assert.equal(isSuperAdminEmail("yo@example.com"), false);
    assert.equal(isSuperAdminEmail(""), false);
  });

  it("acepta varios emails, sin importar mayúsculas ni espacios", () => {
    process.env.SUPERADMIN_EMAILS = " Yo@Example.com , otro@example.com,";
    assert.equal(isSuperAdminEmail("yo@example.com"), true);
    assert.equal(isSuperAdminEmail("OTRO@example.com "), true);
    assert.equal(isSuperAdminEmail("dueno@example.com"), false);
    assert.equal(isSuperAdminEmail(null), false);
  });
});

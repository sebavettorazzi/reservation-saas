import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { appHostRedirectPath, parseSubdomainAliases, resolveTenantSlug, tenantRewritePath } from "../src/lib/tenant-host";

const aliases = parseSubdomainAliases("2deabril:2-de-abril, tresdetres:tres-de-tres");

describe("resolveTenantSlug", () => {
  it("usa el alias del subdominio", () => {
    assert.equal(resolveTenantSlug("tresdetres.femori.ar", "femori.ar", aliases), "tres-de-tres");
    assert.equal(resolveTenantSlug("2DeAbril.femori.ar:443", "femori.ar", aliases), "2-de-abril");
  });

  it("sin alias usa el subdominio como slug", () => {
    assert.equal(resolveTenantSlug("tres-de-tres.femori.ar", "femori.ar", aliases), "tres-de-tres");
  });

  it("no toca el dominio raíz, los reservados ni otros dominios", () => {
    assert.equal(resolveTenantSlug("femori.ar", "femori.ar", aliases), null);
    assert.equal(resolveTenantSlug("www.femori.ar", "femori.ar", aliases), null);
    assert.equal(resolveTenantSlug("app.femori.ar", "femori.ar", aliases), null);
    assert.equal(resolveTenantSlug("a.b.femori.ar", "femori.ar", aliases), null);
    assert.equal(resolveTenantSlug("reservation-saas-3jwn.onrender.com", "femori.ar", aliases), null);
    assert.equal(resolveTenantSlug("evilfemori.ar", "femori.ar", aliases), null);
  });

  it("sin ROOT_DOMAIN no hace nada", () => {
    assert.equal(resolveTenantSlug("tresdetres.femori.ar", undefined, aliases), null);
  });
});

describe("tenantRewritePath", () => {
  it("la raíz y las páginas públicas van al negocio", () => {
    assert.equal(tenantRewritePath("/", "tres-de-tres"), "/business/tres-de-tres");
    assert.equal(tenantRewritePath("/torneos/abc", "tres-de-tres"), "/business/tres-de-tres/torneos/abc");
  });

  it("/admin abre el panel del negocio", () => {
    assert.equal(tenantRewritePath("/admin", "2-de-abril"), "/business/2-de-abril/dashboard");
    assert.equal(tenantRewritePath("/admin/", "2-de-abril"), "/business/2-de-abril/dashboard");
  });

  it("panel, API y archivos quedan igual", () => {
    assert.equal(tenantRewritePath("/admin/login", "x"), null);
    assert.equal(tenantRewritePath("/business/x/dashboard", "x"), null);
    assert.equal(tenantRewritePath("/api/availability", "x"), null);
    assert.equal(tenantRewritePath("/marcador/tok", "x"), null);
    assert.equal(tenantRewritePath("/brand/logo.png", "x"), null);
    assert.equal(tenantRewritePath("/robots.txt", "x"), null);
  });
});

describe("getPublicUrlCandidates", () => {
  it("acepta el dominio nuevo y el de onrender para el webhook", async () => {
    const { getPublicUrlCandidates } = await import("../src/lib/whatsapp");
    process.env.NEXT_PUBLIC_APP_URL = "https://app.femori.ar/";
    process.env.RENDER_EXTERNAL_URL = "https://reservation-saas-3jwn.onrender.com";
    assert.deepEqual(getPublicUrlCandidates("/api/whatsapp/twilio"), [
      "https://app.femori.ar/api/whatsapp/twilio",
      "https://reservation-saas-3jwn.onrender.com/api/whatsapp/twilio",
    ]);
  });
});

describe("appHostRedirectPath", () => {
  it("manda la raíz de app.<dominio> al login", () => {
    assert.equal(appHostRedirectPath("app.femori.ar", "femori.ar", "/"), "/admin/login");
    assert.equal(appHostRedirectPath("APP.femori.ar:443", "femori.ar", "/"), "/admin/login");
  });

  it("deja pasar el resto", () => {
    assert.equal(appHostRedirectPath("app.femori.ar", "femori.ar", "/superadmin"), null);
    assert.equal(appHostRedirectPath("femori.ar", "femori.ar", "/"), null);
    assert.equal(appHostRedirectPath("www.femori.ar", "femori.ar", "/"), null);
    assert.equal(appHostRedirectPath("app.femori.ar", undefined, "/"), null);
  });
});

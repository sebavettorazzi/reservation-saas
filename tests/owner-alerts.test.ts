import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { hasFeature } from "../src/lib/plans";
import {
  buildOwnerAlertText,
  buildOwnerAlertVariables,
  displayPhone,
  OWNER_ALERT_TEMPLATES,
  type OwnerAlert,
} from "../src/lib/whatsapp/owner-alerts";
import { TwilioWhatsAppSender } from "../src/lib/whatsapp/twilio";

const alert: OwnerAlert = {
  kind: "OWNER_NEW_BOOKING",
  to: "5491199998888",
  businessName: "2 de Abril",
  customerName: "Ana",
  customerPhone: "+5491122334455",
  dateLabel: "sábado 12 de diciembre",
  timeLabel: "20:00",
  resourceLabel: "Cancha 1",
};

describe("avisos al dueño", () => {
  it("solo Premium los tiene", () => {
    assert.equal(hasFeature("PREMIUM", "whatsappOwnerAlerts"), true);
    assert.equal(hasFeature("BASE", "whatsappOwnerAlerts"), false);
  });

  it("arma las 6 variables en orden y sin valores vacíos", () => {
    assert.deepEqual(buildOwnerAlertVariables({ ...alert, resourceLabel: "  " }), {
      "1": "2 de Abril",
      "2": "Ana",
      "3": "sábado 12 de diciembre",
      "4": "20:00",
      "5": "-",
      "6": "+5491122334455",
    });
  });

  it("el texto es el de la plantilla con las variables puestas", () => {
    assert.equal(
      buildOwnerAlertText("OWNER_NEW_BOOKING", alert),
      "Nueva reserva en 2 de Abril: Ana reservó el sábado 12 de diciembre a las 20:00 hs (Cancha 1). " +
        "Teléfono del cliente: +5491122334455. La podés ver en la Agenda del panel."
    );
    assert.match(buildOwnerAlertText("OWNER_CANCELLED", alert), /^Turno cancelado en 2 de Abril: Ana canceló/);
  });

  it("las plantillas no empiezan ni terminan con una variable (Meta lo rechaza)", () => {
    for (const template of Object.values(OWNER_ALERT_TEMPLATES)) {
      assert.doesNotMatch(template.body, /^\{\{|\}\}\W*$/);
      assert.deepEqual(template.body.match(/\{\{\d\}\}/g), ["{{1}}", "{{2}}", "{{3}}", "{{4}}", "{{5}}", "{{6}}"]);
    }
  });

  it("muestra el teléfono del cliente normalizado o tal cual", () => {
    assert.equal(displayPhone("5491122334455", "11 2233-4455"), "+5491122334455");
    assert.equal(displayPhone(null, " 123 "), "123");
    assert.equal(displayPhone(null, null), "sin teléfono");
  });
});

describe("TwilioWhatsAppSender.sendOwnerAlert", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  function captureFetch() {
    const calls: URLSearchParams[] = [];
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      calls.push(new URLSearchParams(String(init.body)));
      return new Response(JSON.stringify({ sid: "SM9" }), { status: 201 });
    }) as typeof fetch;
    return calls;
  }

  const config = {
    accountSid: "AC1",
    authToken: "secret",
    from: "whatsapp:+19804604493",
    contentSid: "HXcliente",
    statusCallbackUrl: null,
    apiBaseUrl: "http://twilio.test",
  };

  it("usa la plantilla de ese aviso cuando está configurada", async () => {
    const calls = captureFetch();
    const result = await new TwilioWhatsAppSender({
      ...config,
      ownerContentSids: { OWNER_NEW_BOOKING: "HXnueva", OWNER_CANCELLED: "HXcancel" },
    }).sendOwnerAlert(alert);

    assert.deepEqual(result, { status: "sent", providerMessageId: "SM9" });
    assert.equal(calls[0].get("To"), "whatsapp:+5491199998888");
    assert.equal(calls[0].get("ContentSid"), "HXnueva");
    assert.equal(JSON.parse(calls[0].get("ContentVariables") ?? "{}")["6"], "+5491122334455");
    assert.equal(calls[0].get("Body"), null);
  });

  it("sin plantilla aprobada manda el mismo texto como mensaje libre", async () => {
    const calls = captureFetch();
    await new TwilioWhatsAppSender({ ...config, ownerContentSids: { OWNER_NEW_BOOKING: "HXnueva" } }).sendOwnerAlert({
      ...alert,
      kind: "OWNER_CONFIRMED",
    });

    assert.equal(calls[0].get("ContentSid"), null);
    assert.equal(calls[0].get("Body"), buildOwnerAlertText("OWNER_CONFIRMED", alert));
  });
});

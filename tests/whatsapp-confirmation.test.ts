import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { formatAppointmentLabels, resolveReplyIntent } from "../src/lib/whatsapp/confirmation";
import { buildContentVariables, parseTwilioInbound, TwilioWhatsAppSender } from "../src/lib/whatsapp/twilio";
import type { ConfirmationRequest } from "../src/lib/whatsapp";

const request: ConfirmationRequest = {
  to: "5491122334455",
  customerName: "Ana",
  businessName: "2 de Abril",
  dateLabel: "viernes 12 de diciembre",
  timeLabel: "20:00",
  resourceLabel: "Cancha 1",
  confirmPayload: "CONFIRM:tok",
  cancelPayload: "CANCEL:tok",
};

describe("formatAppointmentLabels", () => {
  it("usa horario argentino y el formato de la plantilla", () => {
    // 23:00 UTC = 20:00 en Argentina.
    assert.deepEqual(formatAppointmentLabels(new Date("2026-12-12T23:00:00Z")), {
      dateLabel: "sábado 12 de diciembre",
      timeLabel: "20:00",
    });
  });

  it("no corre el día cuando en UTC ya es el siguiente", () => {
    assert.deepEqual(formatAppointmentLabels(new Date("2026-12-12T02:30:00Z")), {
      dateLabel: "viernes 11 de diciembre",
      timeLabel: "23:30",
    });
  });
});

describe("buildContentVariables", () => {
  it("manda las 5 variables en orden", () => {
    assert.deepEqual(JSON.parse(buildContentVariables(request)), {
      "1": "Ana",
      "2": "2 de Abril",
      "3": "viernes 12 de diciembre",
      "4": "20:00",
      "5": "Cancha 1",
    });
  });

  it("deja cada variable en una línea y nunca vacía", () => {
    const vars = JSON.parse(buildContentVariables({ ...request, customerName: "  Ana\n María\t ", resourceLabel: " " }));
    assert.equal(vars["1"], "Ana María");
    assert.equal(vars["5"], "-");
  });
});

describe("TwilioWhatsAppSender", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  function captureFetch() {
    const calls: { url: string; body: URLSearchParams }[] = [];
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: new URLSearchParams(String(init.body)) });
      return new Response(JSON.stringify({ sid: "SM123" }), { status: 201 });
    }) as typeof fetch;
    return calls;
  }

  const config = {
    accountSid: "AC1",
    authToken: "secret",
    from: "whatsapp:+19804604493",
    statusCallbackUrl: null,
    apiBaseUrl: "http://twilio.test",
  };

  it("con TWILIO_CONTENT_SID usa ContentSid y ContentVariables, sin Body", async () => {
    const calls = captureFetch();
    const result = await new TwilioWhatsAppSender({ ...config, contentSid: "HXabc" }).sendConfirmationRequest(request);

    assert.deepEqual(result, { status: "sent", providerMessageId: "SM123" });
    assert.equal(calls[0].url, "http://twilio.test/2010-04-01/Accounts/AC1/Messages.json");
    assert.equal(calls[0].body.get("ContentSid"), "HXabc");
    assert.equal(calls[0].body.get("ContentVariables"), buildContentVariables(request));
    assert.equal(calls[0].body.get("To"), "whatsapp:+5491122334455");
    assert.equal(calls[0].body.get("Body"), null);
  });

  it("sin plantilla manda texto pidiendo SI o NO", async () => {
    const calls = captureFetch();
    await new TwilioWhatsAppSender({ ...config, contentSid: null }).sendConfirmationRequest(request);

    assert.equal(calls[0].body.get("ContentSid"), null);
    assert.match(calls[0].body.get("Body") ?? "", /el viernes 12 de diciembre a las 20:00 hs \(Cancha 1\)/);
  });
});

describe("respuestas por Twilio", () => {
  function inbound(fields: Record<string, string>) {
    const parsed = parseTwilioInbound(new URLSearchParams(fields));
    assert.equal(parsed.kind, "reply");
    return parsed.kind === "reply" ? parsed.reply : null!;
  }

  it("botón Confirmar de la plantilla confirma la reserva del mensaje respondido", () => {
    const reply = inbound({
      From: "whatsapp:+5491122334455",
      MessageType: "button",
      ButtonText: "Confirmar",
      ButtonPayload: "confirmar",
      Body: "Confirmar",
      OriginalRepliedMessageSid: "SM123",
      SmsStatus: "received",
    });

    assert.equal(reply.repliedToMessageId, "SM123");
    assert.deepEqual(resolveReplyIntent(reply), { intent: "confirm", token: null });
  });

  it("botón Cancelar cancela", () => {
    const reply = inbound({ From: "whatsapp:+5491122334455", ButtonText: "Cancelar", ButtonPayload: "cancelar" });
    assert.deepEqual(resolveReplyIntent(reply), { intent: "cancel", token: null });
  });

  it("si el botón no trae texto, se interpreta su id", () => {
    const reply = inbound({ From: "whatsapp:+5491122334455", ButtonPayload: "cancel", Body: "" });
    assert.equal(resolveReplyIntent(reply).intent, "cancel");
  });

  it("SI y NO escritos siguen funcionando", () => {
    assert.equal(resolveReplyIntent(inbound({ From: "whatsapp:+549", Body: "Sí!" })).intent, "confirm");
    assert.equal(resolveReplyIntent(inbound({ From: "whatsapp:+549", Body: "no puedo" })).intent, "cancel");
    assert.equal(resolveReplyIntent(inbound({ From: "whatsapp:+549", Body: "hola" })).intent, null);
  });

  it("el estado de entrega no se toma como respuesta", () => {
    assert.deepEqual(
      parseTwilioInbound(new URLSearchParams({ MessageSid: "SM123", MessageStatus: "undelivered", ErrorCode: "63016" })),
      { kind: "status", messageSid: "SM123", status: "undelivered", errorCode: "63016" }
    );
  });
});

describe("respuestas por Meta", () => {
  it("el payload propio trae el token de la reserva", () => {
    assert.deepEqual(resolveReplyIntent({ buttonPayload: "CONFIRM:abc", text: "Confirmar" }), {
      intent: "confirm",
      token: "abc",
    });
    assert.deepEqual(resolveReplyIntent({ buttonPayload: "CANCEL:abc", text: "Cancelar" }), {
      intent: "cancel",
      token: "abc",
    });
  });
});

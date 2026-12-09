/**
 * REG-860 — genitore dei minorenni: nome, cellulare, testo dell'SMS, invio.
 */
import {
  checkGuardianPhone,
  guardianLinkUrl,
  guardianSmsText,
  guardianView,
  smsOutcome,
  splitFullName,
} from "@/lib/autoscuole/enrollment/guardian";
import { sendSms } from "@/lib/sms/telnyx-sms";

const NOW = new Date("2026-12-09T10:00:00Z");

describe("nome e cognome", () => {
  it("divide nome e cognome, il cognome può avere più parole", () => {
    expect(splitFullName("  Marco   Bianchi ")).toEqual({ firstName: "Marco", lastName: "Bianchi" });
    expect(splitFullName("Anna De Luca")).toEqual({ firstName: "Anna", lastName: "De Luca" });
  });
  it("serve anche il cognome", () => {
    expect(splitFullName("Marco")).toBeNull();
    expect(splitFullName("A B")).toBeNull();
    expect(splitFullName("Marco 123")).toBeNull();
  });
});

describe("cellulare del genitore", () => {
  it("senza prefisso vale +39", () => {
    expect(checkGuardianPhone("333 456 7890")).toEqual({ ok: true, e164: "+393334567890" });
    expect(checkGuardianPhone("+44 7700 900123")).toEqual({ ok: true, e164: "+447700900123" });
  });
  it("niente fissi italiani, niente numero dell'allievo, niente numeri a caso", () => {
    expect(checkGuardianPhone("+39 02 8078 1316")).toEqual({ ok: false, error: "landline" });
    expect(checkGuardianPhone("3334567890", ["+393334567890"])).toEqual({ ok: false, error: "same_as_student" });
    expect(checkGuardianPhone("12")).toEqual({ ok: false, error: "invalid" });
  });
});

describe("SMS", () => {
  it("testo in caratteri GSM con il link", () => {
    const url = guardianLinkUrl("https://app.reglo.it/", "abc");
    expect(url).toBe("https://app.reglo.it/genitore/abc");
    const text = guardianSmsText({ studentFirstName: "Sara", schoolName: "Autoscuola L’Esempio", url });
    expect(text).toBe(
      "Per l'iscrizione di Sara a Autoscuola L'Esempio serve la firma di un genitore. Apri il link: https://app.reglo.it/genitore/abc",
    );
  });

  it("su staging non parte niente, senza mittente è spento, altrimenti va a Telnyx", async () => {
    const fetchImpl = jest.fn(async () => new Response(JSON.stringify({ data: { id: "m1" } }), { status: 200 }));
    const env = { TELNYX_API_KEY: "k", TELNYX_SMS_SENDER: "Reglo", TELNYX_SMS_MESSAGING_PROFILE_ID: "p" } as unknown as NodeJS.ProcessEnv;
    const msg = { to: "+393334567890", text: "ciao" };

    expect(await sendSms(msg, { disabled: true, env, fetchImpl })).toEqual({ status: "skipped", reason: "external_sends_disabled" });
    expect(await sendSms(msg, { disabled: false, env: { TELNYX_API_KEY: "k" } as unknown as NodeJS.ProcessEnv, fetchImpl })).toEqual({
      status: "unavailable",
      reason: "sender_missing",
    });
    expect(fetchImpl).not.toHaveBeenCalled();

    expect(await sendSms(msg, { disabled: false, env, fetchImpl })).toEqual({ status: "sent", id: "m1" });
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ from: "Reglo", to: "+393334567890", text: "ciao", messaging_profile_id: "p" });

    jest.spyOn(console, "error").mockImplementation(() => {});
    const failing = jest.fn(async () => new Response("no", { status: 400 }));
    expect(await sendSms(msg, { disabled: false, env, fetchImpl: failing })).toEqual({ status: "failed", error: "telnyx_400" });
  });

  it("«mandato» solo se è partito", () => {
    expect(smsOutcome({ status: "sent", id: null })).toEqual({ ok: true, delivery: "sent" });
    expect(smsOutcome({ status: "skipped", reason: "external_sends_disabled" })).toEqual({ ok: true, delivery: "skipped" });
    expect(smsOutcome({ status: "unavailable", reason: "sender_missing" })).toMatchObject({ ok: false, status: 503 });
    expect(smsOutcome({ status: "failed", error: "x" })).toMatchObject({ ok: false, status: 502 });
  });
});

describe("vista", () => {
  it("rimandare si riaccende dopo un minuto; pending se l'SMS non è partito", () => {
    const row = {
      firstName: "Marco",
      lastName: "Bianchi",
      phone: "+393334567890",
      status: "invited",
      invitedAt: new Date("2026-12-09T09:59:30Z"),
      linkExpiresAt: new Date("2026-12-23T09:59:30Z"),
      completedAt: null,
    };
    expect(guardianView(row, NOW)).toMatchObject({ name: "Marco Bianchi", status: "invited", resendAvailableAt: "2026-12-09T10:00:30.000Z" });
    expect(guardianView(row, new Date("2026-12-09T10:01:00Z")).resendAvailableAt).toBeNull();
    expect(guardianView({ ...row, status: "pending", invitedAt: null }, NOW)).toMatchObject({ status: "pending", resendAvailableAt: null });
  });
});

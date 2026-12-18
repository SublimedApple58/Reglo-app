import { isOptOutText } from "@/lib/autoscuole/whatsapp-webhook";

/**
 * Il consenso è la parte che fa bloccare il mittente se sbagliata: scrivere a
 * chi ha detto STOP fa scendere la quality rating di Meta, e il mittente è
 * **uno solo per tutte le autoscuole** — un errore qui le colpisce tutte insieme.
 */
describe("riconoscimento della revoca", () => {
  it.each([
    "STOP",
    "stop",
    " Stop! ",
    "cancellami",
    "per favore cancellami dalla lista",
    "non scrivetemi più",
    "basta messaggi",
    "UNSUBSCRIBE",
  ])("tratta %p come revoca", (text) => {
    expect(isOptOutText(text)).toBe(true);
  });

  it.each([
    "ok grazie",
    "posso spostare la guida?",
    "a domani!",
    "non ho capito a che ora",
    "",
  ])("NON tratta %p come revoca", (text) => {
    expect(isOptOutText(text)).toBe(false);
  });
});

/**
 * Consenso WhatsApp per NUMERO (fix START/STOP): lo stesso telefono può stare
 * su più account, e START/STOP devono valere per tutti; i numeri salvati con
 * spazi, trattini o prefissi diversi vanno trovati lo stesso.
 */
const queryRaw = jest.fn();
const findMany = jest.fn();
const updateMany = jest.fn().mockResolvedValue({ count: 0 });

jest.mock("@/db/prisma", () => ({
  prisma: { $queryRaw: queryRaw, user: { findMany, updateMany } },
}));
jest.mock("@/lib/autoscuole/whatsapp-sender", () => ({ sendWhatsAppTemplate: jest.fn() }));

import {
  findUserByPhone,
  isPhoneOptedOut,
  phoneDigitCandidates,
  recordWhatsAppOptIn,
  recordWhatsAppOptOut,
} from "@/lib/autoscuole/whatsapp-consent";

const stopped = new Date("2026-12-01T10:00:00Z");

function givenUsers(users: Array<{ id: string; whatsappOptOutAt: Date | null }>) {
  queryRaw.mockResolvedValue(users.map(({ id }) => ({ id })));
  // Il DB non garantisce l'ordine di findMany: lo si restituisce rovesciato.
  findMany.mockResolvedValue([...users].reverse().map((u) => ({ ...u, name: null })));
}

/** I candidati passati alla query grezza (unico valore interpolato). */
const rawCandidates = () => queryRaw.mock.calls[0].slice(1)[0] as string[];

describe("WhatsApp — consenso per numero", () => {
  beforeEach(() => {
    queryRaw.mockReset();
    findMany.mockReset();
    updateMany.mockClear();
  });

  describe("phoneDigitCandidates", () => {
    it.each([
      "+393331234567",
      "+39 333 123 4567",
      "0039 333-1234567",
      "393331234567",
      "333 123 4567",
      "333-123-4567",
      "whatsapp:+393331234567",
    ])("%s → stesse forme in sole cifre", (raw) => {
      expect(phoneDigitCandidates(raw)).toEqual([
        "393331234567",
        "00393331234567",
        "3331234567",
      ]);
    });

    it("numero estero: niente forma nazionale italiana", () => {
      expect(phoneDigitCandidates("+44 7700 900123")).toEqual(["447700900123", "00447700900123"]);
    });

    it("numero non normalizzabile: null, nessuna query", async () => {
      expect(phoneDigitCandidates("abc")).toBeNull();
      await expect(recordWhatsAppOptIn("abc")).resolves.toBe(false);
      expect(queryRaw).not.toHaveBeenCalled();
    });
  });

  it("la query confronta le sole cifre del telefono salvato", async () => {
    givenUsers([]);
    await findUserByPhone("+39 333 123 4567");
    const sql = (queryRaw.mock.calls[0][0] as TemplateStringsArray).join("?");
    expect(sql).toContain("regexp_replace(phone, '[^0-9]', '', 'g')");
    expect(rawCandidates()).toEqual(["393331234567", "00393331234567", "3331234567"]);
  });

  it("START riattiva TUTTI gli account con quel numero", async () => {
    givenUsers([
      { id: "vecchio", whatsappOptOutAt: null },
      { id: "in-sessione", whatsappOptOutAt: stopped },
    ]);
    await expect(recordWhatsAppOptIn("+393331234567")).resolves.toBe(true);
    expect(updateMany).toHaveBeenCalledTimes(1);
    const arg = updateMany.mock.calls[0][0];
    expect(arg.where.id.in).toEqual(["vecchio", "in-sessione"]);
    expect(arg.data).toMatchObject({
      whatsappOptOutAt: null,
      whatsappConsentSource: "whatsapp_start",
    });
    expect(arg.data.whatsappConsentAt).toBeInstanceOf(Date);
  });

  it("STOP revoca TUTTI gli account, senza spostare la data di chi l'aveva già", async () => {
    givenUsers([
      { id: "a", whatsappOptOutAt: null },
      { id: "b", whatsappOptOutAt: stopped },
    ]);
    await expect(recordWhatsAppOptOut("3331234567")).resolves.toBe(true);
    const arg = updateMany.mock.calls[0][0];
    expect(arg.where).toEqual({ id: { in: ["a", "b"] }, whatsappOptOutAt: null });
    expect(arg.data.whatsappOptOutAt).toBeInstanceOf(Date);
  });

  it("numero di nessuno: false e nessuna scrittura", async () => {
    givenUsers([]);
    await expect(recordWhatsAppOptIn("+393331234567")).resolves.toBe(false);
    await expect(recordWhatsAppOptOut("+393331234567")).resolves.toBe(false);
    expect(updateMany).not.toHaveBeenCalled();
    expect(findMany).not.toHaveBeenCalled();
  });

  it("findUserByPhone: il più vecchio, nell'ordine della query", async () => {
    givenUsers([
      { id: "primo", whatsappOptOutAt: null },
      { id: "secondo", whatsappOptOutAt: null },
    ]);
    await expect(findUserByPhone("+393331234567")).resolves.toMatchObject({ id: "primo" });
  });

  it("revoca: basta un account con STOP per non scrivere a quel numero", async () => {
    givenUsers([
      { id: "a", whatsappOptOutAt: null },
      { id: "b", whatsappOptOutAt: stopped },
    ]);
    await expect(isPhoneOptedOut("+393331234567")).resolves.toBe(true);
  });

  it("revoca: nessun account con STOP → si può scrivere", async () => {
    givenUsers([{ id: "a", whatsappOptOutAt: null }]);
    await expect(isPhoneOptedOut("+393331234567")).resolves.toBe(false);
  });
});

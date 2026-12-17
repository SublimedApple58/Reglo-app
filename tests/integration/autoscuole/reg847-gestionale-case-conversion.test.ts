/**
 * REG-847 — accendere il modulo «Gestionale» dal backoffice converte le
 * pratiche dell'autoscuola; a modulo spento (o per un consorzio) niente.
 * REG-872 — salvataggio e conversione in una transazione; la data della
 * prima accensione (`gestionaleSince`) la scrive il server, una volta sola.
 */
const companyService = {
  findFirst: jest.fn(),
  update: jest.fn(async () => ({})),
  create: jest.fn(async () => ({})),
};
/** Le chiamate alla transazione: il salvataggio deve passare dal client `tx`. */
const transactions: unknown[] = [];
const tx = { companyService };
jest.mock("@/db/prisma", () => ({
  prisma: {
    companyService: {},
    $transaction: jest.fn(async (fn: (client: unknown) => Promise<unknown>, options: unknown) => {
      transactions.push(options);
      return fn(tx);
    }),
  },
}));
const invalidate = jest.fn(async (..._args: unknown[]) => undefined);
jest.mock("@/lib/utils", () => ({ formatError: (e: unknown) => (e instanceof Error ? e.message : String(e)) }));
jest.mock("@/lib/auth-guard", () => ({ requireGlobalAdmin: jest.fn(async () => ({})) }));
jest.mock("@/auth", () => ({ signIn: jest.fn() }));
jest.mock("@/lib/twilio", () => ({ getTwilioClient: jest.fn(), VOICE_WEBHOOK_BASE_URL: "" }));
jest.mock("@/lib/telnyx", () => ({ telnyxFetch: jest.fn(), TELNYX_WEBHOOK_BASE_URL: "" }));
jest.mock("@/lib/impersonation-grant", () => ({ signImpersonationGrant: jest.fn() }));
jest.mock("@/lib/backoffice-auth", () => ({ getBackofficeIdentity: jest.fn() }));
jest.mock("@/lib/autoscuole/maintenance", () => ({}));
jest.mock("@/lib/autoscuole/cache", () => ({
  AUTOSCUOLE_CACHE_SEGMENTS: { SETTINGS: "settings" },
  invalidateAutoscuoleCache: (...args: unknown[]) => invalidate(...args),
}));
const convertCompanyCases = jest.fn(async (..._args: unknown[]) => ({ linked: 1, converted: 1, created: 0 }));
jest.mock("@/lib/autoscuole/case-conversion", () => ({
  convertCompanyCases: (...args: unknown[]) => convertCompanyCases(...args),
}));

import { updateCompanyService } from "@/lib/actions/backoffice.actions";

const COMPANY = "2473cba9-6b1a-4d53-a856-edf029a2ff49";

const save = (limits: Record<string, unknown>, saved: Record<string, unknown> = limits) => {
  companyService.findFirst.mockResolvedValue({ id: "s1", limits: saved });
  return updateCompanyService({
    companyId: COMPANY,
    serviceKey: "AUTOSCUOLE",
    status: "active",
    limits: limits as never,
  });
};

describe("backoffice: modulo «Gestionale» e pratiche (REG-847)", () => {
  beforeEach(() => {
    convertCompanyCases.mockClear();
    companyService.update.mockClear();
    invalidate.mockClear();
    transactions.length = 0;
  });

  const savedLimits = () =>
    (companyService.update.mock.calls.at(-1) as unknown as [{ data: { limits: Record<string, unknown> } }])[0].data.limits;

  it("acceso → conversione delle pratiche di quell'autoscuola", async () => {
    await expect(save({ gestionaleEnabled: true })).resolves.toEqual({ success: true });
    expect(convertCompanyCases).toHaveBeenCalledWith(expect.anything(), COMPANY);
  });

  it("spento, o consorzio: nessuna conversione", async () => {
    await save({ gestionaleEnabled: false });
    await save({});
    await save({ gestionaleEnabled: true, accountKind: "consorzio" });
    expect(convertCompanyCases).not.toHaveBeenCalled();
  });

  it("conversione fallita: il salvataggio lo dice (risalvare la riprova)", async () => {
    convertCompanyCases.mockRejectedValueOnce(new Error("boom"));
    const res = await save({ gestionaleEnabled: true });
    expect(res.success).toBe(false);
  });

  it("REG-872: salvataggio e conversione nella stessa transazione, cache dopo", async () => {
    await save({ gestionaleEnabled: true });
    expect(transactions).toHaveLength(1);
    expect(convertCompanyCases).toHaveBeenCalledWith(tx, COMPANY);
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("REG-872: conversione fallita → niente cache invalidata, il salvataggio lo dice", async () => {
    convertCompanyCases.mockRejectedValueOnce(new Error("boom"));
    const res = await save({ gestionaleEnabled: true });
    expect(res).toEqual({ success: false, message: "boom" });
    expect(invalidate).not.toHaveBeenCalled();
  });

  describe("REG-872: data della prima accensione", () => {
    it("prima accensione: la scrive il server, ora", async () => {
      const before = Date.now();
      await save({ gestionaleEnabled: true }, { gestionaleEnabled: false });
      const since = Date.parse(savedLimits().gestionaleSince as string);
      expect(since).toBeGreaterThanOrEqual(before);
    });

    it("già scritta: resta quella, anche se il form ne manda un'altra o il modulo si spegne", async () => {
      const saved = { gestionaleEnabled: true, gestionaleSince: "2026-12-15T09:00:00.000Z" };
      await save({ gestionaleEnabled: true, gestionaleSince: "2030-01-01T00:00:00.000Z" }, saved);
      expect(savedLimits().gestionaleSince).toBe("2026-12-15T09:00:00.000Z");
      await save({ gestionaleEnabled: false }, saved);
      expect(savedLimits().gestionaleSince).toBe("2026-12-15T09:00:00.000Z");
    });

    it("accesa prima del REG-872 (senza data): riceve l'8/12, non il giorno del salvataggio", async () => {
      await save({ gestionaleEnabled: true }, { gestionaleEnabled: true });
      expect(savedLimits().gestionaleSince).toBe("2026-12-07T23:00:00.000Z");
    });

    it("mai acceso: nessuna data", async () => {
      await save({ gestionaleEnabled: false }, {});
      expect(savedLimits()).not.toHaveProperty("gestionaleSince");
    });
  });

  it("REG-872: la scelta sui già iscritti si salva; valori diversi rifiutati", async () => {
    await save({ gestionaleEnabled: true, gestionaleExistingStudents: "dossier" });
    expect(savedLimits().gestionaleExistingStudents).toBe("dossier");
    const res = await save({ gestionaleEnabled: true, gestionaleExistingStudents: "tutti" });
    expect(res.success).toBe(false);
  });
});

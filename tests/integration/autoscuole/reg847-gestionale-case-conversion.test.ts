/**
 * REG-847 — accendere il modulo «Gestionale» dal backoffice converte le
 * pratiche dell'autoscuola; a modulo spento (o per un consorzio) niente.
 */
const companyService = {
  findFirst: jest.fn(),
  update: jest.fn(async () => ({})),
  create: jest.fn(async () => ({})),
};
jest.mock("@/db/prisma", () => ({ prisma: { companyService } }));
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
  invalidateAutoscuoleCache: jest.fn(async () => undefined),
}));
const convertCompanyCases = jest.fn(async (..._args: unknown[]) => ({ linked: 1, converted: 1, created: 0 }));
jest.mock("@/lib/autoscuole/case-conversion", () => ({
  convertCompanyCases: (...args: unknown[]) => convertCompanyCases(...args),
}));

import { updateCompanyService } from "@/lib/actions/backoffice.actions";

const COMPANY = "2473cba9-6b1a-4d53-a856-edf029a2ff49";

const save = (limits: Record<string, unknown>) => {
  companyService.findFirst.mockResolvedValue({ id: "s1", limits });
  return updateCompanyService({
    companyId: COMPANY,
    serviceKey: "AUTOSCUOLE",
    status: "active",
    limits: limits as never,
  });
};

describe("backoffice: modulo «Gestionale» e pratiche (REG-847)", () => {
  beforeEach(() => convertCompanyCases.mockClear());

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
});

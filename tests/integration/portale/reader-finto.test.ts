/**
 * REG-882 O2: il lettore vero contro il Portale FINTO (tests/helpers/portale).
 * Niente DB (deps finte), niente Internet.
 */
import { runPortaleReader, type PortaleReaderDeps, type PortalePinResult } from "@/lib/portale/reader";
import { addTables, emptyReading, summarizeReading } from "@/lib/portale/reading/collect";
import { TABLE_EXTRACTOR, parseExamRequests } from "@/lib/portale/reading/parse";

import { FINTO_PIN, startPortaleFinto, type LoginScenario, type PinScenario, type PortaleFinto } from "../../helpers/portale/portale-finto";

jest.setTimeout(60_000);

function fakeDeps() {
  const checks: { ok: boolean; error: string | null }[] = [];
  const deps = {
    getStatus: async () => ({ configured: true, consent: { textVersion: "t", acceptedAt: "", acceptedByName: null }, lastCheckOk: null }),
    loadSecret: async () => ({ username: "UTENTE", password: "segreta" }),
    recordCheck: async (_c: string, ok: boolean, error: string | null) => {
      checks.push({ ok, error });
    },
  } as unknown as PortaleReaderDeps;
  return { deps, checks };
}

let finto: PortaleFinto | null = null;
afterEach(async () => {
  await finto?.close();
  finto = null;
});

async function giro(login: LoginScenario, pin: PinScenario = "ok", pinValue: string | null = FINTO_PIN) {
  finto = await startPortaleFinto({ login, pin });
  const { deps, checks } = fakeDeps();
  let pinResult: PortalePinResult | null = null;
  let tables: { headers: string[]; rows: string[][] }[] = [];
  let permits = 0;
  const res = await runPortaleReader({
    companyId: "c",
    mode: "login",
    origin: finto.origin,
    deps,
    screenshots: false,
    authWaitMs: 3_000,
    pinProvider: () => pinValue,
    takeDispatchPermit: () => (permits-- > 0),
    afterLogin: async (page, helpers) => {
      await page.click("text=Accesso ai servizi");
      await page.waitForLoadState("load");
      permits = 1;
      await page.click("text=Richiesta patenti");
      await page.waitForSelector("input[name='loginView.pin']");
      pinResult = await helpers.submitPin(page);
      if (!pinResult.ok) return;
      tables = await page.evaluate(TABLE_EXTRACTOR);
    },
  });
  return { res, checks, pinResult: pinResult as PortalePinResult | null, tables, hits: finto.hits };
}

const posts = (hits: string[], path: string) => hits.filter((h) => h === `POST ${path}`).length;

describe("lettore contro il Portale finto", () => {
  it("login, PIN, tabella delle richieste: un solo invio per form, i POST dell'app bloccati, colonna sanitaria mai letta", async () => {
    const { res, checks, pinResult, tables, hits } = await giro("ok");
    expect(res.outcome).toBe("logged-in");
    expect(pinResult?.outcome).toBe("pin-ok");
    expect(checks).toEqual([{ ok: true, error: null }]);
    expect(posts(hits, "/SSO/SSOLogin/Login_initAction.action")).toBe(1);
    expect(posts(hits, "/SSO/SSOLogin/Pin_executePinValidation.action")).toBe(1);
    expect(posts(hits, "/RichiestaPatenti/salvaBozza.action")).toBe(0);
    expect(res.blockedRequests.some((b) => b.includes("salvaBozza"))).toBe(true);
    const rows = parseExamRequests(tables[0]);
    expect(rows.map((r) => r.status)).toEqual(["ATTIVO", "DA_PAGARE", "PAGAMENTO_DA_RIPETERE"]);
    expect(JSON.stringify(rows)).not.toContain("SEGRETO-SANITARIO");
    const summary = summarizeReading(addTables(emptyReading(new Date().toISOString()), tables), (h) => h);
    expect(summary).toMatchObject({ requests: 3, requestsByStatus: { ATTIVO: 1, DA_PAGARE: 1, PAGAMENTO_DA_RIPETERE: 1 }, unknownTables: [] });
  });

  it.each([
    ["wrong", "credentials-rejected"],
    ["locked", "account-locked"],
    ["expired", "password-expired"],
    ["hang", "login-timeout"],
  ] as const)("login %s → %s, registrato e fermo", async (scenario, outcome) => {
    const { res, checks, pinResult, hits } = await giro(scenario);
    expect(res.outcome).toBe(outcome);
    expect(checks).toHaveLength(1);
    expect(checks[0].ok).toBe(false);
    expect(pinResult).toBeNull();
    expect(posts(hits, "/SSO/SSOLogin/Login_initAction.action")).toBe(1);
  });

  it.each([["system-error"], ["down-500"]] as const)("login %s (guasto del Portale): fermo SENZA segno di accesso fallito, si può riprovare", async (scenario) => {
    const { res, checks, pinResult, hits } = await giro(scenario);
    expect(res.outcome).toBe("portal-system-error");
    expect(checks).toHaveLength(0);
    expect(pinResult).toBeNull();
    expect(posts(hits, "/SSO/SSOLogin/Login_initAction.action")).toBe(1);
  });

  it("firewall al login: fermo senza registrare un accesso fallito", async () => {
    const { res, checks } = await giro("firewall");
    expect(res.outcome).toBe("firewall-blocked");
    expect(checks).toHaveLength(0);
  });

  it.each([
    ["wrong", "pin-rejected"],
    ["locked", "pin-locked"],
    ["hang", "pin-timeout"],
  ] as const)("PIN %s → %s, un solo invio", async (scenario, outcome) => {
    const { pinResult, checks, hits, tables } = await giro("ok", scenario);
    expect(pinResult?.outcome).toBe(outcome);
    expect(checks.at(-1)?.ok).toBe(false);
    expect(posts(hits, "/SSO/SSOLogin/Pin_executePinValidation.action")).toBe(1);
    expect(tables).toEqual([]);
  });

  it("senza PIN disponibile il form non parte", async () => {
    const { pinResult, hits } = await giro("ok", "ok", null);
    expect(pinResult?.outcome).toBe("pin-unavailable");
    expect(posts(hits, "/SSO/SSOLogin/Pin_executePinValidation.action")).toBe(0);
  });
});

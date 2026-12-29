/**
 * REG-882 — sessione persistente e coda per autoscuola contro il Portale FINTO
 * (sessioni a cookie con scadenza). Niente DB, niente Internet.
 */
import type { PortaleReaderDeps } from "@/lib/portale/reader";
import { closeAllPortaleSessions, memoryStore, PortaleSession, portaleSessionFor } from "@/lib/portale/session";

import { FINTO_PIN, startPortaleFinto, type PortaleFinto } from "../../helpers/portale/portale-finto";

jest.setTimeout(90_000);

let lastCheck: boolean | null = null;
const deps = {
  getStatus: async () => ({ configured: true, consent: { textVersion: "t", acceptedAt: "", acceptedByName: null }, lastCheckOk: lastCheck }),
  loadSecret: async () => ({ username: "UTENTE", password: "segreta" }),
  recordCheck: async (_c: string, ok: boolean) => void (lastCheck = ok),
} as unknown as PortaleReaderDeps;

let finto: PortaleFinto | null = null;
const opened: PortaleSession[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((s) => s.close()));
  await closeAllPortaleSessions();
  await finto?.close();
  finto = null;
  lastCheck = null;
});

async function setup(over: Partial<ConstructorParameters<typeof PortaleSession>[0]> = {}, sc = {}) {
  finto = await startPortaleFinto({ login: "ok", pin: "ok", ...sc });
  const store = memoryStore();
  let clock = 0;
  const s = new PortaleSession({ companyId: "c1", origin: finto.origin, deps, store, authWaitMs: 3_000, screenshots: false, pinProvider: () => FINTO_PIN, now: () => clock, ...over });
  opened.push(s);
  return { s, store, f: finto, tick: (ms: number) => (clock += ms) };
}

const leggiServizi = async (page: import("@playwright/test").Page) => (await page.title()) as string;

describe("sessione persistente", () => {
  it("un login, poi le operazioni riusano la sessione; il controllo entra nell'app (un passaggio SSO), nessun altro POST", async () => {
    const { s, f, store } = await setup();
    const a = await s.run("uno", leggiServizi);
    const b = await s.run("due", leggiServizi);
    const c = await s.run("tre", leggiServizi);
    expect([a.login, b.login, c.login]).toEqual(["fatto", "riusata", "riusata"]);
    expect(f.logins()).toBe(1);
    expect(b.probe?.state).toBe("viva");
    expect(store.data.get("c1")?.servicesUrl).toMatch(/accesso-ai-servizi$/);
    // Oltre al login, solo il passaggio SSO del controllo nell'app (uno per controllo); mai il PIN.
    expect(f.hits.filter((h) => h.startsWith("POST "))).toEqual([
      "POST /SSO/SSOLogin/Login_initAction.action",
      "POST /SSO/SSOLogin/DispatcherEntry_executeDispatch.action",
      "POST /SSO/SSOLogin/DispatcherEntry_executeDispatch.action",
    ]);
    expect(b.probe).toMatchObject({ state: "viva", app: "pin" });
  });

  it("sessione scaduta: UN login e si prosegue; scaduta di nuovo subito: stop, niente raffiche", async () => {
    const { s, f, tick } = await setup();
    await s.run("uno", leggiServizi);
    tick(30 * 60_000);
    f.expireSessions();
    const dopo = await s.run("due", leggiServizi);
    expect(dopo).toMatchObject({ ok: true, login: "fatto", probe: { state: "scaduta" } });
    expect(f.logins()).toBe(2);
    tick(60_000);
    f.expireSessions();
    const raffica = await s.run("tre", leggiServizi);
    expect(raffica.ok).toBe(false);
    expect(raffica.error).toMatch(/raffiche/);
    expect(f.logins()).toBe(2);
    expect((await s.run("quattro", leggiServizi)).login).toBe("nessuno");
  });

  it("scadenza vera per inattività del Portale finto, letta dal controllo leggero", async () => {
    const { s, f } = await setup({}, { sessionIdleMs: 2_500 });
    await s.run("uno", leggiServizi);
    expect((await s.probe()).state).toBe("viva");
    await new Promise((r) => setTimeout(r, 3_200));
    expect((await s.probe()).state).toBe("scaduta");
    expect(f.logins()).toBe(1);
  });

  it("la sessione salvata si riprende in un browser nuovo (processo ripartito) senza login", async () => {
    const { s, f, store } = await setup();
    await s.run("uno", leggiServizi);
    await s.close();
    const s2 = new PortaleSession({ companyId: "c1", origin: f.origin, deps, store, authWaitMs: 3_000, screenshots: false, now: () => 0 });
    opened.push(s2);
    const r = await s2.run("dopo il riavvio", leggiServizi);
    expect(r.login).toBe("riusata");
    expect(f.logins()).toBe(1);
  });

  it("coda: operazioni lanciate insieme passano una alla volta e fanno un solo login", async () => {
    const { s, f } = await setup();
    const order: string[] = [];
    const op = (n: string) => async () => {
      order.push(`inizio ${n}`);
      await new Promise((r) => setTimeout(r, 50));
      order.push(`fine ${n}`);
    };
    const rs = await Promise.all([s.run("a", op("a")), s.run("b", op("b")), s.run("c", op("c"))]);
    expect(order).toEqual(["inizio a", "fine a", "inizio b", "fine b", "inizio c", "fine c"]);
    expect(rs.map((r) => r.login)).toEqual(["fatto", "riusata", "riusata"]);
    expect(f.logins()).toBe(1);
  });

  it("una sessione per autoscuola nello stesso processo", async () => {
    finto = await startPortaleFinto({ login: "ok" });
    const o = { origin: finto.origin, deps, store: memoryStore(), authWaitMs: 3_000, screenshots: false };
    expect(portaleSessionFor({ companyId: "x", ...o })).toBe(portaleSessionFor({ companyId: "x", ...o }));
    expect(portaleSessionFor({ companyId: "x", ...o })).not.toBe(portaleSessionFor({ companyId: "y", ...o }));
  });

  it("login rifiutato: sessione ferma, nessun altro tentativo", async () => {
    const { s, f } = await setup({}, { login: "wrong" });
    const r = await s.run("uno", leggiServizi);
    expect(r).toMatchObject({ ok: false, login: "fatto", loginOutcome: "credentials-rejected" });
    expect((await s.run("due", leggiServizi)).login).toBe("nessuno");
    expect(f.logins()).toBe(1);
  });

  it("PIN rimandato solo quando il Portale lo chiede", async () => {
    const { s, f } = await setup();
    const entra = async (page: import("@playwright/test").Page, h: import("@/lib/portale/reader").PortaleAfterLoginHelpers) => {
      await page.goto(`${f.origin}/sso-entra-patenti`);
      await page.waitForLoadState("load");
      if (await page.$("input[name='loginView.pin']")) return (await h.submitPin(page)).outcome;
      return "senza PIN";
    };
    const dispatch = { takeDispatchPermit: () => true };
    Object.assign((s as unknown as { opts: object }).opts, dispatch);
    expect((await s.run("patenti", entra)).value).toBe("pin-ok");
    expect((await s.run("patenti di nuovo", entra)).value).toBe("senza PIN");
    expect(f.hits.filter((h) => h === "POST /SSO/SSOLogin/Pin_executePinValidation.action")).toHaveLength(1);
  });
});

describe("controllo affidabile: SSO viva ≠ app utilizzabili (Portale vero 23/12 18:56)", () => {
  it("il vecchio controllo leggero dice «viva» con le app scadute, quello nuovo «app-scaduta»", async () => {
    const { s, f, store } = await setup();
    await s.run("uno", leggiServizi);
    f.expireApps();
    // Stessa sessione salvata, in un secondo browser col vecchio controllo (solo la pagina dei servizi).
    const leggero = new PortaleSession({ companyId: "c1", origin: f.origin, deps, store, screenshots: false, app: null });
    opened.push(leggero);
    expect(await leggero.probe()).toMatchObject({ state: "viva" });
    expect(await s.probe()).toMatchObject({ state: "app-scaduta", message: expect.stringMatching(/home pubblica/) });
  });

  it("app scadute, il rientro funziona: nessun login", async () => {
    const { s, f } = await setup();
    await s.run("uno", leggiServizi);
    f.expireApps(1);
    const r = await s.run("due", leggiServizi);
    expect(r).toMatchObject({ ok: true, login: "riusata", probe: { state: "viva" }, rientro: "viva" });
    expect(f.logins()).toBe(1);
  });

  it("app scadute anche al rientro: UN login e si prosegue", async () => {
    const { s, f, tick } = await setup();
    await s.run("uno", leggiServizi);
    tick(30 * 60_000);
    f.expireApps();
    const r = await s.run("due", leggiServizi);
    expect(r).toMatchObject({ ok: true, login: "fatto", probe: { state: "app-scaduta" }, rientro: "app-scaduta" });
    expect(f.logins()).toBe(2);
  });

  it("app scadute e niente login permesso: si ferma dopo il rientro, nessun login", async () => {
    const { s, f } = await setup();
    await s.run("uno", leggiServizi);
    f.expireApps();
    const r = await s.run("due", leggiServizi, { noLogin: true });
    expect(r).toMatchObject({ ok: false, login: "nessuno", rientro: "app-scaduta", error: expect.stringMatching(/App scadute/) });
    expect(f.logins()).toBe(1);
  });

  it("app scadute subito dopo un login: niente secondo login (mai raffiche)", async () => {
    const { s, f } = await setup();
    await s.run("uno", leggiServizi);
    f.expireApps();
    const r = await s.run("due", leggiServizi);
    expect(r).toMatchObject({ ok: false, login: "nessuno", error: expect.stringMatching(/raffiche/) });
    expect(f.logins()).toBe(1);
  });
});


/**
 * REG-882 — worker del Portale (fase 1) contro il Portale FINTO: endpoint
 * interno autenticato, coda per autoscuola, salute con ingresso nelle app.
 * Niente DB, niente Internet.
 */
import http from "http";
import type { AddressInfo } from "net";

import type { PortaleReaderDeps } from "@/lib/portale/reader";
import { memoryStore } from "@/lib/portale/session";
import { createPortaleRuntime } from "@/lib/portale/worker/runtime";
import { createPortaleWorker } from "@/lib/portale/worker/server";

import { FINTO_PIN, startPortaleFinto, type PortaleFinto } from "../../helpers/portale/portale-finto";

jest.setTimeout(120_000);

const TOKEN = "t".repeat(40);
let lastCheck: boolean | null = null;
const deps = {
  getStatus: async () => ({ configured: true, consent: { textVersion: "t", acceptedAt: "", acceptedByName: null }, lastCheckOk: lastCheck }),
  loadSecret: async () => ({ username: "UTENTE", password: "segreta", pin: FINTO_PIN }),
  recordCheck: async (_c: string, ok: boolean) => void (lastCheck = ok),
} as unknown as PortaleReaderDeps;

let finto: PortaleFinto | null = null;
let server: http.Server | null = null;
let runtime: ReturnType<typeof createPortaleRuntime> | null = null;
let base = "";

async function setup(sc: Parameters<typeof startPortaleFinto>[0] = { login: "ok", pin: "ok", supe: "patenti-menu" }) {
  finto = await startPortaleFinto(sc);
  runtime = createPortaleRuntime({ store: memoryStore(), origin: finto.origin, deps, authWaitMs: 3_000, pause: async () => undefined, today: () => new Date("2027-01-02T10:00:00Z") });
  const w = createPortaleWorker({ token: TOKEN, ...runtime });
  server = http.createServer((req, res) => void w.handler(req, res));
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return finto;
}

afterEach(async () => {
  await runtime?.closeAll();
  await new Promise((r) => (server ? server.close(r) : r(null)));
  await finto?.close();
  finto = null;
  server = null;
  runtime = null;
  lastCheck = null;
});

const call = async (method: string, path: string, body?: unknown, token: string | null = TOKEN) => {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
};

const waitJob = async (id: string) => {
  for (let i = 0; i < 300; i++) {
    const r = await call("GET", `/lavori/${id}`);
    if (r.json.finito) return r.json;
    await new Promise((x) => setTimeout(x, 200));
  }
  throw new Error("lavoro non finito");
};

describe("worker del Portale (solo finto)", () => {
  it("token: /salute aperta e senza dati, tutto il resto chiede il token giusto", async () => {
    await setup();
    expect(await call("GET", "/salute", undefined, null)).toEqual({ status: 200, json: { ok: true } });
    expect((await call("GET", "/stato", undefined, null)).status).toBe(401);
    expect((await call("GET", "/stato", undefined, "x".repeat(40))).status).toBe(401);
    expect((await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" }, null)).status).toBe(401);
    expect((await call("GET", "/stato")).status).toBe(200);
    expect(() => createPortaleWorker({ token: "corto", ...runtime! })).toThrow(/32/);
  });

  it("input non valido: 400, nessun lavoro", async () => {
    const f = await setup();
    expect((await call("POST", "/lavori", { companyId: "../x", tipo: "lettura" })).status).toBe(400);
    expect((await call("POST", "/lavori", { companyId: "c1", tipo: "prenota" })).status).toBe(400);
    expect((await call("POST", "/salute/portale", { companyId: "" })).status).toBe(400);
    expect(f.hits).toHaveLength(0);
  });

  it("due letture insieme per la stessa autoscuola: in fila, UN login, esito di soli numeri", async () => {
    const f = await setup();
    const a = await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" });
    const b = await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" });
    expect([a.status, b.status]).toEqual([202, 202]);
    const [ja, jb] = [await waitJob(a.json.id as string), await waitJob(b.json.id as string)];
    expect([ja.stato, jb.stato]).toEqual(["fatto", "fatto"]);
    expect((ja.esito as { login: string }).login).toBe("fatto");
    expect((jb.esito as { login: string }).login).toBe("riusata");
    expect(f.logins()).toBe(1);
    expect((ja.esito as { riepilogo: Record<string, unknown> }).riepilogo).toMatchObject({ examSessions: 2, candidates: 4 });
    const out = JSON.stringify([ja, jb]);
    for (const v of ["ESEMPIO", "XMPNUO80A01L219X", FINTO_PIN, "segreta"]) expect(out).not.toContain(v);
  });

  it("autoscuole diverse: sessioni e login separati", async () => {
    const f = await setup();
    const a = await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" });
    const b = await call("POST", "/lavori", { companyId: "c2", tipo: "lettura" });
    await waitJob(a.json.id as string);
    await waitJob(b.json.id as string);
    expect(f.logins()).toBe(2);
    const stato = await call("GET", "/stato");
    expect((stato.json.sessioni as { companyId: string }[]).map((x) => x.companyId).sort()).toEqual(["c1", "c2"]);
  });

  it("salute del Portale: entra nell'app; con le app scadute lo dice (la vecchia GET avrebbe detto «viva»)", async () => {
    const f = await setup();
    expect((await call("POST", "/salute/portale", { companyId: "c1" })).json).toMatchObject({ stato: "nessuna" });
    await waitJob((await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" })).json.id as string);
    expect((await call("POST", "/salute/portale", { companyId: "c1" })).json).toMatchObject({ stato: "viva", app: "entrata" });
    f.expireApps();
    expect((await call("POST", "/salute/portale", { companyId: "c1" })).json).toMatchObject({ stato: "app-scaduta" });
    expect(f.logins()).toBe(1);
  });

  it("login rifiutato: lavoro fermo, sessione ferma; riparte solo a mano", async () => {
    const f = await setup({ login: "wrong", pin: "ok", supe: "patenti-menu" });
    const j = await waitJob((await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" })).json.id as string);
    expect(j.stato).toBe("fermo");
    const again = await waitJob((await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" })).json.id as string);
    expect(again.stato).toBe("fermo");
    expect(f.logins()).toBe(1);
    expect((await call("POST", "/sessioni/c1/riparti")).status).toBe(200);
    expect((await call("GET", "/stato")).json.sessioni).toEqual([]);
  });
});

/**
 * REG-882 — worker del Portale (fase 1) contro il Portale FINTO: endpoint
 * interno autenticato, coda per autoscuola, salute con ingresso nelle app.
 * Niente DB, niente Internet.
 */
import crypto from "crypto";
import fs from "fs";
import http from "http";
import type { AddressInfo } from "net";
import os from "os";
import path from "path";

import type { PortaleReaderDeps } from "@/lib/portale/reader";
import { memoryStore, type PortaleSessionStore } from "@/lib/portale/session";
import { createPortaleRuntime } from "@/lib/portale/worker/runtime";
import { createPortaleWorker } from "@/lib/portale/worker/server";
import { encryptedFileStore } from "@/lib/portale/worker/session-store";

import { FINTO_PIN, startPortaleFinto, type PortaleFinto } from "../../helpers/portale/portale-finto";

jest.setTimeout(120_000);

const TOKEN = "t".repeat(40);
let lastCheck: boolean | null = null;
/** false = consenso revocato in Reglo (credenziali e consenso spariti). */
let consentOk = true;
const deps = {
  getStatus: async () =>
    consentOk
      ? { configured: true, consent: { textVersion: "t", acceptedAt: "", acceptedByName: null }, lastCheckOk: lastCheck }
      : { configured: false, consent: null, lastCheckOk: null },
  loadSecret: async () => ({ username: "UTENTE", password: "segreta", pin: FINTO_PIN }),
  recordCheck: async (_c: string, ok: boolean) => void (lastCheck = ok),
} as unknown as PortaleReaderDeps;

let finto: PortaleFinto | null = null;
let server: http.Server | null = null;
let runtime: ReturnType<typeof createPortaleRuntime> | null = null;
let base = "";

const SC = { login: "ok", pin: "ok", supe: "patenti-menu" } as const;

type WorkerExtra = { letturaIntervalMs?: number; now?: () => number };

async function setup(sc: Parameters<typeof startPortaleFinto>[0] = SC, store: PortaleSessionStore = memoryStore(), extra: WorkerExtra = {}) {
  finto = await startPortaleFinto(sc);
  return listen(store, extra);
}

/** Avvia (o RIAVVIA, sullo stesso Portale finto) il worker con questo store. Intervallo fra letture spento salvo dove si prova. */
async function listen(store: PortaleSessionStore, extra: WorkerExtra = {}) {
  runtime = createPortaleRuntime({ store, origin: finto!.origin, deps, authWaitMs: 3_000, pause: async () => undefined, today: () => new Date("2027-01-02T10:00:00Z") });
  const w = createPortaleWorker({ token: TOKEN, ...runtime, letturaIntervalMs: 0, ...extra });
  server = http.createServer((req, res) => void w.handler(req, res));
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return finto!;
}

/** Spegne il worker (sessioni e browser chiusi) lasciando acceso il Portale finto. */
async function stopWorker() {
  await runtime?.closeAll();
  await new Promise((r) => (server ? server.close(r) : r(null)));
  server = null;
  runtime = null;
}

afterEach(async () => {
  await stopWorker();
  await finto?.close();
  finto = null;
  lastCheck = null;
  consentOk = true;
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

  it("due letture insieme per la stessa autoscuola: la seconda è la stessa (niente doppioni)", async () => {
    const f = await setup();
    const a = await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" });
    const b = await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" });
    expect([a.status, b.status]).toEqual([202, 202]);
    expect(b.json).toEqual({ id: a.json.id, giaInCoda: true });
    await waitJob(a.json.id as string);
    expect(f.logins()).toBe(1);
  });

  it("due letture una dopo l'altra: in fila, UN login, esito di soli numeri", async () => {
    const f = await setup();
    const a = await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" });
    const ja = await waitJob(a.json.id as string);
    const b = await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" });
    expect([a.status, b.status]).toEqual([202, 202]);
    const jb = await waitJob(b.json.id as string);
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

  it("sessione cifrata su file: dopo il riavvio del worker la sessione si riusa, nel file niente cookie in chiaro", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reglo-portale-sessioni-"));
    try {
      const key = crypto.randomBytes(32);
      const f = await setup(SC, encryptedFileStore(dir, { key }));
      const j1 = await waitJob((await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" })).json.id as string);
      expect((j1.esito as { login: string }).login).toBe("fatto");
      const file = path.join(dir, "c1.sessione");
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
      expect(fs.readdirSync(dir)).toEqual(["c1.sessione"]);
      const raw = fs.readFileSync(file, "utf8");
      for (const v of ["FINTOSESS", "cookies", "127.0.0.1", "servicesUrl"]) expect(raw).not.toContain(v);

      // Riavvio del worker con la stessa chiave: nessun login.
      await stopWorker();
      await listen(encryptedFileStore(dir, { key }));
      const j2 = await waitJob((await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" })).json.id as string);
      expect(j2.stato).toBe("fatto");
      expect((j2.esito as { login: string }).login).toBe("riusata");
      expect(f.logins()).toBe(1);

      // Riavvio con un'altra chiave: lo stato non si apre = nessuna sessione, UN login.
      await stopWorker();
      await listen(encryptedFileStore(dir, { key: crypto.randomBytes(32) }));
      const j3 = await waitJob((await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" })).json.id as string);
      expect((j3.esito as { login: string }).login).toBe("fatto");
      expect(f.logins()).toBe(2);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("lettura troppo ravvicinata: 429 col tempo d'attesa, nessun accesso al Portale; il controllo resta libero", async () => {
    let t = 1_000_000;
    const f = await setup(SC, memoryStore(), { letturaIntervalMs: 15 * 60_000, now: () => t });
    await waitJob((await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" })).json.id as string);
    const hits = f.hits.length;
    t += 5 * 60_000;
    const r = await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" });
    expect(r.status).toBe(429);
    expect(r.json.riprovaTraSec).toBe(600);
    expect(f.hits.length).toBe(hits);
    // Altra autoscuola: libera.
    expect((await call("POST", "/lavori", { companyId: "c2", tipo: "lettura" })).status).toBe(202);
    t += 10 * 60_000;
    expect((await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" })).status).toBe(202);
  });

  it("chiudi (revoca o «Togli credenziali»): sessione chiusa e stato cancellato; la lettura dopo rifà UN login", async () => {
    const store = memoryStore();
    const f = await setup(SC, store);
    await waitJob((await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" })).json.id as string);
    expect(store.data.has("c1")).toBe(true);
    expect((await call("POST", "/sessioni/c1/chiudi", undefined, null)).status).toBe(401);
    expect((await call("POST", "/sessioni/c1/chiudi")).status).toBe(200);
    expect(store.data.has("c1")).toBe(false);
    expect((await call("GET", "/stato")).json.sessioni).toEqual([]);
    const j = await waitJob((await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" })).json.id as string);
    expect((j.esito as { login: string }).login).toBe("fatto");
    expect(f.logins()).toBe(2);
  });

  it("consenso revocato mentre il worker teneva la sessione: nessun cookie riusato, stato cancellato, Portale non toccato", async () => {
    const store = memoryStore();
    const f = await setup(SC, store);
    await waitJob((await call("POST", "/lavori", { companyId: "c1", tipo: "lettura" })).json.id as string);
    const hits = f.hits.length;
    consentOk = false;
    for (const tipo of ["lettura", "controllo"]) {
      const j = await waitJob((await call("POST", "/lavori", { companyId: "c1", tipo })).json.id as string);
      expect(j).toMatchObject({ stato: "fermo", esito: { stato: "senza-consenso" } });
    }
    expect(store.data.has("c1")).toBe(false);
    expect(f.hits.length).toBe(hits);
    expect(f.logins()).toBe(1);
  });
});

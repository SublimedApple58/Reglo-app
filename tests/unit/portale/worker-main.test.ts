/**
 * REG-882 — avvio del worker (fase 3): controlli delle variabili prima di
 * accendere qualcosa, PORTALE_ORIGIN solo loopback (Portale finto). Niente
 * browser, niente DB.
 */
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

import { portaleOriginFromEnv, startPortaleWorkerFromEnv } from "@/lib/portale/worker/main";

jest.mock("server-only", () => ({}));

const deps = {
  getStatus: async () => null,
  loadSecret: async () => null,
  recordCheck: async () => undefined,
} as never;

const key = () => crypto.randomBytes(32).toString("base64");

describe("avvio del worker", () => {
  let dir = "";
  beforeEach(() => void (dir = fs.mkdtempSync(path.join(os.tmpdir(), "reglo-worker-main-"))));
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const env = (extra: Record<string, string> = {}) => ({
    PORTALE_WORKER_TOKEN: "t".repeat(40),
    PORTALE_SESSION_KEY: key(),
    PORTALE_SESSION_STORE: "file",
    PORTALE_SESSION_DIR: path.join(dir, "sessioni"),
    PORTALE_CREDENTIALS_KEY: key(),
    DATABASE_URL: "postgresql://x@127.0.0.1:1/x",
    PORT: "0",
    HOST: "127.0.0.1",
    ...extra,
  });

  it("PORTALE_ORIGIN: vuota = Portale vero, loopback = finto, altro = non parte", () => {
    expect(portaleOriginFromEnv({})).toBeUndefined();
    expect(portaleOriginFromEnv({ PORTALE_ORIGIN: "http://127.0.0.1:3883/x" })).toBe("http://127.0.0.1:3883");
    expect(portaleOriginFromEnv({ PORTALE_ORIGIN: "http://localhost:3883" })).toBe("http://localhost:3883");
    for (const bad of ["https://www.ilportaledellautomobilista.it", "http://10.0.0.2:80", "https://127.0.0.1:3883", "boh"]) {
      expect(() => portaleOriginFromEnv({ PORTALE_ORIGIN: bad })).toThrow(/PORTALE_ORIGIN/);
    }
  });

  it.each([
    ["token mancante", { PORTALE_WORKER_TOKEN: "" }, /PORTALE_WORKER_TOKEN/],
    ["porta non valida", { PORT: "abc" }, /PORT/],
    ["chiave credenziali mancante", { PORTALE_CREDENTIALS_KEY: "" }, /PORTALE_CREDENTIALS_KEY/],
    ["chiave credenziali corta", { PORTALE_CREDENTIALS_KEY: "abc" }, /32 byte/],
    ["DB mancante", { DATABASE_URL: "" }, /DATABASE_URL/],
    ["chiave di sessione mancante", { PORTALE_SESSION_KEY: "" }, /PORTALE_SESSION_KEY/],
    ["store sconosciuto", { PORTALE_SESSION_STORE: "memoria" }, /PORTALE_SESSION_STORE/],
  ])("%s: non parte", async (_what, extra, reason) => {
    await expect(startPortaleWorkerFromEnv(env(extra as Record<string, string>), { log: () => undefined })).rejects.toThrow(reason);
  });

  it("parte, risponde a /salute e si chiude (due chiusure = una sola)", async () => {
    const w = await startPortaleWorkerFromEnv(env({ PORTALE_ORIGIN: "http://127.0.0.1:1" }), { deps, log: () => undefined });
    const res = await fetch(`http://127.0.0.1:${w.port}/salute`);
    expect(await res.json()).toEqual({ ok: true });
    expect((await fetch(`http://127.0.0.1:${w.port}/stato`)).status).toBe(401);
    await Promise.all([w.close(), w.close()]);
    expect(w.server.listening).toBe(false);
  });
});

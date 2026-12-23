/**
 * REG-882 — stato della sessione del Portale cifrato (worker, fase 2).
 * Niente DB: il backend DB è provato con una tabella finta in memoria.
 */
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

import type { PortaleSessionState } from "@/lib/portale/session";
import {
  encryptedDbStore,
  encryptedFileStore,
  openSessionState,
  sealSessionState,
  sessionKeyFromEnv,
  sessionStoreFromEnv,
  type PortaleSessionStateDelegate,
} from "@/lib/portale/worker/session-store";

const C1 = "11111111-1111-4111-8111-111111111111";
const C2 = "22222222-2222-4222-8222-222222222222";
const T0 = Date.parse("2026-12-23T18:00:00Z");

const state = (savedAt = new Date(T0).toISOString()): PortaleSessionState => ({
  storageState: { cookies: [{ name: "JSESSIONID", value: "SEGRETO-COOKIE", domain: "esempio.it", path: "/", expires: -1, httpOnly: true, secure: true, sameSite: "Lax" }], origins: [] },
  servicesUrl: "https://esempio.it/servizi",
  loginAt: new Date(T0).toISOString(),
  savedAt,
});

const b64 = () => crypto.randomBytes(32).toString("base64");

let dir = "";
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "reglo-sessione-test-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("cifratura dello stato", () => {
  const key = crypto.randomBytes(32);

  it("si apre con la stessa chiave e la stessa autoscuola, e non contiene nulla in chiaro", () => {
    const sealed = sealSessionState(key, C1, state());
    expect(JSON.stringify(sealed)).not.toMatch(/SEGRETO|JSESSIONID|esempio/);
    expect(openSessionState(key, C1, sealed)).toEqual(state());
  });

  it("non si apre con un'altra chiave, su un'altra autoscuola, se alterato o di versione ignota", () => {
    const sealed = sealSessionState(key, C1, state());
    expect(openSessionState(crypto.randomBytes(32), C1, sealed)).toBeNull();
    expect(openSessionState(key, C2, sealed)).toBeNull();
    const ct = Buffer.from(sealed.ct, "base64");
    ct[0] ^= 1;
    expect(openSessionState(key, C1, { ...sealed, ct: ct.toString("base64") })).toBeNull();
    expect(openSessionState(key, C1, { ...sealed, v: 2 })).toBeNull();
  });

  it("IV diverso a ogni salvataggio", () => {
    expect(sealSessionState(key, C1, state()).iv).not.toBe(sealSessionState(key, C1, state()).iv);
  });

  it("chiave: obbligatoria, 32 byte, diversa da quella delle credenziali", () => {
    expect(() => sessionKeyFromEnv({})).toThrow(/non impostata/);
    expect(() => sessionKeyFromEnv({ PORTALE_SESSION_KEY: Buffer.alloc(16).toString("base64") })).toThrow(/32 byte/);
    const k = b64();
    expect(() => sessionKeyFromEnv({ PORTALE_SESSION_KEY: k, PORTALE_CREDENTIALS_KEY: k })).toThrow(/diversa/);
    expect(sessionKeyFromEnv({ PORTALE_SESSION_KEY: k, PORTALE_CREDENTIALS_KEY: b64() })).toHaveLength(32);
  });
});

describe("store su file", () => {
  const key = crypto.randomBytes(32);

  it("salva cifrato (600, cartella 700), rilegge, cancella; nessun file temporaneo rimasto", async () => {
    const sub = path.join(dir, "sessioni");
    const s = encryptedFileStore(sub, { key, now: () => T0 });
    expect(await s.load(C1)).toBeNull();
    await s.save(C1, state());
    expect(fs.readdirSync(sub)).toEqual([`${C1}.sessione`]);
    expect(fs.statSync(sub).mode & 0o777).toBe(0o700);
    expect(fs.statSync(path.join(sub, `${C1}.sessione`)).mode & 0o777).toBe(0o600);
    expect(fs.readFileSync(path.join(sub, `${C1}.sessione`), "utf8")).not.toMatch(/SEGRETO|JSESSIONID|esempio/);
    expect(await s.load(C1)).toEqual(state());
    expect(await s.load(C2)).toBeNull();
    await s.clear(C1);
    expect(await s.load(C1)).toBeNull();
  });

  it("stato scaduto: non si usa e si cancella", async () => {
    const logs: string[] = [];
    let now = T0;
    const s = encryptedFileStore(dir, { key, now: () => now, maxAgeMs: 60_000, log: (l) => logs.push(l) });
    await s.save(C1, state());
    now = T0 + 61_000;
    expect(await s.load(C1)).toBeNull();
    expect(fs.readdirSync(dir)).toEqual([]);
    expect(logs).toEqual(["stato della sessione scaduto: cancellato"]);
  });

  it("file rovinato o chiave cambiata = nessuna sessione, senza eccezioni né contenuto nei log", async () => {
    const logs: string[] = [];
    await encryptedFileStore(dir, { key, now: () => T0 }).save(C1, state());
    const other = encryptedFileStore(dir, { key: crypto.randomBytes(32), now: () => T0, log: (l) => logs.push(l) });
    expect(await other.load(C1)).toBeNull();
    fs.writeFileSync(path.join(dir, `${C2}.sessione`), "non json");
    expect(await other.load(C2)).toBeNull();
    expect(logs).toEqual(["stato della sessione illeggibile: si considera assente"]);
  });

  it("rifiuta companyId che escono dalla cartella e cartelle relative", async () => {
    const s = encryptedFileStore(dir, { key });
    await expect(s.save("../fuori", state())).rejects.toThrow(/companyId/);
    await expect(s.load("a/b")).rejects.toThrow(/companyId/);
    expect(() => encryptedFileStore("relativa", { key })).toThrow(/assoluto/);
  });
});

describe("store su DB (tabella finta)", () => {
  const key = crypto.randomBytes(32);
  const fakeTable = () => {
    const rows = new Map<string, { ciphertext: string; iv: string; tag: string; keyVersion: number; savedAt: Date }>();
    const table: PortaleSessionStateDelegate = {
      findUnique: async ({ where }) => rows.get(where.companyId) ?? null,
      upsert: async ({ where, create, update }) => {
        const prev = rows.get(where.companyId);
        rows.set(where.companyId, prev ? { ...prev, ...update } : { ...create });
      },
      deleteMany: async ({ where }) => void rows.delete(where.companyId),
    };
    return { rows, table };
  };

  it("una riga cifrata per autoscuola; aggiornata, riletta, cancellata", async () => {
    const { rows, table } = fakeTable();
    const s = encryptedDbStore(table, { key, now: () => T0 });
    await s.save(C1, state());
    await s.save(C1, state(new Date(T0 + 1000).toISOString()));
    expect(rows.size).toBe(1);
    const row = rows.get(C1)!;
    expect(JSON.stringify(row)).not.toMatch(/SEGRETO|JSESSIONID|esempio/);
    expect(row.keyVersion).toBe(1);
    expect(row.savedAt.toISOString()).toBe(new Date(T0 + 1000).toISOString());
    expect((await s.load(C1))?.savedAt).toBe(new Date(T0 + 1000).toISOString());
    // una riga spostata su un'altra autoscuola non si apre
    rows.set(C2, row);
    expect(await s.load(C2)).toBeNull();
    await s.clear(C1);
    expect(await s.load(C1)).toBeNull();
  });
});

describe("sessionStoreFromEnv", () => {
  it("niente ripieghi: senza chiave, tipo o cartella non parte", async () => {
    await expect(sessionStoreFromEnv({ PORTALE_SESSION_STORE: "file", PORTALE_SESSION_DIR: dir })).rejects.toThrow(/PORTALE_SESSION_KEY/);
    await expect(sessionStoreFromEnv({ PORTALE_SESSION_KEY: b64() })).rejects.toThrow(/«file» o «db»/);
    await expect(sessionStoreFromEnv({ PORTALE_SESSION_KEY: b64(), PORTALE_SESSION_STORE: "file" })).rejects.toThrow(/PORTALE_SESSION_DIR/);
    await expect(sessionStoreFromEnv({ PORTALE_SESSION_KEY: b64(), PORTALE_SESSION_STORE: "file", PORTALE_SESSION_DIR: dir, PORTALE_SESSION_MAX_AGE_MIN: "x" })).rejects.toThrow(/MAX_AGE/);
  });

  it("file: store funzionante", async () => {
    const s = await sessionStoreFromEnv({ PORTALE_SESSION_KEY: b64(), PORTALE_SESSION_STORE: "file", PORTALE_SESSION_DIR: dir });
    await s.save(C1, { ...state(), savedAt: new Date().toISOString() });
    expect(await s.load(C1)).not.toBeNull();
  });
});

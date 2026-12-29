/**
 * REG-882 — STATO DELLA SESSIONE CIFRATO (piano 013, «Worker del Portale
 * sempre acceso», fase 2).
 *
 * I cookie della sessione del Portale valgono un accesso all'utenza
 * dell'autoscuola: fuori dalla memoria del worker esistono SOLO cifrati.
 * - AES-256-GCM con una chiave sua, `PORTALE_SESSION_KEY` (32 byte base64),
 *   diversa da `PORTALE_CREDENTIALS_KEY`: chi ha una chiave non apre l'altro.
 * - L'autoscuola entra nei dati autenticati (AAD): uno stato copiato su
 *   un'altra autoscuola non si apre.
 * - Scadenza: uno stato salvato da più di `maxAgeMs` (predefinito 12 h) non si
 *   usa e si cancella; il Portale lo avrebbe comunque già chiuso.
 * - Uno stato illeggibile (chiave cambiata, file rovinato) vale «nessuna
 *   sessione»: il controllo nell'app decide poi se serve UN login.
 *
 * Due backend con la stessa interfaccia `PortaleSessionStore`:
 * - file su un volume del worker (`PORTALE_SESSION_DIR`), uno per autoscuola,
 *   permessi 600, scrittura atomica;
 * - DB (`PortaleSessionState`, una riga per autoscuola).
 * Nei log mai cookie, mai contenuto: solo l'esito.
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";

import type { PortaleSessionState, PortaleSessionStore } from "@/lib/portale/session";

export const SESSION_KEY_VERSION = 1;
const DEFAULT_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const COMPANY_ID = /^[a-zA-Z0-9-]{1,64}$/;

export type SealedSession = { v: number; iv: string; tag: string; ct: string };

type Env = Record<string, string | undefined>;

/** Chiave della sessione: 32 byte, mai uguale a quella delle credenziali. */
export function sessionKeyFromEnv(env: Env = process.env): Buffer {
  const raw = env.PORTALE_SESSION_KEY;
  if (!raw) throw new Error("PORTALE_SESSION_KEY non impostata.");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("PORTALE_SESSION_KEY deve essere di 32 byte (base64).");
  if (env.PORTALE_CREDENTIALS_KEY && Buffer.from(env.PORTALE_CREDENTIALS_KEY, "base64").equals(key)) {
    throw new Error("PORTALE_SESSION_KEY deve essere diversa da PORTALE_CREDENTIALS_KEY.");
  }
  return key;
}

const aad = (companyId: string) => Buffer.from(`reglo-portale-sessione:v${SESSION_KEY_VERSION}:${companyId}`);

function checkCompany(companyId: string) {
  if (!COMPANY_ID.test(companyId)) throw new Error("companyId non valido.");
}

export function sealSessionState(key: Buffer, companyId: string, state: PortaleSessionState): SealedSession {
  checkCompany(companyId);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad(companyId));
  const ct = Buffer.concat([cipher.update(JSON.stringify(state), "utf8"), cipher.final()]);
  return { v: SESSION_KEY_VERSION, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), ct: ct.toString("base64") };
}

/** `null` se non si apre (chiave diversa, altra autoscuola, dati alterati, versione sconosciuta). */
export function openSessionState(key: Buffer, companyId: string, sealed: SealedSession): PortaleSessionState | null {
  try {
    checkCompany(companyId);
    if (sealed.v !== SESSION_KEY_VERSION) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(sealed.iv, "base64"));
    decipher.setAAD(aad(companyId));
    decipher.setAuthTag(Buffer.from(sealed.tag, "base64"));
    const plain = Buffer.concat([decipher.update(Buffer.from(sealed.ct, "base64")), decipher.final()]).toString("utf8");
    return JSON.parse(plain) as PortaleSessionState;
  } catch {
    return null;
  }
}

type CommonOptions = {
  key: Buffer;
  maxAgeMs?: number;
  now?: () => number;
  log?: (line: string) => void;
};

/** Raw backend: salva/legge/cancella la busta cifrata, non sa nulla del contenuto. */
type SealedBackend = {
  read(companyId: string): Promise<SealedSession | null>;
  write(companyId: string, sealed: SealedSession, savedAt: Date): Promise<void>;
  remove(companyId: string): Promise<void>;
};

function encryptedStore(backend: SealedBackend, opts: CommonOptions): PortaleSessionStore {
  const maxAge = opts.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  const now = opts.now ?? Date.now;
  const log = opts.log ?? (() => undefined);
  return {
    async load(companyId) {
      checkCompany(companyId);
      const sealed = await backend.read(companyId);
      if (!sealed) return null;
      const state = openSessionState(opts.key, companyId, sealed);
      if (!state) {
        log("stato della sessione illeggibile: si considera assente");
        return null;
      }
      const savedMs = Date.parse(state.savedAt);
      if (!Number.isFinite(savedMs) || now() - savedMs > maxAge) {
        log("stato della sessione scaduto: cancellato");
        await backend.remove(companyId);
        return null;
      }
      return state;
    },
    async save(companyId, state) {
      checkCompany(companyId);
      await backend.write(companyId, sealSessionState(opts.key, companyId, state), new Date(state.savedAt));
    },
    async clear(companyId) {
      checkCompany(companyId);
      await backend.remove(companyId);
    },
  };
}

/** File cifrati su un volume del worker: `<dir>/<companyId>.sessione`, cartella 700, file 600. */
export function encryptedFileStore(dir: string, opts: CommonOptions): PortaleSessionStore {
  if (!path.isAbsolute(dir)) throw new Error("PORTALE_SESSION_DIR deve essere un percorso assoluto.");
  const file = (companyId: string) => path.join(dir, `${companyId}.sessione`);
  return encryptedStore(
    {
      async read(companyId) {
        try {
          return JSON.parse(await fs.promises.readFile(file(companyId), "utf8")) as SealedSession;
        } catch {
          return null;
        }
      },
      async write(companyId, sealed) {
        await fs.promises.mkdir(dir, { recursive: true, mode: 0o700 });
        const tmp = `${file(companyId)}.${crypto.randomBytes(6).toString("hex")}.tmp`;
        await fs.promises.writeFile(tmp, JSON.stringify(sealed), { mode: 0o600 });
        await fs.promises.rename(tmp, file(companyId));
      },
      async remove(companyId) {
        await fs.promises.rm(file(companyId), { force: true });
      },
    },
    opts,
  );
}

/** Quanto serve del client Prisma (iniettabile nei test). */
export type PortaleSessionStateDelegate = {
  findUnique(args: { where: { companyId: string } }): Promise<{ ciphertext: string; iv: string; tag: string; keyVersion: number } | null>;
  upsert(args: {
    where: { companyId: string };
    create: { companyId: string; ciphertext: string; iv: string; tag: string; keyVersion: number; savedAt: Date };
    update: { ciphertext: string; iv: string; tag: string; keyVersion: number; savedAt: Date };
  }): Promise<unknown>;
  deleteMany(args: { where: { companyId: string } }): Promise<unknown>;
};

/** Una riga cifrata per autoscuola nella tabella `PortaleSessionState`. */
export function encryptedDbStore(table: PortaleSessionStateDelegate, opts: CommonOptions): PortaleSessionStore {
  return encryptedStore(
    {
      async read(companyId) {
        const row = await table.findUnique({ where: { companyId } });
        return row ? { v: row.keyVersion, iv: row.iv, tag: row.tag, ct: row.ciphertext } : null;
      },
      async write(companyId, s, savedAt) {
        const data = { ciphertext: s.ct, iv: s.iv, tag: s.tag, keyVersion: s.v, savedAt };
        await table.upsert({ where: { companyId }, create: { companyId, ...data }, update: data });
      },
      async remove(companyId) {
        await table.deleteMany({ where: { companyId } });
      },
    },
    opts,
  );
}

/**
 * Lo store del worker dalle variabili d'ambiente:
 * - `PORTALE_SESSION_STORE=file` + `PORTALE_SESSION_DIR` (volume), oppure
 * - `PORTALE_SESSION_STORE=db` (tabella `PortaleSessionState`, serve `DATABASE_URL`).
 * Sempre `PORTALE_SESSION_KEY`. Nessun ripiego in chiaro: senza chiave il worker non parte.
 */
export async function sessionStoreFromEnv(env: Env = process.env, log?: (line: string) => void): Promise<PortaleSessionStore> {
  const key = sessionKeyFromEnv(env);
  const maxAgeMs = env.PORTALE_SESSION_MAX_AGE_MIN ? Number(env.PORTALE_SESSION_MAX_AGE_MIN) * 60_000 : undefined;
  if (maxAgeMs !== undefined && !(maxAgeMs > 0)) throw new Error("PORTALE_SESSION_MAX_AGE_MIN non valido.");
  const kind = env.PORTALE_SESSION_STORE;
  if (kind === "file") {
    if (!env.PORTALE_SESSION_DIR) throw new Error("PORTALE_SESSION_DIR non impostata.");
    return encryptedFileStore(env.PORTALE_SESSION_DIR, { key, maxAgeMs, log });
  }
  if (kind === "db") {
    const { prisma } = await import("@/db/prisma");
    return encryptedDbStore(prisma.portaleSessionState as unknown as PortaleSessionStateDelegate, { key, maxAgeMs, log });
  }
  throw new Error("PORTALE_SESSION_STORE deve essere «file» o «db».");
}

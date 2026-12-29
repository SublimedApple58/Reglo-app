import "server-only";

import crypto from "crypto";

import { Prisma } from "@prisma/client";

import { prisma } from "@/db/prisma";
import { getActivePortaleConsent, type PortaleConsentStatus } from "@/lib/portale/consent";
import { getPortaleConfig } from "@/lib/portale/config";
import type { PortaleConfigView } from "@/lib/portale/config-rules";
import { parsePortaleSnapshot, type PortaleSnapshot } from "@/lib/portale/snapshot";

/**
 * Credenziali del Portale dell'Automobilista (REG-882, piano gestionale 011
 * passo 1). Password e PIN si cifrano insieme in un solo blob AES-256-GCM con
 * `PORTALE_CREDENTIALS_KEY` (32 byte base64), chiave separata da quella delle
 * integrazioni. Regole: il segreto non esce mai da qui verso il client, non si
 * logga, si decifra solo dentro il lettore del Portale.
 */

const KEY_VERSION = 1;

type Secret = { password: string; pin: string | null };

function key(): Buffer {
  const raw = process.env.PORTALE_CREDENTIALS_KEY;
  if (!raw) throw new Error("PORTALE_CREDENTIALS_KEY non impostata.");
  const buf = Buffer.from(raw, "base64");
  if (buf.length !== 32) throw new Error("PORTALE_CREDENTIALS_KEY deve essere di 32 byte (base64).");
  return buf;
}

function encrypt(secret: Secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(secret), "utf8"), cipher.final()]);
  return {
    secretCiphertext: ciphertext.toString("base64"),
    secretIv: iv.toString("base64"),
    secretTag: cipher.getAuthTag().toString("base64"),
    keyVersion: KEY_VERSION,
  };
}

/** Stato visibile al titolare: mai password né PIN. */
export type PortaleCredentialStatus = {
  configured: boolean;
  username: string | null;
  hasPin: boolean;
  updatedAt: string | null;
  lastCheckAt: string | null;
  lastCheckOk: boolean | null;
  lastCheckError: string | null;
  /** Ultima lettura dal Portale (uffici, avvisi): solo dati letti davvero. */
  snapshot: PortaleSnapshot | null;
  snapshotAt: string | null;
  /** REG-983: autorizzazione attiva del titolare (null = da chiedere prima di tutto). */
  consent: PortaleConsentStatus;
  /** Codici dell'autoscuola per le pratiche (piano 014). */
  config: PortaleConfigView;
};

export async function getPortaleCredentialStatus(companyId: string): Promise<PortaleCredentialStatus> {
  const consentP = getActivePortaleConsent(companyId);
  const configP = getPortaleConfig(companyId);
  const row = await prisma.portaleCredential.findUnique({
    where: { companyId },
    select: {
      username: true,
      hasPin: true,
      updatedAt: true,
      lastCheckAt: true,
      lastCheckOk: true,
      lastCheckError: true,
      snapshot: true,
      snapshotAt: true,
    },
  });
  return {
    configured: Boolean(row),
    username: row?.username ?? null,
    hasPin: row?.hasPin ?? false,
    updatedAt: row?.updatedAt.toISOString() ?? null,
    lastCheckAt: row?.lastCheckAt?.toISOString() ?? null,
    lastCheckOk: row?.lastCheckOk ?? null,
    lastCheckError: row?.lastCheckError ?? null,
    snapshot: parsePortaleSnapshot(row?.snapshot),
    snapshotAt: row?.snapshotAt?.toISOString() ?? null,
    consent: await consentP,
    config: await configP,
  };
}

/**
 * Salva o sostituisce. `password` vuota su credenziali esistenti = tiene quella
 * salvata (si cambia solo l'utente o il PIN); `pin` undefined = tiene il PIN,
 * stringa vuota = lo toglie. Ogni modifica azzera l'esito dell'ultimo accesso.
 */
export async function savePortaleCredential(input: {
  companyId: string;
  userId: string;
  username: string;
  password: string;
  pin?: string;
}) {
  const existing = await prisma.portaleCredential.findUnique({ where: { companyId: input.companyId } });
  let current: Secret | null = null;
  if (existing && (!input.password || input.pin === undefined)) current = decryptRow(existing);
  const password = input.password || current?.password;
  if (!password) throw new Error("Serve la password.");
  const pin = input.pin === undefined ? (current?.pin ?? null) : input.pin || null;
  const data = {
    username: input.username,
    ...encrypt({ password, pin }),
    hasPin: Boolean(pin),
    lastCheckAt: null,
    lastCheckOk: null,
    lastCheckError: null,
    // Un'altra utenza vede altri uffici: la lettura vecchia non vale più.
    ...(existing && existing.username !== input.username ? { snapshot: Prisma.DbNull, snapshotAt: null } : {}),
    updatedById: input.userId,
  };
  await prisma.portaleCredential.upsert({
    where: { companyId: input.companyId },
    create: { companyId: input.companyId, ...data },
    update: data,
  });
}

export async function deletePortaleCredential(companyId: string) {
  // Tolte le credenziali, sparisce anche la sessione salvata dal worker (cookie cifrati).
  await prisma.$transaction([
    prisma.portaleCredential.deleteMany({ where: { companyId } }),
    prisma.portaleSessionState.deleteMany({ where: { companyId } }),
  ]);
}

function decryptRow(row: { secretCiphertext: string; secretIv: string; secretTag: string; keyVersion: number }): Secret {
  if (row.keyVersion !== KEY_VERSION) throw new Error("Versione della chiave non supportata.");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(row.secretIv, "base64"));
  decipher.setAuthTag(Buffer.from(row.secretTag, "base64"));
  const plain = Buffer.concat([decipher.update(Buffer.from(row.secretCiphertext, "base64")), decipher.final()]);
  return JSON.parse(plain.toString("utf8")) as Secret;
}

/** SOLO per il lettore del Portale (lib/portale/reader). Mai verso il client. */
export async function loadPortaleSecretForReader(companyId: string) {
  const row = await prisma.portaleCredential.findUnique({ where: { companyId } });
  if (!row) return null;
  return { username: row.username, ...decryptRow(row) };
}

export async function recordPortaleCheck(companyId: string, ok: boolean, error: string | null) {
  await prisma.portaleCredential.updateMany({
    where: { companyId },
    data: { lastCheckAt: new Date(), lastCheckOk: ok, lastCheckError: ok ? null : error },
  });
}

/** Salva l'ultima lettura dal Portale (solo il lettore). */
export async function recordPortaleSnapshot(companyId: string, snapshot: PortaleSnapshot) {
  await prisma.portaleCredential.updateMany({
    where: { companyId },
    data: { snapshot: snapshot as unknown as Prisma.InputJsonValue, snapshotAt: new Date() },
  });
}

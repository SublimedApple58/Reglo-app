/**
 * Genitore, contratto, firme e consensi del fascicolo (REG-848, gestionale
 * T-1.6, 002 §7.3, §7.6, F1.9–F1.11). Logica pura sopra i modelli
 * `AutoscuolaStudentGuardian`, `AutoscuolaContractTemplate`,
 * `AutoscuolaSignature`, `AutoscuolaStudentConsent`.
 *
 * Le route (pagina del genitore REG-861, firma e registro REG-861, PDF REG-859, editor del
 * contratto REG-864) usano questi pezzi, sempre dietro il modulo Gestionale.
 */
import { createHash, createHmac, timingSafeEqual } from "crypto";

// ── Link del genitore (senza account) ───────────────────────────────────────

/**
 * Il link del genitore vale 30 giorni (REG-860, 9/12: lo condivide l'allievo
 * dall'app). «Condividi di nuovo» allunga la scadenza senza cambiare il link.
 */
export const GUARDIAN_LINK_DAYS = 30;

/** SHA-256 esadecimale: si salva solo questo, mai il token in chiaro. */
export const hashGuardianToken = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

/**
 * Segreto per i link del genitore: `GUARDIAN_LINK_SECRET` se c'è, altrimenti
 * `NEXTAUTH_SECRET` (con un prefisso proprio nell'HMAC, quindi i due usi non si
 * mescolano). Cambiare il segreto fa scadere tutti i link già condivisi.
 */
export const guardianLinkSecret = (env: NodeJS.ProcessEnv = process.env) =>
  env.GUARDIAN_LINK_SECRET?.trim() || env.NEXTAUTH_SECRET?.trim() || null;

/**
 * Link stabile: lo stesso finché non cambia `issuedAt` (la riga del genitore
 * più la data di emissione), così l'allievo può ricondividerlo e quello già
 * mandato continua a valere. 256 bit, URL-safe; sul DB solo l'impronta.
 */
export function stableGuardianLink(
  input: { guardianId: string; issuedAt: Date; secret: string },
  now: Date = new Date(),
): { token: string; hash: string; expiresAt: Date } {
  const token = createHmac("sha256", input.secret)
    .update(`reglo-guardian-link:v1:${input.guardianId}:${input.issuedAt.toISOString()}`)
    .digest("base64url");
  return {
    token,
    hash: hashGuardianToken(token),
    expiresAt: new Date(now.getTime() + GUARDIAN_LINK_DAYS * 24 * 60 * 60 * 1000),
  };
}

/** Il token corrisponde all'impronta salvata e il link non è scaduto. */
export function isGuardianLinkValid(
  token: string,
  stored: { linkTokenHash: string | null; linkExpiresAt: Date | null },
  now: Date = new Date(),
): boolean {
  if (!stored.linkTokenHash || !stored.linkExpiresAt || stored.linkExpiresAt <= now) return false;
  const a = Buffer.from(hashGuardianToken(token), "hex");
  const b = Buffer.from(stored.linkTokenHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

// ── Contratto e informativa ─────────────────────────────────────────────────

export type TemplateKind = "contract" | "privacy";

/** La versione in vigore: l'ultima pubblicata. */
export function currentTemplate<T extends { kind: string; version: number; publishedAt: Date | null }>(
  templates: readonly T[],
  kind: TemplateKind,
): T | null {
  return (
    templates
      .filter((t) => t.kind === kind && t.publishedAt !== null)
      .sort((a, b) => b.version - a.version)[0] ?? null
  );
}

/** Prossimo numero di versione per una bozza. */
export const nextTemplateVersion = (templates: readonly { kind: string; version: number }[], kind: TemplateKind) =>
  Math.max(0, ...templates.filter((t) => t.kind === kind).map((t) => t.version)) + 1;

/**
 * Va rifirmato? Sì se non ha mai firmato o ha firmato una versione più vecchia
 * di quella in vigore. Testo base di Reglo (`id` null) e testo dell'autoscuola
 * hanno numerazioni separate: la firma del base non vale per un testo
 * dell'autoscuola e viceversa (quando lo si sa: firme con `templateId`).
 */
export function needsSignature(
  signatures: readonly { subject: string; templateVersion: number | null; templateId?: string | null }[],
  kind: TemplateKind,
  current: { version: number; id?: string | null } | null,
): boolean {
  if (!current) return false;
  const sameSource = (s: { templateId?: string | null }) =>
    s.templateId === undefined || current.id === undefined || (s.templateId === null) === (current.id === null);
  return !signatures.some((s) => s.subject === kind && sameSource(s) && (s.templateVersion ?? 0) >= current.version);
}

// ── Firme ───────────────────────────────────────────────────────────────────

/** Impronta SHA-256 del PDF firmato (registro delle prove, scelta 7.3). */
export const pdfFingerprint = (pdf: Buffer | Uint8Array) => createHash("sha256").update(pdf).digest("hex");

// ── Consensi ────────────────────────────────────────────────────────────────

/** I consensi di base. `privacy` è obbligatorio; gli altri si scelgono. */
export const BASE_CONSENTS = [
  { key: "privacy", label: "Ho letto l'informativa privacy", required: true },
  { key: "whatsapp", label: "Avvisi su WhatsApp", required: false },
  { key: "photo_social", label: "Foto e video sui canali social dell'autoscuola", required: false },
] as const;

export type ConsentRow = { kind: string; granted: boolean; policyVersion: number | null; createdAt: Date };
export type ConsentState = { granted: boolean; at: Date; policyVersion: number | null };

/** Lo stato di oggi: l'ultima scelta per ogni tipo. */
export function currentConsents(rows: readonly ConsentRow[]): Record<string, ConsentState> {
  const out: Record<string, ConsentState> = {};
  for (const row of [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    out[row.kind] = { granted: row.granted, at: row.createdAt, policyVersion: row.policyVersion };
  }
  return out;
}

/** Mancano i consensi obbligatori (o sono per un'informativa vecchia)? */
export function missingRequiredConsents(
  state: Record<string, ConsentState>,
  privacyVersion: number | null,
): string[] {
  return BASE_CONSENTS.filter((c) => c.required)
    .filter((c) => {
      const s = state[c.key];
      if (!s || !s.granted) return true;
      return privacyVersion !== null && (s.policyVersion ?? 0) < privacyVersion;
    })
    .map((c) => c.key);
}

// ── Genitore ────────────────────────────────────────────────────────────────

export type GuardianStatus = "invited" | "completed";

/**
 * Completo quando ha nome, cognome, codice fiscale, telefono, documento e la
 * firma del contratto in vigore. Lo stato si scrive con `completedAt`.
 */
export function isGuardianComplete(g: {
  firstName: string | null;
  lastName: string | null;
  taxCode: string | null;
  phone: string | null;
  hasIdentityDocument: boolean;
  hasSignedContract: boolean;
}): boolean {
  return Boolean(
    g.firstName?.trim() && g.lastName?.trim() && g.taxCode?.trim() && g.phone?.trim() && g.hasIdentityDocument && g.hasSignedContract,
  );
}

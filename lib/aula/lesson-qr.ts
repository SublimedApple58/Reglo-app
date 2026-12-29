import "server-only";

import { createHmac, timingSafeEqual } from "crypto";

/**
 * Lezioni v2 (R3) — QR della lezione che ruota ogni 30 s: `/aula-live/<code>?t=<token>`, con un HMAC su
 * `code + finestra`. Il server accetta la finestra di adesso e quella prima: una foto inoltrata smette di
 * funzionare in meno di un minuto. Il codice scritto a mano fa entrare nel quiz, mai nella presenza.
 *
 * Il segreto è `AULA_QR_SECRET`, se c'è; altrimenti deriva da `NEXTAUTH_SECRET` con un'etichetta propria, così non
 * serve una variabile nuova per partire.
 */

export const QR_WINDOW_MS = 30_000;

function secret(): string {
  const own = process.env.AULA_QR_SECRET?.trim();
  if (own) return own;
  const base = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  if (!base) throw new Error("AULA_QR_SECRET_MISSING");
  return createHmac("sha256", base).update("reglo-aula-lesson-qr-v1").digest("hex");
}

const windowOf = (now: number) => Math.floor(now / QR_WINDOW_MS);

function tokenFor(code: string, window: number): string {
  return createHmac("sha256", secret()).update(`${code}:${window}`).digest("base64url").slice(0, 16);
}

/**
 * Codice al posto del QR (Tiziano 29/12/2026: fotocamera che non va). 6 caratteri senza quelli ambigui (niente I, L,
 * O, 0, 1), dalla stessa finestra di 30 s del QR: ruota insieme a lui e vale anche la finestra prima. Diverso dal
 * token del QR (etichetta propria nell'HMAC), così vederne uno non dice niente dell'altro. Identifica la lezione fra
 * quelle aperte dell'autoscuola dell'allievo (`checkInWithPin`), senza il codice della lezione.
 */
export const PIN_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const PIN_LENGTH = 6;

function pinFor(code: string, window: number): string {
  const bytes = createHmac("sha256", secret()).update(`pin:${code}:${window}`).digest();
  let out = "";
  for (let i = 0; i < PIN_LENGTH; i++) out += PIN_ALPHABET[bytes[i] % PIN_ALPHABET.length];
  return out;
}

/** Ciò che l'allievo scrive → il codice pulito, o null se non può essere un codice. */
export function normalizePin(raw: string): string | null {
  const pin = raw.replace(/[\s-]+/g, "").toUpperCase();
  if (pin.length !== PIN_LENGTH) return null;
  for (const ch of pin) if (!PIN_ALPHABET.includes(ch)) return null;
  return pin;
}

/** Vero se `pin` è il codice della lezione `code` in questa finestra o in quella prima. */
export function verifyLessonPin(code: string, pin: string, now: number): boolean {
  const w = windowOf(now);
  const given = Buffer.from(pin);
  return [w, w - 1].some((win) => {
    const expected = Buffer.from(pinFor(code, win));
    return expected.length === given.length && timingSafeEqual(expected, given);
  });
}

/**
 * Il token del QR di adesso, il codice da scrivere (`pin`) e fino a quando valgono da soli (poi valgono ancora una
 * finestra come «precedenti»).
 */
export function lessonQrToken(code: string, now: number): { token: string; pin: string; rotatesAt: number } {
  const w = windowOf(now);
  return { token: tokenFor(code, w), pin: pinFor(code, w), rotatesAt: (w + 1) * QR_WINDOW_MS };
}

/** Vero per il token di questa finestra o di quella prima. */
export function verifyLessonQrToken(code: string, token: string | null | undefined, now: number): boolean {
  if (!token || token.length !== 16) return false;
  const w = windowOf(now);
  const given = Buffer.from(token);
  return [w, w - 1].some((win) => {
    const expected = Buffer.from(tokenFor(code, win));
    return expected.length === given.length && timingSafeEqual(expected, given);
  });
}

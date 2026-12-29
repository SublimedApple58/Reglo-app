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

/** Il token del QR di adesso e fino a quando vale da solo (poi vale ancora una finestra come «precedente»). */
export function lessonQrToken(code: string, now: number): { token: string; rotatesAt: number } {
  const w = windowOf(now);
  return { token: tokenFor(code, w), rotatesAt: (w + 1) * QR_WINDOW_MS };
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

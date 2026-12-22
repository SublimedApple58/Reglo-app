/**
 * REG-882 — dove può andare un invio. Regola fissa (Hiro/Tiziano, 22/12):
 * l'invio NON raggiunge mai il Portale vero. L'unica destinazione ammessa è il
 * Portale finto in locale, su 127.0.0.1, fuori produzione, acceso a mano
 * (`scripts/gestionale/portale-finto.ts`) e indicato in `PORTALE_FINTO_ORIGIN`.
 * Senza, «Invia al Portale» resta spento.
 */
const REAL_HOST = /ilportaledellautomobilista\.it/i;

export function portaleSubmitOrigin(env: Record<string, string | undefined> = process.env): string | null {
  const o = env.PORTALE_FINTO_ORIGIN?.trim();
  if (!o) return null;
  if (env.NODE_ENV === "production" || env.APP_ENV === "production" || env.VERCEL) return null;
  if (REAL_HOST.test(o)) return null;
  if (!/^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(o)) return null;
  return o;
}

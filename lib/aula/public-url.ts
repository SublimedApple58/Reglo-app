// REG-978: indirizzo del quiz in classe (QR e testo della console). Deve essere
// quello pubblico (in produzione https://app.reglo.it) e mai l'host da cui il
// docente apre la console: serve anche, più avanti, come universal link dell'app.

const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?$/i;

/**
 * `configured` = NEXT_PUBLIC_SERVER_URL; `current` = window.location.origin.
 * Solo se l'URL configurato è locale (sviluppo) si usa l'origine della pagina,
 * così i telefoni di prova in rete locale raggiungono il dev server giusto.
 */
export function aulaPublicOrigin(configured: string | undefined, current: string): string {
  const url = (configured ?? "").trim().replace(/\/+$/, "");
  if (url && !LOCAL.test(url)) return url;
  return current.replace(/\/+$/, "");
}

export const aulaJoinUrl = (origin: string, code: string) => `${origin}/aula-live/${code}`;
export const aulaJoinLabel = (origin: string) => `${origin.replace(/^https?:\/\//, "")}/aula-live`;

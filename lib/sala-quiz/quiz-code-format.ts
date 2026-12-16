/**
 * Formato del codice quiz personale (REG-975), condiviso fra server e pagine:
 * 6 caratteri fra lettere e numeri, senza 0/O e 1/I/L, maiuscole e minuscole
 * indifferenti. La logica (creazione, rigenerazione) è in `quiz-code.ts`.
 */
export const QUIZ_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const QUIZ_CODE_LENGTH = 6;

/** Maiuscole, senza spazi né trattini. `null` se non può essere un codice. */
export function normalizeQuizCode(raw: string): string | null {
  const code = raw.toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== QUIZ_CODE_LENGTH) return null;
  for (const ch of code) if (!QUIZ_CODE_ALPHABET.includes(ch)) return null;
  return code;
}

/** «K7M 4QX»: due gruppi da tre, più facile da leggere e da dettare. */
export function formatQuizCode(code: string) {
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

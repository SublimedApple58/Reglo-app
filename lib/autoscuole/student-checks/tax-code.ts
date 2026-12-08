/**
 * Codice fiscale delle persone fisiche (DM 23/12/1976): formato, carattere di
 * controllo, omocodia e coerenza con cognome, nome, data e sesso. File puro.
 *
 * Parte della libreria comune dei controlli (REG-852, gestionale T-1.10): la
 * riusa anche la Motorizzazione (003 #13). Il confronto del luogo di nascita
 * sta in `places.ts`, perché ha bisogno dell'elenco dei comuni.
 */

const ODD_VALUES: Record<string, number> = {
  "0": 1, "1": 0, "2": 5, "3": 7, "4": 9, "5": 13, "6": 15, "7": 17, "8": 19, "9": 21,
  A: 1, B: 0, C: 5, D: 7, E: 9, F: 13, G: 15, H: 17, I: 19, J: 21, K: 2, L: 4, M: 18,
  N: 20, O: 11, P: 3, Q: 6, R: 8, S: 12, T: 14, U: 16, V: 10, W: 22, X: 25, Y: 24, Z: 23,
};

const evenValue = (ch: string) =>
  /\d/.test(ch) ? Number(ch) : ch.charCodeAt(0) - "A".charCodeAt(0);

/** Lettere dei mesi, gennaio → dicembre. */
export const TAX_CODE_MONTHS = "ABCDEHLMPRST";

/** Posizioni (0-based) delle cifre che l'omocodia può sostituire con lettere. */
const OMOCODE_POSITIONS = [6, 7, 9, 10, 12, 13, 14] as const;
const OMOCODE_LETTERS = "LMNPQRSTUV"; // 0 → L … 9 → V

const SHAPE = /^[A-Z]{6}[0-9LMNPQRSTUV]{2}[ABCDEHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/;

export const normalizeTaxCode = (value: string) => value.replace(/\s+/g, "").toUpperCase();

/** Il carattere di controllo atteso per i primi 15 caratteri. */
export function taxCodeCheckChar(first15: string): string {
  let sum = 0;
  for (let i = 0; i < 15; i += 1) {
    const ch = first15[i];
    // Posizioni dispari nel conteggio 1-based = indici pari.
    sum += i % 2 === 0 ? (ODD_VALUES[ch] ?? 0) : evenValue(ch);
  }
  return String.fromCharCode("A".charCodeAt(0) + (sum % 26));
}

/** Il codice con le cifre originali al posto delle lettere dell'omocodia. */
export function decodeOmocode(code: string): string {
  const chars = code.split("");
  for (const pos of OMOCODE_POSITIONS) {
    const idx = OMOCODE_LETTERS.indexOf(chars[pos]);
    if (idx >= 0) chars[pos] = String(idx);
  }
  return chars.join("");
}

/** Lettere A–Z senza accenti, apostrofi, spazi né trattini. */
const lettersOnly = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");

const VOWELS = new Set(["A", "E", "I", "O", "U"]);
const split = (value: string) => {
  const letters = lettersOnly(value).split("");
  return {
    consonants: letters.filter((c) => !VOWELS.has(c)),
    vowels: letters.filter((c) => VOWELS.has(c)),
  };
};
const pad3 = (chars: string[]) => [...chars, "X", "X", "X"].slice(0, 3).join("");

export function surnameCode(lastName: string): string {
  const { consonants, vowels } = split(lastName);
  return pad3([...consonants, ...vowels]);
}

export function nameCode(firstName: string): string {
  const { consonants, vowels } = split(firstName);
  if (consonants.length >= 4) return [consonants[0], consonants[2], consonants[3]].join("");
  return pad3([...consonants, ...vowels]);
}

export type TaxCodeParts = {
  /** Il codice normalizzato (maiuscolo, senza spazi), com'è stato scritto. */
  code: string;
  /** Il codice con l'omocodia risolta: è quello che si confronta coi dati. */
  canonical: string;
  isOmocode: boolean;
  surname: string;
  name: string;
  /** Ultime due cifre dell'anno. */
  year2: string;
  month: number; // 1–12
  day: number; // 1–31
  sex: "M" | "F";
  /** Codice catastale del comune o codice Z dello stato estero. */
  placeCode: string;
};

export type TaxCodeFormatError = "tax_code_format" | "tax_code_check_char";

/** Legge il codice. Null + motivo se la forma o il controllo non tornano. */
export function parseTaxCode(
  value: string,
): { ok: true; parts: TaxCodeParts } | { ok: false; error: TaxCodeFormatError } {
  const code = normalizeTaxCode(value);
  if (code.length !== 16 || !SHAPE.test(code)) return { ok: false, error: "tax_code_format" };
  if (taxCodeCheckChar(code.slice(0, 15)) !== code[15]) {
    return { ok: false, error: "tax_code_check_char" };
  }
  const canonical = decodeOmocode(code);
  const dayRaw = Number(canonical.slice(9, 11));
  const month = TAX_CODE_MONTHS.indexOf(canonical[8]) + 1;
  const sex = dayRaw > 40 ? "F" : "M";
  const day = sex === "F" ? dayRaw - 40 : dayRaw;
  if (day < 1 || day > 31) return { ok: false, error: "tax_code_format" };
  return {
    ok: true,
    parts: {
      code,
      canonical,
      isOmocode: canonical !== code,
      surname: canonical.slice(0, 3),
      name: canonical.slice(3, 6),
      year2: canonical.slice(6, 8),
      month,
      day,
      sex,
      placeCode: canonical.slice(11, 15),
    },
  };
}

export type TaxCodeMismatch =
  | "tax_code_surname_mismatch"
  | "tax_code_name_mismatch"
  | "tax_code_birth_date_mismatch"
  | "tax_code_sex_mismatch";

/**
 * Confronta il codice con i dati anagrafici. Ogni dato assente si salta (lo
 * segnala il controllo dei dati mancanti, non questo).
 */
export function compareTaxCode(
  parts: TaxCodeParts,
  person: {
    firstName?: string | null;
    lastName?: string | null;
    /** `YYYY-MM-DD` */
    birthDate?: string | null;
    sex?: "M" | "F" | null;
  },
): TaxCodeMismatch[] {
  const out: TaxCodeMismatch[] = [];
  if (person.lastName && surnameCode(person.lastName) !== parts.surname) {
    out.push("tax_code_surname_mismatch");
  }
  if (person.firstName && nameCode(person.firstName) !== parts.name) {
    out.push("tax_code_name_mismatch");
  }
  if (person.birthDate) {
    const [y, m, d] = person.birthDate.split("-").map(Number);
    if (String(y).slice(-2) !== parts.year2 || m !== parts.month || d !== parts.day) {
      out.push("tax_code_birth_date_mismatch");
    }
  }
  if (person.sex && person.sex !== parts.sex) out.push("tax_code_sex_mismatch");
  return out;
}

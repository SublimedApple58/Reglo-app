/**
 * MRZ (Machine Readable Zone, ICAO 9303): le righe in fondo a passaporto (TD3,
 * 2 righe da 44), carta d'identità elettronica e permesso di soggiorno
 * elettronico (TD1, 3 righe da 30). File puro. REG-850.
 *
 * Le righe arrivano dall'OCR del telefono (Apple Vision / ML Kit), quindi con
 * gli errori tipici: `O` al posto di `0`, spazi, `«` al posto di `<`. Ogni
 * campo protetto da una cifra di controllo si accetta solo se la cifra torna;
 * dove l'OCR può aver scambiato lettere e cifre si provano le varianti e vince
 * quella che fa tornare la cifra.
 */

export type MrzFormat = "TD1" | "TD3";

export type MrzField<T> = {
  value: T;
  /** La cifra di controllo del campo torna (o il campo non ne ha una ma il composito sì). */
  checked: boolean;
};

export type MrzResult = {
  format: MrzFormat;
  /** Codice del documento: `P` passaporto, `I`/`C`/`ID` carta d'identità, `IR`/`AR`… permessi. */
  documentCode: string;
  issuingState: string;
  documentNumber: MrzField<string> | null;
  /** `YYYY-MM-DD` */
  birthDate: MrzField<string> | null;
  sex: "M" | "F" | null;
  /** `YYYY-MM-DD` */
  expiresAt: MrzField<string> | null;
  /** ISO 3166 alpha-3 (con le eccezioni ICAO normalizzate: `D` → `DEU`). */
  nationality: string | null;
  /** Come nella MRZ: maiuscolo, senza accenti né apostrofi. */
  lastName: string | null;
  firstName: string | null;
  /** La cifra di controllo complessiva torna. */
  compositeChecked: boolean;
  /** Le righe ricostruite, per il debug e i test. */
  lines: string[];
};

const VALUES: Record<string, number> = { "<": 0 };
for (let i = 0; i < 10; i += 1) VALUES[String(i)] = i;
for (let i = 0; i < 26; i += 1) VALUES[String.fromCharCode(65 + i)] = 10 + i;

const WEIGHTS = [7, 3, 1];

/** Cifra di controllo ICAO 9303 (pesi 7-3-1, modulo 10). */
export function mrzCheckDigit(value: string): string {
  let sum = 0;
  for (let i = 0; i < value.length; i += 1) sum += (VALUES[value[i]] ?? 0) * WEIGHTS[i % 3];
  return String(sum % 10);
}

/** Lettere che l'OCR scambia per cifre, e viceversa. */
const TO_DIGIT: Record<string, string> = {
  O: "0", Q: "0", D: "0", U: "0", I: "1", L: "1", T: "1", Z: "2", S: "5", B: "8", G: "6",
};
const TO_LETTER: Record<string, string> = { "0": "O", "1": "I", "2": "Z", "5": "S", "8": "B", "6": "G" };

const digits = (value: string) => value.replace(/./g, (c) => TO_DIGIT[c] ?? c);
const letters = (value: string) => value.replace(/./g, (c) => TO_LETTER[c] ?? c);

/** Una riga OCR → solo caratteri MRZ. */
export function normalizeMrzLine(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[«‹＜〈]/g, "<")
    .replace(/\s+/g, "")
    .replace(/[^A-Z0-9<]/g, "");
}

/** Porta la riga alla lunghezza giusta, se ci è vicina (± 2, solo `<` in coda). */
function fitLength(line: string, length: number): string | null {
  if (line.length === length) return line;
  if (line.length < length && line.length >= length - 2) return line.padEnd(length, "<");
  if (line.length > length && line.length <= length + 2 && /^<+$/.test(line.slice(length))) {
    return line.slice(0, length);
  }
  return null;
}

/**
 * Le varianti di un campo alfanumerico (numero del documento) con le lettere e
 * le cifre ambigue scambiate. Al massimo 6 posizioni ambigue (64 varianti).
 */
function ambiguousVariants(value: string): string[] {
  const positions: number[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (TO_DIGIT[value[i]] || TO_LETTER[value[i]]) positions.push(i);
  }
  if (positions.length > 6) return [value];
  const bits = (n: number) => n.toString(2).replace(/0/g, "").length;
  const masks = Array.from({ length: 1 << positions.length }, (_, i) => i).sort((a, b) => bits(a) - bits(b));
  // Prima quelle con meno sostituzioni.
  return masks.map((mask) => {
    const chars = value.split("");
    positions.forEach((pos, bit) => {
      if (mask & (1 << bit)) chars[pos] = TO_DIGIT[chars[pos]] ?? TO_LETTER[chars[pos]] ?? chars[pos];
    });
    return chars.join("");
  });
}

function checkedNumber(raw: string, check: string): MrzField<string> | null {
  const checkDigit = digits(check);
  for (const candidate of ambiguousVariants(raw)) {
    if (mrzCheckDigit(candidate) === checkDigit) {
      const value = candidate.replace(/<+$/g, "").replace(/</g, "");
      return value ? { value, checked: true } : null;
    }
  }
  const value = raw.replace(/<+$/g, "").replace(/</g, "");
  return value ? { value, checked: false } : null;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

function validDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** `YYMMDD` → `YYYY-MM-DD`. Nascita: mai nel futuro. Scadenza: sempre 20YY. */
function mrzDate(raw: string, kind: "birth" | "expiry", today: string): string | null {
  const value = digits(raw);
  if (!/^\d{6}$/.test(value)) return null;
  const yy = Number(value.slice(0, 2));
  const m = Number(value.slice(2, 4));
  const d = Number(value.slice(4, 6));
  let y = 2000 + yy;
  if (kind === "birth") {
    const iso = `${y}-${pad2(m)}-${pad2(d)}`;
    if (iso > today) y -= 100;
  }
  if (!validDate(y, m, d)) return null;
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

function checkedDate(
  raw: string,
  check: string,
  kind: "birth" | "expiry",
  today: string,
): MrzField<string> | null {
  const value = mrzDate(raw, kind, today);
  if (!value) return null;
  return { value, checked: mrzCheckDigit(digits(raw)) === digits(check) };
}

/** Eccezioni ICAO ai codici ISO a tre lettere. */
const ICAO_NATIONALITY: Record<string, string> = { D: "DEU", GBD: "GBR", GBN: "GBR", GBO: "GBR", GBS: "GBR", GBP: "GBR", UNO: "UNO" };

function nationality(raw: string): string | null {
  const code = letters(raw).replace(/</g, "");
  if (!code) return null;
  return ICAO_NATIONALITY[code] ?? (code.length === 3 ? code : null);
}

function sex(raw: string): "M" | "F" | null {
  return raw === "M" || raw === "F" ? raw : null;
}

/**
 * `COGNOME<<NOME<SECONDO` → cognome e nome. L'OCR a volte legge `<` come `K`:
 * le code di 3 o più `K` si trattano come riempitivo.
 */
function names(raw: string): { lastName: string | null; firstName: string | null } {
  const cleaned = letters(raw).replace(/K{3,}$/g, (m) => "<".repeat(m.length)).replace(/<+$/g, "");
  const [last, ...rest] = cleaned.split("<<");
  const clean = (v: string | undefined) => (v ?? "").replace(/</g, " ").replace(/\s+/g, " ").trim() || null;
  return { lastName: clean(last), firstName: clean(rest.join(" ")) };
}

function composite(value: string, check: string): boolean {
  return mrzCheckDigit(value) === digits(check);
}

function parseTd1(l1: string, l2: string, l3: string, today: string): MrzResult {
  // Riga 2: i campi numerici vanno letti come cifre prima del composito.
  const l2Fixed = digits(l2.slice(0, 7)) + l2[7] + digits(l2.slice(8, 15)) + l2.slice(15, 29) + digits(l2[29]);
  const number = checkedNumber(l1.slice(5, 14), l1[14]);
  const numberRaw = number?.checked ? number.value.padEnd(9, "<").slice(0, 9) : l1.slice(5, 14);
  const compositeValue =
    numberRaw + digits(l1[14]) + l1.slice(15, 30) + l2Fixed.slice(0, 7) + l2Fixed.slice(8, 15) + l2Fixed.slice(18, 29);
  const compositeChecked = composite(compositeValue, l2Fixed[29]);
  const birth = checkedDate(l2.slice(0, 6), l2[6], "birth", today);
  const expiry = checkedDate(l2.slice(8, 14), l2[14], "expiry", today);
  return {
    format: "TD1",
    documentCode: l1.slice(0, 2).replace(/</g, ""),
    issuingState: letters(l1.slice(2, 5)).replace(/</g, ""),
    documentNumber: number,
    birthDate: birth,
    sex: sex(l2[7]),
    expiresAt: expiry,
    nationality: nationality(l2.slice(15, 18)),
    ...names(l3),
    compositeChecked,
    lines: [l1, l2Fixed, l3],
  };
}

function parseTd3(l1: string, l2: string, today: string): MrzResult {
  const number = checkedNumber(l2.slice(0, 9), l2[9]);
  const numberRaw = number?.checked ? number.value.padEnd(9, "<").slice(0, 9) : l2.slice(0, 9);
  const l2Fixed =
    numberRaw + digits(l2[9]) + l2.slice(10, 13) + digits(l2.slice(13, 20)) + l2[20] + digits(l2.slice(21, 28)) +
    l2.slice(28, 42) + digits(l2.slice(42, 44));
  const compositeValue = l2Fixed.slice(0, 10) + l2Fixed.slice(13, 20) + l2Fixed.slice(21, 43);
  return {
    format: "TD3",
    documentCode: l1.slice(0, 2).replace(/</g, ""),
    issuingState: letters(l1.slice(2, 5)).replace(/</g, ""),
    documentNumber: number,
    birthDate: checkedDate(l2.slice(13, 19), l2[19], "birth", today),
    sex: sex(l2[20]),
    expiresAt: checkedDate(l2.slice(21, 27), l2[27], "expiry", today),
    nationality: nationality(l2.slice(10, 13)),
    ...names(l1.slice(5)),
    compositeChecked: composite(compositeValue, l2Fixed[43]),
    lines: [l1, l2Fixed],
  };
}

const TD1_START = /^[ACI][A-Z<]/;
const TD3_START = /^P[A-Z<]/;

/**
 * Cerca una MRZ tra le righe lette dall'OCR (in qualunque ordine e con altro
 * testo intorno). Prova prima il formato con più righe valide; null se non c'è.
 *
 * @param today `YYYY-MM-DD`, per il secolo della data di nascita.
 */
export function findMrz(rawLines: readonly string[], today: string): MrzResult | null {
  const lines = rawLines.map(normalizeMrzLine).filter((l) => l.length >= 26 && l.includes("<"));
  const results: MrzResult[] = [];

  for (let i = 0; i + 1 < lines.length; i += 1) {
    const a = fitLength(lines[i], 44);
    const b = fitLength(lines[i + 1], 44);
    if (a && b && TD3_START.test(a)) results.push(parseTd3(a, b, today));
  }
  for (let i = 0; i + 2 < lines.length; i += 1) {
    const a = fitLength(lines[i], 30);
    const b = fitLength(lines[i + 1], 30);
    const c = fitLength(lines[i + 2], 30);
    if (a && b && c && TD1_START.test(a)) results.push(parseTd1(a, b, c, today));
  }
  if (!results.length) return null;

  const score = (r: MrzResult) =>
    (r.compositeChecked ? 4 : 0) +
    (r.documentNumber?.checked ? 1 : 0) +
    (r.birthDate?.checked ? 1 : 0) +
    (r.expiresAt?.checked ? 1 : 0);
  return results.sort((x, y) => score(y) - score(x))[0];
}

/** Tutti i campi protetti tornano: si può precompilare senza dubbi. */
export const isMrzFullyChecked = (r: MrzResult) =>
  r.compositeChecked && !!r.documentNumber?.checked && !!r.birthDate?.checked && !!r.expiresAt?.checked;

export type MrzDocumentKind = "passport" | "identity_card" | "residence_permit" | "other";

/**
 * Che documento è, dal codice ICAO. I permessi di soggiorno UE in formato
 * uniforme hanno la seconda lettera `R` (es. `IR`, `AR`); le carte d'identità
 * `I`, `ID`, `C`, `CI` (la CIE italiana usa `CI`).
 */
export function mrzDocumentKind(r: MrzResult): MrzDocumentKind {
  const code = r.documentCode;
  if (code.startsWith("P")) return "passport";
  if (/^[AIC]R$/.test(code)) return "residence_permit";
  if (/^(I|C)/.test(code)) return "identity_card";
  return "other";
}

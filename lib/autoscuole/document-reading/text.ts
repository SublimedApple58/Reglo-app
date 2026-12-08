/**
 * Lettura del testo stampato (righe dell'OCR del telefono). File puro. REG-850.
 *
 * - `findTaxCodes`: i codici fiscali validi in codici a barre e righe, con le
 *   correzioni lettera/cifra per posizione (il carattere di controllo decide).
 * - `namesMatchingTaxCode`: nome e cognome scritti sul documento, riconosciuti
 *   perché le loro lettere danno lo stesso codice del codice fiscale. Così si
 *   prende la grafia vera (accenti, apostrofi), che la MRZ perde.
 * - `readDrivingLicenseFields`: i campi numerati della patente UE (1, 2, 3,
 *   4a, 4b, 4c, 5), senza verifica: si propongono da confermare.
 */
import { nameCode, normalizeTaxCode, parseTaxCode, surnameCode, type TaxCodeParts } from "@/lib/autoscuole/student-checks";

/** Posizioni del codice fiscale che devono essere lettere / cifre (o lettere dell'omocodia). */
const LETTER_POS = new Set([0, 1, 2, 3, 4, 5, 8, 11, 15]);
/** Lettere che l'OCR scambia per cifre e che NON sono lettere dell'omocodia (LMNPQRSTUV). */
const OCR_TO_DIGIT: Record<string, string> = { O: "0", D: "0", I: "1", Z: "2", B: "8", G: "6" };
const OCR_TO_LETTER: Record<string, string> = { "0": "O", "1": "I", "2": "Z", "5": "S", "8": "B", "6": "G" };

/** Corregge un candidato di 16 caratteri posizione per posizione. */
function fixTaxCodeShape(candidate: string): string {
  return candidate
    .split("")
    .map((ch, i) => (LETTER_POS.has(i) ? (OCR_TO_LETTER[ch] ?? ch) : (OCR_TO_DIGIT[ch] ?? ch)))
    .join("");
}

export type FoundTaxCode = { parts: TaxCodeParts; source: "barcode" | "text" };

/**
 * I codici fiscali validi (carattere di controllo giusto), prima quelli dei
 * codici a barre. Senza doppioni.
 */
export function findTaxCodes(input: { barcodes?: readonly string[]; lines?: readonly string[] }): FoundTaxCode[] {
  const out: FoundTaxCode[] = [];
  const seen = new Set<string>();
  const push = (raw: string, source: FoundTaxCode["source"]) => {
    for (const candidate of [raw, fixTaxCodeShape(raw)]) {
      const parsed = parseTaxCode(candidate);
      if (parsed.ok && !seen.has(parsed.parts.code)) {
        seen.add(parsed.parts.code);
        out.push({ parts: parsed.parts, source });
        return;
      }
    }
  };

  for (const barcode of input.barcodes ?? []) {
    // Il Code 39 della tessera porta solo il codice; a volte con `*` di inizio e fine.
    const cleaned = normalizeTaxCode(barcode).replace(/[^A-Z0-9]/g, "");
    if (cleaned.length === 16) push(cleaned, "barcode");
    else for (const m of cleaned.matchAll(/[A-Z0-9]{16}/g)) push(m[0], "barcode");
  }
  for (const line of input.lines ?? []) {
    const compact = line.toUpperCase().replace(/[^A-Z0-9]/g, "");
    for (let i = 0; i + 16 <= compact.length; i += 1) {
      const slice = compact.slice(i, i + 16);
      // Le prime sei devono sembrare lettere: evita di provare ogni finestra.
      if (/^[A-Z0-9]{6}/.test(slice) && /[A-Z]{3}/.test(slice.slice(0, 6))) push(slice, "text");
    }
  }
  return out;
}

/** Parole stampate sui documenti che non sono mai un nome. */
const LABELS = new Set(
  (
    "COGNOME SURNAME NOME NOMI NAME NAMES GIVEN SESSO SEX LUOGO DATA NASCITA DATE BIRTH PLACE SCADENZA EXPIRY " +
    "CODICE FISCALE TESSERA SANITARIA CARTA NAZIONALE SERVIZI REPUBBLICA ITALIANA ITALIA MINISTERO ECONOMIA " +
    "FINANZE IDENTITA IDENTITY CARD COMUNE CITTADINANZA NATIONALITY STATURA HEIGHT EMISSIONE ISSUING AUTHORITY " +
    "TEAM EUROPEA EUROPEAN HEALTH INSURANCE ASSICURAZIONE MALATTIA PATENTE GUIDA DRIVING LICENCE REGIONE " +
    "PASSAPORTO PASSPORT PERMESSO SOGGIORNO RESIDENCE PERMIT FIRMA SIGNATURE TITOLARE HOLDER VALIDA FINO AL " +
    "NUMERO NUMBER DOCUMENTO DOCUMENT REPUBLIC ITALIAN MOTORIZZAZIONE TRASPORTI INFRASTRUTTURE"
  ).split(" "),
);

const stripAccents = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Le parti di una riga che potrebbero essere un nome: senza etichette, solo lettere. */
function nameCandidates(line: string): string[] {
  const words = line
    .split(/[\s/:,.]+/)
    .map((w) => w.trim())
    .filter(Boolean);
  const kept = words.filter(
    // Né etichette né i numeri dei campi della patente («1.», «4a.»).
    (w) => !/^\d+[a-c]?$/i.test(w) && !LABELS.has(stripAccents(w).toUpperCase().replace(/[^A-Z]/g, "")),
  );
  if (!kept.length) return [];
  const joined = kept.join(" ");
  if (!/^[\p{L}' -]{2,40}$/u.test(joined)) return [];
  if (stripAccents(joined).replace(/[^A-Za-z]/g, "").length < 2) return [];
  return [joined];
}

/** «BIANCHI» → «Bianchi», «D'ANGELO» → «D'Angelo», «DE LUCA» → «De Luca». */
export function titleCaseName(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(^|[\s'’-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

/**
 * Cognome e nome stampati sul documento, se una riga dà le stesse tre lettere
 * del codice fiscale. Il primo che torna vince; il nome non può essere la
 * stessa riga del cognome.
 */
export function namesMatchingTaxCode(
  lines: readonly string[],
  parts: TaxCodeParts,
): { lastName: string | null; firstName: string | null } {
  let lastName: string | null = null;
  let firstName: string | null = null;
  for (const line of lines) {
    for (const candidate of nameCandidates(line)) {
      if (!lastName && surnameCode(candidate) === parts.surname) {
        lastName = candidate;
        continue;
      }
      if (!firstName && candidate !== lastName && nameCode(candidate) === parts.name) firstName = candidate;
    }
  }
  return {
    lastName: lastName ? titleCaseName(lastName) : null,
    firstName: firstName ? titleCaseName(firstName) : null,
  };
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** `12/04/2010`, `12.04.10`, `12-04-2010` → `YYYY-MM-DD`. Anno a due cifre: il più vicino a oggi. */
export function parsePrintedDate(value: string, kind: "past" | "future", today: string): string | null {
  const m = value.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  let y = Number(m[3]);
  if (m[3].length === 2) {
    y += 2000;
    const iso = `${y}-${pad2(mo)}-${pad2(d)}`;
    if (kind === "past" && iso > today) y -= 100;
  } else if (m[3].length !== 4) {
    return null;
  }
  if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return null;
  return `${y}-${pad2(mo)}-${pad2(d)}`;
}

export type DrivingLicenseFields = {
  lastName: string | null;
  firstName: string | null;
  birthDate: string | null;
  issuedAt: string | null;
  expiresAt: string | null;
  issuer: string | null;
  number: string | null;
};

/**
 * I campi numerati della patente UE. Ogni riga «4a. 01.02.2018» o simile; se
 * l'OCR separa il numero dal valore, il valore è la riga dopo.
 */
export function readDrivingLicenseFields(lines: readonly string[], today: string): DrivingLicenseFields {
  const byLabel = new Map<string, string>();
  const clean = lines.map((l) => l.trim()).filter(Boolean);
  for (let i = 0; i < clean.length; i += 1) {
    const m = clean[i].match(/^(1|2|3|4a|4b|4c|5)[.)]\s*(.*)$/i);
    if (!m) continue;
    const label = m[1].toLowerCase();
    const value = m[2].trim() || clean[i + 1] || "";
    if (value && !byLabel.has(label)) byLabel.set(label, value);
  }
  const name = (v: string | undefined) =>
    v && /^[\p{L}' -]{2,40}$/u.test(v.trim()) ? titleCaseName(v.trim()) : null;
  const number = byLabel.get("5")?.toUpperCase().replace(/[^A-Z0-9]/g, "") || null;
  return {
    lastName: name(byLabel.get("1")),
    firstName: name(byLabel.get("2")),
    birthDate: byLabel.get("3") ? parsePrintedDate(byLabel.get("3")!, "past", today) : null,
    issuedAt: byLabel.get("4a") ? parsePrintedDate(byLabel.get("4a")!, "past", today) : null,
    expiresAt: byLabel.get("4b") ? parsePrintedDate(byLabel.get("4b")!, "future", today) : null,
    issuer: byLabel.get("4c")?.trim() || null,
    number: number && number.length >= 5 ? number : null,
  };
}

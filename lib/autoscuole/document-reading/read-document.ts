/**
 * Lettura dei documenti dell'allievo senza AI (REG-850, gestionale T-1.8).
 *
 * Il telefono scansiona fronte e retro (VisionKit / ML Kit Document Scanner),
 * legge sul dispositivo il testo e i codici a barre, e manda qui **solo il
 * testo**: le immagini non passano da questa funzione. Qui si interpreta:
 *
 * - **tessera sanitaria**: codice fiscale dal codice a barre → sesso, data e
 *   luogo di nascita (comune o stato dall'elenco ufficiale, REG-879); nome e
 *   cognome dalle righe stampate che tornano col codice;
 * - **carta d'identità elettronica, passaporto, permesso elettronico**: MRZ
 *   con le cifre di controllo, poi confronto col codice fiscale;
 * - **patente**: i campi numerati, da confermare;
 * - **carta d'identità cartacea**: niente di strutturato, solo nome e cognome
 *   se tornano col codice fiscale già noto.
 *
 * Ogni campo ha un'**affidabilità**: `high` = protetto da una cifra di
 * controllo o ricavato da un codice fiscale valido; `medium` = letto ma con
 * grafia da guardare (nomi della MRZ, senza accenti né apostrofi); `low` =
 * letto senza verifiche. L'allievo conferma sempre tutto (anteprime m04–m07).
 * File puro: `today` arriva da fuori.
 */
import {
  checkBirthPlace,
  checkMessage,
  compareTaxCode,
  type CheckFinding,
  type TaxCodeParts,
} from "@/lib/autoscuole/student-checks";
import { getComune, getStatoEstero } from "@/lib/geo/italian-places";

import { findMrz, isMrzFullyChecked, mrzDocumentKind, type MrzDocumentKind, type MrzResult } from "./mrz";
import { findTaxCodes, namesMatchingTaxCode, readDrivingLicenseFields, titleCaseName } from "./text";

export const READABLE_DOCUMENT_KINDS = [
  "health_card",
  "identity_card",
  "passport",
  "residence_permit",
  "driving_license",
  "paper_identity_card",
] as const;
export type ReadableDocumentKind = (typeof READABLE_DOCUMENT_KINDS)[number];

export type ReadingConfidence = "high" | "medium" | "low";
export type ReadingSource = "barcode" | "mrz" | "tax_code" | "text";
export type ReadField<T> = { value: T; confidence: ReadingConfidence; source: ReadingSource };

export type BirthPlace =
  | {
      kind: "municipality";
      /** Codice catastale */
      code: string;
      name: string;
      province: string | null;
      /** Se il comune è stato soppresso: com'è oggi. */
      today: { code: string; name: string; province: string | null } | null;
    }
  | { kind: "country"; code: string; name: string | null };

export type ReadFields = {
  firstName?: ReadField<string>;
  lastName?: ReadField<string>;
  taxCode?: ReadField<string>;
  sex?: ReadField<"M" | "F">;
  /** `YYYY-MM-DD` */
  birthDate?: ReadField<string>;
  birthPlace?: ReadField<BirthPlace>;
  /** ISO 3166 alpha-3, come in `StudentDossier.citizenship`. */
  citizenship?: ReadField<string>;
  documentNumber?: ReadField<string>;
  /** `YYYY-MM-DD` */
  issuedAt?: ReadField<string>;
  /** `YYYY-MM-DD` */
  expiresAt?: ReadField<string>;
  issuer?: ReadField<string>;
};

export type ReadingFinding = CheckFinding & { message: string };

export type DocumentReading = {
  kind: ReadableDocumentKind;
  fields: ReadFields;
  /** MRZ trovata (null se il documento non ne ha o non si è letta). */
  mrz: { documentKind: MrzDocumentKind; fullyChecked: boolean } | null;
  findings: ReadingFinding[];
};

export type DocumentReadingInput = {
  kind: ReadableDocumentKind;
  /** Valori dei codici a barre trovati nelle immagini. */
  barcodes?: readonly string[];
  /** Righe di testo lette dall'OCR, fronte e retro. */
  lines?: readonly string[];
  /** Dati già confermati dall'allievo (es. la tessera prima del documento). */
  known?: {
    taxCode?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    /** `YYYY-MM-DD` */
    birthDate?: string | null;
    sex?: "M" | "F" | null;
  };
  /** Oggi, `YYYY-MM-DD`, nel fuso di Roma. */
  today: string;
};

/** Documenti che hanno la MRZ. */
const MRZ_KINDS = new Set<ReadableDocumentKind>(["identity_card", "passport", "residence_permit"]);

/** Età minima plausibile di chi si iscrive: decide il secolo dell'anno del codice fiscale. */
const MIN_PLAUSIBLE_AGE = 14;

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Data di nascita dal codice fiscale. Il secolo: l'MRZ o i dati noti se tornano, altrimenti età ≥ 14. */
export function taxCodeBirthDate(parts: TaxCodeParts, today: string, hints: Array<string | null | undefined> = []): string {
  const tail = `${parts.year2}-${pad2(parts.month)}-${pad2(parts.day)}`;
  for (const hint of hints) if (hint && hint.slice(2) === tail) return hint;
  const [ty, tm, td] = today.split("-").map(Number);
  let year = 2000 + Number(parts.year2);
  const ageIn = (y: number) => ty - y - (tm < parts.month || (tm === parts.month && td < parts.day) ? 1 : 0);
  if (ageIn(year) < MIN_PLAUSIBLE_AGE) year -= 100;
  return `${year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

/** Il luogo di nascita dal codice del codice fiscale, alla data di nascita. */
export function birthPlaceFromCode(code: string, birthDate: string | null): BirthPlace | null {
  if (code.startsWith("Z")) {
    const state = getStatoEstero(code);
    return { kind: "country", code, name: state?.nome ?? null };
  }
  const comune = getComune(code, { data: birthDate }) ?? getComune(code);
  if (!comune) return null;
  return {
    kind: "municipality",
    code: comune.catastale,
    name: comune.nome,
    province: comune.provincia.sigla,
    today: comune.oggi
      ? { code: comune.oggi.catastale, name: comune.oggi.nome, province: comune.oggi.siglaProvincia }
      : null,
  };
}

const field = <T>(value: T, confidence: ReadingConfidence, source: ReadingSource): ReadField<T> => ({
  value,
  confidence,
  source,
});

const finding = (f: CheckFinding): ReadingFinding => ({ ...f, message: checkMessage(f) });

function fieldsFromMrz(mrz: MrzResult): ReadFields {
  const out: ReadFields = {};
  const composite = mrz.compositeChecked;
  if (mrz.documentNumber) {
    out.documentNumber = field(mrz.documentNumber.value, mrz.documentNumber.checked ? "high" : "low", "mrz");
  }
  if (mrz.birthDate) out.birthDate = field(mrz.birthDate.value, mrz.birthDate.checked ? "high" : "low", "mrz");
  if (mrz.expiresAt) out.expiresAt = field(mrz.expiresAt.value, mrz.expiresAt.checked ? "high" : "low", "mrz");
  // Sesso e cittadinanza non hanno una cifra loro: li protegge il composito.
  if (mrz.sex) out.sex = field(mrz.sex, composite ? "high" : "low", "mrz");
  if (mrz.nationality) out.citizenship = field(mrz.nationality, composite ? "high" : "low", "mrz");
  // I nomi della MRZ perdono accenti e apostrofi: sempre da guardare.
  if (mrz.lastName) out.lastName = field(titleCaseName(mrz.lastName), "medium", "mrz");
  if (mrz.firstName) out.firstName = field(titleCaseName(mrz.firstName), "medium", "mrz");
  return out;
}

/** Il campo letto e quello del codice fiscale non tornano: il dato scende a `low`. */
const downgrade = <T>(f: ReadField<T> | undefined): ReadField<T> | undefined =>
  f ? { ...f, confidence: "low" } : f;

export function readDocument(input: DocumentReadingInput): DocumentReading {
  const { kind, today } = input;
  const lines = input.lines ?? [];
  const findings: CheckFinding[] = [];
  let fields: ReadFields = {};

  // 1. MRZ (solo sui documenti che ce l'hanno).
  let mrz: MrzResult | null = null;
  if (MRZ_KINDS.has(kind)) {
    mrz = findMrz(lines, today);
    if (!mrz) {
      findings.push({ code: "mrz_not_found", severity: "notice", field: "documentNumber" });
    } else {
      fields = fieldsFromMrz(mrz);
      if (!isMrzFullyChecked(mrz)) findings.push({ code: "mrz_check_failed", severity: "notice" });
      const detected = mrzDocumentKind(mrz);
      if (detected !== "other" && detected !== kind) {
        findings.push({ code: "document_kind_mismatch", severity: "notice", params: { detected } });
      }
    }
  }

  // 2. Patente: i campi numerati, senza verifica.
  if (kind === "driving_license") {
    const dl = readDrivingLicenseFields(lines, today);
    if (dl.lastName) fields.lastName = field(dl.lastName, "low", "text");
    if (dl.firstName) fields.firstName = field(dl.firstName, "low", "text");
    if (dl.birthDate) fields.birthDate = field(dl.birthDate, "low", "text");
    if (dl.issuedAt) fields.issuedAt = field(dl.issuedAt, "low", "text");
    if (dl.expiresAt) fields.expiresAt = field(dl.expiresAt, "low", "text");
    if (dl.issuer) fields.issuer = field(dl.issuer, "low", "text");
    if (dl.number) fields.documentNumber = field(dl.number, "low", "text");
  }

  // 3. Codice fiscale: letto (codice a barre o testo), altrimenti quello già confermato.
  const found = findTaxCodes({ barcodes: input.barcodes, lines });
  const read = found[0] ?? null;
  const knownParsed = input.known?.taxCode ? findTaxCodes({ barcodes: [input.known.taxCode] })[0] ?? null : null;
  if (read && knownParsed && read.parts.canonical !== knownParsed.parts.canonical) {
    findings.push({ code: "tax_code_differs_from_known", severity: "review", field: "taxCode" });
  }
  if (!read && kind === "health_card") {
    findings.push({ code: "tax_code_not_read", severity: "notice", field: "taxCode" });
  }
  const cf = read ?? knownParsed;

  if (cf) {
    const parts = cf.parts;
    if (read) fields.taxCode = field(parts.code, "high", read.source);
    if (parts.isOmocode) findings.push({ code: "tax_code_omocode", severity: "notice", field: "taxCode" });

    // Nomi stampati che tornano col codice: grafia vera, affidabilità alta.
    const printed = namesMatchingTaxCode(lines, parts);
    if (printed.lastName) fields.lastName = field(printed.lastName, "high", "text");
    if (printed.firstName) fields.firstName = field(printed.firstName, "high", "text");

    // Confronto col documento (MRZ o patente) prima di riempire dal codice.
    const mismatches = compareTaxCode(parts, {
      lastName: fields.lastName?.value,
      firstName: fields.firstName?.value,
      birthDate: fields.birthDate?.value,
      sex: fields.sex?.value,
    });
    for (const code of mismatches) findings.push({ code, severity: "review", field: "taxCode" });
    if (mismatches.includes("tax_code_surname_mismatch")) fields.lastName = downgrade(fields.lastName);
    if (mismatches.includes("tax_code_name_mismatch")) fields.firstName = downgrade(fields.firstName);
    if (mismatches.includes("tax_code_birth_date_mismatch")) fields.birthDate = downgrade(fields.birthDate);
    if (mismatches.includes("tax_code_sex_mismatch")) fields.sex = downgrade(fields.sex);

    // Una MRZ o patente che torna col codice: i nomi restano da guardare per la
    // grafia, ma data e sesso salgono ad `high`.
    if (!mismatches.includes("tax_code_birth_date_mismatch") && fields.birthDate) {
      fields.birthDate = { ...fields.birthDate, confidence: "high" };
    }
    if (!mismatches.includes("tax_code_sex_mismatch") && fields.sex) fields.sex = { ...fields.sex, confidence: "high" };

    // Quello che il documento non dice, lo dice il codice.
    const birthDate =
      fields.birthDate?.value ?? taxCodeBirthDate(parts, today, [input.known?.birthDate, mrz?.birthDate?.value]);
    if (!fields.birthDate) fields.birthDate = field(birthDate, "high", "tax_code");
    if (!fields.sex) fields.sex = field(parts.sex, "high", "tax_code");

    const place = birthPlaceFromCode(parts.placeCode, birthDate);
    if (place) fields.birthPlace = field(place, "high", "tax_code");
    findings.push(
      ...checkBirthPlace({
        birthMunicipalityCode: place?.kind === "municipality" ? place.code : null,
        birthCountry: place?.kind === "country" ? place.code : null,
        birthDate,
        taxCodePlace: parts.placeCode,
      }).filter((f) => f.code !== "birth_place_missing"),
    );
    if (!place && !parts.placeCode.startsWith("Z")) {
      findings.push({ code: "birth_place_unknown", severity: "review", field: "birthPlace" });
    }
    // Nato in Italia e documento senza cittadinanza: non la si deduce (si può
    // nascere in Italia senza essere italiani), resta da scegliere.
  }

  // 4. Documento scaduto.
  const expiresAt = fields.expiresAt?.value;
  if (expiresAt && expiresAt < today) {
    const code = kind === "residence_permit" ? "residence_permit_expired" : "identity_document_expired";
    findings.push({ code, severity: "error", field: "expiresAt" });
  }

  return {
    kind,
    fields,
    mrz: mrz ? { documentKind: mrzDocumentKind(mrz), fullyChecked: isMrzFullyChecked(mrz) } : null,
    findings: dedupe(findings).map(finding),
  };
}

function dedupe(list: CheckFinding[]): CheckFinding[] {
  const seen = new Set<string>();
  return list.filter((f) => (seen.has(f.code) ? false : (seen.add(f.code), true)));
}

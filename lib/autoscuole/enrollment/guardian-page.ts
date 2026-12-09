/**
 * REG-861 — pagina web del genitore aperta dal link (gestionale T-1.19, scelte
 * 7.6 e 7.7). Logica pura: a che passo è il genitore, controllo dei suoi dati e
 * del documento scritto a mano (niente AI, niente lettura automatica sul web).
 * La usano le route `/api/genitore/[token]/…`, la pagina e i test.
 */
import { ageOn } from "@/lib/autoscuole/student-checks/age";
import { compareTaxCode, normalizeTaxCode, parseTaxCode } from "@/lib/autoscuole/student-checks/tax-code";

/** Tipi di documento che il genitore può scegliere (sottoinsieme di `IDENTITY_DOCUMENT_TYPES`). */
export const GUARDIAN_DOCUMENT_TYPES = ["identity_card", "passport", "driving_license"] as const;
export type GuardianDocumentType = (typeof GUARDIAN_DOCUMENT_TYPES)[number];

export const GUARDIAN_DOCUMENT_LABELS: Record<GuardianDocumentType, string> = {
  identity_card: "Carta d'identità",
  passport: "Passaporto",
  driving_license: "Patente",
};

/** Il passaporto si fotografa solo nella pagina con la foto; gli altri fronte e retro. */
export const needsBackPhoto = (type: GuardianDocumentType) => type !== "passport";

/** Lato lungo massimo delle foto caricate dalla pagina (ridotte nel browser). */
export const GUARDIAN_PHOTO_MAX_SIDE = 2000;
/** Limite del corpo delle route di Vercel (4,5 MB) con un margine. */
export const GUARDIAN_PHOTO_MAX_BYTES = 4 * 1024 * 1024;

// ── Passi ───────────────────────────────────────────────────────────────────

export type GuardianPageStep = "intro" | "data" | "document" | "review" | "sign";

export type GuardianProgress = {
  /** Nome, cognome e codice fiscale salvati dal genitore. */
  dataDone: boolean;
  /** Documento con foto e numero. */
  documentDone: boolean;
  /** Documento confermato («Sono giusti»). */
  documentConfirmed: boolean;
};

/** Da dove riparte chi riapre il link: niente di già fatto si rifà. */
export function resumeStep(p: GuardianProgress): GuardianPageStep {
  if (p.documentConfirmed && p.dataDone) return "sign";
  if (p.documentDone && p.dataDone) return "review";
  if (p.dataDone) return "document";
  return "intro";
}

/** Barra dei passi in alto: 1 dati, 2 documento (e verifica), 3 firma. g01 non ce l'ha. */
export const stepBar = (step: GuardianPageStep): number =>
  step === "data" ? 1 : step === "document" || step === "review" ? 2 : step === "sign" ? 3 : 0;

// ── Dati del genitore ───────────────────────────────────────────────────────

export type GuardianDataInput = { firstName: string; lastName: string; taxCode: string };
export type GuardianDataField = keyof GuardianDataInput;

export const GUARDIAN_DATA_ERRORS = {
  first_name: "Scrivi il tuo nome.",
  last_name: "Scrivi il tuo cognome.",
  tax_code_format: "Il codice fiscale ha 16 caratteri: controllalo.",
  tax_code_check_char: "Il codice fiscale non torna: controlla di averlo scritto bene.",
  tax_code_name: "Il codice fiscale non corrisponde a nome e cognome.",
  minor: "Serve la firma di un genitore maggiorenne.",
} as const;
export type GuardianDataError = keyof typeof GUARDIAN_DATA_ERRORS;

const cleanName = (s: string) => s.trim().replace(/\s+/g, " ");
const hasLetters = (s: string) => /[A-Za-zÀ-ÿ]/.test(s);

/**
 * Data di nascita dal codice fiscale. Il codice dà solo le ultime due cifre
 * dell'anno: si prende il secolo che rende la persona non più vecchia di 110
 * anni e non nata nel futuro.
 */
export function birthDateFromTaxCode(parts: { year2: string; month: number; day: number }, today: string): string {
  const yy = Number(parts.year2);
  const thisYear = Number(today.slice(0, 4));
  const year = 2000 + yy <= thisYear ? 2000 + yy : 1900 + yy;
  return `${year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export type GuardianDataCheck =
  | {
      ok: true;
      value: { firstName: string; lastName: string; taxCode: string; birthDate: string; sex: "M" | "F" };
    }
  | { ok: false; field: GuardianDataField; error: GuardianDataError };

/**
 * Nome, cognome e codice fiscale del genitore: forma e carattere di controllo
 * del codice, coerenza con nome e cognome, genitore maggiorenne. Il primo
 * errore trovato, sul suo campo.
 */
export function checkGuardianData(input: GuardianDataInput, today: string): GuardianDataCheck {
  const firstName = cleanName(input.firstName);
  const lastName = cleanName(input.lastName);
  if (!firstName || !hasLetters(firstName)) return { ok: false, field: "firstName", error: "first_name" };
  if (!lastName || !hasLetters(lastName)) return { ok: false, field: "lastName", error: "last_name" };
  const parsed = parseTaxCode(input.taxCode);
  if (!parsed.ok) return { ok: false, field: "taxCode", error: parsed.error };
  const mismatch = compareTaxCode(parsed.parts, { firstName, lastName });
  if (mismatch.length > 0) return { ok: false, field: "taxCode", error: "tax_code_name" };
  const birthDate = birthDateFromTaxCode(parsed.parts, today);
  const age = ageOn(birthDate, today);
  if (age !== null && age < 18) return { ok: false, field: "taxCode", error: "minor" };
  return {
    ok: true,
    value: { firstName, lastName, taxCode: normalizeTaxCode(input.taxCode), birthDate, sex: parsed.parts.sex },
  };
}

// ── Documento del genitore ──────────────────────────────────────────────────

export type GuardianDocumentInput = {
  documentType: GuardianDocumentType;
  frontKey: string | null;
  backKey: string | null;
  number: string;
  /** `YYYY-MM-DD` */
  expiresAt: string;
};
export type GuardianDocumentField = "front" | "back" | "number" | "expiresAt";

export const GUARDIAN_DOCUMENT_ERRORS = {
  front: "Manca la foto del documento.",
  back: "Manca la foto del retro.",
  number: "Scrivi il numero del documento.",
  expires_missing: "Scrivi quando scade.",
  expired: "Il documento è scaduto: ne serve uno valido.",
} as const;
export type GuardianDocumentError = keyof typeof GUARDIAN_DOCUMENT_ERRORS;

/** Numero del documento: maiuscolo, spazi singoli. */
export const normalizeDocumentNumber = (s: string) => s.trim().replace(/\s+/g, " ").toUpperCase();

export type GuardianDocumentCheck =
  | { ok: true; value: GuardianDocumentInput }
  | { ok: false; field: GuardianDocumentField; error: GuardianDocumentError };

export function checkGuardianDocument(input: GuardianDocumentInput, today: string): GuardianDocumentCheck {
  if (!input.frontKey) return { ok: false, field: "front", error: "front" };
  if (needsBackPhoto(input.documentType) && !input.backKey) return { ok: false, field: "back", error: "back" };
  const number = normalizeDocumentNumber(input.number);
  if (number.replace(/[^A-Z0-9]/g, "").length < 5) return { ok: false, field: "number", error: "number" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expiresAt)) {
    return { ok: false, field: "expiresAt", error: "expires_missing" };
  }
  if (input.expiresAt < today) return { ok: false, field: "expiresAt", error: "expired" };
  return {
    ok: true,
    value: { ...input, number, backKey: needsBackPhoto(input.documentType) ? input.backKey : null },
  };
}

// ── Testi ───────────────────────────────────────────────────────────────────

/** «Sara si sta iscrivendo per la patente A1. È minorenne, quindi serve anche la tua firma.» */
export function introText(student: string, licenseCategory: string | null): string {
  const what = licenseCategory ? ` per la patente ${licenseCategory}` : "";
  return `${student} si sta iscrivendo${what}. È minorenne, quindi serve anche la tua firma.`;
}

const MONTHS = [
  "gennaio",
  "febbraio",
  "marzo",
  "aprile",
  "maggio",
  "giugno",
  "luglio",
  "agosto",
  "settembre",
  "ottobre",
  "novembre",
  "dicembre",
];

/** `2029-03-03` → «3 marzo 2029». */
export function longDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

// ── Firma (REG-861, decisione del 9/12: niente codice, link personale + conferma) ──

/** La casella di g03 (variante approvata il 9/12). */
export const guardianConsentText = (student: string) =>
  `Sono il genitore (o il tutore) di ${student}, ho letto il contratto e acconsento all'iscrizione.`;

/** «3 pagine»: circa 2200 caratteri a pagina, almeno una. */
export function contractPagesLabel(texts: readonly string[]): string {
  const chars = texts.reduce((n, t) => n + t.length, 0);
  const pages = Math.max(1, Math.ceil(chars / 2200));
  return pages === 1 ? "1 pagina" : `${pages} pagine`;
}

/** Il testo firmato, in forma fissa: titolo, versione e testo di ogni documento, in ordine. */
export function signedTextCanonical(
  docs: readonly { kind: string; version: number; title: string; body: string }[],
): string {
  return JSON.stringify(
    [...docs]
      .sort((a, b) => a.kind.localeCompare(b.kind))
      .map((d) => ({ kind: d.kind, version: d.version, title: d.title, body: d.body })),
  );
}

/**
 * Il fascicolo è «completo» per la famiglia quando ogni voce è fatta o è solo
 * in verifica dalla segreteria (g04 «completo ed è arrivato all'autoscuola»).
 */
export const familyDossierComplete = (items: readonly { state: string }[]) =>
  items.length > 0 && items.every((i) => i.state === "done" || i.state === "review");

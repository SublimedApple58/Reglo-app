import {
  checkPortalImage,
  PORTAL_PHOTO_SPEC,
  PORTAL_SIGNATURE_SPEC,
} from "@/lib/portal-image-specs";
import { getComune, getStatoEstero } from "@/lib/geo/italian-places";

import { checkMinimumAge, isMinorOn } from "./age";
import { checkBirthPlace } from "./places";
import { compareTaxCode, parseTaxCode } from "./tax-code";
import type {
  CheckActor,
  CheckFinding,
  DossierDocument,
  DossierEvaluation,
  DossierItem,
  DossierItemKey,
  PortalImageMeta,
  ReadinessIssueWithSeverity,
  StudentDossier,
} from "./types";

/**
 * Valutazione del fascicolo dell'allievo (REG-852, gestionale T-1.10): tutti i
 * controlli di F1, il semaforo per voce e `ready`. Pura: niente database,
 * niente orologio (la data di oggi la passa chi chiama, in ora di Roma).
 *
 * La Motorizzazione (003 #13) la riusa e aggiunge solo i controlli d'invio.
 */

/** Limiti di lunghezza dei dati per il Ministero (003 §2.3). */
export const MINISTRY_LENGTHS = {
  firstName: 35,
  lastName: 35,
  residenceStreetType: 6,
  residenceStreet: 34,
  residenceNumber: 6,
} as const;

/** Mesi di validità della visita medica per presentare la domanda (003 §5.3 punto 5). */
export const MEDICAL_VISIT_VALIDITY_MONTHS = { monocratic: 3, commission: 6 } as const;

/** Un documento che scade entro questi giorni dà un avviso. */
export const EXPIRING_SOON_DAYS = 30;

/**
 * Cittadinanze che NON chiedono il permesso di soggiorno: Unione europea, SEE e
 * Svizzera (codici ISO 3166 alpha-3).
 */
const NO_PERMIT_CITIZENSHIPS = new Set([
  "ITA", "AUT", "BEL", "BGR", "HRV", "CYP", "CZE", "DNK", "EST", "FIN", "FRA", "DEU",
  "GRC", "HUN", "IRL", "LVA", "LTU", "LUX", "MLT", "NLD", "POL", "PRT", "ROU", "SVK",
  "SVN", "ESP", "SWE", "NOR", "ISL", "LIE", "CHE",
]);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `YYYY-MM-DD` + n mesi, con il giorno tenuto nel mese (31/1 + 1 = 28/2). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const lastDay = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, lastDay)).padStart(2, "0")}`;
}

const addDays = (date: string, days: number) => {
  const t = new Date(`${date}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
};

const blank = (v: string | null | undefined) => !v || !v.trim();

/** Cittadinanza → ISO3 (accetta anche il codice Z). Null se non riconosciuta. */
function citizenshipIso3(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = value.trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(v)) return v;
  if (/^Z\d{3}$/.test(v)) return getStatoEstero(v)?.iso3 ?? null;
  return null;
}

export const needsResidencePermit = (citizenship: string | null | undefined) => {
  const iso3 = citizenshipIso3(citizenship);
  return iso3 !== null && !NO_PERMIT_CITIZENSHIPS.has(iso3);
};

function checkDocument(
  doc: DossierDocument | null | undefined,
  prefix: "identity_document" | "residence_permit",
  today: string,
): CheckFinding[] {
  const field = prefix === "identity_document" ? "identityDocument" : "residencePermit";
  if (!doc || blank(doc.number)) return [{ code: `${prefix}_missing`, severity: "error", field }];
  if (!doc.expiresAt || !ISO_DATE.test(doc.expiresAt)) {
    return [{ code: `${prefix}_expiry_missing`, severity: "error", field }];
  }
  if (doc.expiresAt < today) return [{ code: `${prefix}_expired`, severity: "error", field }];
  if (doc.expiresAt <= addDays(today, EXPIRING_SOON_DAYS)) {
    return [{ code: `${prefix}_expiring_soon`, severity: "notice", field, params: { expiresAt: doc.expiresAt } }];
  }
  return [];
}

function checkMedical(medical: StudentDossier["medical"], today: string): CheckFinding[] {
  const field = "medicalCertificate";
  if (!medical || blank(medical.protocol)) {
    return [{ code: "medical_missing", severity: "error", field }];
  }
  const out: CheckFinding[] = [];
  if (!medical.doctorType) out.push({ code: "medical_doctor_type_missing", severity: "error", field });
  if (!medical.visitAt || !ISO_DATE.test(medical.visitAt)) {
    out.push({ code: "medical_visit_date_missing", severity: "error", field });
  } else if (medical.visitAt > today) {
    out.push({ code: "medical_visit_in_future", severity: "error", field });
  } else if (medical.doctorType) {
    const months = MEDICAL_VISIT_VALIDITY_MONTHS[medical.doctorType];
    if (addMonths(medical.visitAt, months) < today) {
      out.push({ code: "medical_visit_too_old", severity: "error", field, params: { months } });
    }
  }
  if (medical.expiresAt && ISO_DATE.test(medical.expiresAt) && medical.expiresAt < today) {
    out.push({ code: "medical_expired", severity: "error", field });
  }
  return out;
}

function checkPortal(
  meta: PortalImageMeta | null | undefined,
  kind: "photo" | "signature",
): CheckFinding[] {
  if (!meta) return [{ code: `${kind}_missing`, severity: "error", field: kind }];
  const issues = checkPortalImage(kind === "photo" ? PORTAL_PHOTO_SPEC : PORTAL_SIGNATURE_SPEC, meta);
  return issues.length
    ? [{ code: `${kind}_not_compliant`, severity: "error", field: kind, params: { issues: issues.join(",") } }]
    : [];
}

function checkResidence(d: StudentDossier): CheckFinding[] {
  const out: CheckFinding[] = [];
  const field = "residence";
  if (
    blank(d.residenceMunicipalityCode) ||
    blank(d.residenceStreet) ||
    blank(d.residenceNumber) ||
    blank(d.residencePostalCode)
  ) {
    return [{ code: "residence_missing", severity: "error", field }];
  }
  // Residenza: solo i comuni di oggi (regola di REG-879).
  const comune = getComune(d.residenceMunicipalityCode!);
  if (!comune || !comune.attivo) out.push({ code: "residence_municipality_invalid", severity: "error", field });
  if (!/^\d{5}$/.test(d.residencePostalCode!.trim())) {
    out.push({ code: "residence_postal_code_invalid", severity: "error", field });
  }
  for (const key of ["residenceStreetType", "residenceStreet", "residenceNumber"] as const) {
    const value = d[key]?.trim() ?? "";
    if (value.length > MINISTRY_LENGTHS[key]) {
      out.push({ code: "residence_too_long", severity: "error", field: key, params: { max: MINISTRY_LENGTHS[key] } });
    }
  }
  return out;
}

function checkPersonalData(d: StudentDossier): CheckFinding[] {
  const out: CheckFinding[] = [];
  for (const key of ["firstName", "lastName"] as const) {
    const value = d[key]?.trim() ?? "";
    if (!value) out.push({ code: `${key === "firstName" ? "first_name" : "last_name"}_missing`, severity: "error", field: key });
    else if (value.length > MINISTRY_LENGTHS[key]) {
      out.push({ code: "name_too_long", severity: "error", field: key, params: { max: MINISTRY_LENGTHS[key] } });
    }
  }
  if (!d.sex) out.push({ code: "sex_missing", severity: "error", field: "sex" });
  if (!d.birthDate || !ISO_DATE.test(d.birthDate)) {
    out.push({ code: "birth_date_missing", severity: "error", field: "birthDate" });
  }
  if (blank(d.citizenship)) out.push({ code: "citizenship_missing", severity: "error", field: "citizenship" });
  return out;
}

/** Codice fiscale + luogo di nascita (il luogo si confronta col codice). */
function checkTaxCodeAndPlace(d: StudentDossier): { taxCode: CheckFinding[]; place: CheckFinding[] } {
  if (blank(d.taxCode)) {
    return {
      taxCode: [{ code: "tax_code_missing", severity: "error", field: "taxCode" }],
      place: checkBirthPlace({ ...d }),
    };
  }
  const parsed = parseTaxCode(d.taxCode!);
  if (!parsed.ok) {
    return {
      taxCode: [{ code: parsed.error, severity: "error", field: "taxCode" }],
      place: checkBirthPlace({ ...d }),
    };
  }
  const taxCode: CheckFinding[] = compareTaxCode(parsed.parts, d).map((code) => ({
    code,
    severity: "review" as const,
    field: "taxCode",
  }));
  if (parsed.parts.isOmocode) taxCode.push({ code: "tax_code_omocode", severity: "notice", field: "taxCode" });
  const place = checkBirthPlace({ ...d, taxCodePlace: parsed.parts.placeCode });
  // Il confronto col codice fiscale va nella voce del codice fiscale.
  return {
    taxCode: [...taxCode, ...place.filter((f) => f.field === "taxCode")],
    place: place.filter((f) => f.field !== "taxCode"),
  };
}

/** Chi deve agire, per codice. Di default l'allievo. */
const ACTOR_BY_CODE: Record<string, CheckActor> = {
  guardian_pending: "guardian",
  guardian_signature_review: "school",
  // Le 🟡 le guarda la segreteria; i dati che mancano li mette l'allievo.
  tax_code_surname_mismatch: "school",
  tax_code_name_mismatch: "school",
  tax_code_birth_date_mismatch: "school",
  tax_code_sex_mismatch: "school",
  tax_code_place_mismatch: "school",
  birth_place_not_valid_at_date: "school",
  birth_place_ceased_without_successor: "school",
  birth_country_not_in_list: "school",
  tax_code_place_historic_country: "school",
  tax_code_omocode: "school",
  age_below_category_minimum: "school",
};

/** Le frasi, pronte da mostrare. */
export const CHECK_MESSAGES: Record<string, (p: Record<string, string | number>) => string> = {
  first_name_missing: () => "Manca il nome.",
  last_name_missing: () => "Manca il cognome.",
  name_too_long: (p) => `Nome o cognome troppo lungo: al massimo ${p.max} caratteri.`,
  sex_missing: () => "Manca il sesso.",
  birth_date_missing: () => "Manca la data di nascita.",
  citizenship_missing: () => "Manca la cittadinanza.",
  birth_place_missing: () => "Manca il luogo di nascita.",
  birth_place_unknown: () => "Il comune di nascita non è nell'elenco ufficiale.",
  birth_place_not_valid_at_date: () => "Il comune di nascita non esisteva con quel nome alla data di nascita: da controllare.",
  birth_place_ceased_without_successor: () => "Comune di nascita soppresso senza un comune di oggi nell'elenco: controlla che sia giusto.",
  birth_country_not_in_list: () => "Stato di nascita che non esiste più: controlla che sia giusto.",
  tax_code_missing: () => "Manca il codice fiscale.",
  tax_code_format: () => "Il codice fiscale non è scritto bene.",
  tax_code_check_char: () => "Il codice fiscale non è valido: l'ultima lettera non torna.",
  tax_code_surname_mismatch: () => "Il codice fiscale non corrisponde al cognome.",
  tax_code_name_mismatch: () => "Il codice fiscale non corrisponde al nome.",
  tax_code_birth_date_mismatch: () => "Il codice fiscale non corrisponde alla data di nascita.",
  tax_code_sex_mismatch: () => "Il codice fiscale non corrisponde al sesso.",
  tax_code_place_mismatch: () => "Il codice fiscale non corrisponde al luogo di nascita.",
  tax_code_place_historic_country: () => "Il codice fiscale ha il codice di uno stato che non esiste più: normale per chi è nato lì prima.",
  tax_code_omocode: () => "Codice fiscale con omocodia: normale, ma da sapere.",
  residence_missing: () => "Manca la residenza completa (comune, indirizzo, civico, CAP).",
  residence_municipality_invalid: () => "Il comune di residenza non è un comune di oggi.",
  residence_postal_code_invalid: () => "Il CAP deve avere 5 cifre.",
  residence_too_long: (p) => `Indirizzo troppo lungo: al massimo ${p.max} caratteri.`,
  identity_document_missing: () => "Manca il documento d'identità.",
  identity_document_expiry_missing: () => "Manca la scadenza del documento d'identità.",
  identity_document_expired: () => "Il documento d'identità è scaduto.",
  identity_document_expiring_soon: (p) => `Il documento d'identità scade il ${p.expiresAt}.`,
  residence_permit_missing: () => "Manca il permesso di soggiorno.",
  residence_permit_expiry_missing: () => "Manca la scadenza del permesso di soggiorno.",
  residence_permit_expired: () => "Il permesso di soggiorno è scaduto.",
  residence_permit_expiring_soon: (p) => `Il permesso di soggiorno scade il ${p.expiresAt}.`,
  medical_missing: () => "Manca il certificato medico.",
  medical_doctor_type_missing: () => "Manca chi ha fatto la visita (medico o commissione).",
  medical_visit_date_missing: () => "Manca la data della visita medica.",
  medical_visit_in_future: () => "La data della visita medica è nel futuro.",
  medical_visit_too_old: (p) => `La visita medica ha più di ${p.months} mesi: va rifatta.`,
  medical_expired: () => "Il certificato medico è scaduto.",
  photo_missing: () => "Manca la foto.",
  photo_not_compliant: () => "La foto non rispetta le misure del Portale.",
  signature_missing: () => "Manca la firma.",
  signature_not_compliant: () => "La firma non rispetta le misure del Portale.",
  guardian_missing: () => "Sei minorenne: servono i dati di un genitore.",
  guardian_pending: () => "Il genitore deve ancora completare dati, documento e firma.",
  guardian_signature_review: () => "Il genitore ha firmato dal link: guarda il suo documento accanto ai dati.",
  license_category_missing: () => "Manca la patente da prendere.",
  // Lettura dei documenti sul telefono (REG-850).
  mrz_not_found: () => "Non siamo riusciti a leggere le righe in fondo al documento: controlla i dati.",
  mrz_check_failed: () => "Alcuni dati del documento non sono stati letti con certezza: controllali.",
  document_kind_mismatch: () => "Il documento fotografato sembra di un altro tipo: controlla di aver scelto quello giusto.",
  tax_code_not_read: () => "Non siamo riusciti a leggere il codice fiscale: scrivilo a mano.",
  tax_code_differs_from_known: () => "Il codice fiscale del documento è diverso da quello già inserito.",
  age_below_category_minimum: (p) =>
    `Per la ${p.category} servono ${p.minAge} anni${p.exception ? ` (${p.exception})` : ""}: ora ne ha ${p.age}.`,
};

export const checkMessage = (f: CheckFinding) =>
  CHECK_MESSAGES[f.code]?.(f.params ?? {}) ?? f.code;

/**
 * I 🟡 sull'anagrafica: il codice fiscale che non torna con nome, cognome,
 * data, sesso o luogo. Li conferma la segreteria guardando la tessera
 * (REG-865): da confermati non fermano più.
 */
export const DATA_REVIEW_CODES = [
  "tax_code_surname_mismatch",
  "tax_code_name_mismatch",
  "tax_code_birth_date_mismatch",
  "tax_code_sex_mismatch",
  "tax_code_place_mismatch",
] as const;

export type EvaluateOptions = {
  /** Oggi, `YYYY-MM-DD`, nel fuso di Roma. */
  today: string;
  /** Codici 🟡 che la segreteria ha guardato e confermato: non fermano più. */
  confirmedCodes?: readonly string[];
};

/** Tutti i controlli sul fascicolo, voce per voce. */
export function evaluateDossier(d: StudentDossier, options: EvaluateOptions): DossierEvaluation {
  const { today } = options;
  const confirmed = new Set(options.confirmedCodes ?? []);
  const minor = d.birthDate && ISO_DATE.test(d.birthDate) ? isMinorOn(d.birthDate, today) : false;
  const { taxCode, place } = checkTaxCodeAndPlace(d);

  const byItem: Array<[DossierItemKey, CheckFinding[]]> = [
    ["personal_data", [...checkPersonalData(d), ...place]],
    ["tax_code", taxCode],
    ["residence", checkResidence(d)],
    ["identity_document", checkDocument(d.identityDocument, "identity_document", today)],
  ];
  if (needsResidencePermit(d.citizenship)) {
    byItem.push(["residence_permit", checkDocument(d.residencePermit, "residence_permit", today)]);
  }
  byItem.push(
    ["medical_certificate", checkMedical(d.medical, today)],
    ["photo", checkPortal(d.photo, "photo")],
    ["signature", checkPortal(d.signature, "signature")],
  );
  if (minor) {
    byItem.push([
      "guardian",
      !d.guardian
        ? [{ code: "guardian_missing", severity: "error", field: "guardian" }]
        : d.guardian.status !== "completed"
          ? [{ code: "guardian_pending", severity: "error", field: "guardian" }]
          : d.guardian.signatureReviewed === false
            ? [{ code: "guardian_signature_review", severity: "review", field: "guardian" }]
            : [],
    ]);
  }
  byItem.push([
    "license_path",
    blank(d.licenseCategory)
      ? [{ code: "license_category_missing", severity: "error", field: "licenseCategory" }]
      : checkMinimumAge({ licenseCategory: d.licenseCategory, birthDate: d.birthDate, today }),
  ]);

  const blocking = (f: CheckFinding) =>
    f.severity === "error" || (f.severity === "review" && !confirmed.has(f.code));

  const items: DossierItem[] = byItem.map(([key, findings]) => ({
    key,
    findings,
    state: findings.some((f) => f.severity === "error")
      ? "missing"
      : findings.some(blocking)
        ? "review"
        : "ok",
  }));

  const issues: ReadinessIssueWithSeverity[] = items.flatMap((item) =>
    item.findings
      .filter((f) => !(f.severity === "review" && confirmed.has(f.code)))
      .map((f) => ({
        code: f.code,
        severity: f.severity,
        item: item.key,
        ...(f.field ? { field: f.field } : {}),
        actor: ACTOR_BY_CODE[f.code] ?? "student",
        message: checkMessage(f),
      })),
  );

  const done = items.filter((i) => i.state === "ok").length;
  return {
    ready: items.every((i) => i.state === "ok"),
    items,
    done,
    total: items.length,
    issues,
  };
}

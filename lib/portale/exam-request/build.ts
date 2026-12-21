/**
 * Richiesta d'esame (porta al foglio rosa) costruita dai dati del fascicolo
 * (REG-882, piano 014, punti 1 e 4). File puro: lo usano la GET, la vista e i
 * test. Niente qui scrive o invia.
 *
 * Fonte dei campi: i WSDL Richiesta Patenti v1.7 in
 * `lib/integrations/motorizzazione/specs/wsdl/` (REG-878):
 * - con certificato medico online → `DatiRichiestaEsameInserimentoCertificatoMedicoType`
 *   (codice fiscale + protocollo del certificato: anagrafica, foto, firma e
 *   dati medici li ha già il Portale dal medico);
 * - senza → `DatiRichiestaEsameInserimentoDecurtazioneType` (anagrafica completa,
 *   residenza, dati medici, validità, categorie).
 * Lunghezze dai tipi: cognome e nome ≤ 35, località estera ≤ 22, toponimo ≤ 6,
 * indirizzo ≤ 34, civico ≤ 6, CAP 5, ufficio 2, operatore 4, CIA `X999`.
 * Le etichette sono quelle del form web 🟡: si tarano in W0 col PIN.
 */

import {
  field,
  issuesOf,
  italianDate,
  ministryStatusLabel,
  officeField,
  operatorField,
  sendReason,
  up,
  type FieldOwner,
  type PortalePreview,
  type PreviewCodes,
  type PreviewField,
  type PreviewGroup,
  type PreviewIssue,
  type PreviewPortale,
} from "@/lib/portale/preview";

export type ExamRequestVariant = "medical_online" | "full";
export type { FieldOwner };
export type ExamFieldState = PreviewField["state"];
export type ExamField = PreviewField;
export type ExamGroup = PreviewGroup;
export type ExamIssue = PreviewIssue;
export type ExamRequestPreview = PortalePreview & { variant: ExamRequestVariant };

export type ExamRequestInput = {
  today: string; // YYYY-MM-DD
  student: {
    firstName: string | null;
    lastName: string | null;
    taxCode: string | null;
    sex: string | null;
    birthDate: string | null; // YYYY-MM-DD
    birthPlace:
      | { kind: "italy"; municipality: string | null; province: string | null }
      | { kind: "abroad"; country: string | null; locality: string | null }
      | null;
    residence: {
      province: string | null;
      municipality: string | null;
      streetType: string | null;
      street: string | null;
      number: string | null;
      postalCode: string | null;
    };
    hasPhoto: boolean;
    hasSignature: boolean;
  };
  practice: {
    caseId: string;
    category: string | null;
    transmission: string | null;
    enrolledAt: string | null;
    medicalProtocol: string | null;
    medicalVisitAt: string | null;
    medicalExpiresAt: string | null;
    medicalRestrictionCodes: string[];
    marcaOperativa: string | null;
    ministryStatus: string | null;
  };
  previousLicenses: Array<{ category: string; number: string | null }>;
  identity: { label: string; number: string | null; expiresAt: string | null } | null;
  codes: PreviewCodes;
  portale: PreviewPortale;
};


/** Categorie che il WSDL conosce (ElencoCategorieInputType). */
const WSDL_CATEGORIES = ["AM", "A1", "A2", "A", "B1", "B", "C1", "C", "D1", "D", "BE", "C1E", "CE", "D1E", "DE"];

/** Testo corto di ciò che manca, per le righe del controllo. */
const MISSING_TEXT: Record<string, string> = {
  officeCode: "Manca l'ufficio operativo dell'autoscuola",
  operatorCode: "Manca il codice operatore dell'autoscuola",
  cia: "Manca il codice CIA dell'autoscuola",
  enrolledAt: "Manca la data di iscrizione: si scrive col via",
  taxCode: "Manca il codice fiscale",
  medicalProtocol: "Manca il protocollo del certificato medico",
  medicalVisitAt: "Manca la data della visita medica",
  category: "Manca la patente richiesta",
  lastName: "Manca il cognome",
  firstName: "Manca il nome",
  sex: "Manca il sesso",
  birthDate: "Manca la data di nascita",
  birthPlace: "Manca il luogo di nascita",
  residence: "Manca la residenza",
  photo: "Manca la foto",
  signature: "Manca la firma",
  doctorCode: "Manca il codice del medico o dell'ente sanitario",
  validity: "Manca la validità della patente indicata dal medico",
  identity: "Manca il documento d'identità",
};

export function buildExamRequest(input: ExamRequestInput): ExamRequestPreview {
  const { student: s, practice: p, codes: c } = input;
  const variant: ExamRequestVariant = p.medicalProtocol ? "medical_online" : "full";
  const service =
    variant === "medical_online"
      ? c.paymentMode === "pagopa"
        ? "inserimentoRichiestaEsameCertificatoMedicoPagoPA"
        : "inserimentoRichiestaEsameCertificatoMedicoDecurtazione"
      : c.paymentMode === "pagopa"
        ? "inserimentoRichiestaEsamePagoPA"
        : "inserimentoRichiestaEsameDecurtazione";
  const full = variant === "full";
  const category = up(p.category) ?? "";

  // ── Pratica: i codici dell'autoscuola e la data di iscrizione ──
  const practice: ExamGroup = {
    key: "practice",
    title: "Pratica",
    fields: [
      officeField(c),
      operatorField(c),
      field("cia", "Codice CIA", c.ciaProvince && c.ciaCode ? `${c.ciaProvince} ${c.ciaCode}` : null, {
        fix: "settings",
        owner: "owner",
      }),
      field("enrolledAt", "Data di iscrizione", italianDate(p.enrolledAt), { owner: "office" }),
      {
        key: "payment",
        label: "Tipo di pagamento",
        value: c.paymentMode === "pagopa" ? "pagoPA" : "Decurtazione credito",
        state: "ok",
        fix: "settings",
      },
    ],
  };

  // ── Richiedente ──
  const birth = s.birthPlace;
  const applicant: ExamGroup = {
    key: "applicant",
    title: "Richiedente",
    note: full ? undefined : "Con il certificato online il Portale li prende dal medico: Reglo li confronta.",
    fields: [
      field("lastName", "Cognome", up(s.lastName), { max: 35, fix: "personal", owner: "student" }),
      field("firstName", "Nome", up(s.firstName), { max: 35, fix: "personal", owner: "student" }),
      field("taxCode", "Codice fiscale", up(s.taxCode), {
        pattern: /^[A-Z0-9]{16}$/,
        patternNote: "Il codice fiscale ha 16 caratteri.",
        fix: "personal",
        owner: "student",
      }),
      field("sex", "Sesso", s.sex === "M" || s.sex === "F" ? s.sex : null, { fix: "personal", owner: "student" }),
      field("birthDate", "Data di nascita", italianDate(s.birthDate), { fix: "personal", owner: "student" }),
      ...(birth?.kind === "abroad"
        ? [
            field("birthCountry", "Stato estero di nascita", up(birth.country), { fix: "personal", owner: "student" }),
            field("birthLocality", "Località estera di nascita", up(birth.locality), { max: 22, fix: "personal", owner: "student" }),
          ]
        : [
            field("birthPlace", "Comune di nascita", up(birth?.kind === "italy" ? birth.municipality : null), {
              fix: "personal",
              owner: "student",
            }),
            field("birthProvince", "Provincia di nascita", birth?.kind === "italy" ? up(birth.province) : null, {
              fix: "personal",
              owner: "student",
            }),
          ]),
      field("photo", "Foto", s.hasPhoto ? "Caricata" : null, { fix: "photo", owner: "student" }),
      field("signature", "Firma", s.hasSignature ? "Caricata" : null, { fix: "photo", owner: "student" }),
    ],
  };

  // ── Residenza ──
  const r = s.residence;
  const residence: ExamGroup = {
    key: "residence",
    title: "Residenza",
    fields: [
      field("residenceProvince", "Provincia", up(r.province), { fix: "residence", owner: "student" }),
      field("residenceMunicipality", "Comune", up(r.municipality), { fix: "residence", owner: "student" }),
      field("residenceStreetType", "Toponimo", up(r.streetType), { max: 6, fix: "residence", owner: "student" }),
      field("residenceStreet", "Indirizzo", up(r.street), { max: 34, fix: "residence", owner: "student" }),
      field("residenceNumber", "Numero civico", up(r.number), { max: 6, fix: "residence", owner: "student" }),
      field("residencePostalCode", "CAP", r.postalCode, {
        pattern: /^\d{5}$/,
        patternNote: "Il CAP ha 5 cifre.",
        fix: "residence",
        owner: "student",
      }),
    ],
  };

  // ── Certificato medico ──
  const expired = Boolean(p.medicalExpiresAt && p.medicalExpiresAt.slice(0, 10) < input.today);
  const visit = field("medicalVisitAt", "Data della visita", italianDate(p.medicalVisitAt), { fix: "medical", owner: "student" });
  const medical: ExamGroup = {
    key: "medical",
    title: "Certificato medico",
    fields: [
      field("medicalProtocol", "Protocollo del certificato", up(p.medicalProtocol), {
        required: !full,
        fix: "medical",
        owner: "student",
      }),
      expired ? { ...visit, state: "invalid", note: "Scaduto: la domanda va presentata entro 3 mesi dalla visita (6 con la commissione)." } : visit,
      ...(full
        ? [
            // Non li raccogliamo ancora: servono solo senza certificato online.
            field("doctorCode", "Codice del medico o dell'ente", null, { fix: "medical", owner: "office" }),
            field("validity", "Validità della patente", null, { fix: "medical", owner: "office" }),
          ]
        : []),
      {
        key: "restrictions",
        label: "Prescrizioni",
        value: p.medicalRestrictionCodes.length ? p.medicalRestrictionCodes.join(", ") : "Nessuna",
        state: "ok",
      },
    ],
  };

  // ── Patente ──
  const automatic = p.transmission === "automatic";
  const license: ExamGroup = {
    key: "license",
    title: "Patente",
    fields: [
      field("category", "Categoria richiesta", category || null, {
        pattern: new RegExp(`^(${WSDL_CATEGORIES.join("|")})$`),
        patternNote: "Categoria che il Portale non conosce.",
        owner: "office",
      }),
      { key: "annotations", label: "Annotazioni", value: automatic ? "78 · cambio automatico" : "Nessuna", state: "ok" },
      {
        key: "owned",
        label: "Patenti possedute",
        value: input.previousLicenses.length
          ? input.previousLicenses.map((l) => (l.number ? `${l.category} n. ${l.number}` : l.category)).join(", ")
          : "Nessuna",
        state: input.previousLicenses.some((l) => !l.number) ? "warning" : "ok",
        note: input.previousLicenses.some((l) => !l.number) ? "Manca il numero della patente già presa." : undefined,
        owner: "office",
      },
    ],
  };

  // ── Controlli di Reglo (non vanno sul Portale) ──
  const idExpired = Boolean(input.identity?.expiresAt && input.identity.expiresAt.slice(0, 10) < input.today);
  const checks: ExamGroup = {
    key: "checks",
    title: "Controlli di Reglo",
    note: "Non vanno sul Portale: servono a non farsi rifiutare la pratica.",
    fields: [
      input.identity
        ? {
            key: "identity",
            label: input.identity.label,
            value: input.identity.expiresAt ? `Scade il ${italianDate(input.identity.expiresAt)}` : "Senza scadenza letta",
            state: idExpired ? "invalid" : input.identity.expiresAt ? "ok" : "warning",
            note: idExpired ? "Scaduto." : undefined,
            fix: "identity",
            owner: "student",
          }
        : { key: "identity", label: "Documento d'identità", value: null, state: "missing", fix: "identity", owner: "student" },
    ],
  };

  const groups = [practice, applicant, residence, medical, license, checks];

  // Campi che vanno davvero sul Portale con questa strada.
  const sentKeys = new Set(
    full
      ? groups.filter((g) => g.key !== "checks").flatMap((g) => g.fields.map((f) => f.key))
      : ["officeCode", "operatorCode", "cia", "enrolledAt", "payment", "taxCode", "medicalProtocol", "category", "annotations", "owned",
         ...residence.fields.map((f) => f.key)],
  );
  // Senza certificato online foto e firma vanno sul Portale; con, servono solo a noi.
  const blockingKeys = new Set([...sentKeys, "identity", "medicalVisitAt"]);

  const issues = issuesOf(groups, (f) => blockingKeys.has(f.key), MISSING_TEXT);

  const counted = groups.filter((g) => g.key !== "checks").flatMap((g) => g.fields.filter((f) => sentKeys.has(f.key)));
  const filled = counted.filter((f) => f.state === "ok" || f.state === "warning").length;
  const ready = !issues.some((i) => i.blocking);

  const sent = p.marcaOperativa
    ? { label: `Inviata · marca operativa ${p.marcaOperativa}${ministryStatusLabel(p.ministryStatus) ? ` · ${ministryStatusLabel(p.ministryStatus)}` : ""}` }
    : null;
  const reason = sendReason({ sent: Boolean(sent), portale: input.portale, ready });

  return {
    kind: "exam_request",
    caseId: p.caseId,
    category,
    cardTitle: `Richiesta d'esame · Patente ${category || "—"}`,
    title: "Richiesta d'esame",
    subtitle: `Patente ${category || "—"} · ${variant === "medical_online" ? "con il certificato medico online" : "senza certificato medico online"}`,
    icon: "/images/3d/esame-3d.png",
    variant,
    service,
    groups,
    issues,
    filled,
    total: counted.length,
    ready,
    sent,
    // Nessun invio in questo lotto: il bottone resta spento e dice perché.
    send: { enabled: false, reason },
  };
}

/**
 * Il fascicolo come lo vede l'allievo nell'app (REG-862 card «Il tuo
 * fascicolo», REG-877 link a ogni campo). File puro.
 *
 * Le voci sono le otto delle anteprime approvate (REG-844, m02):
 * dati anagrafici, codice fiscale, documento d'identità (con il permesso di
 * soggiorno quando serve), residenza, foto e firma, certificato medico,
 * contratto e privacy, firma del genitore (solo minorenni). Le prime le
 * giudica `evaluateDossier` (REG-852); «Contratto e privacy» non è nella
 * libreria: è fatto quando contratto e informativa in vigore sono firmati e
 * i consensi obbligatori dati (REG-848, `contractSigned`). Foto e firma: per ora conta che ci siano; la conformità alle
 * misure del Portale arriva quando si salvano le misure (T-1.14).
 */
import { redoAppTarget, type ActiveRedo, type RedoReason } from "@/lib/autoscuole/fascicolo/redo";

import { evaluateDossier, isMinorOn } from "./index";
import type { CheckSeverity, DossierItem, ReadinessIssueWithSeverity, StudentDossier } from "./types";

export const APP_DOSSIER_ITEMS = [
  "personal_data",
  "tax_code",
  "identity_document",
  "residence",
  "photo_signature",
  "medical_certificate",
  "contract",
  "guardian",
] as const;
export type AppDossierItemKey = (typeof APP_DOSSIER_ITEMS)[number];

/**
 * - `done`: fatto (riga in «Fatti» con la spunta);
 * - `todo`: tocca all'allievo;
 * - `waiting`: aspetta qualcun altro (il genitore);
 * - `review`: fatto, la segreteria lo sta guardando.
 */
export type AppDossierItemState = "done" | "todo" | "waiting" | "review";

export type AppDossierIssue = {
  code: string;
  severity: CheckSeverity;
  /** Destinazione del link diretto (REG-877): `/fascicolo/<voce>?campo=<field>`. */
  field: string | null;
  message: string;
};

/** Una voce rimandata indietro dalla segreteria («Chiedi di rifare», REG-865). */
export type AppDossierRedo = {
  /** La voce rimandata: `photo`, `signature`, `identity`, `residence_permit`, `health_card`, `medical_certificate`. */
  target: string;
  /** Il campo dell'app da riaprire. */
  field: string;
  reasons: RedoReason[];
  note: string | null;
  /** La frase pronta da mostrare. */
  message: string;
  requestedAt: string;
  /** Nome di battesimo di chi l'ha chiesto. */
  requestedBy: string | null;
};

/**
 * Piano gestionale/012 — una voce che mancava e che la segreteria ha chiesto
 * di caricare («da caricare»). Sta in `requests` della voce, non in `redo`:
 * per l'allievo è una cosa da fare, non da rifare.
 */
export type AppDossierRequest = {
  target: string;
  /** Il campo dell'app da aprire (link diretto REG-877). */
  field: string;
  note: string | null;
  /** La frase pronta: «Certificato medico da caricare. Entro venerdì.» */
  message: string;
  requestedAt: string;
  requestedBy: string | null;
};

export type AppDossierItem = {
  key: AppDossierItemKey;
  title: string;
  state: AppDossierItemState;
  /** Riga grigia sotto il titolo (es. «Sara Bianchi · 12 aprile 2010»). */
  detail: string | null;
  /** Parola a destra nelle righe da fare («Da firmare», «In attesa»). */
  value: string | null;
  /** I campi della voce, nell'ordine in cui si compilano (REG-877). */
  fields: string[];
  issues: AppDossierIssue[];
  /** Cose da rifare su questa voce; lista vuota se non ce ne sono. */
  redo: AppDossierRedo[];
  /** Cose che mancavano e che la segreteria ha chiesto di caricare (piano 012); lista vuota se non ce ne sono. */
  requests: AppDossierRequest[];
};

/**
 * Un documento in più chiesto dall'autoscuola (`other:<chiave>`) che la
 * segreteria ha rimandato indietro (REG-965). Non è una voce del semaforo: sta
 * a parte, e l'app lo fa ricaricare con il suo passo.
 */
export type AppDossierExtraDocument = {
  /** `other:<chiave>`: la stessa voce di `/api/students/me/documents/<voce>`. */
  requirement: string;
  /** Il nome scelto dall'autoscuola (es. «Patente B già posseduta»). */
  label: string | null;
  /** `todo` = da ricaricare; `review` = ricaricato, la segreteria lo sta guardando. */
  state: "todo" | "review";
  /** Perché va rifatto; `null` quando è già stato ricaricato o quando mancava. */
  redo: AppDossierRedo | null;
  /** Mancava e la segreteria ha chiesto di caricarlo (piano 012); `null` altrimenti. */
  request: AppDossierRequest | null;
};

export type AppDossier = {
  enabled: true;
  done: number;
  total: number;
  /** Tutte le voci fatte e nessun documento in più ancora da ricaricare. */
  complete: boolean;
  items: AppDossierItem[];
  /** Documenti in più rimandati indietro; lista vuota se non ce ne sono. */
  extraDocuments: AppDossierExtraDocument[];
};

export type AppDossierInput = {
  dossier: StudentDossier;
  /** Foto e firma salvate (`User.image`, `User.signatureKey`). */
  hasPhoto: boolean;
  hasSignature: boolean;
  /** Nome e cognome per la riga dei dati anagrafici. */
  displayName: string | null;
  /** Cartolina del documento, quando c'è (es. «Carta d'identità»). */
  identityDocumentLabel?: string | null;
  /** Indirizzo leggibile della residenza. */
  residenceLabel?: string | null;
  /** Contratto e informativa in vigore firmati e consensi obbligatori dati (REG-848). */
  contractSigned?: boolean;
  /**
   * C'è un contratto pubblicato? Senza (REG-858, come la pagina del genitore)
   * la voce aspetta l'autoscuola: «In preparazione», non blocca il ragazzo.
   * Assente = come prima (si considera pubblicato).
   */
  contractPublished?: boolean;
  /**
   * Voci con i dati ma ancora da guardare dalla segreteria (documento non
   * confermato, certificato anamnestico non ancora verificato, REG-962): da
   * «fatto» diventano «in verifica».
   */
  pendingReview?: Partial<Record<AppDossierItemKey, boolean>>;
  /** Nome del genitore a cui è andato il link. */
  guardianName?: string | null;
  today: string;
  confirmedCodes?: readonly string[];
  /**
   * Richieste «da rifare» ancora vive (REG-865): `open` = la voce conta come
   * mancante; `resubmitted` = rifatta, la segreteria deve confermarla.
   */
  redos?: ReadonlyArray<ActiveRedo & { requestedBy?: string | null }>;
  /** Nomi dei documenti in più, per chiave (`other:<chiave>`). */
  extraLabels?: Record<string, string>;
};

export const APP_DOSSIER_FIELDS: Record<AppDossierItemKey, string[]> = {
  personal_data: ["firstName", "lastName", "sex", "birthDate", "birthPlace", "citizenship"],
  tax_code: ["taxCode"],
  identity_document: ["identityDocument", "residencePermit"],
  residence: ["residence", "residenceStreetType", "residenceStreet", "residenceNumber"],
  photo_signature: ["photo", "signature"],
  medical_certificate: ["medicalCertificate"],
  contract: ["contract"],
  guardian: ["guardian"],
};

const TITLES: Record<AppDossierItemKey, string> = {
  personal_data: "Dati anagrafici",
  tax_code: "Codice fiscale",
  identity_document: "Documento d'identità",
  residence: "Residenza",
  photo_signature: "Foto e firma",
  medical_certificate: "Certificato medico",
  contract: "Contratto e privacy",
  guardian: "Firma del genitore",
};

const MONTHS = [
  "gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno",
  "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre",
];

/** `2010-04-12` → «12 aprile 2010». */
export const italianDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};

const toIssue = (i: ReadinessIssueWithSeverity): AppDossierIssue => ({
  code: i.code,
  severity: i.severity,
  field: i.field ?? null,
  message: i.message,
});

/** Lo stato di una voce della libreria: `missing` → da fare, `review` → in verifica. */
const fromLibrary = (items: DossierItem[], keys: string[]): AppDossierItemState => {
  const picked = items.filter((i) => keys.includes(i.key));
  if (!picked.length) return "done";
  if (picked.some((i) => i.state === "missing")) return "todo";
  if (picked.some((i) => i.state === "review")) return "review";
  return "done";
};

export function buildAppDossier(input: AppDossierInput): AppDossier {
  const { dossier, today } = input;
  const evaluation = evaluateDossier(dossier, { today, confirmedCodes: input.confirmedCodes });
  const issuesFor = (libraryKeys: string[]) =>
    evaluation.issues.filter((i) => libraryKeys.includes(i.item)).map(toIssue);
  const minor =
    dossier.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(dossier.birthDate)
      ? isMinorOn(dossier.birthDate, today)
      : false;

  const out: AppDossierItem[] = [];
  const push = (
    key: AppDossierItemKey,
    state: AppDossierItemState,
    issues: AppDossierIssue[],
    detail: string | null = null,
    value: string | null = null,
  ) =>
    out.push({
      key,
      title: TITLES[key],
      state,
      detail,
      value,
      fields: APP_DOSSIER_FIELDS[key],
      issues,
      redo: [],
      requests: [],
    });

  const reviewValue = (state: AppDossierItemState) => (state === "review" ? "In verifica" : null);

  // Dati anagrafici (con il luogo di nascita, che la libreria mette qui).
  const personal = fromLibrary(evaluation.items, ["personal_data"]);
  const birth = dossier.birthDate ? italianDate(dossier.birthDate) : null;
  push(
    "personal_data",
    personal,
    issuesFor(["personal_data"]),
    personal === "done" ? [input.displayName, birth].filter(Boolean).join(" · ") || null : null,
    reviewValue(personal),
  );

  const tax = fromLibrary(evaluation.items, ["tax_code"]);
  push("tax_code", tax, issuesFor(["tax_code"]), tax === "done" ? dossier.taxCode?.trim().toUpperCase() ?? null : null, reviewValue(tax));

  const docKeys = ["identity_document", "residence_permit"];
  const doc = fromLibrary(evaluation.items, docKeys);
  const docYear = dossier.identityDocument?.expiresAt?.slice(0, 4);
  push(
    "identity_document",
    doc,
    issuesFor(docKeys),
    doc === "done"
      ? [input.identityDocumentLabel, docYear ? `scade nel ${docYear}` : null].filter(Boolean).join(" · ") || null
      : null,
    reviewValue(doc),
  );

  const residence = fromLibrary(evaluation.items, ["residence"]);
  push("residence", residence, issuesFor(["residence"]), residence === "done" ? input.residenceLabel ?? null : null, reviewValue(residence));

  const photoIssues: AppDossierIssue[] = [];
  if (!input.hasPhoto) photoIssues.push({ code: "photo_missing", severity: "error", field: "photo", message: "Manca la foto." });
  if (!input.hasSignature) {
    photoIssues.push({ code: "signature_missing", severity: "error", field: "signature", message: "Manca la firma." });
  }
  push("photo_signature", photoIssues.length ? "todo" : "done", photoIssues);

  const medical = fromLibrary(evaluation.items, ["medical_certificate"]);
  const medicalUntil = dossier.medical?.expiresAt;
  push(
    "medical_certificate",
    medical,
    issuesFor(["medical_certificate"]),
    medical === "done" && medicalUntil ? `Vale fino al ${italianDate(medicalUntil)}` : null,
    reviewValue(medical),
  );

  const contractWaiting = !input.contractSigned && input.contractPublished === false;
  push(
    "contract",
    input.contractSigned ? "done" : contractWaiting ? "waiting" : "todo",
    input.contractSigned || contractWaiting
      ? []
      : [{ code: "contract_missing", severity: "error", field: "contract", message: "Contratto e privacy da firmare." }],
    null,
    input.contractSigned ? null : contractWaiting ? "In preparazione" : "Da firmare",
  );

  if (minor) {
    const guardianState: AppDossierItemState =
      dossier.guardian?.status === "completed" ? "done" : dossier.guardian ? "waiting" : "todo";
    push(
      "guardian",
      guardianState,
      issuesFor(["guardian"]),
      guardianState === "waiting" && input.guardianName ? `In attesa della firma di ${input.guardianName}` : null,
      guardianState === "waiting" ? "In attesa" : null,
    );
  }

  for (const item of out) {
    if (item.state === "done" && input.pendingReview?.[item.key]) {
      item.state = "review";
      item.value = "In verifica";
    }
  }

  // «Chiedi di rifare» (REG-865). Rifatta dall'allievo: in verifica finché la
  // segreteria non conferma. Ancora da rifare: come mancante, con il motivo.
  const extraDocuments: AppDossierExtraDocument[] = [];
  for (const redo of input.redos ?? []) {
    const asRequest = (field: string): AppDossierRequest => ({
      target: redo.target,
      field,
      note: redo.note,
      message: redo.message,
      requestedAt: redo.requestedAt.toISOString(),
      requestedBy: redo.requestedBy ?? null,
    });
    const missing = redo.kind === "missing";
    if (redo.target.startsWith("other:")) {
      // Documento in più: non ha una voce nel semaforo, sta nel suo elenco.
      extraDocuments.push({
        requirement: redo.target,
        label: input.extraLabels?.[redo.target] ?? null,
        state: redo.state === "resubmitted" ? "review" : "todo",
        request: missing && redo.state === "open" ? asRequest(redo.target) : null,
        redo:
          redo.state === "resubmitted" || missing
            ? null
            : {
                target: redo.target,
                field: redo.target,
                reasons: redo.reasons,
                note: redo.note,
                message: redo.message,
                requestedAt: redo.requestedAt.toISOString(),
                requestedBy: redo.requestedBy ?? null,
              },
      });
      continue;
    }
    const target = redoAppTarget(redo.target);
    const item = target ? out.find((i) => i.key === target.item) : null;
    if (!target || !item) continue;
    if (redo.state === "resubmitted") {
      if (item.state === "done") {
        item.state = "review";
        item.value = "In verifica";
      }
      continue;
    }
    if (missing) {
      // Da caricare: la voce resta «da fare» com'è, con chi l'ha chiesto e perché.
      item.requests.push(asRequest(target.field));
      continue;
    }
    item.redo.push({
      target: redo.target,
      field: target.field,
      reasons: redo.reasons,
      note: redo.note,
      message: redo.message,
      requestedAt: redo.requestedAt.toISOString(),
      requestedBy: redo.requestedBy ?? null,
    });
    item.issues.push({ code: "redo_requested", severity: "error", field: target.field, message: redo.message });
  }
  for (const item of out) {
    if (!item.redo.length) continue;
    item.state = "todo";
    item.value = "Da rifare";
    item.detail = null;
  }

  const done = out.filter((i) => i.state === "done").length;
  return {
    enabled: true,
    done,
    total: out.length,
    complete: done === out.length && !extraDocuments.some((doc) => doc.state === "todo"),
    items: out,
    extraDocuments,
  };
}

/** Il giorno di calendario a Roma, `YYYY-MM-DD`. */
export const romeDay = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

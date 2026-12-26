/**
 * Il fascicolo di un allievo come lo vede la segreteria nella web app
 * (REG-865; anteprime approvate REG-844, w01–w03). File puro: prende i dati
 * già letti e decide cosa mostrare.
 *
 * Tre cose:
 * - la card in alto, UNA sola protagonista, scelta con questa scala: prima ciò
 *   che la segreteria deve confermare (🟡), poi il via all'account (REG-866),
 *   poi ciò che manca, infine «Fascicolo completo»;
 * - le righe delle sezioni Dati, Documenti e Firme (in nero solo ciò che deve
 *   fare la segreteria);
 * - le voci che si aprono nella finestra del documento: immagine accanto ai
 *   dati, e «Conferma».
 *
 * «Invia alla Motorizzazione» non è qui: arriva con REG-916.
 */
import type { StudentDocumentItem } from "@/lib/autoscuole/documents/service";
import type { PersonalDataView } from "@/lib/autoscuole/personal-data";
import { italianDate, romeDay, type AppDossier } from "@/lib/autoscuole/student-checks/app-dossier";

import { isRedoTarget, redoReasonsFor, redoTargetName, type ActiveRedo, type RedoKind, type RedoReason, type RedoTarget } from "./redo";
import type { DossierScope } from "./existing-students";

/* ------------------------------------------------------------------ tipi */

export type FascicoloFieldTarget = "personal" | "document" | "medical";

export type FascicoloField = {
  key: string;
  label: string;
  /**
   * `static` = si legge e basta (nessun campo che poi il server rifiuterebbe);
   * `place` = comune dall'elenco ufficiale; `country` = stato, per la
   * cittadinanza; `choice` = una tra poche opzioni (segmentato).
   */
  kind: "text" | "date" | "place" | "country" | "choice" | "static";
  /** Per `choice`: le opzioni. */
  options?: Array<{ value: string; label: string }>;
  /** Per `place`: comune di nascita (anche soppressi) o di residenza (solo di oggi). */
  placeUse?: "nascita" | "residenza";
  /** Testo d'esempio nel campo vuoto. */
  placeholder?: string;
  /** Quante colonne occupa su 6 (default 6: tutta la riga). */
  cols?: 2 | 3 | 4 | 6;
  /** Il testo per chi legge. */
  text: string;
  /** Il valore da scrivere: testo, data `YYYY-MM-DD`, codice catastale del comune. */
  value: string | null;
  target?: FascicoloFieldTarget;
  /** Il campo da guardare per primo, con la riga che dice perché. */
  attention?: boolean;
  hint?: string;
};

export type FascicoloMedia =
  | { kind: "images"; shape: "card" | "portrait"; items: Array<{ url: string; label: string }> }
  | { kind: "text"; docs: Array<{ title: string; body: string }> }
  | { kind: "none" };

/**
 * Un'immagine che la segreteria può caricare o sostituire dalla finestra
 * (REG-965): fronte e retro di un documento, la foto, la firma.
 */
export type FascicoloUploadSlot = "front" | "back" | "photo" | "signature";
export type FascicoloUpload = {
  slot: FascicoloUploadSlot;
  /** «Fronte», «Retro», «Foto», «Firma», «Ricevuta». */
  label: string;
  /** «Carica il fronte», «Carica la foto»… */
  cta: string;
  /** L'immagine di adesso, se c'è. */
  url: string | null;
};

/** Cosa scrive «Conferma». */
export type FascicoloEntryAction =
  /** Solo i dati dell'anagrafica o della residenza, scritti dalla segreteria (REG-965). */
  | { kind: "personal" }
  | { kind: "document"; requirement: string; withPersonalData: boolean }
  | { kind: "medical"; caseId: string; receipt: boolean }
  | { kind: "photo" }
  | { kind: "guardian" };

export type FascicoloEntry = {
  key: string;
  title: string;
  media: FascicoloMedia;
  fields: FascicoloField[];
  /** Riga sotto i campi. */
  note: string | null;
  /** `todo` = da confermare dalla segreteria, `done` = già confermato, `none` = niente da confermare. */
  review: "todo" | "done" | "none";
  /** «Confermato il 9 dicembre». */
  doneLine: string | null;
  action: FascicoloEntryAction | null;
  /** Cosa si può chiedere di rifare da questa voce, con i motivi rapidi adatti. */
  redoOptions: Array<{ target: string; name: string; reasons: RedoReason[] }>;
  /**
   * Piano 012: cosa mancava e si può chiedere di caricare da questa voce. Solo
   * per un già iscritto «non disturbarli» col fascicolo non attivato: agli
   * altri le voci che mancano le chiede già il fascicolo.
   */
  askOptions: Array<{ target: string; name: string }>;
  /** Richieste ancora aperte su questa voce (da rifare o, piano 012, da caricare): si aspetta l'allievo. */
  redo: Array<{ target: string; kind: RedoKind; message: string; requestedOn: string; requestedBy: string | null }>;
  /** Le immagini che la segreteria può caricare o sostituire da qui; vuoto = nessuna. */
  uploads: FascicoloUpload[];
};

export type FascicoloRow = {
  id: string;
  label: string;
  description: string | null;
  value: string | null;
  /** Valore in nero: tocca alla segreteria (o è scaduto). */
  strong: boolean;
  /**
   * Cosa manca: `all` = la voce intera, `part` = una parte (la firma senza la
   * foto, il luogo di nascita). Fuori dal fascicolo pieno (piano 012, «non
   * disturbarli») le voci che mancano e non sono chieste non si mostrano.
   */
  missing?: "all" | "part";
  thumb: { url: string | null; shape: "card" | "round" } | null;
  /** La voce che la riga apre. */
  entry: string | null;
  /**
   * Rimandata all'allievo («Chiedi di rifare»): né mancante né da confermare.
   * La riga dice quando e perché, e a destra «In attesa di …» con il suo segno.
   */
  sentBack?: boolean;
};

export type FascicoloLead =
  | { kind: "review"; title: string; text: string; cta: string; entry: string }
  /** Piano 012: già iscritto «non disturbarli», nessuna richiesta: il fascicolo non lo riguarda. */
  | { kind: "off"; title: string; text: string }
  /** Aspetta il via (REG-866). `complete: false` = manca ancora qualcosa: il via si dà lo stesso (REG-981). */
  | { kind: "go"; title: string; text: string; complete: boolean }
  | { kind: "missing"; title: string; text: string }
  /** Una o più voci rimandate all'allievo: si aspetta lui. */
  | { kind: "waiting"; title: string; text: string }
  | { kind: "complete"; title: string; text: string };

export type StaffFascicolo = {
  studentId: string;
  studentName: string;
  /** Il nome di battesimo, per i testi («Blocca l'app ad Anna»). */
  studentFirstName: string;
  /** La fase di adesso: chi ne ha già una la tiene quando gli si dà il via (REG-965). */
  studentPhase: string | null;
  lead: FascicoloLead;
  /** Piano 012: quanto del fascicolo vale per l'allievo (`full` per tutti tranne i già iscritti «non disturbarli»). */
  scope: DossierScope;
  /**
   * Piano 012: «Attiva il fascicolo» (tutto o solo alcune voci) e «Disattiva il
   * fascicolo», solo per un già iscritto «non disturbarli». `line` = «Fascicolo
   * attivato da Marta · 26 dicembre».
   */
  activation: { canActivate: boolean; canDeactivate: boolean; line: string | null };
  /** Piano 012: le richieste vive, dalla più vecchia (aperte o rifatte e da confermare). */
  requests: Array<{
    /** La voce (`photo` per foto e firma), o il bersaglio se non ha una voce. */
    target: string;
    /** Ciò che è stato chiesto: «Foto e firma», «Foto», «Firma», «Tessera sanitaria»… */
    name: string;
    kind: RedoKind;
    /** `open`: almeno una parte aspetta l'allievo; `resubmitted`: da confermare; `done`: confermata. */
    state: "open" | "resubmitted" | "done";
    /** Lo stato a destra, già scritto: «Firma da caricare · oggi», «Da confermare», «Confermata». */
    value: string;
    /** In nero: tocca alla segreteria. */
    strong: boolean;
    /** Le richieste dentro la riga (`photo`, `signature`…). */
    parts: string[];
    message: string;
    requestedOn: string;
    /** La voce che la riga apre (conferma, «Chiedi di rifare», ritiro): `null` se non c'è. */
    entry: string | null;
  }>;
  /** Piano 012: le voci che si possono scegliere nell'attivazione parziale (senza richiesta aperta). */
  askable: Array<{ target: string; name: string; present: boolean }>;
  /**
   * Piano 012: ogni voce richiedibile ha una richiesta viva (aperta o da
   * confermare): chiesto tutto, la tab si vede intera come col fascicolo attivo.
   */
  allAsked: boolean;
  /** Quante cose restano all'allievo: la scheda web le conta soltanto, l'elenco è già nelle righe. */
  todoCount: { load: number; redo: number };
  /** I nomi di ciò che manca (senza le voci rimandate): «Certificato medico», «Firma del genitore». */
  missingTitles: string[];
  sections: { data: FascicoloRow[]; documents: FascicoloRow[]; signatures: FascicoloRow[] };
  entries: Record<string, FascicoloEntry>;
  /** Voci che la segreteria deve confermare, in ordine di priorità. */
  reviews: string[];
  /** Voci che mancano (tocca all'allievo o al genitore). */
  missing: string[];
  awaitingGo: boolean;
  /**
   * REG-981 «Blocca app»: ha il via, il fascicolo attivo e qualcosa che manca o
   * è rimandato (a fascicolo completo no: decisione di Tiziano, 17/12/2026).
   */
  canRevoke: boolean;
  /** REG-981: «App bloccata da Marta · 17 dicembre», finché il via non torna. */
  revokedLine: string | null;
  /**
   * REG-981: per il dialog del via a fascicolo incompleto, cosa manca
   * («Il fascicolo non è completo: mancano …»). `null` a fascicolo completo.
   */
  goNote: string | null;
  /** REG-981: il via tolto e non ancora ridato. `on` = `YYYY-MM-DD`, `by` = nome di battesimo. */
  revoked: { on: string | null; by: string | null; note: string | null } | null;
  /**
   * Tutto a posto: niente da confermare, niente che manca, niente rimandato.
   * Solo così si può dare il via (decisione di Tiziano, 10/12/2026, REG-965).
   */
  ready: boolean;
  /** Una riga sola su cosa c'è da confermare, per «Da fare oggi». */
  reviewSummary: string | null;
  /** Voci rimandate all'allievo e ancora in attesa, dalla più vecchia. */
  sentBack: Array<{ target: string; message: string; requestedOn: string; requestedDay: string }>;
};

export type StaffFascicoloInput = {
  /** `awaitingGo`: aspetta l'approvazione (cancello chiuso, o «In attesa» mai passato dal cancello). */
  student: {
    id: string;
    name: string;
    firstName: string | null;
    phase: string | null;
    awaitingGo?: boolean;
    /** REG-981 */
    canRevoke?: boolean;
    revoked?: { on: string | null; by: string | null; note: string | null } | null;
    /**
     * Piano 012. `active` = il fascicolo vale tutto (assente = sì); `toggle` = già
     * iscritto «non disturbarli», si attiva e disattiva a mano; `activatedOn`/`By`
     * = attivato a mano (`YYYY-MM-DD`, nome di battesimo).
     */
    dossier?: { active: boolean; toggle: boolean; activatedOn: string | null; activatedBy: string | null };
  };
  personal: PersonalDataView;
  /** Il nome dello stato di cittadinanza («Italia», «Albania»), se si conosce. */
  citizenshipName?: string | null;
  /** I dati anagrafici li ha confermati la segreteria (non l'allievo da sé). */
  personalConfirmedBySchool: boolean;
  documents: StudentDocumentItem[];
  medical: {
    caseId: string;
    protocol: string | null;
    visitAt: string | null;
    doctorType: "monocratic" | "commission" | null;
    expiresAt: string | null;
    restrictionCodes: string[];
    historyVerifiedAt: string | null;
    historyVerifiedBy: string | null;
  } | null;
  /** `bySchool`: l'ha caricata la segreteria dal web (REG-965), non l'allievo dall'app. */
  photo: { url: string | null; present: boolean; verifiedAt: string | null; verifiedBy: string | null; bySchool?: boolean };
  signature: { url: string | null; present: boolean; bySchool?: boolean };
  /** `onPaper`: già iscritto all'accensione del modulo, firmato su carta (REG-872). */
  contract: { signedAt: string | null; onPaper?: boolean; docs: Array<{ title: string; body: string }> };
  guardian: {
    firstName: string | null;
    lastName: string | null;
    taxCode: string | null;
    status: "invited" | "completed";
    signedAt: string | null;
    reviewedAt: string | null;
    reviewedBy: string | null;
  } | null;
  /**
   * REG-872: già iscritto all'accensione del modulo, il genitore ha firmato su
   * carta (solo se non ha firmato dal link: in quel caso vale `guardian`).
   */
  guardianOnPaper?: boolean;
  dossier: AppDossier;
  /** Richieste «da rifare» vive (`redo.ts`): aperte, oppure rifatte e da confermare. */
  redos?: ReadonlyArray<ActiveRedo & { requestedBy?: string | null }>;
  /** Richieste a cui l'allievo ha risposto, confermate o (firma) fatte (`answeredRedos`): restano nel fascicolo. */
  answeredRedos?: ReadonlyArray<{ target: string; requestedAt: Date; confirmed: boolean }>;
  /** Oggi a Roma, `YYYY-MM-DD`. */
  today: string;
};

/* ----------------------------------------------------------------- testi */

const IDENTITY_TYPE_LABELS: Record<string, string> = {
  identity_card: "Carta d'identità",
  paper_identity_card: "Carta d'identità",
  passport: "Passaporto",
  driving_license: "Patente",
};

const DOCTOR_LABELS = { monocratic: "Medico", commission: "Commissione medica" } as const;

const LOW_CONFIDENCE_HINT = "Letto con poca sicurezza: controlla e conferma.";

/** `2031-04-12` → «12/04/2031». */
export const shortDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
};

/** `2026-12-07` → «7 dicembre» (con l'anno se non è quello di oggi). */
export const dayLabel = (iso: string, today: string) => {
  const full = italianDate(iso.slice(0, 10));
  return iso.slice(0, 4) === today.slice(0, 4) ? full.replace(/ \d{4}$/, "") : full;
};

/** «A», «A e B», «A, B e C». */
export const joinList = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;

const lowerFirst = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);
const upperFirst = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** «Confermata» / «Confermato» / «Confermate» secondo il nome della voce. */
const FEMININE = /^(foto|firma|tessera|carta|patente|ricevuta|fototessera|dichiarazione|autorizzazione|copia)\b/i;
export const doneWord = (name: string) =>
  / e /.test(name) ? "Confermate" : FEMININE.test(name.trim()) ? "Confermata" : "Confermato";

/** L'affidabilità con cui il telefono ha letto un campo (REG-850), se c'è. */
function readConfidence(readData: unknown, field: string): string | null {
  if (!readData || typeof readData !== "object") return null;
  const fields = (readData as { fields?: unknown }).fields;
  if (!fields || typeof fields !== "object") return null;
  const entry = (fields as Record<string, unknown>)[field];
  if (!entry || typeof entry !== "object") return null;
  const confidence = (entry as { confidence?: unknown }).confidence;
  return typeof confidence === "string" ? confidence : null;
}

/** Il campo dell'anagrafica a cui si riferisce un 🟡 del codice fiscale. */
const FIELD_OF_CODE: Record<string, string> = {
  tax_code_place_mismatch: "birthPlace",
  tax_code_birth_date_mismatch: "birthDate",
  tax_code_surname_mismatch: "taxCode",
  tax_code_name_mismatch: "taxCode",
  tax_code_sex_mismatch: "taxCode",
};

const ENTRY_NAMES: Record<string, string> = {
  health_card: "tessera sanitaria",
  identity: "documento d'identità",
  residence_permit: "permesso di soggiorno",
  medical: "certificato medico",
  photo: "foto",
  guardian: "firma del genitore",
};

const ENTRY_CTA: Record<string, string> = {
  health_card: "Conferma la tessera",
  identity: "Conferma il documento",
  residence_permit: "Conferma il permesso",
  medical: "Conferma il certificato",
  photo: "Conferma la foto",
  guardian: "Conferma la firma",
};

/* ------------------------------------------------------------ costruzione */

export function buildStaffFascicolo(input: StaffFascicoloInput): StaffFascicolo {
  const { personal, documents, medical, photo, signature, contract, guardian, dossier, today } = input;
  const f = personal.fields;
  const firstName = input.student.firstName || f.firstName || input.student.name.split(" ")[0] || "l'allievo";
  const docOf = (key: string) => documents.find((d) => d.requirement.key === key) ?? null;

  // I 🟡 dell'anagrafica (codice fiscale che non torna), finché la segreteria non li conferma.
  const dataIssues = input.personalConfirmedBySchool
    ? []
    : personal.checks.flatMap((c) => c.issues.filter((i) => i.severity === "review"));
  const dataReview = dataIssues.length > 0;

  const entries: Record<string, FascicoloEntry> = {};
  let reviews: string[] = [];

  const health = docOf("health_card");
  const birthPlaceText = f.birthMunicipality
    ? `${f.birthMunicipality.name ?? f.birthMunicipality.code}${f.birthMunicipality.province ? ` (${f.birthMunicipality.province})` : ""}`
    : f.birthCountry
      ? [f.birthForeignPlace, f.birthCountry.name ?? f.birthCountry.code].filter(Boolean).join(", ")
      : "";

  /* --- anagrafica e residenza: le compila anche la segreteria (REG-965) */
  const residenceMunicipalityText = f.residence.municipality
    ? `${f.residence.municipality.name ?? f.residence.municipality.code}${f.residence.municipality.province ? ` (${f.residence.municipality.province})` : ""}`
    : "";
  const dataEntry = (key: string, title: string, fields: FascicoloField[]): FascicoloEntry => ({
    key,
    title,
    media: { kind: "none" },
    fields,
    note: null,
    review: "none",
    doneLine: null,
    action: { kind: "personal" },
    redoOptions: [],
    askOptions: [],
    redo: [],
    uploads: [],
  });
  entries.personal = dataEntry("personal", "Dati anagrafici", [
    { key: "firstName", label: "Nome", kind: "text", text: f.firstName ?? "", value: f.firstName, target: "personal", cols: 3 },
    { key: "lastName", label: "Cognome", kind: "text", text: f.lastName ?? "", value: f.lastName, target: "personal", cols: 3 },
    {
      key: "sex",
      label: "Sesso",
      kind: "choice",
      text: f.sex ?? "",
      value: f.sex,
      target: "personal",
      options: [
        { value: "F", label: "Femmina" },
        { value: "M", label: "Maschio" },
      ],
    },
    {
      key: "birthDate",
      label: "Data di nascita",
      kind: "date",
      text: f.birthDate ? shortDate(f.birthDate) : "",
      value: f.birthDate,
      target: "personal",
      cols: 3,
    },
    {
      key: "birthPlace",
      label: "Luogo di nascita",
      // Nati all'estero: stato e località li corregge l'allievo dall'app.
      kind: f.birthCountry ? "static" : "place",
      text: birthPlaceText,
      value: f.birthMunicipality?.code ?? null,
      target: "personal",
      placeUse: "nascita",
      cols: 3,
    },
    { key: "taxCode", label: "Codice fiscale", kind: "text", text: f.taxCode ?? "", value: f.taxCode, target: "personal" },
    {
      key: "citizenship",
      label: "Cittadinanza",
      kind: "country",
      text: f.citizenship ? (input.citizenshipName ?? f.citizenship) : "",
      value: f.citizenship,
      target: "personal",
    },
  ]);
  entries.residence = dataEntry("residence", "Residenza", [
    {
      key: "residenceMunicipality",
      label: "Comune",
      kind: "place",
      text: residenceMunicipalityText,
      value: f.residence.municipality?.code ?? null,
      target: "personal",
      placeUse: "residenza",
    },
    {
      key: "residenceStreetType",
      label: "Tipo",
      kind: "text",
      text: f.residence.streetType ?? "",
      value: f.residence.streetType,
      target: "personal",
      placeholder: "Via, piazza…",
      cols: 2,
    },
    {
      key: "residenceStreet",
      label: "Indirizzo",
      kind: "text",
      text: f.residence.street ?? "",
      value: f.residence.street,
      target: "personal",
      cols: 4,
    },
    {
      key: "residenceNumber",
      label: "Civico",
      kind: "text",
      text: f.residence.number ?? "",
      value: f.residence.number,
      target: "personal",
      cols: 3,
    },
    {
      key: "residencePostalCode",
      label: "CAP",
      kind: "text",
      text: f.residence.postalCode ?? "",
      value: f.residence.postalCode,
      target: "personal",
      cols: 3,
    },
  ]);

  /* --- tessera sanitaria: è lì che si controllano nascita e codice fiscale */
  if (health) {
    const attentionKey =
      dataIssues.map((i) => FIELD_OF_CODE[i.code]).find(Boolean) ??
      (["birthPlace", "birthDate", "taxCode"] as const).find(
        (key) => readConfidence(health.document?.readData, key) === "low",
      ) ??
      null;
    const hintFor = (key: string) =>
      attentionKey !== key
        ? undefined
        : (dataIssues.find((i) => FIELD_OF_CODE[i.code] === key)?.message ?? LOW_CONFIDENCE_HINT);
    // Senza la tessera non c'è niente da confermare: prima va caricata.
    const needs = Boolean(health.document) && (health.status === "review" || dataReview);
    entries.health_card = {
      key: "health_card",
      title: "Tessera sanitaria",
      media: images("card", health),
      fields: [
        {
          key: "birthPlace",
          label: "Luogo di nascita",
          // Nati all'estero: stato e località li corregge l'allievo dall'app.
          kind: f.birthCountry ? "static" : "place",
          text: birthPlaceText,
          value: f.birthMunicipality?.code ?? null,
          target: "personal",
          attention: attentionKey === "birthPlace",
          hint: hintFor("birthPlace"),
        },
        {
          key: "birthDate",
          label: "Data di nascita",
          kind: "date",
          text: f.birthDate ? shortDate(f.birthDate) : "",
          value: f.birthDate,
          target: "personal",
          attention: attentionKey === "birthDate",
          hint: hintFor("birthDate"),
        },
        {
          key: "taxCode",
          label: "Codice fiscale",
          kind: "text",
          text: f.taxCode ?? "",
          value: f.taxCode,
          target: "personal",
          attention: attentionKey === "taxCode",
          hint: hintFor("taxCode"),
        },
      ],
      note: null,
      review: needs ? "todo" : health.status === "ok" ? "done" : "none",
      doneLine: !needs && health.document?.confirmedAt ? `Confermata il ${dayLabel(health.document.confirmedAt, today)}` : null,
      action: { kind: "document", requirement: "health_card", withPersonalData: true },
      redoOptions: [],
      askOptions: [],
      redo: [],
      uploads: documentUploads(health),
    };
    if (needs) reviews.push("health_card");
  }

  /* --- documento d'identità, permesso di soggiorno, documenti in più */
  const identity = docOf("identity");
  const identityTitle = identity?.document?.documentType
    ? (IDENTITY_TYPE_LABELS[identity.document.documentType] ?? "Documento d'identità")
    : "Documento d'identità";
  const numberAndExpiry = (item: StudentDocumentItem): FascicoloField[] => [
    {
      key: "number",
      label: "Numero",
      kind: "text",
      text: item.document?.number ?? "",
      value: item.document?.number ?? null,
      target: "document",
      attention: readConfidence(item.document?.readData, "documentNumber") === "low",
      hint: readConfidence(item.document?.readData, "documentNumber") === "low" ? LOW_CONFIDENCE_HINT : undefined,
    },
    {
      key: "expiresAt",
      label: "Scadenza",
      kind: "date",
      text: item.document?.expiresAt ? shortDate(item.document.expiresAt) : "",
      value: item.document?.expiresAt ?? null,
      target: "document",
    },
  ];
  const documentEntry = (item: StudentDocumentItem, key: string, title: string, extra: FascicoloField[] = []) => {
    // Anche quando manca: la segreteria lo carica da qui (REG-965).
    entries[key] = {
      key,
      title,
      media: images("card", item),
      fields: [...extra, ...numberAndExpiry(item)],
      note: item.status === "expired" ? "Il documento è scaduto: serve quello nuovo." : null,
      review: item.status === "review" ? "todo" : item.status === "ok" ? "done" : "none",
      doneLine:
        item.status === "ok" && item.document?.confirmedAt
          ? `Confermato il ${dayLabel(item.document.confirmedAt, today)}`
          : null,
      action: { kind: "document", requirement: item.requirement.key, withPersonalData: false },
      redoOptions: [],
      askOptions: [],
      redo: [],
      uploads: documentUploads(item),
    };
    if (item.status === "review") reviews.push(key);
  };
  if (identity) {
    documentEntry(identity, "identity", identityTitle, [
      { key: "firstName", label: "Nome", kind: "text", text: f.firstName ?? "", value: f.firstName, target: "personal" },
      { key: "lastName", label: "Cognome", kind: "text", text: f.lastName ?? "", value: f.lastName, target: "personal" },
    ]);
  }
  const permit = docOf("residence_permit");
  if (permit) documentEntry(permit, "residence_permit", "Permesso di soggiorno");

  /* --- certificato medico: ricevuta accanto al protocollo, anamnestico verificato */
  const receipt = docOf("medical_receipt");
  const medicalDone = Boolean(medical?.protocol);
  const medicalExpired = Boolean(medical?.expiresAt && medical.expiresAt < today);
  const medicalNeeds = medicalDone && !medicalExpired && !medical?.historyVerifiedAt;
  // Anche quando manca: la segreteria lo scrive da qui (REG-965).
  if (medical) {
    entries.medical = {
      key: "medical",
      title: "Certificato medico",
      media: receipt ? images("card", receipt) : { kind: "none" },
      fields: [
        { key: "protocol", label: "Protocollo", kind: "text", text: medical.protocol ?? "", value: medical.protocol, target: "medical" },
        {
          key: "visitAt",
          label: "Data della visita",
          kind: "date",
          text: medical.visitAt ? shortDate(medical.visitAt) : "",
          value: medical.visitAt,
          target: "medical",
        },
        {
          key: "doctorType",
          label: "Visitato da",
          kind: "choice" as const,
          text: medical.doctorType ?? "",
          value: medical.doctorType,
          target: "medical" as const,
          options: [
            { value: "monocratic", label: DOCTOR_LABELS.monocratic },
            { value: "commission", label: DOCTOR_LABELS.commission },
          ],
        },
        ...(medical.expiresAt
          ? [{ key: "medicalExpiresAt", label: "Vale fino al", kind: "static" as const, text: italianDate(medical.expiresAt), value: null }]
          : []),
        ...(medical.restrictionCodes.length
          ? [{ key: "restrictions", label: "Prescrizioni", kind: "static" as const, text: medical.restrictionCodes.join(", "), value: null }]
          : []),
      ],
      note: medicalExpired
        ? "Il certificato è scaduto: serve una nuova visita."
        : medicalNeeds
          ? "Conferma quando hai visto il certificato anamnestico del medico curante."
          : null,
      review: medicalNeeds ? "todo" : medical.historyVerifiedAt ? "done" : "none",
      doneLine: medical.historyVerifiedAt
        ? `Verificato${medical.historyVerifiedBy ? ` da ${medical.historyVerifiedBy}` : ""} il ${dayLabel(medical.historyVerifiedAt, today)}`
        : null,
      action: { kind: "medical", caseId: medical.caseId, receipt: Boolean(receipt?.document) },
      redoOptions: [],
      askOptions: [],
      redo: [],
      uploads: receipt
        ? [{ slot: "front", label: "Ricevuta", cta: "Carica la ricevuta", url: receipt.document?.front ?? null }]
        : [],
    };
    if (medicalNeeds) reviews.push("medical");
  }

  /* --- foto profilo (da lì si ritaglia la fototessera) e firma */
  const photoNeeds = photo.present && !photo.verifiedAt;
  {
    entries.photo = {
      key: "photo",
      title: "Foto e firma",
      media: {
        kind: "images",
        shape: "portrait",
        items: [
          ...(photo.url ? [{ url: photo.url, label: "Foto" }] : []),
          ...(signature.url ? [{ url: signature.url, label: "Firma" }] : []),
        ],
      },
      fields: [
        {
          key: "photoState",
          label: "Foto",
          kind: "static",
          text: !photo.present ? "Manca" : photo.bySchool ? "Caricata dalla segreteria" : "Caricata dall'allievo",
          value: null,
        },
        {
          key: "signatureState",
          label: "Firma",
          kind: "static",
          text: !signature.present ? "Manca" : signature.bySchool ? "Caricata dalla segreteria" : "Fatta sul telefono",
          value: null,
        },
      ],
      note: photoNeeds ? "Da questa foto si ritaglia la fototessera: volto intero, di fronte, sfondo chiaro." : null,
      review: photoNeeds ? "todo" : photo.verifiedAt ? "done" : "none",
      doneLine: photo.verifiedAt
        ? `Confermata${photo.verifiedBy ? ` da ${photo.verifiedBy}` : ""} il ${dayLabel(photo.verifiedAt, today)}`
        : null,
      action: photo.present ? { kind: "photo" } : null,
      redoOptions: [],
      askOptions: [],
      redo: [],
      uploads: [
        { slot: "photo", label: "Foto", cta: "Carica la foto", url: photo.url },
        { slot: "signature", label: "Firma", cta: "Carica la firma", url: signature.url },
      ],
    };
    if (photoNeeds) reviews.push("photo");
  }

  /* --- genitore: documento accanto ai suoi dati, firma da guardare */
  const guardianName = guardian ? [guardian.firstName, guardian.lastName].filter(Boolean).join(" ") : "";
  const guardianDoc = docOf("guardian:identity");
  const guardianNeeds = guardian?.status === "completed" && !guardian.reviewedAt;
  if (guardian?.status === "completed") {
    entries.guardian = {
      key: "guardian",
      title: guardianName || "Genitore",
      media: guardianDoc ? images("card", guardianDoc) : { kind: "none" },
      fields: [
        { key: "guardianName", label: "Nome e cognome", kind: "static", text: guardianName, value: null },
        { key: "guardianTaxCode", label: "Codice fiscale", kind: "static", text: guardian.taxCode ?? "", value: null },
        ...(guardianDoc?.document?.number
          ? [{ key: "guardianDocNumber", label: "Documento", kind: "static" as const, text: guardianDoc.document.number, value: null }]
          : []),
        ...(guardianDoc?.document?.expiresAt
          ? [{ key: "guardianDocExpiry", label: "Scadenza", kind: "static" as const, text: shortDate(guardianDoc.document.expiresAt), value: null }]
          : []),
      ],
      note: guardianNeeds ? "Ha firmato dal link: controlla che il documento sia il suo." : null,
      review: guardianNeeds ? "todo" : "done",
      doneLine: guardian.reviewedAt
        ? `Guardata${guardian.reviewedBy ? ` da ${guardian.reviewedBy}` : ""} il ${dayLabel(guardian.reviewedAt, today)}`
        : null,
      action: { kind: "guardian" },
      redoOptions: [],
      askOptions: [],
      redo: [],
      uploads: [],
    };
    if (guardianNeeds) reviews.push("guardian");
  }

  /* --- contratto e privacy: il testo firmato accanto al registro */
  if (contract.signedAt && contract.docs.length) {
    entries.contract = {
      key: "contract",
      title: "Contratto e privacy",
      media: { kind: "text", docs: contract.docs },
      fields: [
        { key: "signedBy", label: "Firmato da", kind: "static", text: input.student.name, value: null },
        { key: "signedAt", label: "Quando", kind: "static", text: italianDate(contract.signedAt.slice(0, 10)), value: null },
        { key: "signedHow", label: "Come", kind: "static", text: "Dall'app, con la casella di conferma", value: null },
      ],
      note: null,
      review: "none",
      doneLine: null,
      action: null,
      redoOptions: [],
      askOptions: [],
      redo: [],
      uploads: [],
    };
  }

  /* --- documenti in più chiesti dall'autoscuola */
  const extras = documents.filter((d) => d.requirement.key.startsWith("other:"));
  for (const item of extras) documentEntry(item, item.requirement.key, item.requirement.label);

  /* --- «Chiedi di rifare»: cosa si può rimandare da ogni voce e cosa è già stato rimandato */
  const redos = input.redos ?? [];
  const access = input.student.dossier ?? { active: true, toggle: false, activatedOn: null, activatedBy: null };
  const answered = input.answeredRedos ?? [];
  // «Non attivo» solo se non è mai stato chiesto niente: ciò che è stato chiesto e
  // poi confermato resta nel fascicolo (Tiziano, 26/12/2026).
  const scope: DossierScope = access.active ? "full" : redos.length || answered.length ? "requests" : "off";
  const targetsOf = (key: string): string[] =>
    key === "medical"
      ? // Ciò che non è ancora stato scritto non si può «rifare».
        medicalDone
        ? ["medical_certificate"]
        : []
      : key === "photo"
        ? [...(photo.present ? ["photo"] : []), ...(signature.present ? ["signature"] : [])]
        : key === "guardian" || key === "contract"
          ? []
          : // Ciò che non è ancora stato caricato non si può «rifare».
            docOf(key)?.document
            ? [key]
            : [];
  /** Piano 012: ciò che manca e si può chiedere di caricare (le voci con un passo nell'app). */
  const missingOf = (key: string): string[] =>
    key === "medical"
      ? medicalDone
        ? []
        : ["medical_certificate"]
      : key === "photo"
        ? [...(photo.present ? [] : ["photo"]), ...(signature.present ? [] : ["signature"])]
        : isRedoTarget(key) && docOf(key) && !docOf(key)?.document
          ? [key]
          : [];
  const openOn = (target: string) => redos.some((r) => r.state === "open" && r.target === target);
  const askable: StaffFascicolo["askable"] = [];
  const requestable = new Set<string>();
  for (const entry of Object.values(entries)) {
    const targets = targetsOf(entry.key);
    const missingTargets = missingOf(entry.key);
    entry.redoOptions = targets.map((target) => ({
      target,
      name: redoTargetName(target as RedoTarget, entry.title),
      reasons: redoReasonsFor(target as RedoTarget),
    }));
    entry.askOptions =
      scope === "full"
        ? []
        : missingTargets.filter((target) => !openOn(target)).map((target) => ({ target, name: redoTargetName(target as RedoTarget, entry.title) }));
    for (const target of [...targets, ...missingTargets]) {
      requestable.add(target);
      if (!openOn(target)) askable.push({ target, name: redoTargetName(target as RedoTarget, entry.title), present: targets.includes(target) });
    }
    entry.redo = redos
      .filter((r) => r.state === "open" && (targets.includes(r.target) || missingTargets.includes(r.target)))
      .map((r) => ({
        target: r.target,
        kind: r.kind ?? "redo",
        message: r.message,
        requestedOn: dayLabel(romeDay(r.requestedAt), today),
        requestedBy: r.requestedBy ?? null,
      }));
    if (entry.redo.length) {
      // Rimandata: tocca all'allievo, qui non c'è niente da confermare.
      entry.review = "none";
      entry.action = null;
      entry.doneLine = null;
      entry.note = null;
      reviews = reviews.filter((key) => key !== entry.key);
    } else if (entry.action && entry.review !== "todo" && redos.some((r) => r.state === "resubmitted" && targets.includes(r.target))) {
      // Rifatta dall'allievo: torna da confermare, anche se era già confermata.
      entry.review = "todo";
      entry.doneLine = null;
      reviews.push(entry.key);
    }
  }
  const sentBack = redos
    .filter((r) => r.state === "open")
    .sort((x, y) => x.requestedAt.getTime() - y.requestedAt.getTime())
    .map((r) => ({
      target: r.target,
      message: r.message,
      requestedOn: dayLabel(romeDay(r.requestedAt), today),
      requestedDay: romeDay(r.requestedAt),
    }));

  /**
   * Il valore della riga segue la voce. Tre stati che non si confondono:
   * «Manca» (grigio), «Da confermare» (nero, tocca alla segreteria) e la voce
   * rimandata: quando e perché sotto il nome, «In attesa di …» a destra.
   */
  const followEntry = (item: FascicoloRow): FascicoloRow => {
    const entry = item.entry ? entries[item.entry] : null;
    if (!entry) return item;
    if (entry.redo.length) {
      return {
        ...item,
        description: `Chiesto di ${entry.redo[0].kind === "missing" ? "caricare" : "rifare"} il ${entry.redo[0].requestedOn}. ${entry.redo.map((r) => r.message).join(" ")}`,
        value: `In attesa di ${firstName}`,
        strong: false,
        sentBack: true,
      };
    }
    // Una parte che manca (firma, retro) vince: «Da confermare» pieno sarebbe falso.
    if (entry.review === "todo" && !item.strong && !item.missing) return { ...item, value: "Da confermare", strong: true };
    return item;
  };

  /* ------------------------------------------------------------- righe */
  /** Una parte conta nello stato di una voce se il fascicolo è attivo o se è stata chiesta. */
  const askedTargets = new Set([...redos.map((r) => r.target), ...answered.map((r) => r.target)]);
  const partCounts = (target: string) => scope === "full" || askedTargets.has(target);
  const missingValue = (text = "Manca", part = false): Pick<FascicoloRow, "value" | "strong" | "missing"> => ({
    value: text,
    strong: false,
    missing: part ? "part" : "all",
  });
  const confirmValue = (text = "Da confermare"): Pick<FascicoloRow, "value" | "strong"> => ({ value: text, strong: true });
  const noValue: Pick<FascicoloRow, "value" | "strong"> = { value: null, strong: false };

  const fullName = [f.firstName, f.lastName].filter(Boolean).join(" ");
  const residence = f.residence;
  const residenceText = [
    [residence.streetType, residence.street, residence.number].filter(Boolean).join(" "),
    [residence.postalCode, residence.municipality?.name].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(", ");
  const born = f.sex === "F" ? "Nata" : f.sex === "M" ? "Nato" : "Nascita";

  const data: FascicoloRow[] = [
    row("name", "Nome e cognome", null, fullName ? { value: fullName, strong: false } : missingValue(), null, "personal"),
    row("taxCode", "Codice fiscale", null, f.taxCode ? { value: f.taxCode, strong: false } : missingValue(), null, "personal"),
    row(
      "birth",
      f.birthDate ? (born === "Nascita" ? `Nascita, ${italianDate(f.birthDate)}` : `${born} il ${italianDate(f.birthDate)}`) : "Data e luogo di nascita",
      birthPlaceText ? `a ${birthPlaceText}` : null,
      !f.birthDate || !birthPlaceText
        ? missingValue("Manca", Boolean(f.birthDate))
        : dataReview
          ? confirmValue()
          : input.personalConfirmedBySchool || health?.status === "ok"
            ? { value: "Confermato", strong: false }
            : noValue,
      null,
      "personal",
    ),
    row("residence", "Residenza", null, residenceText ? { value: residenceText, strong: false } : missingValue(), null, "residence"),
  ];

  /** Fronte e retro: il retro serve ai documenti a due facce, non al passaporto. */
  const lacksBack = (item: StudentDocumentItem) =>
    item.requirement.twoSided && item.document?.documentType !== "passport" && item.document?.hasFront === true && item.document?.hasBack === false;
  const documentRow = (item: StudentDocumentItem, key: string, label: string, description: string | null): FascicoloRow =>
    row(
      key,
      label,
      description,
      item.status === "missing"
        ? missingValue()
        : item.status === "expired"
          ? { value: "Scaduto", strong: true }
          : lacksBack(item)
            ? missingValue("Manca il retro", true)
            : item.status === "review" || (key === "health_card" && dataReview)
              ? confirmValue()
              : noValue,
      { url: item.document?.front ?? null, shape: "card" },
      entries[key] ? key : null,
    );
  const expiryLine = (item: StudentDocumentItem) =>
    [item.document?.number, item.document?.expiresAt ? `scade il ${shortDate(item.document.expiresAt)}` : null]
      .filter(Boolean)
      .join(" · ") || null;

  const docRows: FascicoloRow[] = [];
  if (identity) docRows.push(documentRow(identity, "identity", identityTitle, expiryLine(identity)));
  if (health) {
    docRows.push(
      documentRow(
        health,
        "health_card",
        "Tessera sanitaria",
        health.document?.expiresAt ? `Scade il ${shortDate(health.document.expiresAt)}` : null,
      ),
    );
  }
  if (permit) docRows.push(documentRow(permit, "residence_permit", "Permesso di soggiorno", expiryLine(permit)));
  docRows.push(
    row(
      "medical",
      "Certificato medico",
      medicalDone
        ? [
            `Protocollo ${medical!.protocol}`,
            medical!.visitAt ? `visita del ${shortDate(medical!.visitAt).slice(0, 5)}` : null,
            medical!.restrictionCodes.some((c) => c.startsWith("01")) ? "con lenti" : null,
          ]
            .filter(Boolean)
            .join(" · ")
        : null,
      !medicalDone ? missingValue() : medicalExpired ? { value: "Scaduto", strong: true } : medicalNeeds ? confirmValue() : noValue,
      { url: receipt?.document?.front ?? null, shape: "card" },
      entries.medical ? "medical" : null,
    ),
  );
  docRows.push(
    row(
      "photo",
      "Foto e firma",
      photo.present && signature.present
        ? photo.verifiedAt
          ? "Foto confermata, firma fatta"
          : "Foto e firma caricate"
        : photo.present
          ? photo.verifiedAt
            ? "Foto confermata"
            : "Foto da confermare"
          : signature.present
            ? "Firma fatta"
            : null,
      // Lo stato guarda le parti chieste (tutte, a fascicolo attivo): con la firma
      // chiesta che manca non è «Da confermare» pieno; se la firma non è stata chiesta non conta.
      !photo.present && !signature.present
        ? missingValue("Mancano")
        : !photo.present
          ? missingValue("Manca la foto", true)
          : !signature.present && partCounts("signature")
            ? missingValue("Manca la firma", true)
            : photoNeeds
              ? confirmValue()
              : noValue,
      { url: photo.url, shape: "round" },
      entries.photo ? "photo" : null,
    ),
  );
  for (const item of extras) docRows.push(documentRow(item, item.requirement.key, item.requirement.label, expiryLine(item)));

  const signatures: FascicoloRow[] = [
    row(
      "contract",
      "Contratto e privacy",
      contract.signedAt
        ? `Firmato da ${firstName} il ${dayLabel(contract.signedAt, today)}`
        : contract.onPaper
          ? "Firmato su carta, prima del gestionale"
          : null,
      contract.signedAt || contract.onPaper ? noValue : missingValue("Da firmare"),
      null,
      entries.contract ? "contract" : null,
    ),
  ];
  const guardianItem = dossier.items.find((i) => i.key === "guardian");
  if (guardianItem || guardian) {
    signatures.push(
      row(
        "guardian",
        guardianName || "Genitore",
        guardian?.status === "completed"
          ? `Ha firmato${guardian.signedAt ? ` il ${dayLabel(guardian.signedAt, today)}` : ""} dal link`
          : input.guardianOnPaper
            ? "Firmato su carta, prima del gestionale"
            : guardian
              ? "Il link è partito, non ha ancora firmato"
              : `${firstName} non l'ha ancora indicato`,
        guardian?.status === "completed"
          ? guardianNeeds
            ? confirmValue("Da guardare")
            : noValue
          : input.guardianOnPaper
            ? noValue
            : missingValue("In attesa"),
        null,
        entries.guardian ? "guardian" : null,
      ),
    );
  }

  /* ------------------------------------------------------ card in alto */
  const todo = dossier.items.filter((i) => i.state === "todo");
  const waiting = dossier.items.filter((i) => i.state === "waiting");
  const missing = [...todo, ...waiting].map((i) => i.key);
  const missingText = (() => {
    const parts: string[] = [];
    const toDo = todo.filter((i) => i.redo.length === 0);
    // Prima ciò che è stato rimandato, con il motivo; poi ciò che manca.
    if (sentBack.length) parts.push(`Chiesto il ${sentBack[0].requestedOn}. ${sentBack.map((r) => r.message).join(" ")}`);
    // Virgole e basta: alcune voci hanno già una «e» nel nome («Contratto e privacy»).
    if (toDo.length) {
      const head = sentBack.length ? "Manca anche" : toDo.length === 1 ? "Manca" : "Mancano";
      parts.push(`${head}: ${toDo.map((i) => lowerFirst(i.title)).join(", ")}.`);
    }
    if (waiting.some((i) => i.key === "guardian")) {
      parts.push(`Firma del genitore: aspettiamo ${guardian?.firstName || "il genitore"}.`);
    }
    return parts.join(" ");
  })();
  const awaitingGo = input.student.awaitingGo ?? input.student.phase === "AWAITING";
  const revoked = awaitingGo ? (input.student.revoked ?? null) : null;
  // «li carica» solo con più voci da caricare: con una o con voci rimandate si dice del fascicolo.
  const toLoad = todo.filter((i) => i.redo.length === 0).length;
  const goSuffix = toLoad > 1 && !sentBack.length ? "Con il via entra nell'app e li carica da lì." : "Con il via entra nell'app e completa il fascicolo da lì.";
  /** «Il fascicolo non è completo: mancano certificato medico e foto e firma. Li carica dall'app.» */
  const goNote = () => {
    if (!missing.length && !sentBack.length) return null;
    const names = todo.filter((i) => i.redo.length === 0).map((i) => lowerFirst(i.title));
    const parts: string[] = [];
    if (names.length === 1) parts.push(`manca ${names[0]}, da caricare dall'app.`);
    // Virgole e basta: alcune voci hanno già una «e» nel nome («Contratto e privacy»).
    else if (names.length > 1) parts.push(`mancano ${names.join(", ")}. Li carica dall'app.`);
    const redo = sentBack.map((r) => r.message).join(" ");
    return names.length
      ? `Il fascicolo non è completo: ${parts[0]}${redo ? ` ${redo}` : ""}`
      : redo
        ? `Il fascicolo non è completo. ${redo}`
        : "Il fascicolo non è completo.";
  };

  /** La voce di una richiesta: foto e firma stanno insieme, il certificato è `medical`. */
  const entryOfTarget = (target: string): string | null => {
    const key = target === "signature" ? "photo" : target === "medical_certificate" ? "medical" : target;
    return entries[key] ? key : null;
  };
  /**
   * Piano 012, «non disturbarli»: fuori dal fascicolo pieno restano le voci
   * chieste (in attesa o da confermare) e ciò che l'allievo ha già, senza
   * allarmi. Ciò che manca e nessuno ha chiesto non si mostra.
   */
  const calm = (rows: FascicoloRow[]): FascicoloRow[] =>
    scope === "full"
      ? rows
      : rows.flatMap((r) => (!r.missing || r.sentBack || r.strong ? [r] : r.missing === "part" ? [{ ...r, value: null }] : []));

  /**
   * Piano 012 + fix 26/12: una riga per VOCE, non per richiesta. Foto e firma
   * stanno nella stessa voce: il nome dice ciò che è stato chiesto davvero
   * («Foto e firma», «Foto», «Firma») e lo stato tiene conto di tutte le parti:
   * se una aspetta l'allievo si dice quella («Firma da caricare · oggi»),
   * «Da confermare» solo quando non aspetta più niente, «Confermata» quando è
   * tutto fatto. Le voci chieste e confermate restano (Tiziano, 26/12/2026).
   */
  type Part = { target: string; state: "open" | "resubmitted" | "answered"; kind: RedoKind; requestedAt: Date };
  const groups = new Map<string, Part[]>();
  const addPart = (part: Part) => {
    const key = entryOfTarget(part.target) ?? part.target;
    groups.set(key, [...(groups.get(key) ?? []), part]);
  };
  for (const r of redos) addPart({ target: r.target, state: r.state, kind: r.kind ?? "redo", requestedAt: r.requestedAt });
  for (const r of answered) addPart({ target: r.target, state: "answered", kind: "redo", requestedAt: r.requestedAt });
  const partName = (target: string) => redoTargetName(target as RedoTarget, entries[target]?.title ?? null);
  const groupName = (parts: Part[]) => {
    const targets = new Set(parts.map((p) => p.target));
    if (targets.has("photo") && targets.has("signature")) return "Foto e firma";
    return partName(parts[0].target);
  };
  const groupNames = new Map([...groups].map(([key, parts]) => [key, groupName(parts)]));
  const requests: StaffFascicolo["requests"] = [...groups.entries()]
    .map(([key, parts]) => {
      const oldest = parts.reduce((a, b) => (a.requestedAt <= b.requestedAt ? a : b));
      const open = parts.filter((p) => p.state === "open").sort((a, b) => a.requestedAt.getTime() - b.requestedAt.getTime());
      const name = groupNames.get(key)!;
      const verb = (kind: RedoKind) => (kind === "missing" ? "da caricare" : "da rifare");
      let value: string;
      let strong = false;
      if (open.length) {
        const on = dayLabel(romeDay(open[0].requestedAt), today);
        value =
          open.length === parts.length && new Set(open.map((p) => p.kind)).size === 1
            ? `${upperFirst(verb(open[0].kind))} · ${on}`
            : `${upperFirst(joinList(open.map((p, i) => `${i ? lowerFirst(partName(p.target)) : partName(p.target)} ${verb(p.kind)}`)))} · ${on}`;
      } else if (parts.some((p) => p.state === "resubmitted")) {
        value = "Da confermare";
        strong = true;
      } else {
        value = doneWord(name);
      }
      const first = open[0] ?? parts.find((p) => p.state === "resubmitted") ?? parts[0];
      return {
        target: key,
        name,
        kind: first.kind,
        state: open.length ? ("open" as const) : parts.some((p) => p.state === "resubmitted") ? ("resubmitted" as const) : ("done" as const),
        value,
        strong,
        parts: parts.map((p) => p.target),
        message: redos.filter((r) => parts.some((p) => p.target === r.target)).map((r) => r.message).join(" "),
        requestedOn: dayLabel(romeDay(oldest.requestedAt), today),
        requestedAt: oldest.requestedAt.getTime(),
        entry: entryOfTarget(parts[0].target),
      };
    })
    .sort((a, b) => a.requestedAt - b.requestedAt)
    .map(({ requestedAt: _requestedAt, ...rest }) => rest);
  /** Nella card in alto, per un già iscritto: il nome della voce com'è stata chiesta. */
  const reviewName = (key: string) =>
    scope === "requests" && groupNames.has(key) ? lowerFirst(groupNames.get(key)!) : (ENTRY_NAMES[key] ?? lowerFirst(entries[key]?.title ?? "documento"));

  let lead: FascicoloLead;
  if (reviews.length) {
    const first = reviews[0];
    const firstIsData = first === "health_card" && dataReview;
    const single = reviews.length === 1;
    lead = {
      kind: "review",
      title: single
        ? firstIsData
          ? "Un dato da confermare"
          : `${upperFirst(reviewName(first))} da confermare`
        : `${reviews.length} voci da confermare`,
      text: single
        ? firstIsData
          ? `${dataIssues[0].message}${missing.length ? "" : " Il resto è a posto."}`
          : (entries[first].note ?? `${firstName} l'ha caricata dall'app: guardala accanto ai dati.`)
        : `${upperFirst(joinList(reviews.map(reviewName)))}.`,
      // Più voci: «Vai al fascicolo» porta alla tab, dove stanno tutte in «Richieste» (Tiziano, 26/12).
      cta: single ? (ENTRY_CTA[first] ?? "Conferma il documento") : "Vai al fascicolo",
      entry: first,
    };
  } else if (awaitingGo) {
    lead = missing.length || sentBack.length
      ? { kind: "go", complete: false, title: `${firstName} aspetta il tuo via`, text: `${missingText} ${goSuffix}` }
      : { kind: "go", complete: true, title: "Fascicolo completo", text: "Dati e documenti controllati. Manca solo il tuo via." };
  } else if (sentBack.length) {
    lead = { kind: "waiting", title: `In attesa di ${firstName}`, text: missingText };
  } else if (missing.length) {
    lead = {
      kind: "missing",
      title: missing.length === 1 ? "Manca una voce" : `Mancano ${missing.length} voci`,
      text: missingText,
    };
  } else {
    lead = { kind: "complete", title: "Fascicolo completo", text: "Dati e documenti controllati." };
  }
  // Piano 012: per un già iscritto «non disturbarli» conta solo ciò che gli è stato chiesto.
  if (scope === "off") {
    // Senza maschile fisso: non sappiamo se è un allievo o un'allieva.
    lead = { kind: "off", title: "Fascicolo non attivo", text: `Iscrizione di prima del gestionale: l'app non chiede niente a ${firstName}.` };
  } else if (scope === "requests" && lead.kind !== "review") {
    lead = sentBack.length
      ? { kind: "waiting", title: `In attesa di ${firstName}`, text: `Chiesto il ${sentBack[0].requestedOn}. ${sentBack.map((r) => r.message).join(" ")}` }
      : { kind: "complete", title: "Richieste completate", text: "Ha risposto a tutto." };
  }

  return {
    studentId: input.student.id,
    studentName: input.student.name,
    studentFirstName: firstName,
    studentPhase: input.student.phase,
    lead,
    scope,
    activation: {
      canActivate: access.toggle && scope !== "full",
      // Con le sole voci già confermate non c'è niente da ritirare: quelle restano.
      canDeactivate: access.toggle && (scope === "full" || redos.length > 0),
      line:
        access.toggle && access.active && access.activatedOn
          ? `Fascicolo attivato${access.activatedBy ? ` da ${access.activatedBy}` : ""} · ${dayLabel(access.activatedOn, today)}`
          : null,
    },
    requests,
    askable,
    allAsked:
      scope === "requests" &&
      requestable.size > 0 &&
      [...requestable].every((target) => redos.some((r) => r.target === target) || answered.some((r) => r.target === target)),
    todoCount: { load: toLoad, redo: sentBack.length },
    missingTitles: [...todo.filter((i) => i.redo.length === 0), ...waiting].map((i) => i.title),
    sections: { data: calm(data), documents: calm(docRows.map(followEntry)), signatures: calm(signatures.map(followEntry)) },
    entries,
    reviews,
    missing,
    awaitingGo,
    canRevoke: input.student.canRevoke === true && !awaitingGo && (missing.length > 0 || sentBack.length > 0),
    revoked: revoked,
    revokedLine: revoked?.on
      ? revoked.by
        ? `App bloccata da ${revoked.by} · ${dayLabel(revoked.on, today)}`
        : `App bloccata il ${dayLabel(revoked.on, today)}`
      : null,
    goNote: goNote(),
    ready: reviews.length === 0 && missing.length === 0 && sentBack.length === 0,
    sentBack,
    reviewSummary: !reviews.length
      ? null
      : reviews.length === 1 && reviews[0] === "health_card" && dataReview
        ? dataIssues[0].message.replace(/\.$/, "")
        : `${upperFirst(joinList(reviews.map((key) => ENTRY_NAMES[key] ?? lowerFirst(entries[key].title))))} da confermare`,
  };
}

/** Fronte e retro: ciò che la segreteria può caricare o sostituire su un documento. */
function documentUploads(item: StudentDocumentItem): FascicoloUpload[] {
  return [
    { slot: "front", label: "Fronte", cta: "Carica il fronte", url: item.document?.front ?? null },
    { slot: "back", label: "Retro", cta: "Carica il retro", url: item.document?.back ?? null },
  ];
}

function images(shape: "card" | "portrait", item: StudentDocumentItem): FascicoloMedia {
  const items = [
    ...(item.document?.front ? [{ url: item.document.front, label: "Fronte" }] : []),
    ...(item.document?.back ? [{ url: item.document.back, label: "Retro" }] : []),
  ];
  return items.length ? { kind: "images", shape, items } : { kind: "none" };
}

function row(
  id: string,
  label: string,
  description: string | null,
  state: Pick<FascicoloRow, "value" | "strong" | "missing">,
  thumb: FascicoloRow["thumb"] = null,
  entry: string | null = null,
): FascicoloRow {
  return { id, label, description, value: state.value, strong: state.strong, ...(state.missing ? { missing: state.missing } : {}), thumb, entry };
}

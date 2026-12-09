/**
 * Tipi della libreria comune dei controlli sui dati dell'allievo (REG-852,
 * gestionale T-1.10). File puro.
 *
 * Tre gravità, che diventano il semaforo del fascicolo (002 §4.1 punto 7):
 * - `error`  ❌ mancante, scaduto o non valido: il fascicolo non è pronto;
 * - `review` 🟡 da guardare (es. nome diverso dal codice fiscale): non è pronto
 *   finché la segreteria non lo conferma (`confirmedCodes`);
 * - `notice` avviso: si mostra, ma non ferma niente (omocodia, stato estero
 *   cessato, età sotto il minimo di legge per la categoria…).
 */

export type CheckSeverity = "error" | "review" | "notice";

/** Chi deve agire per risolvere. */
export type CheckActor = "student" | "guardian" | "school";

export type CheckFinding = {
  /** Codice stabile del controllo (vedi `CHECK_MESSAGES`). */
  code: string;
  severity: CheckSeverity;
  /** Il campo del fascicolo da correggere: destinazione del link «Correggi» (T-1.37). */
  field?: string;
  /** Valori per il messaggio (es. età minima). */
  params?: Record<string, string | number>;
};

/** Le voci del fascicolo, cioè le righe del semaforo («6 su 8»). */
export const DOSSIER_ITEMS = [
  "personal_data",
  "tax_code",
  "residence",
  "identity_document",
  "residence_permit",
  "medical_certificate",
  "photo",
  "signature",
  "guardian",
  "license_path",
] as const;
export type DossierItemKey = (typeof DOSSIER_ITEMS)[number];

export type DossierItemState = "ok" | "review" | "missing";

/** Metadati di un'immagine già generata nel formato del Portale. */
export type PortalImageMeta = { bytes: number; width: number; height: number; dpi: number };

/** Un documento d'identità o il permesso di soggiorno, già letto e confermato. */
export type DossierDocument = {
  number?: string | null;
  /** `YYYY-MM-DD` */
  expiresAt?: string | null;
};

/**
 * Il fascicolo da controllare. Nomi dei campi = 002 §8.1 / 8.2, così lo
 * costruiscono allo stesso modo il fascicolo (F1) e la Motorizzazione (F3).
 * Le date sono `YYYY-MM-DD` (giorno di calendario, niente fusi).
 */
export type StudentDossier = {
  firstName?: string | null;
  lastName?: string | null;
  taxCode?: string | null;
  sex?: "M" | "F" | null;
  birthDate?: string | null;
  birthMunicipalityCode?: string | null;
  birthCountry?: string | null;
  /** Cittadinanza: codice ISO 3166 alpha-3 (`ITA`) oppure codice Z. */
  citizenship?: string | null;
  residenceProvince?: string | null;
  residenceMunicipalityCode?: string | null;
  residenceStreetType?: string | null;
  residenceStreet?: string | null;
  residenceNumber?: string | null;
  residencePostalCode?: string | null;
  identityDocument?: DossierDocument | null;
  residencePermit?: DossierDocument | null;
  medical?: {
    protocol?: string | null;
    /** `YYYY-MM-DD` */
    visitAt?: string | null;
    doctorType?: "monocratic" | "commission" | null;
    /** `YYYY-MM-DD` */
    expiresAt?: string | null;
  } | null;
  photo?: PortalImageMeta | null;
  signature?: PortalImageMeta | null;
  /**
   * Il genitore (solo minorenni): `completed` = dati, documento e firma fatti.
   * `signatureReviewed: false` = ha firmato dal link, la segreteria non l'ha
   * ancora guardata (REG-861): 🟡 finché non la vede.
   */
  guardian?: { status: "invited" | "completed"; signatureReviewed?: boolean } | null;
  licenseCategory?: string | null;
};

export type DossierItem = {
  key: DossierItemKey;
  state: DossierItemState;
  findings: CheckFinding[];
};

export type DossierEvaluation = {
  /** Pronto per la Motorizzazione: niente `error` e niente `review` non confermate. */
  ready: boolean;
  /** Solo le voci che servono a questo allievo (genitore e permesso quando servono). */
  items: DossierItem[];
  /** Voci ok sul totale: «6 su 8». */
  done: number;
  total: number;
  /** Tutto quello che c'è da dire, con chi deve agire e la frase da mostrare. */
  issues: ReadinessIssueWithSeverity[];
};

export type ReadinessIssueWithSeverity = {
  code: string;
  severity: CheckSeverity;
  item: DossierItemKey;
  field?: string;
  actor: CheckActor;
  message: string;
};

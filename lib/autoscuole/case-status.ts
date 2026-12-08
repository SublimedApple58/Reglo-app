/**
 * Stati della pratica (`AutoscuolaCase.status`, REG-847). File puro: lo
 * importano anche i componenti client. Le letture/scritture stanno in
 * `lib/autoscuole/cases.ts`.
 */

/** Stato Reglo della pratica, nell'ordine del flusso. */
export const CASE_STATUSES = [
  "incomplete",
  "ready",
  "sending",
  "sent",
  "to_fix",
  "payment_retry",
  "blocked",
  "pink_sheet",
  "closed",
] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  incomplete: "Fascicolo da completare",
  ready: "Pronta per la Motorizzazione",
  sending: "In invio",
  sent: "Inviata",
  to_fix: "Da correggere",
  payment_retry: "Pagamento da ripetere",
  blocked: "Bloccata",
  pink_sheet: "Foglio rosa",
  closed: "Chiusa",
};

/** Gli stati che F1 (il fascicolo) puo' scrivere; gli altri sono di F3. */
export const F1_CASE_STATUSES = ["incomplete", "ready"] as const satisfies readonly CaseStatus[];

export function isCaseStatus(value: unknown): value is CaseStatus {
  return typeof value === "string" && (CASE_STATUSES as readonly string[]).includes(value);
}

/**
 * Stati che vogliono dire "pratica finita". Oltre a `closed` restano le parole
 * storiche (in italiano e inglese) che i lettori controllavano prima di REG-847:
 * la migrazione le ha convertite tutte, ma una riga scritta a mano non deve
 * tornare "aperta" per sbaglio.
 */
const CLOSED_STATUSES = new Set([
  "closed",
  "archived",
  "chiusa",
  "completed",
  "completata",
  "cancelled",
  "annullata",
]);

export const isOpenCaseStatus = (status: string | null | undefined) =>
  !CLOSED_STATUSES.has((status ?? "").trim().toLowerCase());

/** Cosa manca al fascicolo e chi deve agire (scritto dalla libreria di T-1.10). */
export type ReadinessIssue = {
  /** Codice stabile del controllo, es. `tax_code_mismatch`, `medical_expired`. */
  code: string;
  /** Il campo o la voce del fascicolo da correggere (destinazione del link «Correggi»). */
  field?: string;
  /** Chi deve agire. */
  actor: "student" | "guardian" | "school";
  /** Frase chiara, pronta da mostrare. */
  message: string;
};

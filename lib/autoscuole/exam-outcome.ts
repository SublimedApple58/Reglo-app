import { DRIVING_EXAM_TYPE, isAnyExam, isDrivingExam, isTheoryExam } from "@/lib/autoscuole/exam-kind";

/**
 * Esito di un esame: **idoneo** o **respinto**.
 *
 * Nasce da una constatazione sui dati di produzione: su 476 esami, 240 erano
 * `status: "completed"` fra Macchiavello e Robatto — ma `completed` dice
 * soltanto che l'esame **si è svolto**, non che l'allievo sia passato. Oggi
 * quell'informazione entra dalla porta dell'autoscuola e non viene registrata
 * da nessuna parte.
 *
 * L'esito vive sulla riga dell'appuntamento, non su una tabella nuova, perché
 * un esame è **già** una riga per allievo (`materializeExamSlot`): ogni
 * partecipante ha la propria, e un allievo respinto che ripete l'esame ha due
 * righe con due esiti. Lo storico non si sovrascrive mai.
 */

/**
 * REG-1005 (D12): «assente» è il terzo esito. Non cambia la fase, non dà il
 * foglio rosa e non avvisa l'allievo, ma conta come tentativo usato (per legge
 * l'assenza fa perdere la prova: da verificare, ed è solo un conteggio).
 */
export const EXAM_OUTCOMES = ["idoneo", "respinto", "assente"] as const;
export type ExamOutcome = (typeof EXAM_OUTCOMES)[number];

export function isExamOutcome(value: unknown): value is ExamOutcome {
  return typeof value === "string" && (EXAM_OUTCOMES as readonly string[]).includes(value);
}

/** Null-safe: qualunque cosa non sia un esito noto vale "non registrato". */
export function asExamOutcome(value: unknown): ExamOutcome | null {
  return isExamOutcome(value) ? value : null;
}

export const EXAM_OUTCOME_LABELS: Record<ExamOutcome, string> = {
  idoneo: "Idoneo",
  respinto: "Respinto",
  assente: "Assente",
};

export function examOutcomeLabel(value: unknown): string | null {
  const outcome = asExamOutcome(value);
  return outcome ? EXAM_OUTCOME_LABELS[outcome] : null;
}

/**
 * Un esito si registra solo su un esame vero (non un segnaposto senza
 * iscritti), non annullato, e **non prima che l'esame sia iniziato**: un esame
 * di domani non ha un esito, ha una data.
 *
 * La tolleranza di 10 minuti è la stessa dell'esito delle guide nel dettaglio
 * allievo: chi registra lo fa mentre la cosa accade, non al secondo esatto.
 */
export const EXAM_OUTCOME_LEAD_MS = 10 * 60 * 1000;

export function canRecordExamOutcome(
  appointment: {
    type: string;
    status: string;
    studentId: string | null;
    startsAt: Date | string;
  },
  now: Date = new Date(),
): boolean {
  if (!isAnyExam(appointment.type)) return false;
  if (!appointment.studentId) return false;
  if (appointment.status === "cancelled") return false;
  const startsAt =
    appointment.startsAt instanceof Date ? appointment.startsAt : new Date(appointment.startsAt);
  if (Number.isNaN(startsAt.getTime())) return false;
  return startsAt.getTime() - EXAM_OUTCOME_LEAD_MS <= now.getTime();
}

/**
 * Un idoneo chiude il percorso: l'allievo diventa PATENTATO (decisione di
 * Tiziano del 23/09 — automatico, non proposto).
 *
 * Conseguenze volute, documentate qui perché non sono ovvie da fuori:
 * `examReady` si azzera, e l'allievo **sparisce dal picker "Seleziona allievo"
 * dell'app istruttore**, che mostra solo la fase PRATICA (REG-499). L'agenda
 * web non filtra per fase, quindi il titolare può comunque prenotargli
 * qualcosa. Tutto reversibile riportando la fase a PRATICA.
 *
 * Il respinto NON tocca la fase: chi non passa resta dov'è, e ripeterà.
 */
export function phaseAfterExamOutcome(
  outcome: ExamOutcome,
  type: string | null | undefined = DRIVING_EXAM_TYPE,
): "PATENTATO" | "PRATICA" | null {
  if (outcome !== "idoneo") return null;
  // REG-1005 (D3): l'idoneo di teoria porta in PRATICA, senza conferma.
  if (isTheoryExam(type)) return "PRATICA";
  return isDrivingExam(type) ? "PATENTATO" : null;
}

/**
 * La fase cambia solo in avanti: un idoneo di teoria registrato tardi, su un
 * allievo già in PRATICA o PATENTATO, non lo riporta indietro.
 */
const PHASE_ORDER = ["AWAITING", "TEORIA", "PRATICA", "PATENTATO"] as const;
export function isForwardPhase(from: string | null | undefined, to: string): boolean {
  const a = PHASE_ORDER.indexOf((from ?? "AWAITING") as (typeof PHASE_ORDER)[number]);
  const b = PHASE_ORDER.indexOf(to as (typeof PHASE_ORDER)[number]);
  return b > (a < 0 ? 0 : a);
}

/**
 * Durata del foglio rosa (autorizzazione a esercitarsi): 12 mesi dalla data
 * dell'esame di teoria superato. Costante in un punto solo, da verificare per
 * legge (D4: è un'informazione, mai un blocco).
 */
export const PINK_SHEET_VALIDITY_MONTHS = 12;
export function pinkSheetExpiry(issuedAt: Date): Date {
  const out = new Date(issuedAt);
  out.setMonth(out.getMonth() + PINK_SHEET_VALIDITY_MONTHS);
  return out;
}

/** Esiti che consumano un tentativo: tutti e tre (anche l'assenza, D12). */
export const isAttemptOutcome = (value: unknown) => asExamOutcome(value) !== null;

/**
 * Il numero del tentativo di ogni riga d'esame, per tipo: 1°, 2°… contando solo
 * le righe con un esito, in ordine di data. Le righe senza esito non hanno numero.
 */
export function examAttemptNumbers(
  rows: Array<{ id: string; type: string; startsAt: Date | string; examOutcome: string | null }>,
): Map<string, number> {
  const out = new Map<string, number>();
  const counters = new Map<string, number>();
  const sorted = [...rows]
    .filter((r) => isAnyExam(r.type) && isAttemptOutcome(r.examOutcome))
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  for (const row of sorted) {
    const key = isTheoryExam(row.type) ? "theory" : "driving";
    const n = (counters.get(key) ?? 0) + 1;
    counters.set(key, n);
    out.set(row.id, n);
  }
  return out;
}

/**
 * Il numero di patente si accetta solo su un idoneo, e solo ripulito. Su un
 * respinto qualunque numero è un errore di compilazione, non un dato: si
 * scarta invece di salvarlo.
 */
export function normalizeLicenseNumber(
  outcome: ExamOutcome,
  raw: string | null | undefined,
  type: string | null | undefined = DRIVING_EXAM_TYPE,
): string | null {
  if (outcome !== "idoneo" || !isDrivingExam(type)) return null;
  const trimmed = (raw ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

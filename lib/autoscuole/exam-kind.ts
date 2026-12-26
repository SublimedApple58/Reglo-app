/**
 * REG-1005 — i due esami della patente, in un punto solo.
 *
 * - `type = "esame"` è e resta l'**esame di guida** (non si rinomina: 1.100 righe
 *   in prod, app vecchie, job, Road, esaminatori, PATENTATO all'idoneo).
 * - `type = "esame_teoria"` è l'**esame di teoria**: evento d'agenda con allievi,
 *   accompagnatore facoltativo, niente veicolo, niente esaminatori, niente Road.
 *
 * Regola per chi scrive codice nuovo: mai un `"esame"` letterale fuori da qui.
 * Si sceglie la domanda giusta:
 * - «vale per entrambi gli esami?» (niente crediti, niente scambi, niente limite
 *   settimanale, esito, promemoria) → `isAnyExam` / `ANY_EXAM_TYPES`;
 * - «vale solo per la guida?» (PATENTATO, Road, esaminatori, precedenza,
 *   «pronto per l'esame») → `isDrivingExam` / `DRIVING_EXAM_TYPE`.
 *
 * La guardia `tests/unit/exam-kind-guard.test.ts` conta i letterali rimasti:
 * se ne compare uno nuovo, il test chiede di passare da qui.
 *
 * Gemello mobile: `reglo-mobile/src/utils/examKind.ts` (stessi nomi, stessi testi).
 */

export const DRIVING_EXAM_TYPE = "esame" as const;
export const THEORY_EXAM_TYPE = "esame_teoria" as const;
export const ANY_EXAM_TYPES = [DRIVING_EXAM_TYPE, THEORY_EXAM_TYPE] as const;

export type ExamType = (typeof ANY_EXAM_TYPES)[number];
export type ExamKind = "driving" | "theory";
export const EXAM_KINDS = ["driving", "theory"] as const;

const norm = (type: string | null | undefined) => (type ?? "").trim().toLowerCase();

export function isDrivingExam(type: string | null | undefined): boolean {
  return norm(type) === DRIVING_EXAM_TYPE;
}

export function isTheoryExam(type: string | null | undefined): boolean {
  return norm(type) === THEORY_EXAM_TYPE;
}

export function isAnyExam(type: string | null | undefined): boolean {
  return isDrivingExam(type) || isTheoryExam(type);
}

/** `null` se l'appuntamento non è un esame. */
export function examKindOf(type: string | null | undefined): ExamKind | null {
  if (isDrivingExam(type)) return "driving";
  if (isTheoryExam(type)) return "theory";
  return null;
}

export function examTypeFor(kind: ExamKind): ExamType {
  return kind === "theory" ? THEORY_EXAM_TYPE : DRIVING_EXAM_TYPE;
}

/**
 * Testi unici (decisione D6 di Tiziano, 26/12/2026): resta sempre «Esame», ma si
 * dice quale. Nelle celle strette si abbrevia, mai fino a perdere il tipo.
 *
 * - `full`: «Esame di teoria» / «Esame di guida» (titoli, pannelli, notifiche)
 * - `cell`: «Esame teoria» / «Esame guida» (blocco d'agenda, righe)
 * - `short`: «Es. teoria» / «Es. guida» (celle strette)
 * - `tiny`: «Teoria» / «Guida» (sotto i 60 px, accanto al segno d'esame)
 */
export type ExamLabelSize = "full" | "cell" | "short" | "tiny";

const LABELS: Record<ExamKind, Record<ExamLabelSize, string>> = {
  driving: { full: "Esame di guida", cell: "Esame guida", short: "Es. guida", tiny: "Guida" },
  theory: { full: "Esame di teoria", cell: "Esame teoria", short: "Es. teoria", tiny: "Teoria" },
};

export function examLabel(kind: ExamKind, size: ExamLabelSize = "full"): string {
  return LABELS[kind][size];
}

/** Come `examLabel`, partendo dal `type` dell'appuntamento. `null` se non è un esame. */
export function examLabelForType(
  type: string | null | undefined,
  size: ExamLabelSize = "full",
): string | null {
  const kind = examKindOf(type);
  return kind ? examLabel(kind, size) : null;
}

/** «l'esame di teoria» / «l'esame di guida», per le frasi. */
export function examNounFor(kind: ExamKind): string {
  return kind === "theory" ? "esame di teoria" : "esame di guida";
}

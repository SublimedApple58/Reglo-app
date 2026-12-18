/**
 * Campi additivi dei posti di una guida di gruppo (GET
 * /api/autoscuole/group-lessons/[id]): il riepilogo del pagellino e chi ha
 * segnato la presenza. Regole pure, così il mapping si testa senza DB.
 *
 * - `evaluation` riusa `evaluationSummary` (stessa media dello storico guide).
 * - `outcomeBy` / `outcomeAt` seguono la guida singola (REG-830): il nome viene
 *   da `staffDisplayNames`, risolto una volta per tutti i posti.
 */
import { evaluationSummary } from "@/lib/autoscuole/evaluation-sheet";

export type SeatEvaluationRow = {
  appointmentId: string;
  score: number | null;
  notApplicable: boolean;
  item: { scaleMax: number };
};

export type SeatEvaluation = {
  /** Voci valutate davvero (le «non valutabili» non contano). */
  ratedCount: number;
  /** null con scale miste o se nessuna voce ha un voto. */
  average: number | null;
  scaleMax: number | null;
};

/** Raggruppa per posto le righe di pagellino lette con un'unica query. */
export function groupSeatEvaluations(
  rows: ReadonlyArray<SeatEvaluationRow>,
): Map<string, SeatEvaluation> {
  const byAppointment = new Map<string, Array<{ score: number | null; scaleMax: number; notApplicable: boolean }>>();
  for (const row of rows) {
    const list = byAppointment.get(row.appointmentId) ?? [];
    list.push({ score: row.score, scaleMax: row.item.scaleMax, notApplicable: row.notApplicable });
    byAppointment.set(row.appointmentId, list);
  }
  const out = new Map<string, SeatEvaluation>();
  for (const [appointmentId, list] of byAppointment) {
    const summary = evaluationSummary(list);
    if (!summary) continue;
    out.set(appointmentId, {
      ratedCount: summary.count,
      average: summary.average,
      scaleMax: summary.scaleMax,
    });
  }
  return out;
}

/** Chi ha segnato la presenza e quando, nella stessa forma della guida singola. */
export function seatOutcomeFields(
  seat: { outcomeByUserId: string | null; outcomeAt: Date | null },
  names: ReadonlyMap<string, string>,
): { outcomeBy: { name: string | null } | null; outcomeAt: string | null } {
  return {
    outcomeBy: seat.outcomeByUserId ? { name: names.get(seat.outcomeByUserId) ?? null } : null,
    outcomeAt: seat.outcomeAt ? seat.outcomeAt.toISOString() : null,
  };
}

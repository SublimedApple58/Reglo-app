import type { Prisma } from "@prisma/client";
import { isAnyExam } from "@/lib/autoscuole/exam-kind";

/**
 * REG-1012: le guide che `deleteUser` annulla quando si elimina un istruttore
 * (future e ancora attive). Usata sia dall'eliminazione sia dal conteggio che
 * il dialogo mostra prima, così i due numeri non possono divergere.
 */
export const instructorRemovalAppointmentsWhere = (
  companyId: string,
  instructorId: string,
  now = new Date(),
): Prisma.AutoscuolaAppointmentWhereInput => ({
  companyId,
  instructorId,
  startsAt: { gt: now },
  status: { in: ["scheduled", "confirmed", "checked_in"] },
});

export type RemovalImpact = { lessons: number; exams: number };

export const splitRemovalImpact = (types: (string | null)[]): RemovalImpact => {
  const exams = types.filter((t) => isAnyExam(t)).length;
  return { lessons: types.length - exams, exams };
};

/**
 * Testo del dialogo «Eliminare …?». `null` se non c'è niente da annullare
 * (il dialogo tiene il testo di sempre).
 */
export const removalImpactText = ({ lessons, exams }: RemovalImpact): string | null => {
  const total = lessons + exams;
  if (total === 0) return null;
  const parts = [
    lessons ? `${lessons} ${lessons === 1 ? "guida" : "guide"}` : null,
    exams ? `${exams} ${exams === 1 ? "esame" : "esami"}` : null,
  ].filter(Boolean);
  const single = total === 1;
  // Concordanza: solo guide → femminile; con almeno un esame → maschile.
  const fem = exams === 0;
  const done = single ? (fem ? "verrà annullata" : "verrà annullato") : fem ? "verranno annullate" : "verranno annullati";
  const pronoun = single ? (fem ? "spostala" : "spostalo") : fem ? "spostale" : "spostali";
  const who = single ? "l'allievo riceverà" : "gli allievi riceveranno";
  return `Ha ${parts.join(" e ")} in programma: ${done} e ${who} un avviso. Per evitarlo, prima ${pronoun} su un altro istruttore dall'agenda.`;
};

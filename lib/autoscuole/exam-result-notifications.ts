/**
 * REG-1005 (D5): l'allievo respinto riceve una notifica.
 *
 * Solo il respinto: l'idoneo di teoria ha già «🚗 Hai il foglio rosa!» (cambio
 * di fase) e quello di guida «Sei patentato!»; l'assente non riceve niente.
 *
 * Kind nuovo `exam_failed`. La push arriva a tutte le app (il sistema mostra
 * titolo e testo anche dove l'app non conosce il kind); la riga d'inbox di
 * recupero solo alle build che lo dichiarano in `?supports=exam_failed`.
 *
 * Testo da far approvare a Tiziano con un'anteprima: incoraggiante, con il
 * passo dopo, mai colpevolizzante.
 */
import { notifyAutoscuolaUser, PUSH_ONLY } from "@/lib/autoscuole/notify";
import { examKindOf, type ExamKind } from "@/lib/autoscuole/exam-kind";

export const EXAM_FAILED_KIND = "exam_failed";

export function examFailedText(kind: ExamKind): { title: string; body: string } {
  return kind === "theory"
    ? {
        title: "Esame di teoria: si riprova",
        body: "Stavolta non è andata. Continua con i quiz: l'autoscuola ti aiuta a fissare il prossimo tentativo.",
      }
    : {
        title: "Esame di guida: si riprova",
        body: "Stavolta non è andata. Ne parli con il tuo istruttore e fissate insieme il prossimo tentativo.",
      };
}

export async function notifyExamFailed(params: {
  companyId: string;
  studentUserId: string;
  appointmentId: string;
  examType: string;
  startsAt: Date;
  attempt: number | null;
}): Promise<void> {
  const kind = examKindOf(params.examType) ?? "driving";
  const text = examFailedText(kind);
  await notifyAutoscuolaUser({
    companyId: params.companyId,
    kind: EXAM_FAILED_KIND,
    audience: "student",
    recipient: { userId: params.studentUserId },
    supports: PUSH_ONLY,
    title: text.title,
    body: text.body,
    appointmentId: params.appointmentId,
    data: {
      appointmentId: params.appointmentId,
      examKind: kind,
      startsAt: params.startsAt.toISOString(),
      ...(params.attempt ? { attempt: params.attempt } : {}),
    },
  });
}

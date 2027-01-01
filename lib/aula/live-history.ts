import "server-only";

import { after } from "next/server";
import { prisma } from "@/db/prisma";
import { AUTOSCUOLE_CACHE_SEGMENTS, invalidateAutoscuoleCache } from "@/lib/autoscuole/cache";
import {
  claimResultsSave,
  getAllAnswers,
  getSession,
  listParticipants,
  type AulaLiveState,
} from "@/lib/aula/live-state";
import { sessionCompanyId } from "@/lib/aula/live-public";

/**
 * Piano 010 — i risultati del quiz in aula vanno nello storico dell'allievo
 * (Tiziano, 19/12/2026). Solo per chi è entrato dall'app con il suo account:
 * i partecipanti anonimi del web non hanno un allievo e restano come sono.
 *
 * Per ogni allievo che ha risposto ad almeno una domanda: una `QuizSession`
 * con `mode: "AULA"`, già chiusa (`completed`, `passed: null`), le sue
 * `QuizAnswer` e i contatori per domanda (`QuizStudentQuestionStat`), come un
 * quiz fatto da solo. Come negli altri quiz `wrongCount` sono le risposte
 * sbagliate; le vuote sono `totalQuestions − correctCount − wrongCount`.
 *
 * Si salva una volta sola per sessione (`claimResultsSave` su Redis): all'avvio
 * della correzione (tutte insieme) o alla chiusura del quiz.
 */
export async function saveAulaResultsToHistory(code: string): Promise<number> {
  const session = await getSession(code);
  if (!session) return 0;
  const participants = (await listParticipants(code)).filter((p) => p.userId);
  if (!participants.length) return 0;
  if (!(await claimResultsSave(code))) return 0;

  const companyId = await sessionCompanyId(session);
  if (!companyId) return 0;

  const [allAnswers, questions, members] = await Promise.all([
    getAllAnswers(code, session.questionIds),
    prisma.quizQuestion.findMany({
      where: { id: { in: session.questionIds } },
      select: { id: true, correctAnswer: true },
    }),
    // Solo chi è ancora allievo dell'autoscuola.
    prisma.companyMember.findMany({
      where: { companyId, autoscuolaRole: "STUDENT", userId: { in: participants.map((p) => p.userId!) } },
      select: { userId: true },
    }),
  ]);
  const correctById = new Map(questions.map((q) => [q.id, q.correctAnswer]));
  const questionIds = session.questionIds.filter((id) => correctById.has(id));
  const students = new Set(members.map((m) => m.userId));

  let saved = 0;
  for (const p of participants) {
    if (!students.has(p.userId!)) continue;
    const answers = questionIds
      .filter((qId) => allAnswers[qId] && Object.prototype.hasOwnProperty.call(allAnswers[qId], p.participantId))
      .map((qId) => {
        const studentAnswer = allAnswers[qId][p.participantId];
        return { questionId: qId, studentAnswer, isCorrect: studentAnswer === correctById.get(qId) };
      });
    if (!answers.length) continue;
    await saveOne(session, companyId, p.userId!, questionIds, answers);
    saved += 1;
  }
  if (saved) {
    await invalidateAutoscuoleCache({ companyId, segments: [AUTOSCUOLE_CACHE_SEGMENTS.QUIZ] });
  }
  return saved;
}

async function saveOne(
  session: AulaLiveState,
  companyId: string,
  studentId: string,
  questionIds: string[],
  answers: { questionId: string; studentAnswer: boolean; isCorrect: boolean }[],
) {
  const correct = answers.filter((a) => a.isCorrect).length;
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.quizSession.create({
      data: {
        companyId,
        studentId,
        mode: "AULA",
        topicId: session.topicId ?? null,
        chapterId: session.chapterId ?? null,
        // Lezioni v2: il quiz sa a quale lezione appartiene (l'abbinamento per orario resta il ripiego).
        blockId: session.blockId ?? null,
        questionIds,
        status: "completed",
        totalQuestions: questionIds.length,
        correctCount: correct,
        wrongCount: answers.length - correct,
        passed: null,
        startedAt: new Date(session.createdAt),
        completedAt: now,
        answers: { createMany: { data: answers.map((a) => ({ ...a, answeredAt: now })) } },
      },
    });
    for (const a of answers) {
      await tx.quizStudentQuestionStat.upsert({
        where: { companyId_studentId_questionId: { companyId, studentId, questionId: a.questionId } },
        create: {
          companyId,
          studentId,
          questionId: a.questionId,
          timesAnswered: 1,
          timesCorrect: a.isCorrect ? 1 : 0,
          lastAnsweredAt: now,
        },
        update: {
          timesAnswered: { increment: 1 },
          timesCorrect: { increment: a.isCorrect ? 1 : 0 },
          lastAnsweredAt: now,
        },
      });
    }
  }, { timeout: 20_000 });
}

/**
 * Dopo la risposta al docente: la console non aspetta il salvataggio. Un errore si scrive nei log e basta.
 * `onSaved` (lezioni v2): a salvataggio finito, il quiz passa fra i `quizzesDone` della lezione.
 */
export function scheduleAulaHistorySave(code: string, onSaved?: () => Promise<void>) {
  // `onSaved` solo se il salvataggio non è fallito (anche quando era già fatto: «tutte insieme» salva alla correzione).
  const run = () =>
    saveAulaResultsToHistory(code)
      .then(() => onSaved?.())
      .catch((error) => console.error("[aula-history]", code, error));
  try {
    after(run);
  } catch {
    void run();
  }
}

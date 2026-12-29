import "server-only";

import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/db/prisma";
import { assertStudentAppNotBlocked } from "@/lib/autoscuole/fascicolo/app-block";
import { getSignedAssetUrl } from "@/lib/storage/r2";
import {
  generateExamQuestions,
  generateChapterQuestions,
  generateReviewQuestions,
  generateTopicQuestions,
} from "@/lib/autoscuole/quiz-engine";
import {
  theoryTopicsForQuestions,
  topicQuizPool,
} from "@/lib/autoscuole/quiz-theory-service";
import {
  AUTOSCUOLE_CACHE_SEGMENTS,
  buildAutoscuoleCacheKey,
  hashCacheInput,
  invalidateAutoscuoleCache,
  readAutoscuoleCache,
  writeAutoscuoleCache,
} from "@/lib/autoscuole/cache";

/**
 * Logica dei quiz di teoria, UNA sola per tutti i punti d'ingresso (REG-975).
 *
 * - App e web app: `lib/actions/autoscuole-quiz.actions.ts` risolve l'attore
 *   dalla sessione (cookie o Bearer) e chiama queste funzioni.
 * - Sala quiz (`/api/sala-quiz/*`): l'attore viene dalla postazione e, se
 *   collegato, dall'allievo della sessione di postazione.
 *
 * Questo file NON è `"use server"`: le funzioni ricevono l'attore già
 * verificato e non devono mai diventare server action chiamabili da fuori.
 *
 * Attore anonimo (`studentId: null`, solo dalla sala quiz): le sessioni si
 * salvano con `stationId` e senza allievo, niente statistiche per domanda,
 * niente storico, niente ripasso degli errori, niente cache toccata.
 */

export type QuizActor = {
  companyId: string;
  /** null = quiz anonimo dalla sala quiz. */
  studentId: string | null;
  /** Postazione della sala quiz, se la richiesta arriva da lì. */
  stationId?: string | null;
};

export const EXAM_TIME_LIMIT_SEC = 1200; // 20 minutes
export const EXAM_MAX_ERRORS = 3;
export const SCHEDA_MAX_ERRORS = 3;
const CACHE_TTL = 3600;

export const QUIZ_LINK_REQUIRED = "Collega il tuo profilo per usare questa funzione.";
/** Banco quiz vuoto (es. un DB senza seed): mai una sessione a 0 domande. */
export const QUIZ_NOT_AVAILABLE = "I quiz non sono ancora disponibili.";

async function resolveImageUrl(imageKey: string | null): Promise<string | null> {
  if (!imageKey) return null;
  return getSignedAssetUrl(imageKey);
}

function requireStudent(actor: QuizActor): string {
  if (!actor.studentId) throw new Error(QUIZ_LINK_REQUIRED);
  return actor.studentId;
}

/** La sessione appartiene a chi la sta usando? (allievo, oppure anonimo della stessa postazione) */
function ownsSession(
  actor: QuizActor,
  session: { companyId: string; studentId: string | null; stationId: string | null },
) {
  if (session.companyId !== actor.companyId) return false;
  if (actor.studentId) return session.studentId === actor.studentId;
  return (
    session.studentId === null &&
    !!actor.stationId &&
    session.stationId === actor.stationId
  );
}

async function invalidateQuizCache(actor: QuizActor) {
  // Le risposte anonime non cambiano i numeri di nessun allievo: niente
  // invalidazione (in sala si risponde molto, svuoterebbe la cache di tutti).
  if (!actor.studentId) return;
  await invalidateAutoscuoleCache({
    companyId: actor.companyId,
    segments: [AUTOSCUOLE_CACHE_SEGMENTS.QUIZ],
  });
}

const QUESTION_SELECT = {
  id: true,
  questionText: true,
  imageKey: true,
  correctAnswer: true,
  chapter: { select: { chapterNumber: true } },
  hint: { select: { title: true, descriptionHtml: true } },
} as const;

type AnsweredMap = Map<string, { studentAnswer: boolean; isCorrect: boolean }>;

/** Domande nell'ordine dato, con immagine firmata; `answered` solo per le schede. */
async function loadOrderedQuestions(
  questionIds: string[],
  opts: { answered?: AnsweredMap | "none" } = {},
) {
  const questions = await prisma.quizQuestion.findMany({
    where: { id: { in: questionIds } },
    select: QUESTION_SELECT,
  });
  const qMap = new Map(questions.map((q) => [q.id, q]));
  return Promise.all(
    questionIds.map(async (id) => {
      const q = qMap.get(id)!;
      const base = {
        id: q.id,
        questionText: q.questionText,
        imageUrl: await resolveImageUrl(q.imageKey),
        chapterNumber: q.chapter.chapterNumber,
        correctAnswer: q.correctAnswer,
        hint: q.hint
          ? { title: q.hint.title, descriptionHtml: q.hint.descriptionHtml }
          : null,
      };
      if (opts.answered === undefined) return base;
      const existing = opts.answered === "none" ? undefined : opts.answered.get(id);
      return {
        ...base,
        answered: existing
          ? { studentAnswer: existing.studentAnswer, isCorrect: existing.isCorrect }
          : null,
      };
    }),
  );
}

// ── Giri di schede (REG-975) ─────────────────────────────────────────────────

/**
 * Giro di schede attivo: quello dell'allievo, o della sala quiz della sua
 * autoscuola per chi non ha collegato il profilo. `null` = schede standard.
 */
async function activeSchedaSetId(actor: QuizActor): Promise<string | null> {
  const set = await prisma.quizSchedaSet.findFirst({
    where: { companyId: actor.companyId, studentId: actor.studentId, replacedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  return set?.id ?? null;
}

type SchedaLite = { id: string; schedaNumber: number; totalQuestions: number };

/**
 * Schede del giro attivo, ma se l'allievo ne ha una IN CORSO di un giro
 * precedente con lo stesso numero, al suo posto resta quella: la finisce, e il
 * giro nuovo vale dalla scheda dopo (scelta di Tiziano, 16/12/2026).
 */
async function schedeForActor<T extends SchedaLite>(
  actor: QuizActor,
  setId: string | null,
  schede: T[],
  where: { type: "CHAPTER" | "EXAM"; chapterId?: string },
): Promise<Array<T | SchedaLite>> {
  if (!actor.studentId || !setId) return schede;
  const carried = await prisma.quizSession.findMany({
    where: {
      companyId: actor.companyId,
      studentId: actor.studentId,
      status: "in_progress",
      mode: where.type === "CHAPTER" ? "SCHEDA" : "SCHEDA_ESAME",
      scheda: {
        is: {
          type: where.type,
          ...(where.chapterId ? { chapterId: where.chapterId } : {}),
          OR: [{ setId: null }, { setId: { not: setId } }],
        },
      },
    },
    select: { scheda: { select: { id: true, schedaNumber: true, totalQuestions: true } } },
  });
  if (carried.length === 0) return schede;
  const byNumber = new Map(carried.map((c) => [c.scheda!.schedaNumber, c.scheda!]));
  return schede.map((sc) => byNumber.get(sc.schedaNumber) ?? sc);
}

// ── Capitoli ──────────────────────────────────────────────────────────────────

export async function quizChapters(actor: QuizActor) {
  const chapters = await prisma.quizChapter.findMany({
    orderBy: { chapterNumber: "asc" },
    include: { _count: { select: { questions: { where: { retiredAt: null } } } } },
  });

  if (!actor.studentId) {
    return chapters.map((ch) => ({
      id: ch.id,
      chapterNumber: ch.chapterNumber,
      description: ch.description,
      totalQuestions: ch._count.questions,
      attemptedCount: 0,
      correctCount: 0,
    }));
  }

  const studentId = actor.studentId;
  const cacheKey = await buildAutoscuoleCacheKey({
    companyId: actor.companyId,
    segment: AUTOSCUOLE_CACHE_SEGMENTS.QUIZ,
    scope: hashCacheInput({ action: "chapters", studentId }),
  });
  const cached = await readAutoscuoleCache<unknown>(cacheKey);
  if (cached) return cached;

  const stats = await prisma.quizStudentQuestionStat.findMany({
    where: { studentId, companyId: actor.companyId, question: { retiredAt: null } },
    include: { question: { select: { chapterId: true } } },
  });

  const statsByChapter = new Map<string, { attempted: number; correct: number }>();
  for (const s of stats) {
    const chId = s.question.chapterId;
    const existing = statsByChapter.get(chId) ?? { attempted: 0, correct: 0 };
    existing.attempted += 1;
    existing.correct += s.timesCorrect > 0 ? 1 : 0;
    statsByChapter.set(chId, existing);
  }

  const data = chapters.map((ch) => {
    const chStats = statsByChapter.get(ch.id) ?? { attempted: 0, correct: 0 };
    return {
      id: ch.id,
      chapterNumber: ch.chapterNumber,
      description: ch.description,
      totalQuestions: ch._count.questions,
      attemptedCount: chStats.attempted,
      correctCount: chStats.correct,
    };
  });

  await writeAutoscuoleCache(cacheKey, data, CACHE_TTL);
  return data;
}

// ── Avvio sessione (simulazione, esercitazione, capitolo, ripasso) ────────────

export const startQuizSessionSchema = z.object({
  mode: z.enum(["EXAM", "PRACTICE", "CHAPTER", "REVIEW", "TOPIC"]),
  chapterId: z.string().uuid().optional(),
  /** REG-978: tema di teoria, obbligatorio per TOPIC. */
  topicId: z.string().uuid().optional(),
});

/**
 * REG-981: con l'app bloccata dalla segreteria («Blocca app») l'allievo non
 * avvia quiz e non risponde (app e sala quiz): `AppBlockedError`, codice
 * `APP_BLOCKED`. Il quiz anonimo della sala quiz non ha allievo: passa.
 */
async function assertQuizAllowed(actor: QuizActor) {
  if (actor.studentId) await assertStudentAppNotBlocked(actor.companyId, actor.studentId);
}

export async function startQuiz(
  actor: QuizActor,
  input: z.infer<typeof startQuizSessionSchema>,
) {
  const payload = startQuizSessionSchema.parse(input);
  await assertQuizAllowed(actor);

  let questionIds: string[];
  let chapterId: string | null = null;
  let topicId: string | null = null;
  let timeLimitSec: number | null = null;

  switch (payload.mode) {
    case "EXAM":
      questionIds = await generateExamQuestions(actor.studentId, actor.companyId);
      timeLimitSec = EXAM_TIME_LIMIT_SEC;
      break;
    case "PRACTICE":
      questionIds = await generateExamQuestions(actor.studentId, actor.companyId);
      break;
    case "CHAPTER":
      if (!payload.chapterId) {
        throw new Error("chapterId obbligatorio per modalità CHAPTER.");
      }
      chapterId = payload.chapterId;
      questionIds = await generateChapterQuestions(
        actor.studentId,
        actor.companyId,
        payload.chapterId,
      );
      break;
    case "TOPIC": {
      // REG-978: le domande dei codici del tema, anche da anonimi in sala.
      if (!payload.topicId) throw new Error("topicId obbligatorio per modalità TOPIC.");
      const pool = await topicQuizPool(actor, payload.topicId);
      topicId = pool.topicId;
      chapterId = pool.chapterId;
      questionIds = await generateTopicQuestions(actor.studentId, actor.companyId, pool.where);
      break;
    }
    case "REVIEW": {
      const studentId = requireStudent(actor);
      questionIds = await generateReviewQuestions(studentId, actor.companyId);
      if (questionIds.length === 0) {
        throw new Error("Nessun errore da ripassare.");
      }
      break;
    }
  }
  if (questionIds.length === 0) throw new Error(QUIZ_NOT_AVAILABLE);

  const session = await prisma.quizSession.create({
    data: {
      companyId: actor.companyId,
      studentId: actor.studentId,
      stationId: actor.stationId ?? null,
      mode: payload.mode,
      chapterId,
      topicId,
      questionIds,
      totalQuestions: questionIds.length,
      timeLimitSec,
    },
  });

  const ordered = await loadOrderedQuestions(questionIds);

  // REVIEW: per ogni domanda quante volte è stata sbagliata.
  let questions: Array<(typeof ordered)[number] & Record<string, unknown>> = ordered;
  if (payload.mode === "REVIEW" && actor.studentId) {
    const reviewStats = await prisma.quizStudentQuestionStat.findMany({
      where: {
        studentId: actor.studentId,
        companyId: actor.companyId,
        questionId: { in: questionIds },
      },
    });
    const statMap = new Map(reviewStats.map((s) => [s.questionId, s]));
    questions = ordered.map((q) => {
      const s = statMap.get(q.id);
      return s
        ? {
            ...q,
            wrongCount: s.timesAnswered - s.timesCorrect,
            timesAnswered: s.timesAnswered,
            correctRate: Math.round((s.timesCorrect / s.timesAnswered) * 100),
          }
        : q;
    });
  }

  return {
    sessionId: session.id,
    questions,
    timeLimitSec,
    totalQuestions: questionIds.length,
  };
}

// ── Risposta ──────────────────────────────────────────────────────────────────

export const submitQuizAnswerSchema = z.object({
  sessionId: z.string().uuid(),
  questionId: z.string().uuid(),
  answer: z.boolean(),
});

export async function answerQuiz(
  actor: QuizActor,
  input: z.infer<typeof submitQuizAnswerSchema>,
  /**
   * `allowChange` (solo sala quiz web, REG-977): all'esame (EXAM e
   * SCHEDA_ESAME) la risposta a una domanda già data si sovrascrive, come
   * all'esame vero finché non si consegna. Niente chiusura alla 4ª
   * sbagliata: l'esito arriva alla consegna. L'app non lo passa e resta
   * com'era.
   */
  opts: { allowChange?: boolean } = {},
) {
  const payload = submitQuizAnswerSchema.parse(input);
  await assertQuizAllowed(actor);

  const session = await prisma.quizSession.findUnique({
    where: { id: payload.sessionId },
  });
  if (!session || !ownsSession(actor, session)) {
    throw new Error("Sessione non trovata.");
  }
  if (session.status !== "in_progress") {
    throw new Error("Sessione non in corso.");
  }
  if (!session.questionIds.includes(payload.questionId)) {
    throw new Error("Domanda non trovata.");
  }

  const question = await prisma.quizQuestion.findUnique({
    where: { id: payload.questionId },
    include: { hint: true },
  });
  if (!question) throw new Error("Domanda non trovata.");

  const isCorrect = payload.answer === question.correctAnswer;
  const changeable =
    opts.allowChange === true && (session.mode === "EXAM" || session.mode === "SCHEDA_ESAME");

  const previous = changeable
    ? await prisma.quizAnswer.findFirst({
        where: { sessionId: payload.sessionId, questionId: payload.questionId },
        orderBy: { answeredAt: "desc" },
      })
    : null;

  let updatedSession = session;
  if (previous) {
    // Risposta cambiata (o ridata uguale): una riga sola per domanda, i
    // conti si spostano solo se cambia l'esito.
    const delta = previous.isCorrect === isCorrect ? 0 : isCorrect ? 1 : -1;
    await prisma.quizAnswer.update({
      where: { id: previous.id },
      data: { studentAnswer: payload.answer, isCorrect, answeredAt: new Date() },
    });
    if (delta !== 0) {
      updatedSession = await prisma.quizSession.update({
        where: { id: payload.sessionId },
        data: {
          correctCount: { increment: delta },
          wrongCount: { increment: -delta },
        },
      });
    }
  } else {
    await prisma.quizAnswer.create({
      data: {
        sessionId: payload.sessionId,
        questionId: payload.questionId,
        studentAnswer: payload.answer,
        isCorrect,
      },
    });

    updatedSession = await prisma.quizSession.update({
      where: { id: payload.sessionId },
      data: {
        correctCount: { increment: isCorrect ? 1 : 0 },
        wrongCount: { increment: isCorrect ? 0 : 1 },
      },
    });
  }

  // Auto-fail exam/scheda if too many errors (NOT for SCHEDA_ESAME — continues until end)
  let sessionStatus: "in_progress" | "completed" | "auto_failed" = "in_progress";
  const shouldAutoFail =
    (!changeable && session.mode === "EXAM" && updatedSession.wrongCount > EXAM_MAX_ERRORS) ||
    (session.mode === "SCHEDA" && updatedSession.wrongCount > SCHEDA_MAX_ERRORS);
  if (shouldAutoFail) {
    // REG-1008: la chiusura per troppi errori è una prova che conta. Update
    // condizionato: se una consegna l'ha già chiusa, i contatori li ha già
    // scritti lei e qui non si conta due volte.
    const closed = await prisma.$transaction(async (tx) => {
      const { count } = await tx.quizSession.updateMany({
        where: { id: payload.sessionId, status: "in_progress" },
        data: { status: "completed", passed: false, completedAt: new Date() },
      });
      if (count === 1) await applySessionStats(tx, payload.sessionId);
      return count === 1;
    });
    sessionStatus = "auto_failed";
    if (closed) await invalidateQuizCache(actor);
  }

  // REG-978: «Ripassa il tema» dalla correzione, se il tema c'è.
  const theoryTopic =
    (
      await theoryTopicsForQuestions(actor.companyId, [
        { id: question.id, argumentId: question.argumentId, chapterId: question.chapterId },
      ])
    ).get(question.id) ?? null;

  return {
    isCorrect,
    correctAnswer: question.correctAnswer,
    theoryTopic,
    hint: question.hint
      ? { title: question.hint.title, descriptionHtml: question.hint.descriptionHtml }
      : null,
    sessionStatus,
    correctCount: updatedSession.correctCount,
    wrongCount: updatedSession.wrongCount,
  };
}

// ── Chiusura e abbandono ──────────────────────────────────────────────────────

/**
 * REG-1008: i contatori per domanda dell'allievo (`quizStudentQuestionStat`)
 * si scrivono SOLO quando una prova si chiude come `completed` (consegnata,
 * finita o chiusa per troppi errori), mai a ogni risposta: una prova
 * abbandonata o lasciata a metà non conta. Una riga per domanda, l'ultima
 * risposta data. Va chiamata una volta sola per sessione, nella stessa
 * transazione della transizione `in_progress → completed`.
 */
async function applySessionStats(tx: Prisma.TransactionClient, sessionId: string) {
  const session = await tx.quizSession.findUnique({
    where: { id: sessionId },
    select: { companyId: true, studentId: true },
  });
  if (!session?.studentId) return;
  const { companyId, studentId } = session;

  const answers = await tx.quizAnswer.findMany({
    where: { sessionId },
    orderBy: { answeredAt: "desc" },
    select: { questionId: true, isCorrect: true, answeredAt: true },
  });
  const latest = new Map<string, (typeof answers)[number]>();
  for (const a of answers) if (!latest.has(a.questionId)) latest.set(a.questionId, a);

  for (const a of latest.values()) {
    await tx.quizStudentQuestionStat.upsert({
      where: {
        companyId_studentId_questionId: { companyId, studentId, questionId: a.questionId },
      },
      create: {
        companyId,
        studentId,
        questionId: a.questionId,
        timesAnswered: 1,
        timesCorrect: a.isCorrect ? 1 : 0,
        lastAnsweredAt: a.answeredAt,
      },
      update: {
        timesAnswered: { increment: 1 },
        timesCorrect: { increment: a.isCorrect ? 1 : 0 },
        lastAnsweredAt: a.answeredAt,
      },
    });
  }
}

export const sessionIdSchema = z.object({ sessionId: z.string().uuid() });

export async function completeQuiz(
  actor: QuizActor,
  input: z.infer<typeof sessionIdSchema>,
) {
  const payload = sessionIdSchema.parse(input);

  const session = await prisma.quizSession.findUnique({
    where: { id: payload.sessionId },
  });
  if (!session || !ownsSession(actor, session)) {
    throw new Error("Sessione non trovata.");
  }
  if (session.status !== "in_progress") {
    throw new Error("Sessione già completata.");
  }

  // All'esame le domande senza risposta contano come errori (REG-977, web e
  // app). Vale solo da qui in avanti: `passed` resta salvato sulla sessione e
  // nessuno lo ricalcola, quindi le sessioni già chiuse non cambiano.
  const passed =
    session.mode === "EXAM" || session.mode === "SCHEDA_ESAME"
      ? session.totalQuestions - session.correctCount <= EXAM_MAX_ERRORS
      : session.mode === "SCHEDA"
        ? session.wrongCount <= SCHEDA_MAX_ERRORS
        : null;

  // REG-1008: chiusura e contatori insieme. Update condizionato: con due
  // consegne contemporanee passa una sola, e i contatori salgono una volta.
  const updated = await prisma.$transaction(async (tx) => {
    const { count } = await tx.quizSession.updateMany({
      where: { id: payload.sessionId, status: "in_progress" },
      data: { status: "completed", passed, completedAt: new Date() },
    });
    if (count !== 1) throw new Error("Sessione già completata.");
    await applySessionStats(tx, payload.sessionId);
    return tx.quizSession.findUniqueOrThrow({ where: { id: payload.sessionId } });
  });

  await invalidateQuizCache(actor);

  return {
    sessionId: updated.id,
    passed: updated.passed,
    correctCount: updated.correctCount,
    wrongCount: updated.wrongCount,
    totalQuestions: updated.totalQuestions,
  };
}

export async function abandonQuiz(
  actor: QuizActor,
  input: z.infer<typeof sessionIdSchema>,
) {
  const payload = sessionIdSchema.parse(input);

  const session = await prisma.quizSession.findUnique({
    where: { id: payload.sessionId },
  });
  if (!session || !ownsSession(actor, session)) {
    throw new Error("Sessione non trovata.");
  }
  if (session.status !== "in_progress") {
    throw new Error("Sessione non in corso.");
  }

  await prisma.quizSession.update({
    where: { id: payload.sessionId },
    data: { status: "abandoned" },
  });

  return { sessionId: payload.sessionId };
}

// ── Risultato ─────────────────────────────────────────────────────────────────

/**
 * `staffView`: il titolare vede le sessioni di qualunque allievo della SUA
 * autoscuola (mai di un'altra: il controllo di company vale sempre).
 */
export async function quizResult(
  actor: QuizActor,
  sessionId: string,
  opts: { staffView?: boolean } = {},
) {
  const session = await prisma.quizSession.findUnique({
    where: { id: sessionId },
    include: {
      scheda: { select: { schedaNumber: true } },
      chapter: { select: { description: true } },
      topic: { select: { id: true, slug: true, title: true, chapter: { select: { chapterNumber: true } } } },
      answers: {
        include: {
          question: {
            include: {
              chapter: { select: { chapterNumber: true, description: true } },
              hint: true,
            },
          },
        },
      },
    },
  });

  if (!session || session.companyId !== actor.companyId) {
    throw new Error("Sessione non trovata.");
  }
  const canAccess = ownsSession(actor, session) || opts.staffView === true;
  if (!canAccess) throw new Error("Accesso non consentito.");

  const chaptersMap = new Map<
    number,
    { description: string; correct: number; wrong: number; total: number }
  >();
  for (const ans of session.answers) {
    const cn = ans.question.chapter.chapterNumber;
    const entry = chaptersMap.get(cn) ?? {
      description: ans.question.chapter.description,
      correct: 0,
      wrong: 0,
      total: 0,
    };
    entry.total++;
    if (ans.isCorrect) entry.correct++;
    else entry.wrong++;
    chaptersMap.set(cn, entry);
  }

  const chaptersBreakdown = Array.from(chaptersMap.entries())
    .sort(([a], [b]) => a - b)
    .map(([chapterNumber, data]) => ({ chapterNumber, ...data }));

  const wrong = session.answers.filter((a) => !a.isCorrect);
  const wrongQuestionStats =
    wrong.length > 0 && session.studentId
      ? await prisma.quizStudentQuestionStat.findMany({
          where: {
            studentId: session.studentId,
            companyId: session.companyId,
            questionId: { in: wrong.map((a) => a.question.id) },
          },
        })
      : [];
  const wrongStatMap = new Map(wrongQuestionStats.map((s) => [s.questionId, s]));
  const wrongTopics = await theoryTopicsForQuestions(
    session.companyId,
    wrong.map((a) => ({
      id: a.question.id,
      argumentId: a.question.argumentId,
      chapterId: a.question.chapterId,
    })),
  );

  const wrongAnswers = await Promise.all(
    wrong.map(async (a) => {
      const stat = wrongStatMap.get(a.question.id);
      return {
        id: a.question.id,
        questionText: a.question.questionText,
        imageUrl: await resolveImageUrl(a.question.imageKey),
        chapterNumber: a.question.chapter.chapterNumber,
        correctAnswer: a.question.correctAnswer,
        studentAnswer: a.studentAnswer,
        theoryTopic: wrongTopics.get(a.question.id) ?? null,
        hint: a.question.hint
          ? { title: a.question.hint.title, descriptionHtml: a.question.hint.descriptionHtml }
          : null,
        ...(stat
          ? {
              wrongCount: stat.timesAnswered - stat.timesCorrect,
              timesAnswered: stat.timesAnswered,
              correctRate: Math.round((stat.timesCorrect / stat.timesAnswered) * 100),
            }
          : {}),
      };
    }),
  );

  const skippedCount = session.totalQuestions - session.correctCount - session.wrongCount;
  const durationSec =
    session.startedAt && session.completedAt
      ? Math.round((session.completedAt.getTime() - session.startedAt.getTime()) / 1000)
      : null;

  return {
    id: session.id,
    mode: session.mode,
    status: session.status,
    passed: session.passed,
    totalQuestions: session.totalQuestions,
    correctCount: session.correctCount,
    wrongCount: session.wrongCount,
    skippedCount,
    durationSec,
    startedAt: session.startedAt.toISOString(),
    completedAt: session.completedAt?.toISOString() ?? null,
    timeLimitSec: session.timeLimitSec,
    schedaNumber: session.scheda?.schedaNumber ?? null,
    chapterDescription: session.chapter?.description ?? null,
    topic: session.topic
      ? {
          id: session.topic.id,
          slug: session.topic.slug,
          title: session.topic.title,
          chapterNumber: session.topic.chapter.chapterNumber,
        }
      : null,
    chaptersBreakdown,
    wrongAnswers,
  };
}

// ── Statistiche dell'allievo ──────────────────────────────────────────────────

export async function quizStudentStats(actor: QuizActor) {
  const studentId = requireStudent(actor);

  const cacheKey = await buildAutoscuoleCacheKey({
    companyId: actor.companyId,
    segment: AUTOSCUOLE_CACHE_SEGMENTS.QUIZ,
    scope: hashCacheInput({ action: "studentStats", studentId }),
  });
  const cached = await readAutoscuoleCache<unknown>(cacheKey);
  if (cached) return cached;

  const sessions = await prisma.quizSession.findMany({
    where: {
      companyId: actor.companyId,
      studentId,
      // REG-1008: contano solo le prove finite (consegnate, finite o chiuse
      // per troppi errori); abbandonate e a metà non sono nello storico.
      status: "completed",
    },
    orderBy: { startedAt: "desc" },
    // Piano 010: il tema delle sessioni TOPIC, per lo storico dell'app.
    include: {
      topic: { select: { id: true, slug: true, title: true, chapter: { select: { chapterNumber: true } } } },
      chapter: { select: { id: true, chapterNumber: true } },
    },
  });

  const examSessions = sessions.filter((s) => s.mode === "EXAM" && s.status === "completed");
  const examsPassed = examSessions.filter((s) => s.passed === true).length;
  const examsFailed = examSessions.filter((s) => s.passed === false).length;
  const totalExams = examsPassed + examsFailed;
  const examPassRate = totalExams > 0 ? Math.round((examsPassed / totalExams) * 100) : 0;

  const chapters = await prisma.quizChapter.findMany({
    orderBy: { chapterNumber: "asc" },
    include: { _count: { select: { questions: { where: { retiredAt: null } } } } },
  });

  const questionStats = await prisma.quizStudentQuestionStat.findMany({
    where: { studentId, companyId: actor.companyId, question: { retiredAt: null } },
    include: { question: { select: { chapterId: true } } },
  });

  const statsByChapter = new Map<string, { attempted: number; correct: number }>();
  for (const s of questionStats) {
    const chId = s.question.chapterId;
    const existing = statsByChapter.get(chId) ?? { attempted: 0, correct: 0 };
    existing.attempted += 1;
    existing.correct += s.timesCorrect > 0 ? 1 : 0;
    statsByChapter.set(chId, existing);
  }

  const totalQuestions = chapters.reduce((sum, ch) => sum + ch._count.questions, 0);
  const totalAttempted = questionStats.length;
  const totalCorrectQuestions = questionStats.filter((s) => s.timesCorrect > 0).length;

  const attemptedPct = totalQuestions > 0 ? totalAttempted / totalQuestions : 0;
  const correctPct = totalAttempted > 0 ? totalCorrectQuestions / totalAttempted : 0;
  const last3Exams = examSessions.slice(0, 3);
  const last3PassedPct =
    last3Exams.length > 0
      ? last3Exams.filter((s) => s.passed === true).length / last3Exams.length
      : 0;
  const readinessScore = Math.round(attemptedPct * 30 + correctPct * 40 + last3PassedPct * 30);

  const chaptersProgress = chapters.map((ch) => {
    const chStats = statsByChapter.get(ch.id) ?? { attempted: 0, correct: 0 };
    return {
      id: ch.id,
      chapterNumber: ch.chapterNumber,
      description: ch.description,
      totalQuestions: ch._count.questions,
      attemptedCount: chStats.attempted,
      correctCount: chStats.correct,
    };
  });

  const weakChapters = chaptersProgress
    .filter((ch) => ch.attemptedCount > 0)
    .map((ch) => ({
      chapterNumber: ch.chapterNumber,
      description: ch.description,
      correctRate: Math.round((ch.correctCount / ch.attemptedCount) * 100),
    }))
    .filter((ch) => ch.correctRate < 70)
    .sort((a, b) => a.correctRate - b.correctRate)
    .slice(0, 5);

  const recentSessions = sessions.slice(0, 10).map((s) => ({
    id: s.id,
    mode: s.mode,
    completedAt: s.completedAt?.toISOString() ?? null,
    passed: s.passed,
    correctCount: s.correctCount,
    wrongCount: s.wrongCount,
    totalQuestions: s.totalQuestions,
    topic: s.topic
      ? { id: s.topic.id, slug: s.topic.slug, title: s.topic.title, chapterNumber: s.topic.chapter.chapterNumber }
      : null,
    // REG-1008: capitolo di schede di capitolo e quiz per capitolo («Continua a studiare»).
    chapter:
      (s.mode === "SCHEDA" || s.mode === "CHAPTER") && s.chapter
        ? { id: s.chapter.id, chapterNumber: s.chapter.chapterNumber }
        : null,
  }));

  const data = {
    totalSessions: sessions.length,
    examsPassed,
    examsFailed,
    examPassRate,
    readinessScore,
    chaptersProgress,
    recentSessions,
    weakChapters,
  };

  await writeAutoscuoleCache(cacheKey, data, CACHE_TTL);
  return data;
}

// ── Schede ────────────────────────────────────────────────────────────────────

type SchedaStatus = "not_started" | "in_progress" | "passed" | "failed";

type SessionLite = {
  id: string;
  schedaId: string | null;
  status: string;
  passed: boolean | null;
  correctCount: number;
  wrongCount: number;
  totalQuestions: number;
  completedAt: Date | null;
};

/** Stato di ogni scheda dall'ultima sessione dell'allievo (le anonime non hanno storico). */
function summarizeSchede(
  schede: Array<{ id: string; schedaNumber: number; totalQuestions: number }>,
  sessions: SessionLite[],
) {
  const sessionByScheda = new Map<string, SessionLite>();
  for (const s of sessions) {
    if (s.schedaId && !sessionByScheda.has(s.schedaId)) sessionByScheda.set(s.schedaId, s);
  }

  let completedCount = 0;
  let passedCount = 0;
  let failedCount = 0;
  let totalCorrect = 0;
  let totalQuestions = 0;

  const rows = schede.map((scheda) => {
    const session = sessionByScheda.get(scheda.id);
    let status: SchedaStatus = "not_started";
    if (session) {
      if (session.status === "in_progress") {
        status = "in_progress";
      } else if (session.status === "completed") {
        status = session.passed === true ? "passed" : "failed";
        completedCount++;
        if (session.passed === true) passedCount++;
        else failedCount++;
        totalCorrect += session.correctCount;
        totalQuestions += session.totalQuestions;
      }
    }
    return {
      id: scheda.id,
      schedaNumber: scheda.schedaNumber,
      totalQuestions: scheda.totalQuestions,
      status,
      errorCount: session?.status === "completed" ? session.wrongCount : null,
      correctCount: session?.status === "completed" ? session.correctCount : null,
      completedAt: session?.completedAt?.toISOString() ?? null,
      sessionId: session?.id ?? null,
    };
  });

  return {
    rows,
    summary: {
      totalSchede: schede.length,
      completedCount,
      passedCount,
      failedCount,
      correctRate: totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0,
    },
  };
}

export async function quizChaptersWithSchede(actor: QuizActor) {
  const setId = await activeSchedaSetId(actor);
  const chapters = await prisma.quizChapter.findMany({
    orderBy: { chapterNumber: "asc" },
    include: { schede: { where: { type: "CHAPTER", setId }, select: { id: true } } },
  });

  const completedSessions = actor.studentId
    ? await prisma.quizSession.findMany({
        where: {
          companyId: actor.companyId,
          studentId: actor.studentId,
          mode: "SCHEDA",
          status: "completed",
          schedaId: { not: null },
        },
        select: {
          schedaId: true,
          passed: true,
          correctCount: true,
          wrongCount: true,
          totalQuestions: true,
        },
      })
    : [];

  const sessionByScheda = new Map(completedSessions.map((s) => [s.schedaId!, s]));

  return chapters.map((ch) => {
    let completedSchede = 0;
    let passedSchede = 0;
    let failedSchede = 0;
    let totalCorrect = 0;
    let totalQuestions = 0;
    for (const scheda of ch.schede) {
      const session = sessionByScheda.get(scheda.id);
      if (session) {
        completedSchede++;
        if (session.passed === true) passedSchede++;
        else failedSchede++;
        totalCorrect += session.correctCount;
        totalQuestions += session.totalQuestions;
      }
    }
    return {
      id: ch.id,
      chapterNumber: ch.chapterNumber,
      description: ch.description,
      totalSchede: ch.schede.length,
      completedSchede,
      passedSchede,
      failedSchede,
      correctRate: totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0,
    };
  });
}

export async function quizChapterSchede(actor: QuizActor, chapterId: string) {
  const setId = await activeSchedaSetId(actor);
  const chapter = await prisma.quizChapter.findUnique({
    where: { id: chapterId },
    include: { schede: { where: { type: "CHAPTER", setId }, orderBy: { schedaNumber: "asc" } } },
  });
  if (!chapter) throw new Error("Capitolo non trovato.");
  const schede = await schedeForActor(actor, setId, chapter.schede, { type: "CHAPTER", chapterId });

  const sessions = actor.studentId
    ? await prisma.quizSession.findMany({
        where: {
          companyId: actor.companyId,
          studentId: actor.studentId,
          mode: "SCHEDA",
          schedaId: { in: schede.map((s) => s.id) },
        },
        orderBy: { startedAt: "desc" },
      })
    : [];

  const { rows, summary } = summarizeSchede(schede, sessions);
  return {
    chapter: {
      id: chapter.id,
      chapterNumber: chapter.chapterNumber,
      description: chapter.description,
    },
    schede: rows,
    summary,
  };
}

export async function quizExamSchede(actor: QuizActor) {
  const setId = await activeSchedaSetId(actor);
  const schede = await schedeForActor(
    actor,
    setId,
    await prisma.quizScheda.findMany({
      where: { type: "EXAM", setId },
      orderBy: { schedaNumber: "asc" },
    }),
    { type: "EXAM" },
  );

  const sessions = actor.studentId
    ? await prisma.quizSession.findMany({
        where: {
          companyId: actor.companyId,
          studentId: actor.studentId,
          mode: "SCHEDA_ESAME",
          schedaId: { in: schede.map((s) => s.id) },
        },
        orderBy: { startedAt: "desc" },
      })
    : [];

  const { rows, summary } = summarizeSchede(schede, sessions);
  return { schede: rows, summary };
}

export const schedaIdSchema = z.object({ schedaId: z.string().uuid() });

/**
 * Avvia (o riprende) una scheda di capitolo (`SCHEDA`) o d'esame
 * (`SCHEDA_ESAME`). Per l'allievo: una scheda superata è chiusa, una in corso
 * si riprende. In anonimo ogni avvio è una sessione nuova (niente storico da
 * riprendere, e la postazione la usano persone diverse).
 */
async function startSchedaCore(
  actor: QuizActor,
  schedaId: string,
  kind: "SCHEDA" | "SCHEDA_ESAME",
) {
  await assertQuizAllowed(actor);
  const scheda = await prisma.quizScheda.findUnique({
    where: { id: schedaId },
    include: { chapter: { select: { id: true, chapterNumber: true, description: true } } },
  });
  if (kind === "SCHEDA") {
    if (!scheda) throw new Error("Scheda non trovata.");
    if (scheda.type !== "CHAPTER") throw new Error("Questa scheda non è di tipo capitolo.");
  } else if (!scheda || scheda.type !== "EXAM") {
    throw new Error("Scheda d'esame non trovata.");
  }

  if (scheda.questionIds.length === 0) throw new Error(QUIZ_NOT_AVAILABLE);
  // Un giro rigenerato è di chi l'ha ricevuto: allievo, o sala quiz dell'autoscuola.
  if (scheda.setId) {
    const set = await prisma.quizSchedaSet.findUnique({
      where: { id: scheda.setId },
      select: { companyId: true, studentId: true },
    });
    if (!set || set.companyId !== actor.companyId || set.studentId !== actor.studentId) {
      throw new Error(kind === "SCHEDA" ? "Scheda non trovata." : "Scheda d'esame non trovata.");
    }
  }

  const timeLimitSec = kind === "SCHEDA_ESAME" ? EXAM_TIME_LIMIT_SEC : null;
  const extra =
    kind === "SCHEDA" ? { chapterDescription: scheda.chapter?.description ?? null } : {};

  if (actor.studentId) {
    const passedSession = await prisma.quizSession.findFirst({
      where: {
        companyId: actor.companyId,
        studentId: actor.studentId,
        schedaId,
        mode: kind,
        status: "completed",
        passed: true,
      },
    });
    if (passedSession) {
      throw new Error(kind === "SCHEDA" ? "Scheda già superata." : "Scheda d'esame già superata.");
    }

    const inProgressSession = await prisma.quizSession.findFirst({
      where: {
        companyId: actor.companyId,
        studentId: actor.studentId,
        schedaId,
        mode: kind,
        status: "in_progress",
      },
      include: {
        answers: { select: { questionId: true, studentAnswer: true, isCorrect: true } },
      },
    });

    if (inProgressSession) {
      const answered: AnsweredMap = new Map(
        inProgressSession.answers.map((a) => [a.questionId, a]),
      );
      const questions = await loadOrderedQuestions(scheda.questionIds, { answered });
      return {
        sessionId: inProgressSession.id,
        questions,
        timeLimitSec,
        totalQuestions: scheda.totalQuestions,
        schedaNumber: scheda.schedaNumber,
        ...extra,
        resuming: true,
        correctCount: inProgressSession.correctCount,
        wrongCount: inProgressSession.wrongCount,
      };
    }
  }

  const session = await prisma.quizSession.create({
    data: {
      companyId: actor.companyId,
      studentId: actor.studentId,
      stationId: actor.stationId ?? null,
      mode: kind,
      ...(kind === "SCHEDA" ? { chapterId: scheda.chapterId } : {}),
      schedaId: scheda.id,
      questionIds: scheda.questionIds,
      totalQuestions: scheda.totalQuestions,
      timeLimitSec,
    },
  });

  const questions = await loadOrderedQuestions(scheda.questionIds, { answered: "none" });
  return {
    sessionId: session.id,
    questions,
    timeLimitSec,
    totalQuestions: scheda.totalQuestions,
    schedaNumber: scheda.schedaNumber,
    ...extra,
    resuming: false,
    correctCount: 0,
    wrongCount: 0,
  };
}

export async function startChapterScheda(
  actor: QuizActor,
  input: z.infer<typeof schedaIdSchema>,
) {
  const { schedaId } = schedaIdSchema.parse(input);
  return startSchedaCore(actor, schedaId, "SCHEDA");
}

export async function startExamScheda(
  actor: QuizActor,
  input: z.infer<typeof schedaIdSchema>,
) {
  const { schedaId } = schedaIdSchema.parse(input);
  return startSchedaCore(actor, schedaId, "SCHEDA_ESAME");
}

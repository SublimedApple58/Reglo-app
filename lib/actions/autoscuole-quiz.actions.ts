"use server";

import { chapterCovers } from "@/lib/autoscuole/quiz-theory-service";
import { prisma } from "@/db/prisma";
import { formatError } from "@/lib/utils";
import { AppBlockedError, assertStudentAppNotBlocked } from "@/lib/autoscuole/fascicolo/app-block";
import { quizSearchPack } from "@/lib/autoscuole/quiz-search-pack";
import { requireServiceAccess } from "@/lib/service-access";
import { isOwner, isStudent } from "@/lib/autoscuole/roles";
import {
  AUTOSCUOLE_CACHE_SEGMENTS,
  buildAutoscuoleCacheKey,
  hashCacheInput,
  readAutoscuoleCache,
  writeAutoscuoleCache,
} from "@/lib/autoscuole/cache";
import {
  abandonQuiz,
  answerQuiz,
  completeQuiz,
  quizChapterSchede,
  quizChapters,
  quizChaptersWithSchede,
  quizExamSchede,
  quizResult,
  quizStudentStats,
  startChapterScheda,
  startExamScheda,
  startQuiz,
  type QuizActor,
} from "@/lib/autoscuole/quiz-service";
import {
  theoryChapter,
  theoryChapterBundle,
  theoryOverview,
  theoryTopic,
} from "@/lib/autoscuole/quiz-theory-service";

// La logica dei quiz sta in `lib/autoscuole/quiz-service.ts` (REG-975), che
// serve anche la sala quiz. Qui si risolve solo CHI chiede (sessione web o
// token dell'app) e si chiama il servizio: risposte identiche a prima.

const CACHE_TTL = 3600;

type Membership = Awaited<ReturnType<typeof requireServiceAccess>>["membership"];

/** L'allievo che usa i quiz; il titolare può leggere i dati di un allievo con `studentId`. */
function actorFor(membership: Membership, studentId?: string): QuizActor {
  return {
    companyId: membership.companyId,
    studentId:
      isOwner(membership.autoscuolaRole) && studentId ? studentId : membership.userId,
  };
}

async function studentActor(message: string): Promise<QuizActor> {
  const { membership } = await requireServiceAccess("AUTOSCUOLE");
  if (!isStudent(membership.autoscuolaRole)) throw new Error(message);
  return { companyId: membership.companyId, studentId: membership.userId };
}

async function run<T>(fn: () => Promise<T>) {
  try {
    return { success: true as const, data: await fn() };
  } catch (error) {
    // REG-981: app bloccata dalla segreteria, il codice serve all'app.
    if (error instanceof AppBlockedError) {
      return { success: false as const, code: error.code, message: error.message };
    }
    return { success: false as const, message: formatError(error) };
  }
}

// ── getQuizChapters ───────────────────────────────────────────────────────────

export async function getQuizChapters(studentId?: string) {
  return run(async () => {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    return quizChapters(actorFor(membership, studentId));
  });
}

// ── startQuizSession ──────────────────────────────────────────────────────────

export async function startQuizSession(input: {
  mode: "EXAM" | "PRACTICE" | "CHAPTER" | "REVIEW" | "TOPIC";
  chapterId?: string;
  topicId?: string;
}) {
  return run(async () =>
    startQuiz(await studentActor("Solo gli studenti possono avviare quiz."), input),
  );
}

// ── submitQuizAnswer ──────────────────────────────────────────────────────────

export async function submitQuizAnswer(input: {
  sessionId: string;
  questionId: string;
  answer: boolean;
}) {
  return run(async () => {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    return answerQuiz({ companyId: membership.companyId, studentId: membership.userId }, input);
  });
}

// ── completeQuizSession / abandonQuizSession ──────────────────────────────────

export async function completeQuizSession(input: { sessionId: string }) {
  return run(async () => {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    return completeQuiz({ companyId: membership.companyId, studentId: membership.userId }, input);
  });
}

export async function abandonQuizSession(input: { sessionId: string }) {
  return run(async () => {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    return abandonQuiz({ companyId: membership.companyId, studentId: membership.userId }, input);
  });
}

// ── getQuizSessionResult ──────────────────────────────────────────────────────

export async function getQuizSessionResult(sessionId: string) {
  return run(async () => {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    return quizResult(
      { companyId: membership.companyId, studentId: membership.userId },
      sessionId,
      { staffView: isOwner(membership.autoscuolaRole) },
    );
  });
}

// ── getQuizStudentStats ───────────────────────────────────────────────────────

export async function getQuizStudentStats(studentId?: string) {
  return run(async () => {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    return quizStudentStats(actorFor(membership, studentId));
  });
}

// ── Schede di capitolo e d'esame ──────────────────────────────────────────────

export async function getChaptersWithSchedeProgress() {
  return run(async () =>
    quizChaptersWithSchede(
      await studentActor("Solo gli studenti possono visualizzare le schede."),
    ),
  );
}

export async function getChapterSchede(chapterId: string) {
  return run(async () =>
    quizChapterSchede(
      await studentActor("Solo gli studenti possono visualizzare le schede."),
      chapterId,
    ),
  );
}

export async function startSchedaSession(input: { schedaId: string }) {
  return run(async () =>
    startChapterScheda(await studentActor("Solo gli studenti possono avviare schede."), input),
  );
}

export async function getExamSchedeProgress() {
  return run(async () =>
    quizExamSchede(
      await studentActor("Solo gli studenti possono visualizzare le schede d'esame."),
    ),
  );
}

export async function startExamSchedaSession(input: { schedaId: string }) {
  return run(async () =>
    startExamScheda(
      await studentActor("Solo gli studenti possono avviare schede d'esame."),
      input,
    ),
  );
}

// ── getQuizStudentsOverview (owner) ───────────────────────────────────────────

export async function getQuizStudentsOverview() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isOwner(membership.autoscuolaRole)) {
      throw new Error("Operazione non consentita.");
    }

    const cacheKey = await buildAutoscuoleCacheKey({
      companyId: membership.companyId,
      segment: AUTOSCUOLE_CACHE_SEGMENTS.QUIZ,
      scope: hashCacheInput({ action: "studentsOverview" }),
    });
    const cached = await readAutoscuoleCache<unknown>(cacheKey);
    if (cached) return { success: true, data: cached };

    // Get all students in the company
    const students = await prisma.companyMember.findMany({
      where: {
        companyId: membership.companyId,
        autoscuolaRole: "STUDENT",
      },
      include: { user: { select: { id: true, name: true, email: true } } },
    });

    // Get all quiz sessions for the company
    // Solo sessioni di un allievo: quelle anonime della sala quiz (REG-975,
    // studentId null) non appartengono a nessuno.
    const sessions = await prisma.quizSession.findMany({
      where: {
        companyId: membership.companyId,
        studentId: { not: null },
        status: "completed",
      },
    });

    // Get all question stats
    const allStats = await prisma.quizStudentQuestionStat.findMany({
      where: { companyId: membership.companyId, question: { retiredAt: null } },
      include: { question: { select: { chapterId: true } } },
    });

    const chapters = await prisma.quizChapter.findMany({
      include: { _count: { select: { questions: { where: { retiredAt: null } } } } },
    });
    const totalQuestions = chapters.reduce((sum, ch) => sum + ch._count.questions, 0);
    const chapterMap = new Map(chapters.map((ch) => [ch.id, ch]));

    const data = students.map((member) => {
      const studentSessions = sessions.filter((s) => s.studentId === member.userId);
      const exams = studentSessions.filter((s) => s.mode === "EXAM");
      const examsPassed = exams.filter((s) => s.passed === true).length;
      const totalExams = exams.length;
      const passRate = totalExams > 0 ? Math.round((examsPassed / totalExams) * 100) : 0;

      const studentStats = allStats.filter((s) => s.studentId === member.userId);
      const totalAttempted = studentStats.length;
      const totalCorrect = studentStats.filter((s) => s.timesCorrect > 0).length;

      const attemptedPct = totalQuestions > 0 ? totalAttempted / totalQuestions : 0;
      const correctPct = totalAttempted > 0 ? totalCorrect / totalAttempted : 0;
      const last3Exams = exams.slice(0, 3);
      const last3PassedPct =
        last3Exams.length > 0
          ? last3Exams.filter((s) => s.passed === true).length / last3Exams.length
          : 0;
      const readinessScore = Math.round(
        attemptedPct * 30 + correctPct * 40 + last3PassedPct * 30,
      );

      // Find weak chapters
      const statsByChapter = new Map<string, { attempted: number; correct: number }>();
      for (const s of studentStats) {
        const chId = s.question.chapterId;
        const existing = statsByChapter.get(chId) ?? { attempted: 0, correct: 0 };
        existing.attempted += 1;
        existing.correct += s.timesCorrect > 0 ? 1 : 0;
        statsByChapter.set(chId, existing);
      }

      const weakChapters = Array.from(statsByChapter.entries())
        .map(([chId, stats]) => {
          const ch = chapterMap.get(chId);
          const correctRate = Math.round((stats.correct / stats.attempted) * 100);
          return {
            chapterNumber: ch?.chapterNumber ?? 0,
            description: ch?.description ?? "",
            correctRate,
          };
        })
        .filter((ch) => ch.correctRate < 70)
        .sort((a, b) => a.correctRate - b.correctRate)
        .slice(0, 3);

      const lastSession = studentSessions[0];

      return {
        studentId: member.userId,
        studentName: member.user.name,
        studentEmail: member.user.email,
        totalExams,
        passRate,
        readinessScore,
        lastSessionAt: lastSession?.completedAt?.toISOString() ?? null,
        weakChapters,
      };
    });

    await writeAutoscuoleCache(cacheKey, data, CACHE_TTL);
    return { success: true, data };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ── getQuizStudentDetailForStaff (dettaglio allievo web, REG-445) ─────────────
// Vista "situazione quiz" del singolo allievo per il titolare/staff dal dettaglio
// allievo in web app. Stessi numeri della home quiz mobile (readinessScore ed
// examPassRate calcolati con la stessa formula) + due blocchi in più pensati per
// chi insegna: progressi per argomento e domande più sbagliate.
// NB: niente `export type` in un file "use server" — il tipo vive lato client.

const MOST_WRONG_QUESTIONS_LIMIT = 8;

export async function getQuizStudentDetailForStaff(studentId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");

    // Uno studente può leggere solo la propria situazione.
    if (isStudent(membership.autoscuolaRole) && studentId !== membership.userId) {
      return { success: false, message: "Operazione non consentita." };
    }

    const studentMembership = await prisma.companyMember.findFirst({
      where: {
        companyId: membership.companyId,
        userId: studentId,
        autoscuolaRole: "STUDENT",
      },
      select: { quizSeatGrantedAt: true, studentPhase: true },
    });

    if (!studentMembership) {
      return { success: false, message: "Allievo non trovato." };
    }

    const cacheKey = await buildAutoscuoleCacheKey({
      companyId: membership.companyId,
      segment: AUTOSCUOLE_CACHE_SEGMENTS.QUIZ,
      scope: hashCacheInput({ action: "studentDetailStaff", studentId }),
    });
    const cached = await readAutoscuoleCache<unknown>(cacheKey);
    if (cached) return { success: true, data: cached };

    const [sessions, chapters, questionStats] = await Promise.all([
      prisma.quizSession.findMany({
        where: {
          companyId: membership.companyId,
          studentId,
          status: { not: "abandoned" },
        },
        orderBy: { startedAt: "desc" },
        select: {
          id: true,
          mode: true,
          status: true,
          passed: true,
          correctCount: true,
          wrongCount: true,
          totalQuestions: true,
          startedAt: true,
          completedAt: true,
        },
      }),
      prisma.quizChapter.findMany({
        orderBy: { chapterNumber: "asc" },
        include: { _count: { select: { questions: { where: { retiredAt: null } } } } },
      }),
      prisma.quizStudentQuestionStat.findMany({
        where: { companyId: membership.companyId, studentId, question: { retiredAt: null } },
        select: {
          questionId: true,
          timesAnswered: true,
          timesCorrect: true,
          lastAnsweredAt: true,
          question: { select: { chapterId: true } },
        },
      }),
    ]);

    // ── Simulazioni d'esame (REG-446: % simulazioni superate) ──
    const examSessions = sessions.filter(
      (s) => s.mode === "EXAM" && s.status === "completed",
    );
    const examsPassed = examSessions.filter((s) => s.passed === true).length;
    const examsFailed = examSessions.filter((s) => s.passed === false).length;
    const examsTaken = examsPassed + examsFailed;
    const examPassRate = examsTaken > 0 ? Math.round((examsPassed / examsTaken) * 100) : 0;

    // ── Argomenti (capitoli ministeriali) ──
    const statsByChapter = new Map<string, { attempted: number; correct: number }>();
    for (const stat of questionStats) {
      const chapterId = stat.question.chapterId;
      const entry = statsByChapter.get(chapterId) ?? { attempted: 0, correct: 0 };
      entry.attempted += 1;
      entry.correct += stat.timesCorrect > 0 ? 1 : 0;
      statsByChapter.set(chapterId, entry);
    }

    const chaptersProgress = chapters.map((chapter) => {
      const entry = statsByChapter.get(chapter.id) ?? { attempted: 0, correct: 0 };
      return {
        id: chapter.id,
        chapterNumber: chapter.chapterNumber,
        description: chapter.description,
        totalQuestions: chapter._count.questions,
        attemptedCount: entry.attempted,
        correctCount: entry.correct,
        correctRate:
          entry.attempted > 0 ? Math.round((entry.correct / entry.attempted) * 100) : null,
      };
    });

    const weakChapters = chaptersProgress
      .filter((chapter) => chapter.attemptedCount > 0 && (chapter.correctRate ?? 100) < 70)
      .sort((a, b) => (a.correctRate ?? 0) - (b.correctRate ?? 0))
      .slice(0, 5)
      .map((chapter) => ({
        chapterNumber: chapter.chapterNumber,
        description: chapter.description,
        correctRate: chapter.correctRate ?? 0,
      }));
    // copertine dei capitoli da rivedere (scheda allievo v2 › Quiz); se mancano, la card resta senza foto
    const covers = await chapterCovers(membership.companyId, weakChapters.map((c) => c.chapterNumber)).catch(() => null);
    for (const c of weakChapters) Object.assign(c, covers?.get(c.chapterNumber) ?? { coverUrl: null, coverScene: null });

    // ── Domande più sbagliate ──
    const wrongRanked = questionStats
      .map((stat) => ({
        questionId: stat.questionId,
        timesAnswered: stat.timesAnswered,
        timesWrong: Math.max(0, stat.timesAnswered - stat.timesCorrect),
        lastAnsweredAt: stat.lastAnsweredAt,
      }))
      .filter((stat) => stat.timesWrong > 0)
      .sort(
        (a, b) =>
          b.timesWrong - a.timesWrong ||
          b.lastAnsweredAt.getTime() - a.lastAnsweredAt.getTime(),
      )
      .slice(0, MOST_WRONG_QUESTIONS_LIMIT);

    const wrongQuestions = wrongRanked.length
      ? await prisma.quizQuestion.findMany({
          where: { id: { in: wrongRanked.map((stat) => stat.questionId) } },
          select: {
            id: true,
            questionText: true,
            correctAnswer: true,
            chapter: { select: { chapterNumber: true, description: true } },
          },
        })
      : [];
    const wrongQuestionById = new Map(wrongQuestions.map((q) => [q.id, q]));

    const mostWrongQuestions = wrongRanked.flatMap((stat) => {
      const question = wrongQuestionById.get(stat.questionId);
      if (!question) return [];
      return [
        {
          id: question.id,
          questionText: question.questionText,
          correctAnswer: question.correctAnswer,
          chapterNumber: question.chapter.chapterNumber,
          chapterDescription: question.chapter.description,
          timesAnswered: stat.timesAnswered,
          timesWrong: stat.timesWrong,
          lastAnsweredAt: stat.lastAnsweredAt.toISOString(),
        },
      ];
    });

    // ── Copertura / accuratezza / prontezza (stessa formula della home mobile) ──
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

    const lastActivity = questionStats.reduce<Date | null>((latest, stat) => {
      if (!latest || stat.lastAnsweredAt > latest) return stat.lastAnsweredAt;
      return latest;
    }, null);

    const recentSessions = sessions.slice(0, 8).map((s) => ({
      id: s.id,
      mode: s.mode,
      status: s.status,
      passed: s.passed,
      correctCount: s.correctCount,
      wrongCount: s.wrongCount,
      totalQuestions: s.totalQuestions,
      completedAt: s.completedAt?.toISOString() ?? null,
      startedAt: s.startedAt.toISOString(),
    }));

    const data = {
      hasQuizAccess: studentMembership.quizSeatGrantedAt !== null,
      quizSeatGrantedAt: studentMembership.quizSeatGrantedAt?.toISOString() ?? null,
      studentPhase: studentMembership.studentPhase,
      totalSessions: sessions.length,
      examsTaken,
      examsPassed,
      examsFailed,
      examPassRate,
      readinessScore,
      coverage: {
        totalQuestions,
        attemptedCount: totalAttempted,
        correctCount: totalCorrectQuestions,
        attemptedPct: Math.round(attemptedPct * 100),
        accuracyPct: Math.round(correctPct * 100),
      },
      lastActivityAt: lastActivity?.toISOString() ?? null,
      chaptersProgress,
      weakChapters,
      mostWrongQuestions,
      recentSessions,
    };

    await writeAutoscuoleCache(cacheKey, data, CACHE_TTL);
    return { success: true, data };
  } catch (error) {
    return { success: false, message: formatError(error) };
  }
}

// ── Lezioni di teoria (REG-978) ───────────────────────────────────────────────
// Le leggono tutti i membri dell'autoscuola (lo staff per Aula); i progressi
// per tema solo l'allievo. Il contenuto è quello dell'autoscuola: la sua copia
// del tema se l'ha personalizzato, altrimenti l'originale Reglo.

async function theoryActor(): Promise<QuizActor> {
  const { membership } = await requireServiceAccess("AUTOSCUOLE");
  return {
    companyId: membership.companyId,
    studentId: isStudent(membership.autoscuolaRole) ? membership.userId : null,
  };
}

export async function getTheoryOverview() {
  return run(async () => theoryOverview(await theoryActor()));
}

/** Piano 010: l'elenco per l'app, con progressi e miniatura di ogni tema. */
export async function getTheoryOverviewForApp() {
  return run(async () => theoryOverview(await theoryActor(), { forApp: true }));
}

/**
 * Piano mobile 027: il pacchetto della ricerca (domande + spiegazioni) per
 * l'app. Accesso come l'elenco della teoria; l'allievo con l'app bloccata
 * riceve `APP_BLOCKED`.
 */
export async function getQuizSearchPack() {
  return run(async () => {
    const actor = await theoryActor();
    if (actor.studentId) await assertStudentAppNotBlocked(actor.companyId, actor.studentId);
    return quizSearchPack(actor.companyId);
  });
}

export async function getTheoryChapter(chapterNumber: number) {
  return run(async () => theoryChapter(await theoryActor(), chapterNumber));
}

/** Piano 010: l'argomento intero, per l'app (prefetch e lettura offline). */
export async function getTheoryChapterBundle(chapterNumber: number) {
  return run(async () => theoryChapterBundle(await theoryActor(), chapterNumber));
}

export async function getTheoryTopic(chapterNumber: number, slug: string) {
  return run(async () => theoryTopic(await theoryActor(), chapterNumber, slug));
}

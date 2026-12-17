import type { Prisma } from "@prisma/client";
import { prisma } from "@/db/prisma";

function shuffle<T>(arr: T[]): T[] {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** `studentId` null = quiz anonimo della sala quiz (REG-975): nessuno storico da escludere. */
export async function generateExamQuestions(
  studentId: string | null,
  companyId: string,
): Promise<string[]> {
  // Get question IDs from last 3 exam sessions to exclude
  const recentSessions = studentId
    ? await prisma.quizSession.findMany({
        where: { studentId, companyId, mode: { in: ["EXAM", "PRACTICE"] } },
        orderBy: { startedAt: "desc" },
        take: 3,
        select: { questionIds: true },
      })
    : [];
  const recentQuestionIds = new Set(recentSessions.flatMap((s) => s.questionIds));

  // Get all questions grouped by chapter (REG-979: mai le ritirate dal listato)
  const questions = await prisma.quizQuestion.findMany({
    where: { retiredAt: null },
    select: { id: true, chapter: { select: { chapterNumber: true } } },
  });

  const byChapter = new Map<number, string[]>();
  for (const q of questions) {
    const cn = q.chapter.chapterNumber;
    if (!byChapter.has(cn)) byChapter.set(cn, []);
    byChapter.get(cn)!.push(q.id);
  }

  const selected: string[] = [];

  // Chapters 1-10: 2 questions each = 20
  for (let ch = 1; ch <= 10; ch++) {
    const pool = (byChapter.get(ch) ?? []).filter((id) => !recentQuestionIds.has(id));
    const fallback = byChapter.get(ch) ?? [];
    const source = pool.length >= 2 ? pool : fallback;
    const picked = shuffle(source).slice(0, 2);
    selected.push(...picked);
  }

  // Chapters 11-25: pick 10 random chapters, 1 question each = 10
  const highChapters = shuffle(
    Array.from({ length: 15 }, (_, i) => i + 11),
  ).slice(0, 10);
  for (const ch of highChapters) {
    const pool = (byChapter.get(ch) ?? []).filter((id) => !recentQuestionIds.has(id));
    const fallback = byChapter.get(ch) ?? [];
    const source = pool.length >= 1 ? pool : fallback;
    const picked = shuffle(source).slice(0, 1);
    selected.push(...picked);
  }

  return shuffle(selected);
}

type QuestionStatLite = { questionId: string; timesAnswered: number; timesCorrect: number };

/**
 * Ordine di studio: prima le mai viste, poi le più sbagliate, poi le altre
 * (a parità, a caso). Pura: la usano capitolo e tema (REG-978).
 */
export function prioritizeByStats(
  questionIds: string[],
  stats: QuestionStatLite[],
  limit: number,
  random: () => number = Math.random,
): string[] {
  const statMap = new Map(stats.map((s) => [s.questionId, s]));
  const keyed = questionIds.map((id) => ({ id, r: random(), s: statMap.get(id) }));
  keyed.sort((a, b) => {
    if (!a.s && b.s) return -1;
    if (a.s && !b.s) return 1;
    if (a.s && b.s) {
      const ratioA = a.s.timesCorrect / a.s.timesAnswered;
      const ratioB = b.s.timesCorrect / b.s.timesAnswered;
      if (ratioA !== ratioB) return ratioA - ratioB;
    }
    return a.r - b.r;
  });
  return keyed.slice(0, limit).map((k) => k.id);
}

async function studyQuestions(
  studentId: string | null,
  companyId: string,
  where: Prisma.QuizQuestionWhereInput,
  limit: number,
): Promise<string[]> {
  // Anonimo: nessuna statistica, tutte «mai viste».
  const stats = studentId
    ? await prisma.quizStudentQuestionStat.findMany({
        where: { studentId, companyId },
        select: { questionId: true, timesAnswered: true, timesCorrect: true },
      })
    : [];
  const questions = await prisma.quizQuestion.findMany({
    where: { ...where, retiredAt: null },
    select: { id: true },
  });
  return prioritizeByStats(
    questions.map((q) => q.id),
    stats,
    limit,
  );
}

export async function generateChapterQuestions(
  studentId: string | null,
  companyId: string,
  chapterId: string,
): Promise<string[]> {
  return studyQuestions(studentId, companyId, { chapterId }, 20);
}

/** REG-978: quiz di un tema = le domande dei suoi codici (`where` da `topicQuestionWhere`). */
export const TOPIC_QUIZ_SIZE = 20;
export async function generateTopicQuestions(
  studentId: string | null,
  companyId: string,
  where: Prisma.QuizQuestionWhereInput,
): Promise<string[]> {
  return studyQuestions(studentId, companyId, where, TOPIC_QUIZ_SIZE);
}

export async function generateReviewQuestions(
  studentId: string,
  companyId: string,
): Promise<string[]> {
  // Get questions where student made mistakes
  const wrongStats = await prisma.quizStudentQuestionStat.findMany({
    where: {
      studentId,
      companyId,
      question: { retiredAt: null },
    },
    include: { question: { select: { chapterId: true } } },
    orderBy: { lastAnsweredAt: "asc" },
  });

  const mistakes = wrongStats.filter((s) => s.timesCorrect < s.timesAnswered);

  // Sort: worst ratio first, then oldest first
  mistakes.sort((a, b) => {
    const ratioA = a.timesCorrect / a.timesAnswered;
    const ratioB = b.timesCorrect / b.timesAnswered;
    if (ratioA !== ratioB) return ratioA - ratioB;
    return a.lastAnsweredAt.getTime() - b.lastAnsweredAt.getTime();
  });

  const selected = mistakes.slice(0, 20).map((s) => s.questionId);

  // If fewer than 10 errors, fill with random questions from weak chapters
  if (selected.length < 10) {
    const weakChapterIds = new Set(
      mistakes.map((s) => s.question.chapterId),
    );

    if (weakChapterIds.size > 0) {
      const fill = await prisma.quizQuestion.findMany({
        where: {
          chapterId: { in: Array.from(weakChapterIds) },
          id: { notIn: selected },
          retiredAt: null,
        },
        select: { id: true },
      });
      const shuffled = shuffle(fill.map((q) => q.id));
      selected.push(...shuffled.slice(0, 20 - selected.length));
    }
  }

  return selected;
}

import "server-only";

import { prisma } from "@/db/prisma";
import type { TopicSource } from "@/lib/aula/lesson-state";
import {
  AULA_QUIZ_SESSION_SELECT,
  chapterById,
  chapterIconName,
  parseTopicHistory,
  quizzesDoneFromSessions,
  topicItemsFromHistory,
  type TheoryLiveQuizDone,
  type TheoryLiveTopic,
} from "@/lib/aula/lesson-live";

/**
 * Lezioni passate (02/01/2027) — «Cosa è successo in aula» di una lezione finita, con la STESSA forma di
 * `theory-live` (`topics`, `quizzesDone`), per `GET /me/theory-attendance`.
 *
 * - `topics`: la cronologia salvata sul blocco a «Termina» (`aulaTopicHistory`). Le lezioni chiuse prima non l'hanno:
 *   resta solo l'argomento del blocco, con l'ora solo se era scelto in agenda (la lezione è partita su quello);
 *   l'ordine dei capitoli di `aulaTopics` è per tempo passato, non per ora, e non si usa per non inventare.
 * - `quizzesDone`: dalle `QuizSession` AULA del blocco, che ci sono anche per le lezioni vecchie. Le sessioni di uno
 *   stesso quiz hanno lo stesso `startedAt` (= apertura del quiz): un quiz salvato per i compagni e non per lui è
 *   «non fatto» (`skipped`).
 */

/** Come `TheoryLiveTopicItem`, ma `startedAt` manca quando l'ora non si sa (lezioni chiuse prima del 02/01/2027). */
export type PastLessonTopic = TheoryLiveTopic & { startedAt?: string };
export type PastLessonTimeline = { topics: PastLessonTopic[]; quizzesDone: TheoryLiveQuizDone[] };

export type PastLessonBlock = {
  id: string;
  startsAt: Date;
  aulaStartedAt: Date | null;
  chapterId: string | null;
  topicSource: string | null;
  aulaTopicHistory: unknown;
};

/** Un quiz della lezione, visto da tutte le sessioni salvate: quando è stato aperto e chiuso, quante domande. */
export type LessonQuizGroup = { blockId: string; startedAt: Date; endedAt: Date | null; questionCount: number };

/** Puro: i quiz della lezione per l'allievo, i suoi con le risposte più quelli salvati solo per i compagni. */
export function mergeLessonQuizzes(mine: TheoryLiveQuizDone[], groups: LessonQuizGroup[]): TheoryLiveQuizDone[] {
  const taken = new Set(mine.map((q) => Date.parse(q.startedAt)));
  const skipped: TheoryLiveQuizDone[] = groups
    .filter((g) => !taken.has(g.startedAt.getTime()))
    .map((g) => ({
      code: `aula-${g.startedAt.getTime()}`,
      startedAt: g.startedAt.toISOString(),
      endedAt: (g.endedAt ?? g.startedAt).toISOString(),
      questionCount: g.questionCount,
      correct: null,
      skipped: true,
      topicTitle: null,
      answers: null,
    }));
  return [...mine, ...skipped].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
}

async function topicsOfBlock(block: PastLessonBlock): Promise<PastLessonTopic[]> {
  const history = parseTopicHistory(block.aulaTopicHistory);
  if (history) return topicItemsFromHistory(history);
  if (!block.chapterId) return [];
  const chapter = await chapterById(block.chapterId).catch(() => null);
  if (!chapter) return [];
  const source: TopicSource = block.topicSource === "live" ? "live" : "chosen";
  return [
    {
      chapterId: chapter.id,
      number: chapter.number,
      title: chapter.title,
      icon: chapterIconName(chapter.number),
      source,
      theme: null,
      ...(source === "chosen" ? { startedAt: (block.aulaStartedAt ?? block.startsAt).toISOString() } : {}),
    },
  ];
}

/** Le cronologie delle lezioni `blocks` per `studentId`: due letture per tutti i quiz, non una per lezione. */
export async function loadPastLessonTimelines(
  companyId: string,
  studentId: string,
  blocks: PastLessonBlock[],
): Promise<Map<string, PastLessonTimeline>> {
  const ids = blocks.map((b) => b.id);
  const out = new Map<string, PastLessonTimeline>();
  if (!ids.length) return out;
  const where = { companyId, mode: "AULA" as const, status: "completed" as const, blockId: { in: ids } };
  const [own, groups] = await Promise.all([
    prisma.quizSession.findMany({
      where: { ...where, studentId },
      select: { ...AULA_QUIZ_SESSION_SELECT, blockId: true },
      orderBy: { startedAt: "asc" },
    }),
    prisma.quizSession.groupBy({
      by: ["blockId", "startedAt"],
      where,
      _max: { completedAt: true, totalQuestions: true },
    }),
  ]);
  const mine = await quizzesDoneFromSessions(own);
  const blockOfSession = new Map(own.map((s) => [s.id, s.blockId]));
  await Promise.all(
    blocks.map(async (block) => {
      const quizzes = mergeLessonQuizzes(
        mine.filter((q) => blockOfSession.get(q.code) === block.id),
        groups
          .filter((g) => g.blockId === block.id)
          .map((g) => ({
            blockId: block.id,
            startedAt: g.startedAt,
            endedAt: g._max.completedAt ?? null,
            questionCount: g._max.totalQuestions ?? 0,
          })),
      );
      const topics = await topicsOfBlock(block).catch((error) => {
        console.error("[aula-lesson] argomenti della lezione passata non letti", error);
        return [];
      });
      out.set(block.id, { topics, quizzesDone: quizzes });
    }),
  );
  return out;
}

/**
 * `GET /me/theory-attendance`: le lezioni seguite con `topics` e `quizzesDone` nella forma di `theory-live` (qui
 * `topics` sostituisce quello della scheda staff, `StudentLessonChapter[]`, che l'app dell'allievo non legge). Se la
 * cronologia non si legge, la lista arriva com'era, senza i due campi: l'app ricava i passi da `chapter` e `aulaQuiz`.
 */
export async function withPastLessonTimelines<L extends { blockId: string; topics?: unknown }>(
  companyId: string,
  studentId: string,
  lessons: L[],
): Promise<(Omit<L, "topics"> & Partial<PastLessonTimeline>)[]> {
  try {
    const blocks = await prisma.autoscuolaInstructorBlock.findMany({
      where: { companyId, id: { in: lessons.map((l) => l.blockId) } },
      select: { id: true, startsAt: true, aulaStartedAt: true, chapterId: true, topicSource: true, aulaTopicHistory: true },
    });
    const timelines = await loadPastLessonTimelines(companyId, studentId, blocks);
    return lessons.map(({ topics: _old, ...l }) => ({ ...l, ...(timelines.get(l.blockId) ?? { topics: [], quizzesDone: [] }) }));
  } catch (error) {
    console.error("[aula-lesson] cronologia delle lezioni passate non letta", error);
    return lessons.map(({ topics: _old, ...l }) => l);
  }
}

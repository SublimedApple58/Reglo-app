import { prisma } from "@/db/prisma";
import { THEORY_LESSON_REASON } from "@/lib/autoscuole/theory-attendance";

/**
 * REG-1006 — argomenti per la lezione teorica: i temi di teoria pubblicati
 * (quelli dell'Aula), con il capitolo per l'icona (`quizChapterIconSrc`).
 * `recent` = temi già usati nelle lezioni dell'autoscuola, dal più recente.
 */
export type TheoryLessonTopic = {
  id: string;
  title: string;
  chapterNumber: number;
  chapterTitle: string;
  /** Ultima lezione dell'autoscuola con questo argomento (ISO), solo in `recent`. */
  lastLessonAt?: string;
};

export async function listTheoryLessonTopics(companyId: string) {
  const [topics, used] = await Promise.all([
    prisma.quizTheoryTopic.findMany({
      where: { kind: "TOPIC", publishedVersionId: { not: null } },
      select: { id: true, title: true, order: true, chapter: { select: { chapterNumber: true, description: true } } },
    }),
    prisma.autoscuolaInstructorBlock.findMany({
      where: { companyId, reason: THEORY_LESSON_REASON, topicId: { not: null }, startsAt: { lte: new Date() } },
      select: { topicId: true, startsAt: true },
      orderBy: { startsAt: "desc" },
      take: 200,
    }),
  ]);
  const all: TheoryLessonTopic[] = topics
    .sort((a, b) => a.chapter.chapterNumber - b.chapter.chapterNumber || a.order - b.order)
    .map((t) => ({ id: t.id, title: t.title, chapterNumber: t.chapter.chapterNumber, chapterTitle: t.chapter.description }));
  return { recent: pickRecentTopics(all, used), all };
}

/** Temi già usati nelle lezioni (`used` dal più recente), senza doppioni, al massimo `max`. */
export function pickRecentTopics(
  all: TheoryLessonTopic[],
  used: { topicId: string | null; startsAt: Date }[],
  max = 5,
): TheoryLessonTopic[] {
  const byId = new Map(all.map((t) => [t.id, t]));
  const recent: TheoryLessonTopic[] = [];
  for (const u of used) {
    const t = u.topicId ? byId.get(u.topicId) : undefined;
    if (!t || recent.some((r) => r.id === t.id)) continue;
    recent.push({ ...t, lastLessonAt: u.startsAt.toISOString() });
    if (recent.length === max) break;
  }
  return recent;
}

/**
 * La lezione teorica è un tipo a sé: il motivo non si cambia. Una lezione non
 * diventa un altro evento e un evento non diventa lezione. `null` = ok.
 */
export function theoryReasonChangeError(currentReason: string | null, nextReason: string | undefined): string | null {
  if (nextReason === undefined) return null;
  const isTheory = currentReason === THEORY_LESSON_REASON;
  if ((nextReason.trim() === THEORY_LESSON_REASON) === isTheory) return null;
  return isTheory
    ? "Una lezione teorica non si può trasformare in un altro evento."
    : "Un evento non si può trasformare in lezione teorica: creane una nuova.";
}

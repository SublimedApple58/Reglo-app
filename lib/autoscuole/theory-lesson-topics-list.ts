import "server-only";
import { prisma } from "@/db/prisma";
import { THEORY_LESSON_REASON } from "@/lib/autoscuole/theory-attendance";
import { theoryOverview } from "@/lib/autoscuole/quiz-theory-service";
import { pickRecentTopics, type TheoryLessonTopic } from "@/lib/autoscuole/theory-lesson-topics";

/**
 * REG-1006 — i temi di teoria visibili all'autoscuola (gli stessi di Aula), ognuno
 * con la SUA miniatura (`coverMedia` dell'elenco temi dell'app: figura del banco o
 * fotogramma della scena di Aula) e il capitolo. Più i temi usati di recente.
 */
export async function listTheoryLessonTopics(companyId: string) {
  const [chapters, used] = await Promise.all([
    theoryOverview({ companyId, studentId: null }, { forApp: true }),
    prisma.autoscuolaInstructorBlock.findMany({
      where: { companyId, reason: THEORY_LESSON_REASON, topicId: { not: null }, startsAt: { lte: new Date() } },
      select: { topicId: true, startsAt: true },
      orderBy: { startsAt: "desc" },
      take: 200,
    }),
  ]);
  const all: TheoryLessonTopic[] = chapters.flatMap((ch) =>
    ch.topics.map((t) => ({
      id: t.id,
      title: t.title,
      chapterNumber: ch.chapterNumber,
      chapterTitle: ch.description,
      coverUrl: (t as { coverMedia?: { url: string } | null }).coverMedia?.url ?? null,
    })),
  );
  return { recent: pickRecentTopics(all, used), all };
}

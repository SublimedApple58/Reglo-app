import "server-only";
import { prisma } from "@/db/prisma";
import { THEORY_LESSON_REASON } from "@/lib/autoscuole/theory-attendance";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import { pickRecentChapters, type TheoryLessonChapter } from "@/lib/autoscuole/theory-lesson-chapters";

/**
 * REG-1006 — i capitoli ministeriali sceglibili come argomento (solo quelli con
 * l'icona, cioè i 25 veri: fuori i capitoli demo), più quelli usati di recente.
 */
export async function listTheoryLessonChapters(companyId: string) {
  const [chapters, used] = await Promise.all([
    prisma.quizChapter.findMany({ select: { id: true, chapterNumber: true, description: true }, orderBy: { chapterNumber: "asc" } }),
    prisma.autoscuolaInstructorBlock.findMany({
      where: { companyId, reason: THEORY_LESSON_REASON, chapterId: { not: null }, startsAt: { lte: new Date() } },
      select: { chapterId: true, startsAt: true },
      orderBy: { startsAt: "desc" },
      take: 200,
    }),
  ]);
  const all: TheoryLessonChapter[] = chapters
    .filter((c) => quizChapterIconSrc(c.chapterNumber))
    .map((c) => ({ id: c.id, chapterNumber: c.chapterNumber, title: c.description.trim() }));
  return { recent: pickRecentChapters(all, used), all };
}

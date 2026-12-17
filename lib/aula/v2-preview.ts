import "server-only";

import { prisma } from "@/db/prisma";
import { requireUserAndCompany } from "@/lib/auth-guard";
import { getSignedAssetUrl } from "@/lib/storage/r2";

export { livePresentation, type LivePresentation } from "@/lib/aula/live-presentation";

/**
 * REG-978 piano 006, fase 2 — dati veri per le anteprime di Aula v2
 * (solo lettura, nessuna scrittura). Da sostituire nelle fasi 3–5.
 */

export async function previewContext(locale = "it") {
  const { membership } = await requireUserAndCompany(locale);
  const company = await prisma.company.findUnique({
    where: { id: membership.companyId },
    select: { name: true },
  });
  return {
    companyId: membership.companyId,
    school: company?.name ?? "",
    actor: { companyId: membership.companyId, studentId: null },
  };
}

/** Domande vere con figura per le anteprime del quiz in classe. */
export async function sampleQuestions(chapterNumber: number, take = 10) {
  const chapter = await prisma.quizChapter.findUnique({ where: { chapterNumber }, select: { id: true } });
  if (!chapter) return [];
  const rows = await prisma.quizQuestion.findMany({
    where: { chapterId: chapter.id, retiredAt: null, imageKey: { not: null } },
    select: { id: true, questionText: true, imageKey: true, correctAnswer: true },
    orderBy: { id: "asc" },
    take,
  });
  return Promise.all(
    rows.map(async (q) => ({
      id: q.id,
      questionText: q.questionText,
      imageUrl: q.imageKey ? await getSignedAssetUrl(q.imageKey) : null,
      correctAnswer: q.correctAnswer,
    })),
  );
}

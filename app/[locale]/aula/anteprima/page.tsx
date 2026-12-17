import { prisma } from "@/db/prisma";
import { theoryOverview } from "@/lib/autoscuole/quiz-theory-service";
import { previewContext } from "@/lib/aula/v2-preview";
import { AulaHome } from "@/components/aula-v2/Home";

// REG-978 piano 006, fase 2: ANTEPRIMA di Aula v2 su dev (solo lettura).
export default async function Page({ searchParams }: { searchParams: Promise<{ vista?: string }> }) {
  const { vista } = await searchParams;
  const ctx = await previewContext();
  const [overview, decks] = await Promise.all([
    theoryOverview(ctx.actor),
    prisma.aulaLesson.count({ where: { companyId: ctx.companyId, isTemplate: false } }),
  ]);
  const chapters = overview.map((c) => ({
    chapterNumber: c.chapterNumber,
    description: c.description,
    topicCount: c.topics.length,
    firstSlug: c.topics[0]?.slug ?? null,
  }));
  const ch2 = overview.find((c) => c.chapterNumber === 2);
  const t = ch2?.topics[1];
  const resume =
    vista === "prima" || !ch2 || !t
      ? null
      : { chapterNumber: 2, chapterTitle: ch2.description, slug: t.slug, title: t.title, position: 2, total: ch2.topics.length, slide: 7 };
  return <AulaHome school={ctx.school} chapters={chapters} decks={decks} resume={resume} quizOpen={vista === "quiz"} />;
}

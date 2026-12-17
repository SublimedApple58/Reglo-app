import { prisma } from "@/db/prisma";
import { previewContext } from "@/lib/aula/v2-preview";
import { AulaDecks } from "@/components/aula-v2/Decks";

export default async function Page({ searchParams }: { searchParams: Promise<{ vista?: string }> }) {
  const { vista } = await searchParams;
  const ctx = await previewContext();
  const rows = await prisma.aulaLesson.findMany({
    where: { companyId: ctx.companyId, isTemplate: false },
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, chapterId: true, updatedAt: true },
  });
  const chapters = await prisma.quizChapter.findMany({ select: { id: true, description: true } });
  const name = new Map(chapters.map((c) => [c.id, c.description]));
  const fmt = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", timeZone: "Europe/Rome" });
  return (
    <AulaDecks
      school={ctx.school}
      vista={vista}
      preview
      decks={rows.map((r) => ({
        id: r.id,
        title: r.title,
        chapter: r.chapterId ? (name.get(r.chapterId) ?? null) : null,
        updated: `modificata il ${fmt.format(r.updatedAt)}`,
      }))}
    />
  );
}

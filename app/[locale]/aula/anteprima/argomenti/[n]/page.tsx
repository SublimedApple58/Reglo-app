import { notFound } from "next/navigation";
import { theoryChapter } from "@/lib/autoscuole/quiz-theory-service";
import { previewContext } from "@/lib/aula/v2-preview";
import { AulaChapter } from "@/components/aula-v2/Chapter";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ n: string }>;
  searchParams: Promise<{ vista?: string }>;
}) {
  const [{ n }, { vista }] = await Promise.all([params, searchParams]);
  const ctx = await previewContext();
  const data = await theoryChapter(ctx.actor, Number(n)).catch(() => null);
  if (!data) notFound();
  return (
    <AulaChapter
      school={ctx.school}
      chapterNumber={data.chapter.chapterNumber}
      title={data.chapter.description}
      vista={vista}
      topics={data.topics.map((t, i) => ({
        ...t,
        // Anteprima: un tema «tuo» e uno aggiornato da Reglo, per far vedere le due righe.
        customized: t.customized || (vista === "stati" && (i === 1 || i === 4)),
        baseChanged: vista === "stati" && i === 4,
      }))}
    />
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { aulaChapter } from "@/lib/aula/catalog";
import { AulaChapter } from "@/components/aula-v2/Chapter";
import { AulaClosed } from "@/components/aula-v2/Shell";
import { pageContext } from "../../_context";

export const metadata: Metadata = { title: "Reglo Aula — Argomento" };

export default async function Page({ params }: { params: Promise<{ locale: string; n: string }> }) {
  const { locale, n } = await params;
  const res = await pageContext(locale);
  if ("closed" in res) return <AulaClosed message={res.closed} />;
  const data = await aulaChapter(res.ctx, Number(n)).catch(() => null);
  if (!data) notFound();
  return (
    <AulaChapter
      school={res.ctx.school}
      chapterNumber={data.chapter.chapterNumber}
      title={data.chapter.description}
      topics={data.topics}
    />
  );
}

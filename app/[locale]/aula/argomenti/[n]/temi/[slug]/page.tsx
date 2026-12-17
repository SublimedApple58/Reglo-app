import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { aulaTopic } from "@/lib/aula/catalog";
import type { TheoryTopicResponse } from "@/components/sala-quiz/api";
import { LiveTopic } from "@/components/aula-v2/LiveTopic";
import { AulaClosed } from "@/components/aula-v2/Shell";
import { pageContext } from "../../../../_context";

export const metadata: Metadata = { title: "Reglo Aula — Tema" };

export default async function Page({ params }: { params: Promise<{ locale: string; n: string; slug: string }> }) {
  const { locale, n, slug } = await params;
  const res = await pageContext(locale);
  if ("closed" in res) return <AulaClosed message={res.closed} />;
  const out = await aulaTopic(res.ctx, Number(n), decodeURIComponent(slug)).catch(() => null);
  if (!out) notFound();
  return (
    <LiveTopic
      school={res.ctx.school}
      data={out.data as unknown as TheoryTopicResponse}
      lesson={out.lesson}
      isOwner={res.ctx.isOwner}
    />
  );
}

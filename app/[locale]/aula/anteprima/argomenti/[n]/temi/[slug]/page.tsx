import { notFound } from "next/navigation";
import { requireUserAndCompany } from "@/lib/auth-guard";
import { isOwner } from "@/lib/autoscuole/roles";
import { theoryTopic } from "@/lib/autoscuole/quiz-theory-service";
import { previewContext } from "@/lib/aula/v2-preview";
import type { TheoryTopicResponse } from "@/components/sala-quiz/api";
import { PreviewTopic } from "@/components/aula-v2/PreviewTopic";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ n: string; slug: string }>;
  searchParams: Promise<{ vista?: string }>;
}) {
  const [{ n, slug }, { vista }] = await Promise.all([params, searchParams]);
  const ctx = await previewContext();
  const { membership } = await requireUserAndCompany("it");
  const data = await theoryTopic(ctx.actor, Number(n), decodeURIComponent(slug)).catch(() => null);
  if (!data) notFound();
  return (
    <PreviewTopic
      school={ctx.school}
      data={data as unknown as TheoryTopicResponse}
      isOwner={isOwner(membership.autoscuolaRole)}
      vista={vista}
    />
  );
}

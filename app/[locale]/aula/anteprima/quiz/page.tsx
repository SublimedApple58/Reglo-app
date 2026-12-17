import { previewContext, sampleQuestions } from "@/lib/aula/v2-preview";
import { AulaLiveConsole } from "@/components/aula-v2/Live";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ vista?: string; modo?: string; n?: string }>;
}) {
  const sp = await searchParams;
  await previewContext();
  const questions = await sampleQuestions(2, 10);
  return (
    <AulaLiveConsole
      questions={questions}
      chapterTitle="Segnali di pericolo"
      vista={sp.vista ?? "attesa"}
      modo={sp.modo === "all" ? "all" : "one"}
      n={Number(sp.n ?? 10)}
    />
  );
}

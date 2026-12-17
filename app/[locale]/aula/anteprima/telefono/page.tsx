import { previewContext, sampleQuestions } from "@/lib/aula/v2-preview";
import { AulaPhone } from "@/components/aula-v2/Live";

export default async function Page({ searchParams }: { searchParams: Promise<{ vista?: string }> }) {
  const { vista } = await searchParams;
  const ctx = await previewContext();
  const qs = await sampleQuestions(2, 3);
  return <AulaPhone school={ctx.school} question={qs[2] ?? qs[0] ?? null} vista={vista ?? "entra"} />;
}

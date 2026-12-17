import { livePresentation, previewContext } from "@/lib/aula/v2-preview";
import { quizChapters } from "@/lib/aula/decks";
import { AulaDeckEditor } from "@/components/aula-v2/Decks";

export default async function Page({ searchParams }: { searchParams: Promise<{ nome?: string; vista?: string; vuota?: string }> }) {
  const sp = await searchParams;
  const ctx = await previewContext();
  const [pres, chapters] = await Promise.all([livePresentation(ctx.companyId, 14, null), quizChapters()]);
  // Anteprima: una presentazione nata da «Duplica come presentazione tua» (prime slide dell'argomento 14).
  const slides = sp.vuota
    ? [[{ type: "heading" as const, text: "Nuova presentazione" }]]
    : pres.slides.flatMap((x) => (x.kind === "blocks" ? [x.blocks] : [])).slice(0, 9);
  return (
    <AulaDeckEditor
      id="anteprima"
      preview
      name={sp.nome ?? "Nuova presentazione"}
      chapter={{ chapterNumber: 14, description: pres.chapterTitle }}
      chapters={chapters}
      slides={slides}
      assets={pres.assets}
      vista={sp.vista}
    />
  );
}

import { livePresentation, previewContext } from "@/lib/aula/v2-preview";
import { AulaDeckEditor } from "@/components/aula-v2/Decks";

export default async function Page({ searchParams }: { searchParams: Promise<{ nome?: string; vista?: string; vuota?: string }> }) {
  const sp = await searchParams;
  const ctx = await previewContext();
  const pres = await livePresentation(ctx.companyId, 14, null);
  // Anteprima: una presentazione nata da «Duplica come presentazione tua» (prime slide dell'argomento 14).
  const slides = sp.vuota
    ? [{ kind: "blocks" as const, blocks: [{ type: "heading" as const, text: "Nuova presentazione" }] }]
    : pres.slides.filter((x) => x.kind !== "end").slice(0, 9);
  return (
    <AulaDeckEditor
      name={sp.nome ?? "Nuova presentazione"}
      chapter={{ chapterNumber: 14, description: pres.chapterTitle }}
      slides={slides}
      assets={pres.assets}
      vista={sp.vista}
    />
  );
}

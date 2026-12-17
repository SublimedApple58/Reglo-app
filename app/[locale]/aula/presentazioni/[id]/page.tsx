import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { deckForEditor } from "@/lib/aula/decks";
import { AulaDeckEditor } from "@/components/aula-v2/Decks";
import { AulaClosed } from "@/components/aula-v2/Shell";
import { pageContext } from "../../_context";

export const metadata: Metadata = { title: "Reglo Aula — Presentazione" };

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const res = await pageContext(locale);
  if ("closed" in res) return <AulaClosed message={res.closed} />;
  const deck = await deckForEditor(res.ctx, id);
  if (!deck) notFound();
  return (
    <AulaDeckEditor
      id={deck.id}
      name={deck.title}
      chapter={deck.chapter}
      chapters={deck.chapters}
      slides={deck.slides}
      assets={deck.assets}
    />
  );
}

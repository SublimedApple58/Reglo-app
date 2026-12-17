import type { Metadata } from "next";
import { listDecks } from "@/lib/aula/decks";
import { AulaDecks } from "@/components/aula-v2/Decks";
import { AulaClosed } from "@/components/aula-v2/Shell";
import { pageContext } from "../_context";

export const metadata: Metadata = { title: "Reglo Aula — Le tue presentazioni" };

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const res = await pageContext((await params).locale);
  if ("closed" in res) return <AulaClosed message={res.closed} />;
  return <AulaDecks school={res.ctx.school} decks={await listDecks(res.ctx)} />;
}

import type { Metadata } from "next";
import { aulaHome } from "@/lib/aula/catalog";
import { AulaHome } from "@/components/aula-v2/Home";
import { AulaClosed } from "@/components/aula-v2/Shell";
import { pageContext } from "./_context";

export const metadata: Metadata = { title: "Reglo Aula" };

// REG-978 piano 006, fase 3: la home di Aula v2 sulle lezioni di Reglo.
export default async function AulaPage({ params }: { params: Promise<{ locale: string }> }) {
  const res = await pageContext((await params).locale);
  if ("closed" in res) return <AulaClosed message={res.closed} />;
  const { chapters, decks } = await aulaHome(res.ctx);
  // «Riprendi» (ultima lezione presentata su questo PC) arriva in fase 4.
  return <AulaHome school={res.ctx.school} chapters={chapters} decks={decks} resume={null} />;
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { deckPresentation } from "@/lib/aula/decks";
import { AulaPresent } from "@/components/aula-v2/Present";
import { AulaClosed } from "@/components/aula-v2/Shell";
import { pageContext } from "../../../_context";

export const metadata: Metadata = { title: "Reglo Aula — Presenta" };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ slide?: string }>;
}) {
  const [{ locale, id }, sp] = await Promise.all([params, searchParams]);
  const res = await pageContext(locale);
  if ("closed" in res) return <AulaClosed message={res.closed} />;
  const pres = await deckPresentation(res.ctx, id);
  if (!pres) notFound();
  return (
    <AulaPresent
      pres={pres}
      initialSlide={Math.max(0, Number(sp.slide ?? 1) - 1)}
      backHref={`/${locale}/aula/presentazioni/${id}`}
      remember={false}
    />
  );
}

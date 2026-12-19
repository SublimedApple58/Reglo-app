import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { livePresentation } from "@/lib/aula/live-presentation";
import { AulaPresent } from "@/components/aula-v2/Present";
import { AulaClosed } from "@/components/aula-v2/Shell";
import { pageContext } from "../../_context";

export const metadata: Metadata = { title: "Reglo Aula — Presenta" };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; n: string }>;
  searchParams: Promise<{ tema?: string; slide?: string; passo?: string; versione?: string }>;
}) {
  const [{ locale, n }, sp] = await Promise.all([params, searchParams]);
  const res = await pageContext(locale);
  if ("closed" in res) return <AulaClosed message={res.closed} />;
  // `?versione=testo`: la presentazione di prima, generata dal testo di studio (piano 008, per tornare indietro).
  const pres = await livePresentation(res.ctx.companyId, Number(n), sp.tema ?? null, {
    format: sp.versione === "testo" ? "testo" : undefined,
  }).catch(() => null);
  if (!pres) notFound();
  const base = `/${locale}/aula/argomenti/${n}`;
  return (
    <AulaPresent
      pres={pres}
      initialSlide={Math.max(0, Number(sp.slide ?? 1) - 1)}
      backHref={sp.tema ? `${base}/temi/${sp.tema}` : base}
      initialStep={Number(sp.passo ?? 0)}
      tema={sp.tema ?? null}
    />
  );
}

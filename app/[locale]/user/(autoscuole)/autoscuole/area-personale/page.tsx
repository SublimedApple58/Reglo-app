import { redirect } from "next/navigation";

/**
 * L'Area personale è dentro le Impostazioni dell'account (piano 004, 20/12/2026):
 * i vecchi link arrivano alla stessa voce della pagina unificata.
 */
const PANES: Record<string, string> = {
  profilo: "profilo",
  documenti: "documenti",
  contratto: "documenti",
  abbonamento: "abbonamento",
};

export default async function AreaPersonale({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ pane?: string; tab?: string }>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  const pane = PANES[query.pane ?? query.tab ?? ""] ?? "profilo";
  redirect(`/${locale}/user/autoscuole?tab=settings&pane=${pane}`);
}

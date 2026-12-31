import { AutoscuoleTabsPage } from "@/components/pages/Autoscuole/AutoscuoleTabsPage";
import { notFound, redirect } from "next/navigation";

const LEGACY_REMOVED_TABS = new Set(["cases", "scadenze", "documents"]);

export default async function AutoscuolePage(props: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ locale }, { tab }] = await Promise.all([props.params, props.searchParams]);
  const normalizedTab = (tab ?? "").trim().toLowerCase();
  if (LEGACY_REMOVED_TABS.has(normalizedTab)) {
    notFound();
  }
  // REG-882 piano 023: il Portale non ha più una pagina sua (le sedute stanno in «Nuovo esame»
  // dell'agenda); il vecchio indirizzo `?tab=sedute` rimanda all'agenda.
  if (normalizedTab === "sedute") redirect(`/${locale}/user/autoscuole?tab=agenda`);

  return <AutoscuoleTabsPage />;
}

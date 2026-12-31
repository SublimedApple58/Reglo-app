import { AutoscuoleTabsPage } from "@/components/pages/Autoscuole/AutoscuoleTabsPage";
import { notFound, redirect } from "next/navigation";

const LEGACY_REMOVED_TABS = new Set(["cases", "scadenze", "documents"]);

export default async function AutoscuolePage(props: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tab?: string; vista?: string }>;
}) {
  const [{ locale }, { tab, vista }] = await Promise.all([props.params, props.searchParams]);
  const normalizedTab = (tab ?? "").trim().toLowerCase();
  if (LEGACY_REMOVED_TABS.has(normalizedTab)) {
    notFound();
  }
  // REG-882: le pagine del Portale sono la sezione «Motorizzazione» (31/12); i vecchi indirizzi rimandano lì.
  if (normalizedTab === "sedute") {
    const v = vista === "candidati" || vista === "pagamenti" ? `/${vista}` : "";
    redirect(`/${locale}/user/autoscuole/motorizzazione${v}`);
  }

  return <AutoscuoleTabsPage />;
}

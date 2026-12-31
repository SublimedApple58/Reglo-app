import { redirect } from "next/navigation";

import { PagamentiPage } from "@/components/pages/Autoscuole/pagamenti/PagamentiPage";
import { getCompanyContext } from "@/lib/actions/company.actions";
import { isGestionaleEnabled } from "@/lib/services";

/**
 * REG-882 piano 024 — sezione «Pagamenti» (pagoPA dal Portale): solo col modulo Gestionale. A modulo spento
 * l'indirizzo rimanda all'agenda (la voce nella barra non c'è e le route rispondono 403).
 */
export default async function AutoscuolePagamentiRoute(props: { params: Promise<{ locale: string }> }) {
  const [{ locale }, ctx] = await Promise.all([props.params, getCompanyContext()]);
  if (!ctx.success || !isGestionaleEnabled(ctx.data?.current.services ?? null)) redirect(`/${locale}/user/autoscuole?tab=agenda`);
  return <PagamentiPage />;
}

import { notFound } from "next/navigation";

import { PortalePage, type Vista } from "@/components/pages/Autoscuole/portale/PortalePage";

/**
 * REG-882 — sezione «Portale» del modulo Gestionale (Tiziano, 31/12): le pagine di dati del Portale
 * a indirizzi puliti. `/portale` = Sedute d'esame, `/portale/candidati`, `/portale/pagamenti`.
 */
export default async function PortaleRoute(props: { params: Promise<{ vista?: string[] }> }) {
  const { vista } = await props.params;
  const v = vista?.[0];
  if ((vista?.length ?? 0) > 1 || (v !== undefined && v !== "candidati" && v !== "pagamenti")) notFound();
  return <PortalePage iniziale={(v ?? "sedute") as Vista} />;
}

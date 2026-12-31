import { redirect } from "next/navigation";

/**
 * REG-882 piano 023: il Portale non ha più una pagina sua (le sedute stanno in «Nuovo esame» dell'agenda,
 * il resto nella scheda e nella lista allievi). I vecchi indirizzi `/portale…` rimandano all'agenda;
 * `/portale/pagamenti` alla sezione «Pagamenti» (piano 024).
 */
export default async function PortaleRoute(props: { params: Promise<{ locale: string; vista?: string[] }> }) {
  const { locale, vista } = await props.params;
  redirect(vista?.[0] === "pagamenti" ? `/${locale}/user/autoscuole/pagamenti` : `/${locale}/user/autoscuole?tab=agenda`);
}

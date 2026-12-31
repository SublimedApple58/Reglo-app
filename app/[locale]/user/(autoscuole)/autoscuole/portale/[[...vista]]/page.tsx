import { redirect } from "next/navigation";

/**
 * REG-882 piano 023: il Portale non ha più una pagina sua (le sedute stanno in «Nuovo esame» dell'agenda,
 * il resto nella scheda e nella lista allievi). I vecchi indirizzi `/portale…` rimandano all'agenda.
 */
export default async function PortaleRoute(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  redirect(`/${locale}/user/autoscuole?tab=agenda`);
}

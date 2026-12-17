import { livePresentation, previewContext } from "@/lib/aula/v2-preview";
import { AulaPresent } from "@/components/aula-v2/Present";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ n: string }>;
  searchParams: Promise<{ tema?: string; slide?: string; vista?: string; passo?: string }>;
}) {
  const [{ n }, sp] = await Promise.all([params, searchParams]);
  const ctx = await previewContext();
  const pres = await livePresentation(ctx.companyId, Number(n), sp.tema ?? null);
  const back = sp.tema ? `/it/aula/anteprima/argomenti/${n}/temi/${sp.tema}` : `/it/aula/anteprima/argomenti/${n}`;
  return <AulaPresent pres={pres} initialSlide={Number(sp.slide ?? 1) - 1} backHref={back} vista={sp.vista} initialStep={Number(sp.passo ?? 0)} />;
}

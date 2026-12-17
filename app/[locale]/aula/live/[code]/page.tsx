import { Metadata } from "next";
import { AulaLiveRoom } from "@/components/aula-v2/LiveConsole";
import { AulaClosed } from "@/components/aula-v2/Shell";
import { pageContext } from "../../_context";

export const metadata: Metadata = {
  title: "Reglo Aula — Quiz in classe",
};

// REG-978 piano 006, fase 4: console v2 del quiz in classe (proiettata).
export default async function AulaLivePage({
  params,
}: {
  params: Promise<{ locale: string; code: string }>;
}) {
  const { locale, code } = await params;
  const res = await pageContext(locale);
  if ("closed" in res) return <AulaClosed message={res.closed} />;
  return <AulaLiveRoom code={code.toUpperCase()} />;
}

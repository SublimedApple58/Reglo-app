import type { Metadata } from "next";
import { AulaClosed } from "@/components/aula-v2/Shell";
import { LessonFinished } from "@/components/aula-v2/lesson/LessonFinished";
import { pageContext } from "../../_context";

export const metadata: Metadata = { title: "Reglo Aula — Lezione finita" };

// Lezioni v2 (piano aula/002, Fase 5): il riepilogo dopo «Termina lezione»; regge un refresh per 2 h.
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const res = await pageContext(locale);
  if ("closed" in res) return <AulaClosed message={res.closed} />;
  return <LessonFinished />;
}

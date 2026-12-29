import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AulaClosed } from "@/components/aula-v2/Shell";
import { WaitingRoom } from "@/components/aula-v2/lesson/WaitingRoom";
import { requireLessonTeacher } from "@/lib/aula/lesson-http";
import { currentLesson } from "@/lib/aula/lesson-session";
import { pageContext } from "../_context";

export const metadata: Metadata = { title: "Reglo Aula — Lezione" };

// Lezioni v2 (piano aula/002, Fase 4): sala d'attesa della lezione aperta; senza lezione si torna ad Aula.
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const res = await pageContext(locale);
  if ("closed" in res) return <AulaClosed message={res.closed} />;
  const lesson = await currentLesson(await requireLessonTeacher(), new Date()).catch(() => null);
  if (!lesson) redirect(`/${locale}/aula`);
  return <WaitingRoom />;
}

import { Metadata } from "next";
import { redirect } from "next/navigation";
import { AulaLivePhone } from "@/components/aula-v2/LivePhone";
import { LessonOnApp } from "@/components/aula-v2/LessonOnApp";
import { getLessonState } from "@/lib/aula/lesson-state";

export const metadata: Metadata = {
  title: "Reglo — Quiz in classe",
};

// Pagina pubblica (senza account): l'allievo ci arriva dal QR, che non porta la
// lingua (/aula-live/<CODICE>). REG-978: telefono di Aula v2.
export default async function AulaStudentPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const upper = code.toUpperCase();
  // Lezioni v2 (08-B): codici di quiz e di lezione stanno nello stesso spazio. Un codice di lezione porta al quiz
  // aperto dentro la lezione, se c'è; altrimenti spiega che la lezione si segue dall'app.
  const lesson = await getLessonState(upper).catch(() => null);
  if (lesson) {
    if (lesson.status === "RUNNING" && lesson.quizCode) redirect(`/aula-live/${lesson.quizCode}`);
    return <LessonOnApp />;
  }
  return <AulaLivePhone code={upper} />;
}

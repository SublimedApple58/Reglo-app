import type { Metadata } from "next";
import { SalaQuizApp } from "@/components/sala-quiz/SalaQuizApp";

// Sala quiz (REG-975): pagina pubblica per i PC dell'autoscuola. Nessuna
// sessione della web app: la protegge il cookie della postazione, che solo le
// API /api/sala-quiz leggono. Vedi docs/features/sala-quiz.md.

export const metadata: Metadata = {
  title: "Sala quiz",
  robots: { index: false, follow: false },
};

export default function SalaQuizPage() {
  return <SalaQuizApp />;
}

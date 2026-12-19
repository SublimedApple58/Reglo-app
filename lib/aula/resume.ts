// REG-978 piano 006, fase 4: «Riprendi». L'ultima presentazione resta su questo
// PC (localStorage), niente DB: è il computer dell'aula che sa dove eravamo.

import { hasAulaLesson } from "@/lib/aula/lesson-chapters";

const KEY = "reglo-aula:riprendi";
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export type AulaResume = {
  chapterNumber: number;
  chapterTitle: string;
  /** Tema presentato da solo; null = tutto l'argomento. */
  tema: string | null;
  /** Titolo da mostrare: il tema, o l'argomento. */
  title: string;
  /** Slide (1-based) a cui eravamo. */
  slide: number;
  total: number;
  /** Piano 008: «lezione» = lezione in aula; «testo» o assente = la presentazione dal testo di studio. */
  format?: "lezione" | "testo";
  savedAt: number;
};

/** Salva la posizione; a presentazione finita (ultima slide) la toglie. */
export function saveResume(r: Omit<AulaResume, "savedAt">): void {
  try {
    if (r.slide >= r.total) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify({ ...r, savedAt: Date.now() }));
  } catch {
    // Storage bloccato (finestra privata, dati del sito cancellati): si va avanti senza.
  }
}

export function parseResume(raw: string | null, now = Date.now()): AulaResume | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as Partial<AulaResume>;
    if (
      typeof r.chapterNumber !== "number" ||
      typeof r.chapterTitle !== "string" ||
      typeof r.title !== "string" ||
      typeof r.slide !== "number" ||
      typeof r.total !== "number" ||
      typeof r.savedAt !== "number"
    )
      return null;
    if (r.slide < 1 || r.slide >= r.total) return null;
    if (now - r.savedAt > MAX_AGE_MS) return null;
    const format = r.format === "lezione" ? "lezione" : "testo";
    // Su un argomento passato alla lezione in aula, il numero di slide della
    // presentazione di prima non vale più: non si riprende da lì.
    if (format === "testo" && hasAulaLesson(r.chapterNumber)) return null;
    return { ...r, format, tema: typeof r.tema === "string" ? r.tema : null } as AulaResume;
  } catch {
    return null;
  }
}

export function readResume(): AulaResume | null {
  try {
    return parseResume(window.localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function resumeHref(base: string, r: Pick<AulaResume, "chapterNumber" | "tema" | "slide">): string {
  const q = new URLSearchParams();
  if (r.tema) q.set("tema", r.tema);
  q.set("slide", String(r.slide));
  return `${base}/presenta/${r.chapterNumber}?${q.toString()}`;
}

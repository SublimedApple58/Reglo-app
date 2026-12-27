import { THEORY_LESSON_REASON } from "@/lib/autoscuole/theory-attendance";

/**
 * REG-1006 — argomento della lezione teorica = CAPITOLO ministeriale (gli
 * «argomenti» della sala quiz, con la loro icona 3D). Logica pura (lettura in
 * `theory-lesson-chapters-list.ts`). `recent` = capitoli già usati nelle lezioni
 * dell'autoscuola, dal più recente.
 */
export type TheoryLessonChapter = {
  id: string;
  chapterNumber: number;
  title: string;
  /** Ultima lezione dell'autoscuola con questo capitolo (ISO), solo in `recent`. */
  lastLessonAt?: string;
};

/** Capitoli già usati nelle lezioni (`used` dal più recente), senza doppioni, al massimo `max`. */
export function pickRecentChapters(
  all: TheoryLessonChapter[],
  used: { chapterId: string | null; startsAt: Date }[],
  max = 5,
): TheoryLessonChapter[] {
  const byId = new Map(all.map((c) => [c.id, c]));
  const recent: TheoryLessonChapter[] = [];
  for (const u of used) {
    const c = u.chapterId ? byId.get(u.chapterId) : undefined;
    if (!c || recent.some((r) => r.id === c.id)) continue;
    recent.push({ ...c, lastLessonAt: u.startsAt.toISOString() });
    if (recent.length === max) break;
  }
  return recent;
}

/**
 * La lezione teorica è un tipo a sé: il motivo non si cambia. Una lezione non
 * diventa un altro evento e un evento non diventa lezione. `null` = ok.
 */
export function theoryReasonChangeError(currentReason: string | null, nextReason: string | undefined): string | null {
  if (nextReason === undefined) return null;
  const isTheory = currentReason === THEORY_LESSON_REASON;
  if ((nextReason.trim() === THEORY_LESSON_REASON) === isTheory) return null;
  return isTheory
    ? "Una lezione teorica non si può trasformare in un altro evento."
    : "Un evento non si può trasformare in lezione teorica: creane una nuova.";
}

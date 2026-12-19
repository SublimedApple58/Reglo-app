/**
 * Piano 008, fase 4 — argomenti per cui Aula proietta la «lezione in aula»
 * (content/aula-lezioni/chNN.json) invece della presentazione generata dal
 * testo di studio. Sicuro anche lato client (Home, «Riprendi»).
 *
 * Tornare indietro: togliere l'argomento da qui (o aprire la presentazione con
 * `?versione=testo`, che usa ancora il builder di prima).
 */
export const AULA_LESSON_CHAPTERS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25];

export const hasAulaLesson = (chapterNumber: number) => AULA_LESSON_CHAPTERS.includes(chapterNumber);

/** Formato della presentazione: la lezione in aula o quella generata dal testo di studio. */
export type AulaPresentationFormat = "lezione" | "testo";

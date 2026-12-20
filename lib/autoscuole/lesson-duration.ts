/**
 * Durata massima di una guida singola (REG-757).
 *
 * Dal web una guida può durare fino a 4 ore con le scelte rapide, o finire a
 * un orario qualunque (es. un corso CQC di mezza giornata). Il tetto vero è
 * 10 ore: lo stesso che la modifica della durata (`durationMin`) e le
 * richieste di guida del consorzio applicano già. Oltre è quasi sempre un
 * errore di battitura sull'orario di fine.
 */
export const MAX_LESSON_DURATION_MINUTES = 600;

export const LESSON_TOO_LONG_MESSAGE = "Una guida può durare al massimo 10 ore.";

/** True se l'intervallo supera la durata massima di una guida. */
export function exceedsMaxLessonDuration(startsAt: Date, endsAt: Date): boolean {
  return endsAt.getTime() - startsAt.getTime() > MAX_LESSON_DURATION_MINUTES * 60 * 1000;
}

/**
 * Durate che un'autoscuola può rendere prenotabili (Impostazioni › Prenotazioni,
 * Gestione autonoma degli istruttori) e che le richieste di guida accettano.
 * Unica fonte per web e backend: 50 minuti aggiunti il 20/12/2026 (Tiziano).
 */
export const BOOKABLE_LESSON_DURATIONS = [30, 45, 50, 60, 90, 120] as const;
export type BookableLessonDuration = (typeof BOOKABLE_LESSON_DURATIONS)[number];
const BOOKABLE_SET = new Set<number>(BOOKABLE_LESSON_DURATIONS);
export const isBookableLessonDuration = (minutes: number): minutes is BookableLessonDuration =>
  BOOKABLE_SET.has(minutes);

/** Scelte rapide del campo «Durata» (guide, esami): l'orario di fine copre il resto. */
export const DURATION_CHIPS = [30, 45, 50, 60, 90, 120, 180, 240];

export const formatDurationChip = (min: number) => {
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}h` : `${h}h${m}`;
};

/**
 * Durata di una guida da leggere in una riga (REG-760, storico guide):
 * «45 min», «1 h», «1 h 30», «2 h 30». Le scelte rapide restano compatte
 * (`formatDurationChip`). Gemella di `formatLessonDuration` in
 * reglo-mobile/src/utils/date.ts: stesso formato sull'app.
 */
export const formatLessonDuration = (min: number) => {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
};

export const timeToMinutes = (t: string) => {
  const [h, m] = (t || "").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

export const minutesToTime = (min: number) => {
  const capped = Math.min(Math.max(min, 0), 1440);
  return `${String(Math.floor(capped / 60)).padStart(2, "0")}:${String(capped % 60).padStart(2, "0")}`;
};

/** Durata ottenuta scegliendo un orario di fine: null se non è dopo l'inizio. */
export const durationFromEndTime = (startTime: string, endTime: string): number | null => {
  const d = timeToMinutes(endTime) - timeToMinutes(startTime);
  return d > 0 ? d : null;
};

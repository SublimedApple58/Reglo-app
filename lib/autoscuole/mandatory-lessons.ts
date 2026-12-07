import { openPath, pathForDate, type LicensePathLike } from "@/lib/autoscuole/license-paths";

/**
 * Guide obbligatorie: quante ore servono e quali guide ci entrano.
 *
 * Una sola regola, a MINUTI (REG-838, dicembre 2026): l'obbligo è di
 * `REQUIRED_DRIVING_HOURS` ore guidate nel percorso in corso. Ogni guida vale i
 * suoi minuti; il totale si mostra a mezz'ore (`creditedMinutes`). Quando le
 * obbligatorie passeranno a 8 ore si cambia `REQUIRED_DRIVING_HOURS`.
 *
 * Due domande, stessa regola:
 *
 * 1. **Quanto manca all'obbligo** (`studentDrivingProgress`) — contatore della
 *    lista e della scheda allievo, web e app. Contano le guide **completate**
 *    del percorso in corso (dal 2026-11-06; prima solo le guide da 60' esatti).
 * 2. **Quali guide sono «obbligatorie»** (`mandatoryLessonIds`) — flag
 *    `mandatoryLesson` delle guide in agenda, che l'app mostra come
 *    «Obbligatoria». Una guida lo è se, prima di lei, l'allievo non ha ancora
 *    le ore dell'obbligo nel percorso in corso, contando le guide completate e
 *    quelle in programma non ancora finite (fuori annullate, assenze e guide
 *    passate senza esito). Fino al REG-838 erano «le prime 6
 *    guide da 60 minuti esatti»: due mezz'ore non venivano riconosciute.
 *
 * Gemello mobile: `reglo-mobile/src/utils/mandatoryLessons.ts` (solo
 * formattazione e il conto dei percorsi chiusi: i numeri del percorso in corso
 * l'app li legge dall'API).
 */

/** Campi storici del riepilogo (`requiredLessons`): restano per le app già installate. */
export const REQUIRED_LESSONS_COUNT = 6;

/** Ore di guida obbligatorie. Quando diventano 8, si cambia qui. */
export const REQUIRED_DRIVING_HOURS = 6;

export const REQUIRED_DRIVING_MINUTES = REQUIRED_DRIVING_HOURS * 60;

/** Il contatore avanza a mezz'ore. */
export const DRIVING_STEP_MINUTES = 30;

/**
 * Tolleranza sul gradino: le guide Road finiscono all'orario reale arrotondato
 * ai 5 minuti, quindi un'ora guidata può valere 55'. Senza tolleranza
 * risulterebbe mezz'ora.
 */
const STEP_TOLERANCE_MINUTES = 5;

/** Minuti di una guida; nessuna fine (o fine prima dell'inizio) = 0. */
export const lessonMinutes = (lesson: { startsAt: Date; endsAt: Date | null }): number => {
  if (!lesson.endsAt) return 0;
  const ms = lesson.endsAt.getTime() - lesson.startsAt.getTime();
  return ms > 0 ? Math.round(ms / 60000) : 0;
};

/** Minuti totali portati a mezz'ore piene (con la tolleranza Road). */
export const creditedMinutes = (totalMinutes: number): number =>
  Math.floor((Math.max(0, totalMinutes) + STEP_TOLERANCE_MINUTES) / DRIVING_STEP_MINUTES) *
  DRIVING_STEP_MINUTES;

export type MandatoryHoursProgress = {
  completedMinutes: number;
  requiredMinutes: number;
  remainingMinutes: number;
  isCompleted: boolean;
};

/** Avanzamento dell'obbligo dalle guide completate (già filtrate dal chiamante). */
export const mandatoryHoursProgress = (
  lessons: Array<{ startsAt: Date; endsAt: Date | null }>,
  requiredMinutes: number = REQUIRED_DRIVING_MINUTES,
): MandatoryHoursProgress => {
  const completedMinutes = creditedMinutes(
    lessons.reduce((sum, lesson) => sum + lessonMinutes(lesson), 0),
  );
  return {
    completedMinutes,
    requiredMinutes,
    remainingMinutes: Math.max(0, requiredMinutes - completedMinutes),
    isCompleted: completedMinutes >= requiredMinutes,
  };
};

type ProgressPath = LicensePathLike & { id: string };

type TimedLesson = { startsAt: Date; endsAt: Date | null };

/** Le guide del percorso in corso; senza percorso aperto, tutte (come prima del REG-458). */
const inOpenPath = <T extends { startsAt: Date }>(lessons: T[], paths: ProgressPath[]): T[] => {
  const active = openPath(paths);
  if (!active) return lessons;
  return lessons.filter((lesson) => pathForDate(paths, lesson.startsAt)?.id === active.id);
};

export type StudentDrivingProgress = MandatoryHoursProgress & {
  /** Guide completate nel percorso (qualunque durata): informativo. */
  completedLessons: number;
  /** Campi storici a conteggio, per le app già installate. */
  requiredLessons: number;
  remaining: number;
};

/**
 * Avanzamento dell'obbligo di un allievo: le guide **completate** (già filtrate
 * dal chiamante: niente esami) del percorso in corso, a minuti. Unica fonte per
 * la scheda e la lista Allievi web e per l'API letta dall'app.
 */
export const studentDrivingProgress = (
  completedLessons: TimedLesson[],
  paths: ProgressPath[],
): StudentDrivingProgress => {
  const pathLessons = inOpenPath(completedLessons, paths);
  return {
    ...mandatoryHoursProgress(pathLessons),
    completedLessons: pathLessons.length,
    requiredLessons: REQUIRED_LESSONS_COUNT,
    remaining: Math.max(0, REQUIRED_LESSONS_COUNT - pathLessons.length),
  };
};

/** Stati che non consumano mai ore dell'obbligo: annullata e assente. */
const NOT_COUNTING_STATUSES = new Set(["cancelled", "no_show"]);

/**
 * Una guida consuma ore dell'obbligo se è **completata**, oppure se è ancora
 * **in programma**: non finita (future o in corso), non annullata né assente.
 * Le guide passate rimaste senza esito («Presenza da segnare») restano fuori
 * finché qualcuno non le segna (decisione di Tiziano, REG-838): altrimenti
 * cinque guide dimenticate di giugno toglierebbero «Obbligatoria» alle guide
 * di oggi.
 */
const countsTowardHours = (
  guide: TimedLesson & { status: string | null },
  now: Date,
): boolean => {
  const status = (guide.status ?? "").trim().toLowerCase();
  if (status === "completed") return true;
  if (NOT_COUNTING_STATUSES.has(status)) return false;
  const end = guide.endsAt ?? guide.startsAt;
  return end.getTime() > now.getTime();
};

/**
 * Quali guide di UN allievo sono «obbligatorie» (flag `mandatoryLesson`).
 *
 * Si scorrono in ordine di data le guide del percorso in corso che consumano
 * ore (`countsTowardHours`: completate e in programma; gli esami li toglie il
 * chiamante). Una guida è obbligatoria se i minuti delle guide prima di lei,
 * portati a mezz'ore come nel contatore, non arrivano ancora all'obbligo. Così
 * 12 mezz'ore sono tutte obbligatorie, e la tredicesima no.
 */
export const mandatoryLessonIds = (
  guides: Array<TimedLesson & { id: string; status: string | null }>,
  paths: ProgressPath[],
  requiredMinutes: number = REQUIRED_DRIVING_MINUTES,
  now: Date = new Date(),
): Set<string> => {
  const counting = guides.filter((g) => countsTowardHours(g, now));
  const ordered = inOpenPath(counting, paths).sort(
    (a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id),
  );
  const ids = new Set<string>();
  let minutesBefore = 0;
  for (const guide of ordered) {
    if (creditedMinutes(minutesBefore) >= requiredMinutes) break;
    ids.add(guide.id);
    minutesBefore += lessonMinutes(guide);
  }
  return ids;
};

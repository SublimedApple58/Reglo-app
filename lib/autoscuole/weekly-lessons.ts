import { prisma as defaultPrisma } from "@/db/prisma";

import { exceedsWeeklyLimit, lessonMinutes, type WeeklyLimit } from "./weekly-limit";
import { ANY_EXAM_TYPES, isAnyExam } from "@/lib/autoscuole/exam-kind";
import { addRomeDays, romeClock, romeDayRange } from "@/lib/autoscuole/rome-day";

/**
 * REG-781 — il conteggio settimanale delle guide di un allievo, in un posto
 * solo. Prima era copiato in sei punti (prenotazione da app, opzioni di
 * prenotazione, creazione dall'ufficio/istruttore, guide in serie, spostamento,
 * scambio) e contava ogni appuntamento non annullato, esami e posti di gruppo
 * compresi.
 *
 * Gli esami (`type = "esame"`) non contano mai. I posti nelle guide di gruppo
 * (`groupLessonId`) contano come una guida, a meno che l'autoscuola spenga
 * «Le guide di gruppo contano» (`weeklyLimitCountsGroupLessons`, default sì).
 * Le assenze contano (la guida era prenotata). Restituisce sia il numero sia i
 * minuti, così il limite «a ore» (REG-779, punto 3) userà la stessa funzione.
 *
 * La settimana va da lunedì 00:00 a lunedì 00:00 ora italiana (REG-1007: prima
 * era UTC e la prima ora del lunedì contava nella settimana prima).
 */

// REG-1005: nessuno dei due esami conta (teoria compresa).
const EXAM_TYPES = [...ANY_EXAM_TYPES];

/** Lunedì 00:00 (ora italiana, ora legale compresa) della settimana di `date`, e il lunedì dopo. */
export function weekBoundsRome(date: Date): { weekStart: Date; weekEnd: Date } {
  const monday = romeMondayOf(date);
  return { weekStart: romeDayRange(monday).start, weekEnd: romeDayRange(addRomeDays(monday, 7)).start };
}

/** «YYYY-MM-DD» del lunedì (calendario di Roma) della settimana di `date`. */
function romeMondayOf(date: Date): string {
  const day = romeClock(date).date;
  const [y, m, d] = day.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = domenica
  return addRomeDays(day, weekday === 0 ? -6 : 1 - weekday);
}

/** Impostazione dell'autoscuola (`CompanyService.limits`): assente = sì. */
export function weeklyLimitCountsGroupLessons(limits: Record<string, unknown> | null | undefined): boolean {
  return limits?.weeklyLimitCountsGroupLessons !== false;
}

/** Vero se l'appuntamento (o quello che si sta creando) conta nel limite settimanale. */
export function countsTowardWeeklyLimit(
  appointment: { type?: string | null; groupLessonId?: string | null },
  { includeGroupLessons = true }: { includeGroupLessons?: boolean } = {},
): boolean {
  if (isAnyExam(appointment.type)) return false;
  return includeGroupLessons || !appointment.groupLessonId;
}

type WeeklyLessonsClient = {
  autoscuolaAppointment: {
    findMany: typeof defaultPrisma.autoscuolaAppointment.findMany;
  };
};

/**
 * Guide di guida dell'allievo nella settimana di `at`.
 * `excludeAppointmentId`: la guida che si sta spostando o scambiando.
 */
export async function countStudentWeeklyLessons({
  companyId,
  studentId,
  at,
  excludeAppointmentId,
  includeGroupLessons = true,
  client = defaultPrisma,
}: {
  companyId: string;
  studentId: string;
  at: Date;
  excludeAppointmentId?: string;
  /** Da `weeklyLimitCountsGroupLessons(limits)`. */
  includeGroupLessons?: boolean;
  client?: WeeklyLessonsClient;
}): Promise<{ lessons: number; minutes: number }> {
  const { weekStart, weekEnd } = weekBoundsRome(at);
  const rows = await client.autoscuolaAppointment.findMany({
    where: {
      companyId,
      studentId,
      status: { notIn: ["cancelled"] },
      startsAt: { gte: weekStart, lt: weekEnd },
      ...(includeGroupLessons ? {} : { groupLessonId: null }),
      NOT: { type: { in: EXAM_TYPES } },
      ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
    },
    select: { startsAt: true, endsAt: true },
  });
  let minutes = 0;
  for (const row of rows) minutes += lessonMinutes(row.startsAt, row.endsAt);
  return { lessons: rows.length, minutes };
}

/** «YYYY-MM-DD» del lunedì (ora italiana) della settimana di `date`: la chiave di una settimana. */
export function weekKeyRome(date: Date): string {
  return romeMondayOf(date);
}

export type WeeklyUsage = { lessons: number; minutes: number };

/**
 * Quanto ha già prenotato l'allievo in ogni settimana tra `from` e `to`
 * (settimane intere, lunedì–lunedì ora italiana), con le stesse regole di
 * `countStudentWeeklyLessons`. Solo le settimane con almeno una guida.
 * Serve al calendario dell'app per spegnere i giorni delle settimane piene.
 */
export async function studentWeeklyUsageByWeek({
  companyId,
  studentId,
  from,
  to,
  includeGroupLessons = true,
  client = defaultPrisma,
}: {
  companyId: string;
  studentId: string;
  from: Date;
  to: Date;
  includeGroupLessons?: boolean;
  client?: WeeklyLessonsClient;
}): Promise<Record<string, WeeklyUsage>> {
  const rows = await client.autoscuolaAppointment.findMany({
    where: {
      companyId,
      studentId,
      status: { notIn: ["cancelled"] },
      startsAt: { gte: weekBoundsRome(from).weekStart, lt: weekBoundsRome(to).weekEnd },
      ...(includeGroupLessons ? {} : { groupLessonId: null }),
      NOT: { type: { in: EXAM_TYPES } },
    },
    select: { startsAt: true, endsAt: true },
  });
  const byWeek: Record<string, WeeklyUsage> = {};
  for (const row of rows) {
    const key = weekKeyRome(row.startsAt);
    const usage = (byWeek[key] ??= { lessons: 0, minutes: 0 });
    usage.lessons += 1;
    usage.minutes += lessonMinutes(row.startsAt, row.endsAt);
  }
  return byWeek;
}

/**
 * Il limite e le settimane già occupate, per l'app: `full` = non ci sta più
 * nemmeno la guida più corta (`adding`), cioè il server rifiuterebbe.
 */
export function weeklyLimitWeeks(
  limit: WeeklyLimit,
  usageByWeek: Record<string, WeeklyUsage>,
  adding: WeeklyUsage,
): {
  unit: WeeklyLimit["unit"];
  lessons: number;
  minutes: number;
  weeks: Record<string, WeeklyUsage & { full: boolean }>;
} {
  const weeks: Record<string, WeeklyUsage & { full: boolean }> = {};
  for (const [key, usage] of Object.entries(usageByWeek)) {
    weeks[key] = { ...usage, full: exceedsWeeklyLimit(limit, usage, adding) };
  }
  return { unit: limit.unit, lessons: limit.lessons, minutes: limit.minutes, weeks };
}

export * from "./weekly-limit";

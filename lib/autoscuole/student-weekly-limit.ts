import { prisma } from "@/db/prisma";
import { hasExamPriority } from "@/lib/autoscuole/exam-priority";
import type { EffectiveBookingSettings } from "@/lib/autoscuole/instructor-clusters";

import { creditCost } from "@/lib/autoscuole/lesson-credit-unit";
import { checkLessonCredits } from "@/lib/autoscuole/payments";

import { studentWeeklyUsageByWeek, weekKeyRome, weeklyLimitCountsGroupLessons } from "./weekly-lessons";
import { exceedsWeeklyLimit, lessonMinutes, weeklyLimitFrom, type WeeklyLimit } from "./weekly-limit";

/**
 * REG-1007 punto 4 — QUANDO vale il limite settimanale per un allievo che
 * prende una guida da solo (prenotazione, mappa dei giorni, opzioni, posti
 * liberati, Passaguida). Prima la stessa regola era copiata in quattro punti:
 * la mappa dei giorni e la conferma potevano dire cose diverse.
 *
 * Vale se: il limite è acceso (gruppo istruttore → autoscuola), l'allievo non è
 * esente e non ha la priorità esami attiva. Restituisce `null` se non vale.
 * Il conteggio resta di `countStudentWeeklyLessons` / `studentWeeklyUsageByWeek`
 * (guide fatte e assenze contano, esami no, gruppi secondo l'impostazione).
 */
export type StudentWeeklyLimit = {
  limit: WeeklyLimit;
  /** Da `weeklyLimitCountsGroupLessons(limits)`. */
  includeGroupLessons: boolean;
};

export function examPriorityDaysBefore(limits: Record<string, unknown>): number {
  return typeof limits.examPriorityDaysBeforeExam === "number" && limits.examPriorityDaysBeforeExam >= 1
    ? limits.examPriorityDaysBeforeExam
    : 14;
}

export async function resolveStudentWeeklyLimit({
  companyId,
  studentId,
  limits,
  settings,
  weeklyBookingLimitExempt,
  studentHasExamPriority,
}: {
  companyId: string;
  studentId: string;
  /** `CompanyService.limits` dell'autoscuola. */
  limits: Record<string, unknown>;
  /** Da `resolveEffectiveBookingSettings` (il gruppo istruttore vince). */
  settings: Pick<
    EffectiveBookingSettings,
    "weeklyBookingLimitEnabled" | "weeklyBookingLimit" | "weeklyBookingLimitUnit" | "weeklyBookingLimitMinutes"
  >;
  /** Se il chiamante l'ha già letto: evita una query. */
  weeklyBookingLimitExempt?: boolean | null;
  /** Se il chiamante l'ha già calcolata: evita le query della priorità esami. */
  studentHasExamPriority?: boolean;
}): Promise<StudentWeeklyLimit | null> {
  if (!settings.weeklyBookingLimitEnabled) return null;
  if (!(typeof settings.weeklyBookingLimit === "number" && settings.weeklyBookingLimit >= 1)) return null;

  let exempt = weeklyBookingLimitExempt;
  if (exempt === undefined || exempt === null) {
    const member = await prisma.companyMember.findFirst({
      where: { companyId, userId: studentId },
      select: { weeklyBookingLimitExempt: true },
    });
    exempt = member?.weeklyBookingLimitExempt === true;
  }
  if (exempt) return null;

  if (limits.examPriorityEnabled === true) {
    const priority =
      studentHasExamPriority ?? (await hasExamPriority(companyId, studentId, examPriorityDaysBefore(limits)));
    if (priority) return null;
  }

  return {
    limit: weeklyLimitFrom(settings),
    includeGroupLessons: weeklyLimitCountsGroupLessons(limits),
  };
}

export type StudentTakeBlockReason = "week_full" | "credits";

/**
 * REG-1007 punto 6 — posti liberati, ultimo minuto e Passaguida: si propone
 * solo ciò che la conferma accetterebbe. Prepara una volta sola limite,
 * settimane occupate (tra `from` e `to`) e saldo crediti, poi risponde per
 * ogni guida offerta: `week_full` (la sua settimana non la regge), `credits`
 * (i crediti non coprono la sua durata) o `null` (si può prendere).
 */
export async function buildStudentTakeBlockChecker({
  companyId,
  studentId,
  limits,
  settings,
  from,
  to,
  weeklyBookingLimitExempt,
}: {
  companyId: string;
  studentId: string;
  limits: Record<string, unknown>;
  settings: Parameters<typeof resolveStudentWeeklyLimit>[0]["settings"];
  from: Date;
  to: Date;
  weeklyBookingLimitExempt?: boolean | null;
}): Promise<(startsAt: Date, endsAt: Date | null) => StudentTakeBlockReason | null> {
  const [studentWeekly, credits] = await Promise.all([
    resolveStudentWeeklyLimit({ companyId, studentId, limits, settings, weeklyBookingLimitExempt }),
    checkLessonCredits({ companyId, studentId, cost: 0 }),
  ]);
  const usageByWeek = studentWeekly
    ? await studentWeeklyUsageByWeek({
        companyId,
        studentId,
        from,
        to,
        includeGroupLessons: studentWeekly.includeGroupLessons,
      })
    : {};
  return (startsAt, endsAt) => {
    if (studentWeekly) {
      const usage = usageByWeek[weekKeyRome(startsAt)] ?? { lessons: 0, minutes: 0 };
      if (exceedsWeeklyLimit(studentWeekly.limit, usage, { lessons: 1, minutes: lessonMinutes(startsAt, endsAt) })) {
        return "week_full";
      }
    }
    if (credits.required && creditCost(credits.unit, startsAt, endsAt) > credits.available) return "credits";
    return null;
  };
}

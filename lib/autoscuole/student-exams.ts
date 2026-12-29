/**
 * REG-1005 — gli esami di un allievo, per tipo, letti dall'agenda.
 *
 * Una sola forma per la scheda allievo (web), `/me` (app allievo) e il
 * registro guide (app staff): il prossimo esame di teoria, il prossimo di
 * guida, e gli esiti con il numero del tentativo.
 */
import { prisma as defaultPrisma } from "@/db/prisma";
import { ANY_EXAM_TYPES, examKindOf, type ExamKind } from "@/lib/autoscuole/exam-kind";
import { asExamOutcome, examAttemptNumbers, type ExamOutcome } from "@/lib/autoscuole/exam-outcome";

export type ExamRowLike = {
  id: string;
  type: string;
  status: string;
  startsAt: Date;
  endsAt: Date | null;
  cancelledAt?: Date | null;
  examOutcome?: string | null;
  examOutcomeAt?: Date | null;
  examiners?: string[] | null;
  location?: { name: string | null } | null;
  instructor?: { name: string | null } | null;
  vehicle?: { name: string | null } | null;
};

export type NextExamSummary = {
  appointmentId: string;
  kind: ExamKind;
  startsAt: string;
  /** null = «Orario da definire» (REG-604). */
  endsAt: string | null;
  place: string | null;
  examiners: string[];
  /** null = senza accompagnatore (sempre possibile sulla teoria, D2). */
  instructorName: string | null;
  vehicleName: string | null;
};

export type ExamResultSummary = {
  appointmentId: string;
  kind: ExamKind;
  startsAt: string;
  outcome: ExamOutcome;
  outcomeAt: string | null;
  /** 1°, 2°… dentro lo stesso tipo d'esame. */
  attempt: number;
};

/** Un esame senza orario vale fino a fine giornata. */
const stillAhead = (row: ExamRowLike, now: number) =>
  (row.endsAt ? row.endsAt.getTime() : row.startsAt.getTime() + 24 * 60 * 60 * 1000) > now;

export function nextExamOf(
  rows: ExamRowLike[],
  kind: ExamKind,
  now: Date = new Date(),
): NextExamSummary | null {
  const next = rows
    .filter(
      (row) =>
        examKindOf(row.type) === kind &&
        row.status !== "cancelled" &&
        !row.cancelledAt &&
        !row.examOutcome &&
        stillAhead(row, now.getTime()),
    )
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0];
  if (!next) return null;
  return {
    appointmentId: next.id,
    kind,
    startsAt: next.startsAt.toISOString(),
    endsAt: next.endsAt ? next.endsAt.toISOString() : null,
    place: next.location?.name ?? null,
    examiners: kind === "driving" ? next.examiners ?? [] : [],
    instructorName: next.instructor?.name ?? null,
    vehicleName: kind === "driving" ? next.vehicle?.name ?? null : null,
  };
}

/** Esiti registrati, dal più recente. */
export function examResultsOf(rows: ExamRowLike[]): ExamResultSummary[] {
  const attempts = examAttemptNumbers(
    rows.map((r) => ({
      id: r.id,
      type: r.type,
      startsAt: r.startsAt,
      examOutcome: r.examOutcome ?? null,
    })),
  );
  return rows
    .flatMap((row) => {
      const kind = examKindOf(row.type);
      const outcome = asExamOutcome(row.examOutcome);
      if (!kind || !outcome) return [];
      return [
        {
          appointmentId: row.id,
          kind,
          startsAt: row.startsAt.toISOString(),
          outcome,
          outcomeAt: row.examOutcomeAt ? row.examOutcomeAt.toISOString() : null,
          attempt: attempts.get(row.id) ?? 1,
        },
      ];
    })
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
}

export type StudentExamsOverview = {
  nextTheoryExam: NextExamSummary | null;
  nextDrivingExam: NextExamSummary | null;
  examResults: ExamResultSummary[];
};

export function studentExamsOverview(
  rows: ExamRowLike[],
  now: Date = new Date(),
): StudentExamsOverview {
  return {
    nextTheoryExam: nextExamOf(rows, "theory", now),
    nextDrivingExam: nextExamOf(rows, "driving", now),
    examResults: examResultsOf(rows),
  };
}

/** Per chi non ha già le righe in mano (`/me`). */
export async function loadStudentExamsOverview(
  companyId: string,
  studentId: string,
  { prisma = defaultPrisma, now = new Date() }: { prisma?: typeof defaultPrisma; now?: Date } = {},
): Promise<StudentExamsOverview> {
  const rows = await prisma.autoscuolaAppointment.findMany({
    where: { companyId, studentId, type: { in: [...ANY_EXAM_TYPES] } },
    select: {
      id: true,
      type: true,
      status: true,
      startsAt: true,
      endsAt: true,
      cancelledAt: true,
      examOutcome: true,
      examOutcomeAt: true,
      examiners: true,
      location: { select: { name: true } },
      instructor: { select: { name: true } },
      vehicle: { select: { name: true } },
    },
  });
  return studentExamsOverview(rows, now);
}

/**
 * REG-1005 — le date d'esame e i tentativi sulla pratica sono uno SPECCHIO
 * dell'agenda.
 *
 * Prima `AutoscuolaCase.theoryExamAt` la scriveva solo il cambio fase e
 * `drivingExamAt` non la scriveva nessuno (in prod: 0 su ~890 pratiche, con 91
 * allievi che avevano un esame di guida in agenda). La fonte vera sono le righe
 * d'esame: qui si ricalcolano i campi della pratica a ogni creazione,
 * spostamento, annullamento ed esito, così `/me`, la precedenza, i promemoria
 * della teoria e la sala quiz leggono un dato giusto senza cambiare.
 *
 * Regole:
 * - data = il prossimo esame non annullato di quel tipo (da oggi in poi);
 *   se non ce n'è, l'ultimo passato; se non c'è nessun esame di quel tipo, il
 *   campo resta com'è (date storiche scritte a mano prima di REG-1005);
 * - tentativi = righe di quel tipo con un esito (idoneo, respinto, assente)
 *   dentro il percorso patente aperto.
 *
 * Si scrive solo sulla pratica del percorso aperto, e solo se esiste: le
 * pratiche le crea il Gestionale, non questo modulo.
 */
import { prisma as defaultPrisma } from "@/db/prisma";
import { ANY_EXAM_TYPES, isTheoryExam } from "@/lib/autoscuole/exam-kind";
import { isAttemptOutcome } from "@/lib/autoscuole/exam-outcome";

type PrismaLike = typeof defaultPrisma;

export type ExamRowForMirror = {
  type: string;
  status: string;
  startsAt: Date;
  examOutcome: string | null;
};

export type ExamMirror = {
  theoryExamAt: Date | null | undefined;
  drivingExamAt: Date | null | undefined;
  theoryAttempts: number;
  drivingAttempts: number;
};

/** Mezzanotte di oggi in UTC meno un giorno: un esame di stamattina è ancora «il prossimo». */
const startOfToday = (now: Date) => {
  const d = new Date(now);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - 1);
  return d;
};

/**
 * Calcolo puro. `undefined` su una data = «non toccare» (nessun esame di quel
 * tipo in agenda).
 */
export function computeExamMirror(
  rows: ExamRowForMirror[],
  now: Date,
  pathStartedAt: Date | null,
): ExamMirror {
  const from = startOfToday(now).getTime();
  const pick = (theory: boolean): Date | null | undefined => {
    const own = rows.filter(
      (r) => isTheoryExam(r.type) === theory && r.status !== "cancelled",
    );
    const all = rows.filter((r) => isTheoryExam(r.type) === theory);
    if (!all.length) return undefined;
    const upcoming = own
      .filter((r) => r.startsAt.getTime() >= from)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    if (upcoming.length) return upcoming[0].startsAt;
    const past = own.sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());
    return past[0]?.startsAt ?? null;
  };
  const attempts = (theory: boolean) =>
    rows.filter(
      (r) =>
        isTheoryExam(r.type) === theory &&
        isAttemptOutcome(r.examOutcome) &&
        (!pathStartedAt || r.startsAt.getTime() >= pathStartedAt.getTime()),
    ).length;
  return {
    theoryExamAt: pick(true),
    drivingExamAt: pick(false),
    theoryAttempts: attempts(true),
    drivingAttempts: attempts(false),
  };
}

/** Ricalcola lo specchio di un allievo. Non lancia mai: è un effetto di contorno. */
export async function syncCaseExamDates(
  companyId: string,
  studentId: string,
  { prisma = defaultPrisma, now = new Date() }: { prisma?: PrismaLike; now?: Date } = {},
): Promise<void> {
  try {
    const member = await prisma.companyMember.findFirst({
      where: { companyId, userId: studentId, autoscuolaRole: "STUDENT" },
      select: { activeLicensePathId: true },
    });
    const pathId = member?.activeLicensePathId ?? null;
    const theCase = pathId
      ? await prisma.autoscuolaCase.findFirst({
          where: { companyId, studentId, licensePathId: pathId },
          select: { id: true },
        })
      : await prisma.autoscuolaCase.findFirst({
          where: { companyId, studentId },
          orderBy: { createdAt: "desc" },
          select: { id: true },
        });
    if (!theCase) return;
    const path = pathId
      ? await prisma.autoscuolaLicensePath.findFirst({
          where: { id: pathId },
          select: { startedAt: true },
        })
      : null;
    const rows = await prisma.autoscuolaAppointment.findMany({
      where: { companyId, studentId, type: { in: [...ANY_EXAM_TYPES] } },
      select: { type: true, status: true, startsAt: true, examOutcome: true },
    });
    const mirror = computeExamMirror(rows, now, path?.startedAt ?? null);
    await prisma.autoscuolaCase.update({
      where: { id: theCase.id },
      data: {
        ...(mirror.theoryExamAt !== undefined ? { theoryExamAt: mirror.theoryExamAt } : {}),
        ...(mirror.drivingExamAt !== undefined ? { drivingExamAt: mirror.drivingExamAt } : {}),
        theoryAttempts: mirror.theoryAttempts,
        drivingAttempts: mirror.drivingAttempts,
      },
    });
  } catch (error) {
    console.error("[case-exam-sync] sync fallito", { companyId, studentId, error });
  }
}

export async function syncCaseExamDatesFor(
  companyId: string,
  studentIds: Array<string | null | undefined>,
): Promise<void> {
  const ids = [...new Set(studentIds.filter(Boolean) as string[])];
  for (const id of ids) await syncCaseExamDates(companyId, id);
}

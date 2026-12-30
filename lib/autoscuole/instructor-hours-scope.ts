import type { Prisma } from "@prisma/client";
import { ANY_EXAM_TYPES } from "@/lib/autoscuole/exam-kind";

/** Stati di una guida che contano nelle «Ore guida». */
export const HOURS_COUNTED_STATUSES = ["completed", "checked_in", "no_show"] as const;

/** Guide che contano nelle ore, nell'intervallo [start, end). */
export const countedLessonsWhere = (
  start: Date,
  end: Date,
): Prisma.AutoscuolaAppointmentWhereInput => ({
  status: { in: [...HOURS_COUNTED_STATUSES] },
  type: { notIn: [...ANY_EXAM_TYPES] },
  startsAt: { gte: start, lt: end },
});

/**
 * REG-1012: istruttori che il titolare vede nel report «Ore guida».
 * Oltre allo staff di oggi (attivo e ancora membro come istruttore) entra
 * chiunque abbia ore nel periodo, anche se poi è stato eliminato o
 * disattivato: le ore di dicembre di chi se ne va a gennaio restano nel report.
 */
export const ownerHoursInstructorsWhere = ({
  companyId,
  start,
  end,
}: {
  companyId: string;
  start: Date;
  end: Date;
}): Prisma.AutoscuolaInstructorWhereInput => {
  const counted = { companyId, ...countedLessonsWhere(start, end) };
  return {
    companyId,
    OR: [
      {
        status: "active",
        userId: { not: null },
        user: {
          companyMembers: {
            some: { companyId, autoscuolaRole: { in: ["INSTRUCTOR", "INSTRUCTOR_OWNER"] } },
          },
        },
      },
      { appointments: { some: counted } },
      { coAppointments: { some: { appointment: counted } } },
    ],
  };
};

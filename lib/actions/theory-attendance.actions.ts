"use server";

import { z } from "zod";
import { prisma } from "@/db/prisma";
import { isOwnerMember, isStaffMember, isStudentMember, ROLE_FORBIDDEN_MESSAGE } from "@/lib/autoscuole/access";
import {
  applyTheoryAttendanceDiff,
  attendanceOpensAt,
  attendanceWindowOpen,
  formatRomeTime,
  countStudentNoShows,
  listStudentTheoryAttendance,
  listUpcomingTheoryLessons,
  readTheoryLessonAttendance,
  replaceTheoryAttendance,
  THEORY_LESSON_REASON,
} from "@/lib/autoscuole/theory-attendance";
import { withPastLessonTimelines } from "@/lib/aula/lesson-past";
import { requireServiceAccess } from "@/lib/service-access";
import { formatError } from "@/lib/utils";

/** REG-1004 — presenze alle lezioni teoriche. Logica in `lib/autoscuole/theory-attendance.ts`. */

/** Presenti di una lezione teorica (staff). */
export async function getTheoryLessonAttendance(blockId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    const data = await readTheoryLessonAttendance(membership.companyId, z.string().uuid().parse(blockId));
    if (!data) return { success: false as const, message: "Lezione non trovata." };
    return { success: true as const, data };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

const ids = z.array(z.string().uuid()).max(500);
/** `studentIds` = sostituzione completa (app di oggi); `add`/`remove` = differenza (lezioni v2). */
const saveSchema = z
  .object({
    blockId: z.string().uuid(),
    studentIds: ids.optional(),
    add: ids.optional(),
    remove: ids.optional(),
  })
  .refine((v) => v.studentIds !== undefined || v.add !== undefined || v.remove !== undefined, {
    message: "Nessun presente da salvare.",
  });

/**
 * Salva i presenti (sostituzione completa: i proposti dal QR elencati si confermano,
 * quelli non elencati si tolgono). Titolare su tutte le lezioni, istruttore sulle sue.
 */
export async function saveTheoryLessonAttendance(input: z.infer<typeof saveSchema>) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    const payload = saveSchema.parse(input);
    const block = await prisma.autoscuolaInstructorBlock.findFirst({
      where: { id: payload.blockId, companyId: membership.companyId, reason: THEORY_LESSON_REASON },
      select: { id: true, startsAt: true, instructor: { select: { userId: true } } },
    });
    if (!block) return { success: false as const, message: "Lezione non trovata." };
    if (!isOwnerMember(membership) && block.instructor.userId !== membership.userId) {
      return { success: false as const, message: "Non puoi modificare le lezioni di altri istruttori." };
    }
    const now = new Date();
    // Lezioni v2 (D3): niente presenze su una lezione che non è ancora vicina.
    if (!attendanceWindowOpen(block.startsAt, now)) {
      return {
        success: false as const,
        code: "TOO_EARLY" as const,
        message: `Le presenze si segnano dalle ${formatRomeTime(attendanceOpensAt(block.startsAt))}.`,
      };
    }
    if (payload.studentIds !== undefined) {
      await replaceTheoryAttendance({
        companyId: membership.companyId,
        blockId: block.id,
        studentIds: payload.studentIds,
        markedByUserId: membership.userId,
        now,
      });
    } else {
      await applyTheoryAttendanceDiff({
        companyId: membership.companyId,
        blockId: block.id,
        add: payload.add ?? [],
        remove: payload.remove ?? [],
        markedByUserId: membership.userId,
        now,
      });
    }
    const data = await readTheoryLessonAttendance(membership.companyId, block.id);
    return { success: true as const, data };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/** Lezioni v2 (scheda allievo, 09): «ci sarò» senza presenza su lezioni con registro. Solo staff. */
export async function getStudentTheoryNoShows(studentId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStaffMember(membership)) return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    const id = z.string().uuid().parse(studentId);
    return { success: true as const, data: await countStudentNoShows(membership.companyId, id) };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/** Le lezioni di teoria seguite da un allievo (staff, o l'allievo stesso). */
export async function getStudentTheoryLessons(studentId: string) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const id = z.string().uuid().parse(studentId);
    if (!isStaffMember(membership) && !(isStudentMember(membership) && membership.userId === id)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    return { success: true as const, data: await listStudentTheoryAttendance(membership.companyId, id) };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/** L'allievo: le sue presenze confermate. */
export async function getMyTheoryAttendance() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStudentMember(membership)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const lessons = await withPastLessonTimelines(
      membership.companyId,
      membership.userId,
      await listStudentTheoryAttendance(membership.companyId, membership.userId),
    );
    return { success: true as const, data: { count: lessons.length, lessons } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/** REG-1009 — l'allievo: le prossime lezioni teoriche della sua autoscuola (30 giorni, max 20). */
export async function getMyUpcomingTheoryLessons() {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isStudentMember(membership)) {
      return { success: false as const, message: ROLE_FORBIDDEN_MESSAGE };
    }
    const lessons = await listUpcomingTheoryLessons(membership.companyId, new Date(), membership.userId);
    return { success: true as const, data: { lessons } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

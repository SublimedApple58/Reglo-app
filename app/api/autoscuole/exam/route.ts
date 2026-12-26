import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/db/prisma";
import { requireServiceAccess } from "@/lib/service-access";
import { formatError } from "@/lib/utils";
import { createExamEvent, updateExamTime, updateExamInstructor, updateExamDetails, materializeExamSlot, notifyExamStudentsOnCreate, validateExamExtras } from "@/lib/actions/autoscuole.actions";
import { syncCaseExamDatesFor } from "@/lib/autoscuole/case-exam-sync";
import { EXAM_KINDS, examTypeFor, type ExamKind } from "@/lib/autoscuole/exam-kind";
import { examinersSchema } from "@/lib/autoscuole/exam-examiners";
import { after } from "next/server";
import {
  AUTOSCUOLE_CACHE_SEGMENTS,
  invalidateAutoscuoleCache,
} from "@/lib/autoscuole/cache";
import { isInstructor, isOwner } from "@/lib/autoscuole/roles";
import { actionHttpStatus } from "@/lib/autoscuole/access";

const createExamSchema = z.object({
  studentIds: z.array(z.string().uuid()),
  startsAt: z.string(),
  endsAt: z.string().optional().nullable(),
  instructorId: z.string().uuid().optional().nullable(),
  notes: z.string().optional(),
  /** REG-640: esaminatori esterni, nomi liberi. */
  examiners: examinersSchema.optional(),
  /** REG-1005: "driving" (default, app di prima) | "theory". */
  kind: z.enum(EXAM_KINDS).optional(),
  /** REG-1005 (D8): auto dell'esame di guida, facoltativa. */
  vehicleId: z.string().uuid().optional().nullable(),
});

export async function POST(request: Request) {
  try {
    const context = await requireServiceAccess("AUTOSCUOLE");
    const { membership } = context;

    // Allow INSTRUCTOR and OWNER (not just OWNER like the server action)
    if (
      !isInstructor(membership.autoscuolaRole) &&
      !isOwner(membership.autoscuolaRole) &&
      membership.role !== "admin"
    ) {
      return NextResponse.json(
        { success: false, message: "Operazione non consentita." },
        { status: 403 },
      );
    }

    const body = await request.json();
    const payload = createExamSchema.parse(body);

    // Instructors (autonomous or not) can create exams for any student in the company.
    // The exam priority rules will naturally apply based on the students' own scope.

    // Use the existing server action (it checks OWNER — we need to call it directly)
    // Since the action requires OWNER, we'll replicate the core logic here for INSTRUCTOR
    if (isInstructor(membership.autoscuolaRole)) {
      const companyId = membership.companyId;
      const startsAt = new Date(payload.startsAt);
      const hasTime = Boolean(payload.endsAt);
      const endsAt = hasTime ? new Date(payload.endsAt!) : null;

      if (Number.isNaN(startsAt.getTime())) {
        return NextResponse.json(
          { success: false, message: "Data non valida." },
          { status: 400 },
        );
      }
      if (hasTime && (Number.isNaN(endsAt!.getTime()) || endsAt! <= startsAt)) {
        return NextResponse.json(
          { success: false, message: "Orario non valido." },
          { status: 400 },
        );
      }

      const kind: ExamKind = payload.kind ?? "driving";
      const isTheory = kind === "theory";
      const extrasError = await validateExamExtras({
        companyId,
        services: context.company.services,
        kind,
        vehicleId: payload.vehicleId,
        startsAt,
        endsAt,
      });
      if (extrasError) {
        return NextResponse.json({ success: false, message: extrasError }, { status: 400 });
      }

      // Auto-assign the creating instructor if not explicitly provided,
      // so the exam shows up in the creator's agenda. REG-1005 (D2): l'esame di
      // teoria può non avere accompagnatore, quindi lì non si assegna da sé.
      let resolvedInstructorId: string | null = payload.instructorId ?? null;
      if (!resolvedInstructorId && !isTheory) {
        const selfInstructor = await prisma.autoscuolaInstructor.findFirst({
          where: { companyId, userId: membership.userId, status: { not: "inactive" } },
          select: { id: true },
        });
        resolvedInstructorId = selfInstructor?.id ?? null;
      } else if (resolvedInstructorId) {
        const instr = await prisma.autoscuolaInstructor.findFirst({
          where: { id: resolvedInstructorId, companyId, status: { not: "inactive" } },
          select: { id: true },
        });
        if (!instr) {
          return NextResponse.json(
            { success: false, message: "Istruttore non trovato." },
            { status: 404 },
          );
        }
      }

      const members = await prisma.companyMember.findMany({
        where: { companyId, userId: { in: payload.studentIds }, autoscuolaRole: "STUDENT" },
        select: { userId: true },
      });
      const validIds = new Set(members.map((m) => m.userId));
      const invalidIds = payload.studentIds.filter((id) => !validIds.has(id));
      if (invalidIds.length) {
        return NextResponse.json(
          { success: false, message: `${invalidIds.length} allievi non trovati.` },
          { status: 400 },
        );
      }

      // Overlap check only when time is specified
      if (hasTime && endsAt) {
        const activeStatuses = ["scheduled", "confirmed", "proposal", "checked_in"];
        const studentConflicts = await prisma.autoscuolaAppointment.findMany({
          where: {
            companyId,
            studentId: { in: payload.studentIds },
            status: { in: activeStatuses },
            startsAt: { lt: endsAt },
            endsAt: { gt: startsAt },
          },
          select: { studentId: true },
        });
        if (studentConflicts.length) {
          const count = new Set(studentConflicts.map((a) => a.studentId)).size;
          return NextResponse.json(
            {
              success: false,
              message: `${count} ${count === 1 ? "allievo ha" : "allievi hanno"} già un impegno in quell'orario.`,
            },
            { status: 400 },
          );
        }
        if (resolvedInstructorId) {
          const instrConflict = await prisma.autoscuolaAppointment.findFirst({
            where: {
              companyId,
              instructorId: resolvedInstructorId,
              status: { in: activeStatuses },
              startsAt: { lt: endsAt },
              endsAt: { gt: startsAt },
              // Exclude THIS exam's own rows (same slot+instructor): adding a
              // student to an exam the instructor already accompanies — incl. an
              // empty exam's placeholder — is not a real conflict.
              NOT: { type: examTypeFor(kind), instructorId: resolvedInstructorId, startsAt, endsAt },
            },
            select: { id: true },
          });
          if (instrConflict) {
            return NextResponse.json(
              { success: false, message: "Hai già un impegno in quell'orario." },
              { status: 400 },
            );
          }
          // Check overlap with instructor blocks
          const blockConflict = await prisma.autoscuolaInstructorBlock.findFirst({
            where: {
              companyId,
              instructorId: resolvedInstructorId,
              startsAt: { lt: endsAt },
              endsAt: { gt: startsAt },
            },
            select: { id: true },
          });
          if (blockConflict) {
            return NextResponse.json(
              { success: false, message: "L'istruttore ha uno slot bloccato in quell'orario." },
              { status: 400 },
            );
          }
        }
      }

      // One row per student — or a single studentless placeholder when no
      // students were selected (the autoscuola will add them later). Consumes an
      // existing placeholder for this slot on first add (see materializeExamSlot).
      const count = await materializeExamSlot({
        companyId,
        kind,
        vehicleId: isTheory ? null : payload.vehicleId ?? null,
        studentIds: payload.studentIds,
        startsAt,
        endsAt,
        instructorId: resolvedInstructorId,
        notes: payload.notes ?? null,
        examiners: payload.examiners,
      });

      await invalidateAutoscuoleCache({
        companyId,
        segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA, AUTOSCUOLE_CACHE_SEGMENTS.PAYMENTS],
      });
      await syncCaseExamDatesFor(companyId, payload.studentIds);

      // REG-604: questo ramo (istruttore da mobile) chiama `materializeExamSlot`
      // direttamente, non `createExamEvent` — quindi la notifica va mandata
      // anche qui, altrimenti un esame creato dall'istruttore resta muto
      // mentre quello creato dal titolare avvisa.
      if (payload.studentIds.length) {
        const examStudentIds = payload.studentIds;
        after(() =>
          notifyExamStudentsOnCreate({
            companyId,
            studentIds: examStudentIds,
            startsAt,
            endsAt,
            examKind: kind,
          }),
        );
      }

      return NextResponse.json({
        success: true,
        data: { count, kind },
      });
    }

    // OWNER/admin: use the existing action
    const result = await createExamEvent(payload);
    return NextResponse.json(result, { status: actionHttpStatus(result) });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: formatError(error) },
      { status: 400 },
    );
  }
}

const updateExamTimeSchema = z.object({
  appointmentIds: z.array(z.string().uuid()).min(1),
  startsAt: z.string(),
  endsAt: z.string().optional().nullable(),
});

const updateExamDetailsSchema = z.object({
  appointmentIds: z.array(z.string().uuid()).min(1),
  notes: z.string().max(2000).nullable().optional(),
  examiners: examinersSchema.optional(),
  /** REG-1005: auto dell'esame di guida (null = toglila). */
  vehicleId: z.string().uuid().nullable().optional(),
});

const updateExamInstructorSchema = z.object({
  appointmentIds: z.array(z.string().uuid()).min(1),
  instructorId: z.string().uuid().optional().nullable(),
  coInstructorIds: z.array(z.string().uuid()),
});

export async function PATCH(request: Request) {
  try {
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (
      !isInstructor(membership.autoscuolaRole) &&
      !isOwner(membership.autoscuolaRole) &&
      membership.role !== "admin"
    ) {
      return NextResponse.json(
        { success: false, message: "Operazione non consentita." },
        { status: 403 },
      );
    }

    const body = await request.json();
    // REG-585: la stessa PATCH serve due cose diverse. Con `coInstructorIds`
    // si stanno gestendo gli accompagnatori (dal mobile: il principale
    // aggiunge o toglie un collega), senza si sta spostando l'orario.
    if (body && typeof body === "object" && "coInstructorIds" in body) {
      const result = await updateExamInstructor(updateExamInstructorSchema.parse(body));
      return NextResponse.json(result, { status: actionHttpStatus(result) });
    }
    // REG-640: senza orario né accompagnatori è la modifica di note/esaminatori
    // (REG-1005: e dell'auto dell'esame di guida).
    if (body && typeof body === "object" && !("startsAt" in body)) {
      const result = await updateExamDetails(updateExamDetailsSchema.parse(body));
      return NextResponse.json(result, { status: actionHttpStatus(result) });
    }
    const payload = updateExamTimeSchema.parse(body);
    const result = await updateExamTime(payload);
    return NextResponse.json(result, { status: actionHttpStatus(result) });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: formatError(error) },
      { status: 400 },
    );
  }
}

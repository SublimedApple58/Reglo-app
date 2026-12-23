import { NextResponse } from "next/server";
import { prisma } from "@/db/prisma";
import {
  adjustAutoscuolaStudentLessonCredits,
  assignStudentToInstructor,
  getAutoscuolaStudentLessonCredits,
  toggleStudentBookingBlock,
  toggleWeeklyBookingLimitExempt,
  updateStudentPhase,
  updateStudentPhone,
} from "@/lib/actions/autoscuole.actions";
import { actionHttpStatus, isOwnerMember } from "@/lib/autoscuole/access";
import { requireServiceAccess } from "@/lib/service-access";
import { formatError } from "@/lib/utils";

/**
 * App mobile, scheda allievo del TITOLARE (piano mobile titolare/001 fase 3): le impostazioni dell'allievo che sul
 * web cambiano con server action senza route (blocco prenotazioni, esenzione dal limite settimanale, istruttore
 * assegnato, telefono, crediti guida, fase). La GET legge tutto in una volta; la PATCH chiama le STESSE server
 * action del web (permessi e regole restano lì) e rimanda lo stato aggiornato.
 */

async function readState(companyId: string, studentId: string) {
  const [member, service, autonomous, credits] = await Promise.all([
    prisma.companyMember.findFirst({
      where: { companyId, userId: studentId, autoscuolaRole: "STUDENT" },
      select: {
        studentPhase: true,
        bookingBlocked: true,
        bookingBlockReason: true,
        bookingBlockUntil: true,
        weeklyBookingLimitExempt: true,
        assignedInstructorId: true,
        quizSeatGrantedAt: true,
        user: { select: { phone: true } },
      },
    }),
    prisma.companyService.findFirst({
      where: { companyId, serviceKey: "AUTOSCUOLE" },
      select: { limits: true },
    }),
    prisma.autoscuolaInstructor.findMany({
      where: { companyId, autonomousMode: true, status: { not: "inactive" } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    getAutoscuolaStudentLessonCredits(studentId),
  ]);
  if (!member) return null;
  const limits = (service?.limits as Record<string, unknown> | null) ?? null;
  const rawPhases = limits?.phasesEnabled;
  const phasesEnabled = Array.isArray(rawPhases)
    ? rawPhases.filter((p): p is "TEORIA" | "PRATICA" => p === "TEORIA" || p === "PRATICA")
    : ["PRATICA"];
  return {
    phone: member.user?.phone ?? null,
    studentPhase: member.studentPhase,
    phasesEnabled,
    hasQuizSeat: Boolean(member.quizSeatGrantedAt),
    bookingBlocked: member.bookingBlocked,
    // «manual» = bloccato dal titolare; altrimenti dall'automatismo per debito.
    bookingBlockReason: member.bookingBlockReason,
    bookingBlockUntil: member.bookingBlockUntil ? member.bookingBlockUntil.toISOString().slice(0, 10) : null,
    weeklyBookingLimitExempt: member.weeklyBookingLimitExempt,
    assignedInstructorId: member.assignedInstructorId,
    // Solo gli istruttori in modalità autonoma possono avere allievi assegnati (regola di assignStudentToInstructor).
    autonomousInstructors: autonomous,
    credits: credits.success && credits.data
      ? {
          available: credits.data.availableCredits,
          unit: credits.data.unit,
          label: credits.data.availableCreditsLabel,
        }
      : null,
  };
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    if (!isOwnerMember(membership)) {
      return NextResponse.json({ success: false, message: "Operazione non consentita." }, { status: 403 });
    }
    const data = await readState(membership.companyId, id);
    if (!data) return NextResponse.json({ success: false, message: "Allievo non trovato." }, { status: 404 });
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return NextResponse.json({ success: false, message: formatError(error) }, { status: 400 });
  }
}

/**
 * Un campo per richiesta (l'app salva al tocco, come le Impostazioni): il primo campo presente vince.
 * - `bookingBlocked` (+ `bookingBlockUntil` YYYY-MM-DD o null)
 * - `weeklyBookingLimitExempt`
 * - `assignedInstructorId` (null = nessuno)
 * - `phone`
 * - `creditsDelta` (intero ≠ 0; `creditsUnit` lessons|minutes)
 * - `phase` (+ `theoryExamDate`, `grantSeat`)
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = (await request.json()) as Record<string, unknown>;
    let res: { success: boolean; message?: string | null } | null = null;

    if (typeof body.bookingBlocked === "boolean") {
      res = await toggleStudentBookingBlock({
        studentId: id,
        blocked: body.bookingBlocked,
        until: typeof body.bookingBlockUntil === "string" ? body.bookingBlockUntil : null,
      });
    } else if (typeof body.weeklyBookingLimitExempt === "boolean") {
      res = await toggleWeeklyBookingLimitExempt({ studentId: id, exempt: body.weeklyBookingLimitExempt });
    } else if ("assignedInstructorId" in body) {
      const v = body.assignedInstructorId;
      res = await assignStudentToInstructor({ studentId: id, instructorId: typeof v === "string" && v ? v : null });
    } else if (typeof body.phone === "string") {
      res = await updateStudentPhone({ studentId: id, phone: body.phone });
    } else if (typeof body.creditsDelta === "number") {
      const delta = Math.trunc(body.creditsDelta);
      res = await adjustAutoscuolaStudentLessonCredits({
        studentId: id,
        delta,
        reason: delta > 0 ? "manual_grant" : "manual_revoke",
        unit: body.creditsUnit === "minutes" ? "minutes" : "lessons",
      });
    } else if (typeof body.phase === "string") {
      res = await updateStudentPhase({
        studentId: id,
        phase: body.phase as "AWAITING" | "TEORIA" | "PRATICA" | "PATENTATO",
        // null = togli la data
        theoryExamDate: typeof body.theoryExamDate === "string" || body.theoryExamDate === null ? body.theoryExamDate : undefined,
        ...(body.grantSeat === true ? { grantSeat: true } : {}),
      });
    } else {
      return NextResponse.json({ success: false, message: "Niente da salvare." }, { status: 400 });
    }

    if (!res.success) return NextResponse.json(res, { status: actionHttpStatus(res) });
    const { membership } = await requireServiceAccess("AUTOSCUOLE");
    const data = await readState(membership.companyId, id);
    return NextResponse.json({ success: true, message: res.message ?? null, data });
  } catch (error) {
    return NextResponse.json({ success: false, message: formatError(error) }, { status: 400 });
  }
}

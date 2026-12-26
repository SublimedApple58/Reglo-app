import { prisma } from "@/db/prisma";

/**
 * REG-1004 — presenze degli allievi alle lezioni teoriche (versione semplice).
 *
 * Una lezione teorica è un `AutoscuolaInstructorBlock` con `reason = "theory_lesson"`.
 * Le presenze stanno in `AutoscuolaTheoryAttendance`, una riga per allievo per occorrenza:
 * - `present`  = confermata (a mano dal docente/titolare, o proposta e poi confermata);
 * - `proposed` = l'allievo è entrato dall'app nel quiz in Aula del docente durante la lezione.
 *   Non conta finché il docente non salva i presenti.
 *
 * Sempre attive, mai obbligatorie, nessuna impostazione.
 */

export const THEORY_LESSON_REASON = "theory_lesson";
export type TheoryAttendanceStatus = "present" | "proposed";
export type TheoryAttendanceSource = "manual" | "aula_qr";

/** Dal QR dell'Aula si propone la presenza da 15 minuti prima dell'inizio fino alla fine. */
export const AULA_PROPOSAL_LEAD_MS = 15 * 60 * 1000;

type Existing = { id: string; studentId: string; status: string };

/**
 * Sostituzione completa (PUT): gli elencati diventano `present`, gli altri si tolgono.
 * Chi era già `present` resta com'è (non si riscrive chi l'ha segnato né quando).
 */
export function planAttendanceReplace(existing: Existing[], wantedIds: string[]) {
  const wanted = new Set(wantedIds);
  const byStudent = new Map(existing.map((e) => [e.studentId, e]));
  const deleteIds = existing.filter((e) => !wanted.has(e.studentId)).map((e) => e.id);
  const confirmIds = existing.filter((e) => wanted.has(e.studentId) && e.status !== "present").map((e) => e.id);
  const createStudentIds = [...wanted].filter((id) => !byStudent.has(id));
  return { deleteIds, confirmIds, createStudentIds };
}

/** La lezione teorica in corso (o che sta per iniziare) adatta al quiz in Aula: la più vicina all'inizio. */
export function pickLessonForAula<T extends { startsAt: Date; endsAt: Date }>(blocks: T[], now: Date): T | null {
  const t = now.getTime();
  const ok = blocks.filter((b) => b.startsAt.getTime() - AULA_PROPOSAL_LEAD_MS <= t && t <= b.endsAt.getTime());
  ok.sort((a, b) => Math.abs(a.startsAt.getTime() - t) - Math.abs(b.startsAt.getTime() - t));
  return ok[0] ?? null;
}

const personName = (u: { name: string; firstName: string | null; lastName: string | null }) =>
  [u.firstName?.trim(), u.lastName?.trim()].filter(Boolean).join(" ") || (u.name !== "NO_NAME" ? u.name : "");

const uniq = (ids: string[]) => [...new Set(ids.filter(Boolean))];

/** Solo allievi della stessa autoscuola: gli altri id si scartano senza errore. */
async function keepCompanyStudents(companyId: string, ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const rows = await prisma.companyMember.findMany({
    where: { companyId, autoscuolaRole: "STUDENT", userId: { in: ids } },
    select: { userId: true },
  });
  const ok = new Set(rows.map((r) => r.userId));
  return ids.filter((id) => ok.has(id));
}

/** Scrive i presenti di una lezione (sostituzione completa) in una transazione. */
export async function replaceTheoryAttendance(input: {
  companyId: string;
  blockId: string;
  studentIds: string[];
  markedByUserId: string;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const studentIds = await keepCompanyStudents(input.companyId, uniq(input.studentIds));
  const existing = await prisma.autoscuolaTheoryAttendance.findMany({
    where: { blockId: input.blockId },
    select: { id: true, studentId: true, status: true },
  });
  const plan = planAttendanceReplace(existing, studentIds);
  await prisma.$transaction([
    ...(plan.deleteIds.length ? [prisma.autoscuolaTheoryAttendance.deleteMany({ where: { id: { in: plan.deleteIds } } })] : []),
    ...(plan.confirmIds.length
      ? [
          prisma.autoscuolaTheoryAttendance.updateMany({
            where: { id: { in: plan.confirmIds } },
            data: { status: "present", markedByUserId: input.markedByUserId, markedAt: now },
          }),
        ]
      : []),
    ...(plan.createStudentIds.length
      ? [
          prisma.autoscuolaTheoryAttendance.createMany({
            data: plan.createStudentIds.map((studentId) => ({
              companyId: input.companyId,
              blockId: input.blockId,
              studentId,
              status: "present",
              source: "manual",
              markedByUserId: input.markedByUserId,
              markedAt: now,
            })),
            skipDuplicates: true,
          }),
        ]
      : []),
  ]);
  return plan;
}

export type TheoryLessonAttendanceRow = {
  studentId: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  status: TheoryAttendanceStatus;
  source: TheoryAttendanceSource;
  markedBy: { id: string; name: string } | null;
  markedAt: string | null;
};

export type TheoryLessonAttendance = {
  lesson: {
    id: string;
    startsAt: string;
    endsAt: string;
    description: string | null;
    instructor: { id: string; name: string };
  };
  rows: TheoryLessonAttendanceRow[];
  presentCount: number;
};

export async function readTheoryLessonAttendance(companyId: string, blockId: string): Promise<TheoryLessonAttendance | null> {
  const block = await prisma.autoscuolaInstructorBlock.findFirst({
    where: { id: blockId, companyId, reason: THEORY_LESSON_REASON },
    select: {
      id: true,
      startsAt: true,
      endsAt: true,
      description: true,
      instructor: { select: { id: true, name: true } },
      attendance: {
        select: {
          studentId: true,
          status: true,
          source: true,
          markedByUserId: true,
          markedAt: true,
          student: { select: { name: true, firstName: true, lastName: true } },
        },
      },
    },
  });
  if (!block) return null;
  const markerIds = uniq(block.attendance.map((a) => a.markedByUserId ?? ""));
  const markers = markerIds.length
    ? await prisma.user.findMany({ where: { id: { in: markerIds } }, select: { id: true, name: true } })
    : [];
  const markerName = new Map(markers.map((m) => [m.id, m.name]));
  const rows: TheoryLessonAttendanceRow[] = block.attendance
    .map((a) => ({
      studentId: a.studentId,
      name: personName(a.student),
      firstName: a.student.firstName,
      lastName: a.student.lastName,
      status: (a.status === "present" ? "present" : "proposed") as TheoryAttendanceStatus,
      source: (a.source === "aula_qr" ? "aula_qr" : "manual") as TheoryAttendanceSource,
      markedBy: a.markedByUserId ? { id: a.markedByUserId, name: markerName.get(a.markedByUserId) ?? "" } : null,
      markedAt: a.markedAt?.toISOString() ?? null,
    }))
    .sort((a, b) => `${a.lastName ?? ""} ${a.firstName ?? a.name}`.localeCompare(`${b.lastName ?? ""} ${b.firstName ?? b.name}`, "it"));
  return {
    lesson: {
      id: block.id,
      startsAt: block.startsAt.toISOString(),
      endsAt: block.endsAt.toISOString(),
      description: block.description,
      instructor: { id: block.instructor.id, name: block.instructor.name },
    },
    rows,
    presentCount: rows.filter((r) => r.status === "present").length,
  };
}

export type StudentTheoryLesson = {
  blockId: string;
  startsAt: string;
  endsAt: string;
  description: string | null;
  instructor: { id: string; name: string };
};

/** Le presenze confermate di un allievo, dalla più recente. */
export async function listStudentTheoryAttendance(companyId: string, studentId: string): Promise<StudentTheoryLesson[]> {
  const rows = await prisma.autoscuolaTheoryAttendance.findMany({
    where: { companyId, studentId, status: "present" },
    select: {
      block: {
        select: {
          id: true,
          startsAt: true,
          endsAt: true,
          description: true,
          instructor: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: { block: { startsAt: "desc" } },
    take: 500,
  });
  return rows.map(({ block }) => ({
    blockId: block.id,
    startsAt: block.startsAt.toISOString(),
    endsAt: block.endsAt.toISOString(),
    description: block.description,
    instructor: { id: block.instructor.id, name: block.instructor.name },
  }));
}

/**
 * QR del quiz in Aula: l'allievo entrato dall'app nel quiz del docente `teacherUserId`
 * durante una sua lezione teorica → presenza `proposed`. Mai abbassa una `present`.
 * Ritorna il blockId proposto (o null).
 */
export async function proposeTheoryAttendanceFromAula(input: {
  companyId: string;
  teacherUserId: string;
  studentUserId: string;
  now?: Date;
}): Promise<string | null> {
  const now = input.now ?? new Date();
  const isStudent = await prisma.companyMember.findFirst({
    where: { companyId: input.companyId, userId: input.studentUserId, autoscuolaRole: "STUDENT" },
    select: { userId: true },
  });
  if (!isStudent) return null;
  const blocks = await prisma.autoscuolaInstructorBlock.findMany({
    where: {
      companyId: input.companyId,
      reason: THEORY_LESSON_REASON,
      instructor: { userId: input.teacherUserId },
      startsAt: { lte: new Date(now.getTime() + AULA_PROPOSAL_LEAD_MS) },
      endsAt: { gte: now },
    },
    select: { id: true, startsAt: true, endsAt: true },
  });
  const lesson = pickLessonForAula(blocks, now);
  if (!lesson) return null;
  await prisma.autoscuolaTheoryAttendance.upsert({
    where: { blockId_studentId: { blockId: lesson.id, studentId: input.studentUserId } },
    create: {
      companyId: input.companyId,
      blockId: lesson.id,
      studentId: input.studentUserId,
      status: "proposed",
      source: "aula_qr",
    },
    update: {}, // già segnato (proposto o presente): resta com'è
  });
  return lesson.id;
}

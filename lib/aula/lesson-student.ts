import "server-only";

import { prisma } from "@/db/prisma";
import { requireServiceAccess } from "@/lib/service-access";
import { isStudentMember } from "@/lib/autoscuole/access";
import { assertStudentAppNotBlocked } from "@/lib/autoscuole/fascicolo/app-block";
import { isEntryClosedByMaintenance, MAINTENANCE_PUBLIC_MESSAGE } from "@/lib/maintenance";
import { readCodeKind } from "@/lib/aula/live-state";
import { AULA_RESPECTS_APP_BLOCK, AulaAppError, displayNames, normalizeCode } from "@/lib/aula/live-app";
import { verifyLessonQrToken } from "@/lib/aula/lesson-qr";
import { buildTheoryLive, type TheoryLive } from "@/lib/aula/lesson-live";
import { closeIfExpired } from "@/lib/aula/lesson-session";
import {
  blockLessonCode,
  connectStudent,
  disconnectStudent,
  getLessonState,
  lessonTtlSeconds,
  removeActivityTokens,
  setActivityToken,
  studentLessonCode,
  type LessonState,
} from "@/lib/aula/lesson-state";
import { THEORY_LESSON_REASON, attendanceOpensAt, attendanceWindowOpen } from "@/lib/autoscuole/theory-attendance";

/**
 * Lezioni v2 — l'allievo dall'app (spec 009 §3.5, §3.6, §7, R3, R4): check-in col QR che ruota, `theory-live`,
 * «Esci dalla lezione», token della Live Activity e «Ci sarò». Errori sempre con `code`, come il quiz in aula.
 */

/** `phase`: la fase dell'allievo quando è già letta con l'accesso (D11); senza, si legge dal DB. */
type AppStudent = { userId: string; companyId: string; phase?: string | null };

async function requireStudent(): Promise<AppStudent> {
  const { membership } = await requireServiceAccess("AUTOSCUOLE");
  if (!isStudentMember(membership)) throw new AulaAppError("NOT_A_STUDENT", 403);
  return {
    userId: membership.userId,
    companyId: membership.companyId,
    phase: (membership as { studentPhase?: string | null }).studentPhase ?? null,
  };
}

/** D11 (Tiziano, 29/12): alle lezioni di teoria entra dal QR solo chi è in fase Teoria. */
export const NOT_IN_THEORY_MESSAGE =
  "La presenza alle lezioni di teoria si segna solo a chi sta facendo la teoria. Se è un errore, chiedi in segreteria.";

async function isInTheory(student: AppStudent): Promise<boolean> {
  if (student.phase !== undefined) return student.phase === "TEORIA";
  const member = await prisma.companyMember.findFirst({
    where: { companyId: student.companyId, userId: student.userId },
    select: { studentPhase: true },
  });
  return member?.studentPhase === "TEORIA";
}

async function assertAulaOpenFor(companyId: string) {
  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { maintenanceScope: true } });
  if (isEntryClosedByMaintenance(company?.maintenanceScope)) throw new Error(MAINTENANCE_PUBLIC_MESSAGE);
}

/**
 * Lezione di un'altra autoscuola: `OTHER_COMPANY`. Se l'allievo è iscritto anche lì (un allievo può esserlo in
 * due), `SWITCH_COMPANY` col nome, e l'app propone il cambio invece di un errore secco.
 */
async function otherCompanyError(userId: string, companyId: string): Promise<AulaAppError> {
  const member = await prisma.companyMember.findFirst({
    where: { userId, companyId, autoscuolaRole: "STUDENT" },
    select: { company: { select: { id: true, name: true } } },
  });
  if (member) {
    return new AulaAppError("SWITCH_COMPANY", 409, "SWITCH_COMPANY", {
      companyId: member.company.id,
      companyName: member.company.name,
    });
  }
  return new AulaAppError("OTHER_COMPANY", 403);
}

// ── Check-in ─────────────────────────────────────────────────────────────────

/**
 * `POST /api/autoscuole/aula/lesson/{code}/checkin { t }`: il QR della lezione (con il token che ruota) registra la
 * presenza confermata (`present` / `aula_checkin`, D2) e collega l'allievo. Risponde con la lezione com'è adesso
 * (`topic` del momento, `endsAt`), così la Live Activity nasce già giusta. Rientrare è idempotente.
 */
export async function checkInToLesson(rawCode: string, token: string | null, now = new Date()): Promise<TheoryLive> {
  const code = normalizeCode(rawCode);
  const student = await requireStudent();
  const kind = await readCodeKind(code);
  // Un codice di quiz si apre con `join` del quiz, non qui: l'app lo capisce dal `code`.
  if (kind === "quiz") throw new AulaAppError("IS_QUIZ", 409);
  const found = kind === "lesson" ? await getLessonState(code) : null;
  if (!found) throw new AulaAppError("SESSION_NOT_FOUND", 404);
  const state = await closeIfExpired(found, now);
  if (state.status !== "RUNNING") throw new AulaAppError("SESSION_ENDED", 410);
  if (state.companyId !== student.companyId) throw await otherCompanyError(student.userId, state.companyId);
  if (AULA_RESPECTS_APP_BLOCK) await assertStudentAppNotBlocked(student.companyId, student.userId);
  await assertAulaOpenFor(state.companyId);
  // D11: in pratica o già patentato niente check-in, con un messaggio da mostrare così com'è.
  if (!(await isInTheory(student))) throw new AulaAppError("NOT_IN_THEORY", 403, NOT_IN_THEORY_MESSAGE);

  const already = await studentLessonCode(student.userId);
  // Il QR fotografato e girato smette di valere in meno di un minuto. Chi è già dentro rientra senza token.
  if (already !== code && !verifyLessonQrToken(code, token, now.getTime())) {
    throw new AulaAppError("QR_EXPIRED", 409);
  }

  const block = await prisma.autoscuolaInstructorBlock.findUnique({
    where: { id: state.blockId },
    select: { id: true, startsAt: true },
  });
  if (!block) throw new AulaAppError("SESSION_ENDED", 410);
  if (!attendanceWindowOpen(block.startsAt, now)) {
    throw new AulaAppError("TOO_EARLY", 409, "TOO_EARLY", { opensAt: attendanceOpensAt(block.startsAt).toISOString() });
  }

  await markPresentFromAula(state, student, "aula_checkin", now);
  await connect(state, student, now);
  return buildTheoryLive(state);
}

/** Presenza confermata dal QR (check-in o quiz della lezione). Chi era già `present` resta com'è. */
export async function markPresentFromAula(
  state: Pick<LessonState, "blockId" | "companyId">,
  student: AppStudent,
  source: "aula_checkin" | "aula_qr",
  now: Date,
) {
  const existing = await prisma.autoscuolaTheoryAttendance.findUnique({
    where: { blockId_studentId: { blockId: state.blockId, studentId: student.userId } },
    select: { id: true, status: true },
  });
  if (existing?.status === "present") return;
  if (existing) {
    await prisma.autoscuolaTheoryAttendance.update({
      where: { id: existing.id },
      data: { status: "present", source, markedAt: now },
    });
    return;
  }
  await prisma.autoscuolaTheoryAttendance.create({
    data: {
      companyId: state.companyId,
      blockId: state.blockId,
      studentId: student.userId,
      status: "present",
      source,
      markedAt: now,
    },
  });
}

async function connect(state: LessonState, student: AppStudent, now: Date) {
  const names = await displayNames(student.userId);
  const left = await connectStudent(
    state.code,
    { userId: student.userId, name: names[0] },
    now.getTime(),
    lessonTtlSeconds(state, now.getTime()),
  );
  // Collegato a UNA lezione (§5.3): dalla prima si scollega, la presenza lì resta.
  if (left) await removeActivityTokens(left, [student.userId]);
}

/**
 * Ritardatario col QR del quiz (R3): il quiz nato nella lezione dà presenza (`aula_qr`) e collegamento. Mai un
 * errore verso il quiz: se qualcosa non va, l'allievo entra nel quiz e basta.
 */
export async function connectFromLessonQuiz(blockId: string, student: AppStudent, now = new Date()) {
  const code = await blockLessonCode(blockId);
  if (!code) return false;
  const state = await getLessonState(code);
  if (!state || state.status !== "RUNNING" || state.companyId !== student.companyId) return false;
  const block = await prisma.autoscuolaInstructorBlock.findUnique({ where: { id: blockId }, select: { startsAt: true } });
  if (!block || !attendanceWindowOpen(block.startsAt, now)) return false;
  // D11: chi non è in teoria gioca il quiz, ma non diventa presente né collegato alla lezione.
  if (!(await isInTheory(student))) return false;
  await markPresentFromAula(state, student, "aula_qr", now);
  await connect(state, student, now);
  return true;
}

// ── In lezione ───────────────────────────────────────────────────────────────

async function myLiveLesson(student: AppStudent, now: Date): Promise<LessonState | null> {
  const code = await studentLessonCode(student.userId);
  if (!code) return null;
  const found = await getLessonState(code);
  if (!found) return null;
  const state = await closeIfExpired(found, now);
  if (state.status !== "RUNNING" || state.companyId !== student.companyId) return null;
  return state;
}

/**
 * `GET /me/theory-live?rev=`: la lezione a cui l'allievo è collegato, o `null`. `unchanged` quando `rev` è quello
 * che l'app ha già (→ 204). Leggero: una lettura Redis e il capitolo in memoria.
 */
export async function myTheoryLive(
  rev: string | null,
  now = new Date(),
): Promise<{ kind: "live"; live: TheoryLive } | { kind: "none" } | { kind: "unchanged" }> {
  const student = await requireStudent();
  const state = await myLiveLesson(student, now);
  if (!state) return { kind: "none" };
  if (AULA_RESPECTS_APP_BLOCK) await assertStudentAppNotBlocked(student.companyId, student.userId);
  const live = await buildTheoryLive(state);
  return rev && rev === live.rev ? { kind: "unchanged" } : { kind: "live", live };
}

/** `POST /me/theory-live/leave`: «Esci dalla lezione». La presenza resta. */
export async function leaveTheoryLive() {
  const student = await requireStudent();
  const code = await studentLessonCode(student.userId);
  if (code) {
    await disconnectStudent(code, student.userId);
    await removeActivityTokens(code, [student.userId]);
  }
  return { left: Boolean(code) };
}

/**
 * `PUT /me/theory-live/activity { token }`: il token push della Live Activity avviata dall'app per la lezione a
 * cui è collegato. Serve alla push di aggiornamento con l'app chiusa.
 */
export async function registerLiveActivityToken(token: string, now = new Date()) {
  const student = await requireStudent();
  const state = await myLiveLesson(student, now);
  if (!state) throw new AulaAppError("NOT_IN_LESSON", 409);
  await setActivityToken(state.code, student.userId, token, lessonTtlSeconds(state, now.getTime()));
  return { registered: true };
}

export async function removeLiveActivityToken() {
  const student = await requireStudent();
  const code = await studentLessonCode(student.userId);
  if (code) await removeActivityTokens(code, [student.userId]);
  return { removed: Boolean(code) };
}

// ── «Ci sarò» ────────────────────────────────────────────────────────────────

/**
 * `PUT` / `DELETE /me/theory-lessons/{blockId}/going`: solo prima dell'inizio (§2.2). Le lezioni avviate da Aula
 * nascono già iniziate (`ALREADY_STARTED`).
 */
export async function setTheoryLessonGoing(blockId: string, going: boolean, now = new Date()) {
  const student = await requireStudent();
  const block = await prisma.autoscuolaInstructorBlock.findFirst({
    where: { id: blockId, reason: THEORY_LESSON_REASON },
    select: { id: true, companyId: true, startsAt: true, origin: true, aulaStartedAt: true },
  });
  if (!block) throw new AulaAppError("NOT_FOUND", 404);
  if (block.companyId !== student.companyId) throw new AulaAppError("OTHER_COMPANY", 403);
  if (AULA_RESPECTS_APP_BLOCK) await assertStudentAppNotBlocked(student.companyId, student.userId);
  if (block.origin === "aula" || block.aulaStartedAt || now.getTime() >= block.startsAt.getTime()) {
    throw new AulaAppError("ALREADY_STARTED", 409);
  }
  if (going) {
    await prisma.autoscuolaTheoryRsvp.upsert({
      where: { blockId_studentId: { blockId, studentId: student.userId } },
      create: { companyId: student.companyId, blockId, studentId: student.userId },
      update: {},
    });
  } else {
    await prisma.autoscuolaTheoryRsvp.deleteMany({ where: { blockId, studentId: student.userId } });
  }
  return { blockId, going };
}

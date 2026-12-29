import "server-only";

import { proposeTheoryAttendanceFromAula } from "@/lib/autoscuole/theory-attendance";
import { createHash } from "crypto";
import { ZodError } from "zod";
import { MAINTENANCE_PUBLIC_MESSAGE } from "@/lib/maintenance";
import { prisma } from "@/db/prisma";
import { requireServiceAccess } from "@/lib/service-access";
import { isStudentMember } from "@/lib/autoscuole/access";
import { AppBlockedError, assertStudentAppNotBlocked } from "@/lib/autoscuole/fascicolo/app-block";
import { figureMedia, type FigureMedia } from "@/lib/quiz/figure-media";
import { requestOrigin } from "@/lib/request-origin";
import {
  findParticipantByUser,
  getSession,
  readCodeKind,
  joinParticipantAsUser,
  setParticipantAway,
  type AulaLiveState,
  type AulaParticipant,
} from "@/lib/aula/live-state";
import {
  assertAulaOpen,
  buildLiveSnapshot,
  sessionCompanyId,
  submitLiveAnswer,
  type LiveQuestionView,
  type LiveSnapshot,
} from "@/lib/aula/live-public";

/**
 * Piano 010 fase B1 — il quiz in aula dall'app, con l'account dell'allievo.
 *
 * Gemelli autenticati delle route pubbliche `/api/aula/live/*` (che restano
 * come sono, per il web): l'allievo non sceglie il nome e non tiene un
 * participantId, il server li ricava dal suo userId. Stesso stato su Redis,
 * quindi la console del docente lo vede come gli altri.
 *
 * Aggiunte allo snapshot, solo qui: `rev` (per il poll con 204) e `media`
 * sulle domande (come le figure della teoria). Vedi docs/features/reglo-aula.md.
 */

// ── Decisioni aperte (un punto solo ciascuna) ────────────────────────────────

/**
 * «Blocca app» (REG-981) vale anche per il quiz in aula: con l'app bloccata
 * l'allievo non entra e, se era dentro, stato, risposte e presenza rispondono
 * 403 `APP_BLOCKED` (Tiziano, 19/12/2026). Per spegnerlo basta `false`.
 */
export const AULA_RESPECTS_APP_BLOCK = true;

// Storico: i risultati degli allievi entrati da qui si salvano a quiz chiuso,
// in lib/aula/live-history.ts (`saveAulaResultsToHistory`).

// ── Errori con codice ────────────────────────────────────────────────────────

export class AulaAppError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message?: string,
    /** Lezioni v2: campi in più nella risposta (es. `SWITCH_COMPANY` col nome dell'autoscuola). */
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message ?? code);
    this.name = "AulaAppError";
  }
}

// ── Tipi per l'app ──────────────────────────────────────────────────────────

export type AppLiveQuestionView = LiveQuestionView & { media: FigureMedia | null };

export type AppLiveSnapshot = Omit<LiveSnapshot, "question" | "questions"> & {
  question: AppLiveQuestionView | null;
  questions: AppLiveQuestionView[] | null;
  /** Cambia quando cambia qualcosa di visibile all'allievo: `state?rev=` risponde 204 se è uguale. */
  rev: string;
};

// ── Chi chiama ──────────────────────────────────────────────────────────────

type AppStudent = { userId: string; companyId: string };

/** Allievo autenticato (Bearer + x-reglo-company-id) della stessa autoscuola della sessione. */
async function requireStudentFor(code: string): Promise<{ student: AppStudent; session: AulaLiveState }> {
  const { membership } = await requireServiceAccess("AUTOSCUOLE");
  if (!isStudentMember(membership)) throw new AulaAppError("NOT_A_STUDENT", 403);
  const session = await getSession(code);
  if (!session) throw new AulaAppError("SESSION_NOT_FOUND", 404);
  const companyId = await sessionCompanyId(session);
  if (companyId !== membership.companyId) throw new AulaAppError("OTHER_COMPANY", 403);
  const student = { userId: membership.userId, companyId: membership.companyId };
  if (AULA_RESPECTS_APP_BLOCK) await assertStudentAppNotBlocked(student.companyId, student.userId);
  return { student, session };
}

async function requireJoined(code: string) {
  const { student, session } = await requireStudentFor(code);
  const participant = await findParticipantByUser(code, student.userId);
  if (!participant) throw new AulaAppError("NOT_JOINED", 409);
  return { student, session, participant };
}

/** Il codice si scrive come si vuole: maiuscolo, senza spazi. */
export function normalizeCode(raw: string): string {
  const code = raw.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z0-9]{4,10}$/.test(code)) throw new AulaAppError("SESSION_NOT_FOUND", 404);
  return code;
}

/** «Mario R.», poi «Mario Rossi», poi il nome mostrato. */
export async function displayNames(userId: string): Promise<string[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, firstName: true, lastName: true },
  });
  const first = user?.firstName?.trim();
  const last = user?.lastName?.trim();
  const full = user?.name && user.name !== "NO_NAME" ? user.name.trim() : "";
  const names: string[] = [];
  if (first && last) names.push(`${first} ${last[0].toUpperCase()}.`, `${first} ${last}`);
  else if (first) names.push(first);
  if (full) {
    const parts = full.split(/\s+/);
    if (parts.length > 1) names.push(`${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`);
    names.push(full);
  }
  if (!names.length) names.push("Allievo");
  return [...new Set(names.map((n) => n.slice(0, 40)))];
}

// ── Snapshot ────────────────────────────────────────────────────────────────

const withMedia = (q: LiveQuestionView, origin: string): AppLiveQuestionView => ({
  ...q,
  media: figureMedia(q.imageUrl, origin),
});

/**
 * `rev`: impronta dello snapshot senza gli indirizzi delle figure (firmati, se
 * R2 non ha l'indirizzo pubblico, cambierebbero a ogni richiesta). Niente
 * contatori su Redis: qualunque cosa cambi per l'allievo cambia l'impronta.
 */
export function snapshotRev(snapshot: Omit<AppLiveSnapshot, "rev">): string {
  const json = JSON.stringify(snapshot, (key, value) => (key === "imageUrl" || key === "url" ? undefined : value));
  return createHash("sha1").update(json).digest("hex").slice(0, 16);
}

async function appSnapshot(code: string, participant: AulaParticipant): Promise<AppLiveSnapshot> {
  const [snapshot, origin] = await Promise.all([
    buildLiveSnapshot(code, participant.participantId),
    requestOrigin(),
  ]);
  if (!snapshot) throw new AulaAppError("SESSION_NOT_FOUND", 404);
  const out = {
    ...snapshot,
    question: snapshot.question ? withMedia(snapshot.question, origin) : null,
    questions: snapshot.questions ? snapshot.questions.map((q) => withMedia(q, origin)) : null,
  };
  return { ...out, rev: snapshotRev(out) };
}

// ── Azioni ──────────────────────────────────────────────────────────────────

export async function appJoinLive(rawCode: string) {
  const code = normalizeCode(rawCode);
  // Lezioni v2 (R3): le app di prima della v2 conoscono solo i quiz. Con un codice di lezione si dice di aggiornare,
  // invece di un errore muto. Le app nuove usano `aula/lesson/{code}/checkin`.
  if ((await readCodeKind(code)) === "lesson") {
    throw new AulaAppError("UPDATE_APP", 409, "Aggiorna l'app per entrare in lezione.");
  }
  const { student, session } = await requireStudentFor(code);
  let participant = await findParticipantByUser(code, student.userId);
  if (!participant) {
    // Chi è già dentro rientra anche a quiz finito (vede com'è andata); i nuovi no.
    if (session.status === "ENDED") throw new AulaAppError("SESSION_ENDED", 410);
    await assertAulaOpen(session);
    participant = await joinParticipantAsUser({
      code,
      userId: student.userId,
      names: await displayNames(student.userId),
    });
  }
  // Lezioni v2: il quiz nato in una lezione dà presenza e collegamento (ritardatario col QR del quiz).
  // REG-1004, ripiego per i quiz fuori dalla lezione: l'ingresso propone la presenza.
  // Non deve mai impedire di entrare nel quiz.
  try {
    if (session.blockId) {
      const { connectFromLessonQuiz } = await import("@/lib/aula/lesson-student");
      await connectFromLessonQuiz(session.blockId, student);
    } else {
      await proposeTheoryAttendanceFromAula({
        companyId: student.companyId,
        teacherUserId: session.teacherId,
        studentUserId: student.userId,
      });
    }
  } catch (error) {
    console.error("[aula] proposta presenza teoria non riuscita", error);
  }
  return { name: participant.name, snapshot: await appSnapshot(code, participant) };
}

/** Lo snapshot, o null se `rev` è quello che l'app ha già (→ 204). Vale anche come battito. */
export async function appLiveState(rawCode: string, rev: string | null) {
  const code = normalizeCode(rawCode);
  const { participant } = await requireJoined(code);
  const snapshot = await appSnapshot(code, participant);
  return rev && rev === snapshot.rev ? null : snapshot;
}

export async function appSubmitAnswer(rawCode: string, input: { answer: boolean; questionId?: string }) {
  const code = normalizeCode(rawCode);
  const { participant } = await requireJoined(code);
  await submitLiveAnswer({ code, participantId: participant.participantId, ...input });
}

export async function appReportPresence(rawCode: string, away: boolean) {
  const code = normalizeCode(rawCode);
  const { participant } = await requireJoined(code);
  await setParticipantAway(code, participant.participantId, away, Date.now());
}

// ── Risposte HTTP ────────────────────────────────────────────────────────────

const KNOWN: Record<string, number> = {
  USER_NOT_AUTHENTICATED: 401,
  SERVICE_NOT_ACTIVE: 403,
  NAME_TAKEN: 409,
  JOIN_CONFLICT: 409,
  QUESTION_NOT_OPEN: 409,
  EXAM_NOT_OPEN: 409,
  INVALID_QUESTION: 400,
  SESSION_NOT_FOUND: 404,
  COMPANY_MAINTENANCE: 503,
};

/** Errore → `{ success: false, code, message }` con lo stato giusto. */
export function aulaAppErrorResponse(error: unknown): Response {
  if (error instanceof AulaAppError) {
    return Response.json(
      { success: false, code: error.code, message: error.message, ...error.extra },
      { status: error.status },
    );
  }
  if (error instanceof AppBlockedError) {
    return Response.json({ success: false, code: error.code, message: error.message }, { status: 403 });
  }
  const message = error instanceof Error ? error.message : String(error);
  if (message === MAINTENANCE_PUBLIC_MESSAGE) {
    return Response.json({ success: false, code: "AULA_CLOSED", message }, { status: 503 });
  }
  if (error instanceof ZodError) {
    return Response.json({ success: false, code: "BAD_REQUEST", message: "Richiesta non valida." }, { status: 400 });
  }
  const status = KNOWN[message];
  if (status) return Response.json({ success: false, code: message, message }, { status });
  console.error("[aula-app]", error);
  return Response.json({ success: false, code: "ERROR", message: "Qualcosa non ha funzionato." }, { status: 500 });
}

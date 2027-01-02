import "server-only";

import { mark } from "@/lib/aula/step-timing";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/db/prisma";
import { loadCovered, type CoveredChapter } from "@/lib/aula/lesson-topics";
import { claimJoinCode } from "@/lib/aula/live-state";
import {
  addChapterSeconds,
  blockLessonCode,
  claimBlock,
  claimClosing,
  claimConsole,
  claimStartRequest,
  claimTeacher,
  createLessonState,
  getLessonState,
  lastSecondsCreditAt,
  lessonTtlSeconds,
  markChapterOpened,
  markLessonEnded,
  patchLessonState,
  readLessonExtras,
  readLessonSlides,
  recordBeat,
  releaseBlock,
  releaseClosing,
  releaseTeacher,
  settleStartRequest,
  teacherLessonCode,
  writeView,
  type LessonOrigin,
  type LessonState,
  type LessonView,
  type TopicSource,
} from "@/lib/aula/lesson-state";
import {
  LESSON_TIMING,
  checkEndsAt,
  closingEndsAt,
  conflictWarningDue,
  creditableSeconds,
  extendedEndsAt,
  finalTopicChapter,
  floorToMinute,
  patchEndsAtRange,
  shouldForceClose,
  startEndsAtRange,
  type EndsAtRange,
} from "@/lib/aula/lesson-timing";
import {
  availabilityAt,
  findInstructorConflict,
  listInstructorCommitments,
  type Commitment,
  type CommitmentKind,
} from "@/lib/autoscuole/instructor-commitments";
import { ATTENDANCE_LEAD_MS, THEORY_LESSON_REASON, attendanceOpensAt } from "@/lib/autoscuole/theory-attendance";
import { AUTOSCUOLE_CACHE_SEGMENTS, invalidateAutoscuoleCache } from "@/lib/autoscuole/cache";
import { romeClock, romeDayRange } from "@/lib/autoscuole/rome-day";
import { chapterById, chapterByNumber, themeBySlug } from "@/lib/aula/lesson-live";
import { loadLessonSummary, type LessonSummary } from "@/lib/aula/lesson-summary";
import { countParticipants, endSession, getSession } from "@/lib/aula/live-state";
import { saveAulaResultsToHistory } from "@/lib/aula/live-history";
import { lessonQrToken } from "@/lib/aula/lesson-qr";
import { inviteConnectedToQuiz, notifyLessonChanged } from "@/lib/aula/lesson-push";

/**
 * Lezioni di teoria v2 — la sessione della lezione in Aula (spec 009 §7, Fase 2 del piano aula/002).
 * Avvio dall'agenda e al volo, fine prevista e allungamento, battito della console, argomento live, «Termina» e
 * chiusura forzata alla lettura. Lo stato vive in Redis (`lesson-state.ts`), le regole di durata sono pure
 * (`lesson-timing.ts`), qui si legano al DB.
 */

export type LessonErrorCode =
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "NOT_OWNER"
  | "NOT_INSTRUCTOR"
  | "INSTRUCTOR_BUSY"
  | "TOO_LITTLE_TIME"
  | "INVALID_ENDS_AT"
  | "TEACHER_HAS_LESSON"
  | "LESSON_TAKEN"
  | "TOO_EARLY"
  | "LESSON_OVER"
  | "SESSION_ENDED"
  | "CONSOLE_TAKEN"
  | "CHAPTER_NOT_FOUND"
  | "START_IN_PROGRESS"
  | "NOT_ENDED";

export class LessonError extends Error {
  constructor(
    public readonly code: LessonErrorCode,
    public readonly status: number,
    public readonly extra: Record<string, unknown> = {},
  ) {
    super(code);
    this.name = "LessonError";
  }
}

/** Chi guida la lezione: dal contesto di `requireAulaTeacher`. */
export type AulaTeacher = { userId: string; companyId: string; isOwner: boolean };

const iso = (ms: number | Date | null | undefined) =>
  ms === null || ms === undefined ? null : new Date(ms).toISOString();

const rangeJson = (r: EndsAtRange | null) => (r ? { min: r.min.toISOString(), max: r.max.toISOString() } : null);

const lockInstructor = (tx: { $queryRaw: typeof prisma.$queryRaw }, instructorId: string) =>
  tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`aula-instructor:${instructorId}`}))::text`;

async function invalidateAgenda(companyId: string) {
  await invalidateAutoscuoleCache({
    companyId,
    segments: [AUTOSCUOLE_CACHE_SEGMENTS.AGENDA, AUTOSCUOLE_CACHE_SEGMENTS.PAYMENTS],
  });
}

/** Il primo impegno che inizia da `from` in poi. */
const firstStartFrom = (list: Commitment[], from: Date) =>
  list.find((c) => c.startsAt.getTime() >= from.getTime()) ?? null;

// ── Capitoli ────────────────────────────────────────────────────────────────

async function resolveChapter(input: { chapterId?: string | null; chapterNumber?: number | null }) {
  if (input.chapterId) return chapterById(input.chapterId);
  if (input.chapterNumber) return chapterByNumber(input.chapterNumber);
  return null;
}

// ── Istruttori ──────────────────────────────────────────────────────────────

/** Fine della finestra in cui si guardano gli impegni: fine giornata di Roma, o adesso + 2 h se è più in là. */
function availabilityHorizon(now: Date): Date {
  const dayEnd = romeDayRange(romeClock(now).date).end;
  const cap = new Date(now.getTime() + LESSON_TIMING.maxSpanMs + 60_000);
  return dayEnd.getTime() > cap.getTime() ? dayEnd : cap;
}

/**
 * `GET instructors-now`: chi è disponibile adesso e fino a quando. Il titolare vede tutti gli istruttori attivi,
 * l'istruttore solo sé stesso. Mai il nome dell'allievo di una guida. `endsAtRange` sono i limiti del campo
 * «Fino alle…», così Aula non propone mai un orario che il server rifiuterebbe.
 */
export async function instructorsNow(teacher: AulaTeacher, now: Date) {
  const instructors = await prisma.autoscuolaInstructor.findMany({
    where: {
      companyId: teacher.companyId,
      status: { not: "inactive" },
      ...(teacher.isOwner ? {} : { userId: teacher.userId }),
    },
    select: { id: true, name: true, color: true, userId: true },
    orderBy: { name: "asc" },
  });
  const horizon = availabilityHorizon(now);
  const commitments = await listInstructorCommitments(prisma, {
    companyId: teacher.companyId,
    instructorIds: instructors.map((i) => i.id),
    from: now,
    to: horizon,
  });
  const rows = instructors.map((i) => {
    const a = availabilityAt(commitments.get(i.id) ?? [], now, horizon);
    return {
      id: i.id,
      name: i.name,
      color: i.color,
      isMe: i.userId === teacher.userId,
      freeUntil: iso(a.freeUntil),
      busy: a.busy ? { kind: a.busy.kind, until: a.busy.until.toISOString() } : null,
      endsAtRange: a.busy ? null : rangeJson(startEndsAtRange(now, a.freeUntil)),
    };
  });
  // Il titolare-istruttore trova sé stesso in cima.
  rows.sort((a, b) => Number(b.isMe) - Number(a.isMe));
  return { now: now.toISOString(), instructors: rows };
}

async function resolveInstructor(teacher: AulaTeacher, instructorId: string | undefined) {
  if (!instructorId) {
    const own = await prisma.autoscuolaInstructor.findFirst({
      where: { companyId: teacher.companyId, userId: teacher.userId, status: { not: "inactive" } },
      select: { id: true, userId: true, name: true },
    });
    if (!own) throw new LessonError("NOT_INSTRUCTOR", 403);
    return own;
  }
  const target = await prisma.autoscuolaInstructor.findFirst({
    where: { id: instructorId, companyId: teacher.companyId, status: { not: "inactive" } },
    select: { id: true, userId: true, name: true },
  });
  if (!target) throw new LessonError("NOT_FOUND", 404);
  // Come `createInstructorBlock`: solo il titolare crea lezioni per altri istruttori.
  if (!teacher.isOwner && target.userId !== teacher.userId) throw new LessonError("NOT_OWNER", 403);
  return target;
}

// ── Avvio ────────────────────────────────────────────────────────────────────

/** La lezione aperta del docente, chiusa alla lettura se è scaduta; ripulisce un puntatore rimasto senza stato. */
async function liveTeacherLesson(userId: string, now: Date): Promise<LessonState | null> {
  const code = await teacherLessonCode(userId);
  if (!code) return null;
  const state = await getLessonState(code);
  if (!state || state.status === "ENDED") {
    await releaseTeacher(userId, code);
    return null;
  }
  const fresh = await closeIfExpired(state, now);
  return fresh.status === "RUNNING" ? fresh : null;
}

/** Avvio idempotente: la stessa richiesta (doppio clic, due schede) riceve la stessa lezione. */
async function idempotent(
  teacher: AulaTeacher,
  requestId: string,
  run: () => Promise<{ code: string; blockId: string }>,
): Promise<{ code: string; blockId: string }> {
  const key = `${teacher.userId}:${requestId}`;
  const claim = await claimStartRequest(key);
  mark("redis-request");
  if (!claim.fresh) {
    if (!claim.code) throw new LessonError("START_IN_PROGRESS", 409);
    const state = await getLessonState(claim.code);
    if (state) return { code: state.code, blockId: state.blockId };
    throw new LessonError("START_IN_PROGRESS", 409);
  }
  try {
    const result = await run();
    await settleStartRequest(key, result.code);
    mark("redis-settle");
    return result;
  } catch (error) {
    await settleStartRequest(key, null);
    throw error;
  }
}

async function openSession(input: {
  teacher: AulaTeacher;
  blockId: string;
  instructorId: string;
  /** Già letto da chi chiama (avvio al volo): niente seconda query. */
  instructorName?: string | null;
  origin: LessonOrigin;
  topicChapterId: string | null;
  topicSource: TopicSource | null;
  lessonStartsAt: Date;
  endsAt: Date;
  now: Date;
}): Promise<{ code: string; blockId: string }> {
  const now = input.now.getTime();
  const ttl = lessonTtlSeconds({ plannedEndsAt: input.endsAt.getTime(), status: "RUNNING" }, now);
  const code = await claimJoinCode("lesson", ttl);
  mark("redis-code");
  const other = await claimTeacher(input.teacher.userId, code, ttl);
  mark("redis-teacher");
  if (other) throw new LessonError("TEACHER_HAS_LESSON", 409, { code: other });
  const blockOther = await claimBlock(input.blockId, code, ttl);
  mark("redis-block");
  if (blockOther) {
    await releaseTeacher(input.teacher.userId, code);
    const existing = await getLessonState(blockOther);
    if (existing?.teacherUserId === input.teacher.userId) return { code: blockOther, blockId: input.blockId };
    throw new LessonError("LESSON_TAKEN", 409);
  }
  try {
    const instructor =
      input.instructorName !== undefined
        ? { name: input.instructorName }
        : await prisma.autoscuolaInstructor.findUnique({ where: { id: input.instructorId }, select: { name: true } });
    mark("db-instructor");
    await createLessonState(
      {
        code,
        blockId: input.blockId,
        companyId: input.teacher.companyId,
        teacherUserId: input.teacher.userId,
        instructorId: input.instructorId,
        instructorName: instructor?.name ?? null,
        origin: input.origin,
        topicChapterId: input.topicChapterId,
        topicSource: input.topicSource,
        topicSince: input.topicChapterId ? now : null,
        startedAt: now,
        lessonStartsAt: input.lessonStartsAt.getTime(),
        endsAt: input.endsAt.getTime(),
        plannedEndsAt: input.endsAt.getTime(),
      },
      now,
    );
    mark("redis-state");
  } catch (error) {
    await releaseBlock(input.blockId, code);
    await releaseTeacher(input.teacher.userId, code);
    throw error;
  }
  return { code, blockId: input.blockId };
}

/**
 * «Avvia lezione» su una lezione dell'agenda: da 30' prima dell'inizio fino alla fine. L'istruttore della lezione,
 * o il titolare per tutte. La fine prevista è quella del blocco.
 */
export async function startAgendaLesson(
  teacher: AulaTeacher,
  input: { blockId: string; requestId: string },
  now: Date,
) {
  return idempotent(teacher, input.requestId, async () => {
    const block = await prisma.autoscuolaInstructorBlock.findFirst({
      where: { id: input.blockId, companyId: teacher.companyId, reason: THEORY_LESSON_REASON },
      select: {
        id: true,
        instructorId: true,
        startsAt: true,
        endsAt: true,
        chapterId: true,
        topicSource: true,
        aulaStartedAt: true,
        aulaEndedAt: true,
        attendanceTakenAt: true,
        instructor: { select: { userId: true } },
      },
    });
    mark("db-block");
    if (!block) throw new LessonError("NOT_FOUND", 404);
    if (!teacher.isOwner && block.instructor.userId !== teacher.userId) throw new LessonError("FORBIDDEN", 403);

    const t = now.getTime();
    // Come le presenze (D3): «Avvia lezione» c'è da 30' prima dell'inizio.
    const opensAt = attendanceOpensAt(block.startsAt);
    if (t < opensAt.getTime()) throw new LessonError("TOO_EARLY", 409, { opensAt: opensAt.toISOString() });
    if (block.aulaEndedAt || t > block.endsAt.getTime()) throw new LessonError("LESSON_OVER", 409);

    const existingCode = await blockLessonCode(block.id);
    if (existingCode) {
      const existing = await getLessonState(existingCode);
      if (existing && (await closeIfExpired(existing, now)).status === "RUNNING") {
        if (existing.teacherUserId === teacher.userId) return { code: existing.code, blockId: block.id };
        throw new LessonError("LESSON_TAKEN", 409);
      }
    }
    mark("redis-block-code");
    const mine = await liveTeacherLesson(teacher.userId, now);
    mark("redis-teacher-lesson");
    if (mine) throw new LessonError("TEACHER_HAS_LESSON", 409, { code: mine.code });

    const topicSource: TopicSource | null = block.chapterId ? "chosen" : null;
    await prisma.autoscuolaInstructorBlock.update({
      where: { id: block.id },
      data: {
        aulaStartedAt: block.aulaStartedAt ?? now,
        // Avviare in Aula apre il registro delle presenze (§5.6 / D4), anche se poi nessuno entra.
        attendanceTakenAt: block.attendanceTakenAt ?? now,
        ...(block.chapterId && !block.topicSource ? { topicSource: "chosen" } : {}),
      },
    });
    mark("db-update");
    return openSession({
      teacher,
      blockId: block.id,
      instructorId: block.instructorId,
      origin: "agenda",
      topicChapterId: block.chapterId,
      topicSource,
      lessonStartsAt: block.startsAt,
      endsAt: block.endsAt,
      now,
    });
  });
}

/**
 * «Avvia una lezione» fuori agenda (`start-now`): nella stessa transazione, con il lock dell'istruttore, si
 * ricontrollano gli impegni, si crea il blocco `origin = aula` senza argomento e si avvia la sessione.
 */
export async function startLessonNow(
  teacher: AulaTeacher,
  input: { instructorId?: string; endsAt: Date; requestId: string },
  now: Date,
) {
  return idempotent(teacher, input.requestId, async () => {
    // Redis e DB in parallelo; se l'istruttore non va, vince comunque la lezione già aperta (come prima).
    const [mine, found] = await Promise.all([
      liveTeacherLesson(teacher.userId, now),
      resolveInstructor(teacher, input.instructorId).then(
        (v) => ({ ok: true as const, v }),
        (e: unknown) => ({ ok: false as const, e }),
      ),
    ]);
    mark("redis-teacher-lesson+db-instructor");
    if (mine) throw new LessonError("TEACHER_HAS_LESSON", 409, { code: mine.code });
    if (!found.ok) throw found.e;
    const instructor = found.v;
    const horizon = availabilityHorizon(now);

    const block = await prisma.$transaction(async (tx) => {
      await lockInstructor(tx, instructor.id);
      const list =
        (
          await listInstructorCommitments(tx, {
            companyId: teacher.companyId,
            instructorIds: [instructor.id],
            from: now,
            to: horizon,
          })
        ).get(instructor.id) ?? [];
      const a = availabilityAt(list, now, horizon);
      if (a.busy) {
        throw new LessonError("INSTRUCTOR_BUSY", 409, { kind: a.busy.kind, until: a.busy.until.toISOString() });
      }
      const range = startEndsAtRange(now, a.freeUntil);
      if (!range) throw new LessonError("TOO_LITTLE_TIME", 409, { freeUntil: iso(a.freeUntil) });
      const check = checkEndsAt(input.endsAt, range);
      if (!check.ok) {
        // Nel frattempo l'istruttore ha ricevuto un impegno prima della fine scelta: Aula aggiorna riga e campo.
        if (check.reason === "TOO_LATE" && a.freeUntil && input.endsAt.getTime() > a.freeUntil.getTime()) {
          throw new LessonError("INSTRUCTOR_BUSY", 409, {
            kind: firstStartFrom(list, now)?.kind ?? null,
            freeUntil: a.freeUntil.toISOString(),
            endsAtRange: rangeJson(range),
          });
        }
        throw new LessonError("INVALID_ENDS_AT", 400, { endsAtRange: rangeJson(range) });
      }
      return tx.autoscuolaInstructorBlock.create({
        data: {
          companyId: teacher.companyId,
          instructorId: instructor.id,
          startsAt: floorToMinute(now),
          endsAt: check.endsAt,
          reason: THEORY_LESSON_REASON,
          origin: "aula",
          aulaStartedAt: now,
          attendanceTakenAt: now,
        },
        select: { id: true, startsAt: true, endsAt: true },
      });
    });
    mark("db-tx");

    try {
      const opened = await openSession({
        teacher,
        blockId: block.id,
        instructorId: instructor.id,
        instructorName: instructor.name,
        origin: "aula",
        topicChapterId: null,
        topicSource: null,
        lessonStartsAt: block.startsAt,
        endsAt: block.endsAt,
        now,
      });
      await invalidateAgenda(teacher.companyId);
      mark("cache-agenda");
      return opened;
    } catch (error) {
      // Senza sessione il blocco «al volo» non ha senso: si toglie, così l'agenda resta com'era.
      await prisma.autoscuolaInstructorBlock.delete({ where: { id: block.id } }).catch(() => undefined);
      throw error;
    }
  });
}

// ── Lettura e snapshot ──────────────────────────────────────────────────────

async function loadOwned(teacher: AulaTeacher, code: string, now: Date): Promise<LessonState> {
  const state = await getLessonState(code);
  if (!state || state.companyId !== teacher.companyId) throw new LessonError("NOT_FOUND", 404);
  if (state.teacherUserId !== teacher.userId) throw new LessonError("FORBIDDEN", 403);
  return closeIfExpired(state, now);
}

async function loadRunning(teacher: AulaTeacher, code: string, now: Date): Promise<LessonState> {
  const state = await loadOwned(teacher, code, now);
  if (state.status !== "RUNNING") throw new LessonError("SESSION_ENDED", 409);
  return state;
}

export type LessonWarning = { kind: CommitmentKind; startsAt: string } | null;

async function snapshot(state: LessonState, now: Date, extra: { tabId?: string; warning?: LessonWarning } = {}) {
  const x = await readLessonExtras(state.code);
  const chapter = state.topicChapterId ? await chapterById(state.topicChapterId) : null;
  return {
    code: state.code,
    blockId: state.blockId,
    status: state.status,
    origin: state.origin,
    rev: state.rev,
    now: now.toISOString(),
    startedAt: iso(state.startedAt),
    /** Inizio in agenda: «Lezione delle 18:00» e «18:00–19:30» (per le lezioni vecchie l'avvio). */
    lessonStartsAt: iso(state.lessonStartsAt ?? state.startedAt),
    instructorName: state.instructorName ?? null,
    endsAt: iso(state.endsAt),
    plannedEndsAt: iso(state.plannedEndsAt),
    view: x.view,
    topic: chapter
      ? {
          chapterId: chapter.id,
          number: chapter.number,
          title: chapter.title,
          source: state.topicSource ?? "live",
          since: iso(state.topicSince),
        }
      : null,
    present: { count: x.present.length, students: x.present.map((p) => ({ userId: p.userId, name: p.name })) },
    quiz: state.quizCode ? { code: state.quizCode } : null,
    /** QR della sala d'attesa e di «Mostra QR»: ruota ogni 30 s (`/aula-live/<code>?t=<token>`). */
    qr: state.status === "RUNNING" ? lessonQrToken(state.code, now.getTime()) : null,
    /** `mine` = questa scheda guida la lezione; `other` = un'altra scheda («La lezione è aperta in un'altra scheda»). */
    console: extra.tabId ? (x.consoleTabId === null || x.consoleTabId === extra.tabId ? "mine" : "other") : null,
    warning: extra.warning ?? null,
  };
}

export type LessonSnapshot = Awaited<ReturnType<typeof snapshot>>;

/** `GET lesson/current`: la lezione aperta del docente, con tutto ciò che serve per riprendere dopo un refresh. */
export async function currentLesson(teacher: AulaTeacher, now: Date, tabId?: string) {
  const state = await liveTeacherLesson(teacher.userId, now);
  if (!state || state.companyId !== teacher.companyId) return null;
  return snapshot(state, now, { tabId });
}

// ── Battito, vista, capitolo, console ───────────────────────────────────────

/**
 * Battito della console (ogni ~20 s in primo piano, al massimo una volta al minuto in background).
 * - Solo la scheda col permesso scrive; le altre ricevono `console: "other"`.
 * - Secondi per capitolo solo in primo piano, mai più del tempo reale dall'ultimo accredito.
 * - Dalla soglia dei 10' prima della fine guarda gli impegni: riga d'avviso e, finita la fine, allungamento di 15'
 *   alla volta, fermo all'inizio del prossimo impegno.
 */
export async function heartbeat(
  teacher: AulaTeacher,
  code: string,
  input: { tabId: string; foreground: boolean; secs: Record<string, number> },
  now: Date,
) {
  let state = await loadOwned(teacher, code, now);
  if (state.status !== "RUNNING") return snapshot(state, now, { tabId: input.tabId });
  const holder = await claimConsole(code, input.tabId);
  if (holder !== input.tabId) return snapshot(state, now, { tabId: input.tabId });

  const t = now.getTime();
  const ttl = lessonTtlSeconds(state, t);
  await recordBeat(code, t, ttl);
  const lastCredit = (await lastSecondsCreditAt(code)) ?? state.startedAt;
  const credit = input.foreground ? creditableSeconds(input.secs, t - lastCredit) : {};
  // Anche in background si sposta l'ultimo accredito: il tempo con la scheda nascosta non si recupera dopo.
  await addChapterSeconds(code, credit, t, ttl);

  let warning: LessonWarning = null;
  if (conflictWarningDue(now, new Date(state.endsAt))) {
    const result = await extendAndWarn(state, now);
    state = result.state;
    warning = result.warning;
  }
  return snapshot(state, now, { tabId: input.tabId, warning });
}

async function extendAndWarn(state: LessonState, now: Date): Promise<{ state: LessonState; warning: LessonWarning }> {
  const startedAt = new Date(state.startedAt);
  const capWindow = new Date(state.plannedEndsAt + LESSON_TIMING.maxOverrunMs + LESSON_TIMING.extendStepMs);
  const list = async (db: Parameters<typeof listInstructorCommitments>[0]) =>
    (
      await listInstructorCommitments(db, {
        companyId: state.companyId,
        instructorIds: [state.instructorId],
        from: startedAt,
        to: capWindow,
        excludeBlockId: state.blockId,
      })
    ).get(state.instructorId) ?? [];

  let commitments = await list(prisma);
  let next = firstStartFrom(commitments, startedAt);
  const currentEnds = new Date(state.endsAt);
  const wanted = extendedEndsAt({
    now,
    endsAt: currentEnds,
    plannedEndsAt: new Date(state.plannedEndsAt),
    nextCommitmentAt: next?.startsAt ?? null,
  });

  let updated = state;
  if (wanted.getTime() > currentEnds.getTime()) {
    // Update condizionato: col lock dell'istruttore si ricontrolla che `[endsAt, nuova fine)` sia ancora libero.
    const finalEnds = await prisma.$transaction(async (tx) => {
      await lockInstructor(tx, state.instructorId);
      const conflict = await findInstructorConflict(tx, {
        companyId: state.companyId,
        instructorId: state.instructorId,
        start: currentEnds,
        end: wanted,
        excludeBlockId: state.blockId,
      });
      const target =
        conflict && conflict.startsAt.getTime() < wanted.getTime()
          ? new Date(Math.max(currentEnds.getTime(), conflict.startsAt.getTime()))
          : wanted;
      if (target.getTime() <= currentEnds.getTime()) return null;
      await tx.autoscuolaInstructorBlock.update({ where: { id: state.blockId }, data: { endsAt: target } });
      return target;
    });
    if (finalEnds) {
      updated = await patchLessonState(state.code, { endsAt: finalEnds.getTime() }, now.getTime());
      notifyLessonChanged(state.code);
      await invalidateAgenda(state.companyId);
      commitments = await list(prisma);
      next = firstStartFrom(commitments, startedAt);
    }
  }

  // La riga «Alle 19:30 hai una guida» per un impegno entro 30' dalla fine (o già dentro lo sforamento).
  const blocking =
    next && next.startsAt.getTime() <= updated.endsAt + LESSON_TIMING.conflictWindowMs
      ? { kind: next.kind, startsAt: next.startsAt.toISOString() }
      : null;
  return { state: updated, warning: blocking };
}

/** `PUT view`: dove si trova la console (schermata, capitolo, slide), per riprendere dopo un refresh. */
export async function setLessonView(teacher: AulaTeacher, code: string, input: { tabId: string; view: LessonView }, now: Date) {
  const state = await loadRunning(teacher, code, now);
  const holder = await claimConsole(code, input.tabId);
  if (holder !== input.tabId) throw new LessonError("CONSOLE_TAKEN", 409);
  await writeView(code, input.view, lessonTtlSeconds(state, now.getTime()));
  return { ok: true as const };
}

/** «Continua qui»: questa scheda prende la guida della lezione; l'altra passa a `console: "other"`. */
export async function takeLessonConsole(teacher: AulaTeacher, code: string, tabId: string, now: Date) {
  const state = await loadRunning(teacher, code, now);
  await claimConsole(code, tabId, true);
  return snapshot(state, now, { tabId });
}

/**
 * Segnale del capitolo (`POST chapter`): aprire o presentare un capitolo, o un quiz su quel solo capitolo.
 * Con `topicSource = chosen` cambia solo il tempo; altrimenti il capitolo diventa l'argomento live. `null` (uscita
 * dai capitoli) non azzera l'argomento. `topicSlug` (dal 30/12): il tema aperto; se è nuovo e del capitolo
 * dell'argomento diventa `topicThemeSlug` (sale `rev`, push). Senza tema quello di prima resta; il cambio di
 * capitolo lo azzera.
 */
export async function signalLessonChapter(
  teacher: AulaTeacher,
  code: string,
  input: { tabId: string; chapterId?: string | null; chapterNumber?: number | null; topicSlug?: string | null },
  now: Date,
) {
  let state = await loadRunning(teacher, code, now);
  const holder = await claimConsole(code, input.tabId);
  if (holder !== input.tabId) throw new LessonError("CONSOLE_TAKEN", 409);
  if (!input.chapterId && !input.chapterNumber) return snapshot(state, now, { tabId: input.tabId });

  const chapter = await resolveChapter(input);
  if (!chapter) throw new LessonError("CHAPTER_NOT_FOUND", 404);
  const t = now.getTime();
  await markChapterOpened(code, chapter.id, t, lessonTtlSeconds(state, t));
  // Il tema conta solo se è del capitolo che resta argomento; uno sconosciuto si ignora (il capitolo vale lo stesso).
  const theme = input.topicSlug ? await themeBySlug(chapter.id, input.topicSlug) : null;
  const patch: Partial<LessonState> = {};
  if (state.topicSource !== "chosen" && state.topicChapterId !== chapter.id) {
    Object.assign(patch, { topicChapterId: chapter.id, topicSource: "live" as const, topicSince: t });
  }
  const topicAfter = patch.topicChapterId ?? state.topicChapterId;
  const themeBefore = patch.topicChapterId ? null : (state.topicThemeSlug ?? null);
  if (theme && topicAfter === chapter.id && theme.slug !== themeBefore) {
    patch.topicThemeSlug = theme.slug;
  }
  if (Object.keys(patch).length) {
    state = await patchLessonState(code, patch, t);
    notifyLessonChanged(code);
  }
  // `opened`: l'id del capitolo aperto, perché la console conti i secondi su quello (anche se l'argomento è scelto).
  return { ...(await snapshot(state, now, { tabId: input.tabId })), opened: { chapterId: chapter.id, number: chapter.number } };
}

// ── Fine prevista ───────────────────────────────────────────────────────────

/**
 * `PATCH ends-at`: il docente cambia la fine dal countdown. Da adesso + 5' fino al prossimo impegno, tetto
 * adesso + 2 h. La nuova fine diventa anche la fine prevista (da lì riparte l'allungamento).
 */
export async function patchLessonEndsAt(teacher: AulaTeacher, code: string, input: { endsAt: Date }, now: Date) {
  const state = await loadRunning(teacher, code, now);
  const to = new Date(now.getTime() + LESSON_TIMING.maxSpanMs + 60_000);

  const endsAt = await prisma.$transaction(async (tx) => {
    await lockInstructor(tx, state.instructorId);
    const list =
      (
        await listInstructorCommitments(tx, {
          companyId: state.companyId,
          instructorIds: [state.instructorId],
          from: now,
          to,
          excludeBlockId: state.blockId,
        })
      ).get(state.instructorId) ?? [];
    const next = firstStartFrom(list, now);
    const range = patchEndsAtRange(now, next?.startsAt ?? null);
    const check = checkEndsAt(input.endsAt, range);
    if (!check.ok) {
      if (next && (check.reason === "NO_ROOM" || input.endsAt.getTime() > next.startsAt.getTime())) {
        throw new LessonError("INSTRUCTOR_BUSY", 409, {
          kind: next.kind,
          freeUntil: next.startsAt.toISOString(),
          endsAtRange: rangeJson(range),
        });
      }
      throw new LessonError("INVALID_ENDS_AT", 400, { endsAtRange: rangeJson(range) });
    }
    await tx.autoscuolaInstructorBlock.update({ where: { id: state.blockId }, data: { endsAt: check.endsAt } });
    return check.endsAt;
  });

  const updated = await patchLessonState(
    code,
    { endsAt: endsAt.getTime(), plannedEndsAt: endsAt.getTime() },
    now.getTime(),
  );
  notifyLessonChanged(code);
  await invalidateAgenda(state.companyId);
  return snapshot(updated, now);
}

/**
 * `GET [code]/ends-at`: i limiti veri per il campo «Fino alle…» del countdown, letti all'apertura (un tocco sul
 * countdown non deve mai proporre un orario che il PATCH rifiuterebbe).
 */
export async function lessonEndsAtRange(teacher: AulaTeacher, code: string, now: Date) {
  const state = await loadRunning(teacher, code, now);
  const to = new Date(now.getTime() + LESSON_TIMING.maxSpanMs + 60_000);
  const list =
    (
      await listInstructorCommitments(prisma, {
        companyId: state.companyId,
        instructorIds: [state.instructorId],
        from: now,
        to,
        excludeBlockId: state.blockId,
      })
    ).get(state.instructorId) ?? [];
  const next = firstStartFrom(list, now);
  const range = patchEndsAtRange(now, next?.startsAt ?? null);
  return {
    now: now.toISOString(),
    endsAt: iso(state.endsAt),
    endsAtRange: range ? rangeJson(range) : null,
    next: next ? { kind: next.kind, startsAt: next.startsAt.toISOString() } : null,
  };
}

// ── Chiusura ─────────────────────────────────────────────────────────────────

export type { LessonSummary } from "@/lib/aula/lesson-summary";

/** Chiusura forzata alla lettura (D14): niente job, niente sessioni appese se Trigger è fermo. */
export async function closeIfExpired(state: LessonState, now: Date): Promise<LessonState> {
  if (state.status !== "RUNNING") return state;
  const { lastBeatAt } = await readLessonExtras(state.code);
  const expired = shouldForceClose({
    now,
    endsAt: new Date(state.endsAt),
    plannedEndsAt: new Date(state.plannedEndsAt),
    lastBeatAt: lastBeatAt ? new Date(lastBeatAt) : null,
  });
  if (!expired) return state;
  const closed = await closeLesson(state, "forced", now);
  return closed.state;
}

/**
 * Lezione avviata al volo da Aula in cui non è entrato nessuno (Tiziano 29/12/2026): niente presenze (nemmeno di chi
 * è entrato e poi uscito: la riga resta), niente quiz giocati, nessuno nel quiz ancora aperto. Alla chiusura il suo
 * blocco si toglie dall'agenda. Le lezioni nate in agenda non passano mai di qui.
 */
async function leftNoTrace(state: LessonState): Promise<boolean> {
  if (state.origin !== "aula") return false;
  const [attendance, quizzes, playing] = await Promise.all([
    prisma.autoscuolaTheoryAttendance.count({ where: { blockId: state.blockId } }),
    prisma.quizSession.count({ where: { blockId: state.blockId } }),
    // Nel dubbio (Redis giù) la lezione resta.
    state.quizCode ? countParticipants(state.quizCode).catch(() => 1) : Promise.resolve(0),
  ]);
  return attendance + quizzes + playing === 0;
}

async function closeLesson(
  state: LessonState,
  kind: "terminate" | "forced",
  now: Date,
): Promise<{ state: LessonState; summary: LessonSummary | null }> {
  if (!(await claimClosing(state.code))) {
    // Un'altra richiesta la sta chiudendo: si legge com'è.
    return { state: (await getLessonState(state.code)) ?? state, summary: null };
  }
  try {
    const extras = await readLessonExtras(state.code);
    const startedAt = new Date(state.startedAt);
    const block = await prisma.autoscuolaInstructorBlock.findUnique({
      where: { id: state.blockId },
      select: { id: true, chapterId: true, topicSource: true },
    });

    let endsAt = new Date(state.endsAt);
    let topicChapterId = state.topicChapterId;
    let topicSource = state.topicSource;
    const empty = block ? await leftNoTrace(state) : false;
    if (block && empty) {
      // Nessuno è entrato: l'evento creato all'avvio sparisce dall'agenda (le righe collegate vanno in cascata).
      await prisma.autoscuolaInstructorBlock.delete({ where: { id: block.id } }).catch(() => undefined);
    } else if (block) {
      const list =
        (
          await listInstructorCommitments(prisma, {
            companyId: state.companyId,
            instructorIds: [state.instructorId],
            from: startedAt,
            to: new Date(state.plannedEndsAt + LESSON_TIMING.maxOverrunMs + LESSON_TIMING.extendStepMs),
            excludeBlockId: state.blockId,
          })
        ).get(state.instructorId) ?? [];
      endsAt = closingEndsAt({
        kind,
        origin: state.origin,
        now,
        startedAt,
        endsAt: new Date(state.endsAt),
        plannedEndsAt: new Date(state.plannedEndsAt),
        lastBeatAt: extras.lastBeatAt ? new Date(extras.lastBeatAt) : null,
        nextCommitmentAt: firstStartFrom(list, startedAt)?.startsAt ?? null,
      });
      // Argomento finale: quello scelto resta; se il blocco era vuoto vince il capitolo con più tempo.
      const final = block.chapterId ? null : finalTopicChapter(extras.chapterSecs, extras.chapterFirst);
      if (block.chapterId) {
        topicChapterId = block.chapterId;
        topicSource = (block.topicSource as TopicSource | null) ?? "chosen";
      } else if (final) {
        topicChapterId = final;
        topicSource = "live";
      }
      const covered = await coveredTopics(state, extras.chapterSecs);
      await prisma.autoscuolaInstructorBlock.update({
        where: { id: block.id },
        data: {
          aulaEndedAt: now,
          endsAt,
          ...(Object.keys(extras.chapterSecs).length ? { chapterSecs: extras.chapterSecs } : {}),
          ...(covered.length ? { aulaTopics: covered as unknown as Prisma.InputJsonValue } : {}),
          // La cronologia degli argomenti (per «Cosa è successo in aula» delle lezioni passate): Redis dopo 2 h non c'è più.
          ...(state.topicHistory?.length ? { aulaTopicHistory: state.topicHistory as unknown as Prisma.InputJsonValue } : {}),
          ...(final ? { chapterId: final, topicSource: "live" } : {}),
        },
      });
    }

    const ended = await markLessonEnded(state.code, now.getTime(), {
      endsAt: endsAt.getTime(),
      topicChapterId,
      topicSource,
    });
    notifyLessonChanged(state.code);
    if (block) await invalidateAgenda(state.companyId);

    return { state: ended, summary: await loadLessonSummary(ended, now) };
  } finally {
    await releaseClosing(state.code);
  }
}

/** Capitoli e temi trattati (M11-M): un errore qui non blocca mai la chiusura. */
async function coveredTopics(state: LessonState, chapterSecs: Record<string, number>): Promise<CoveredChapter[]> {
  try {
    const [seen, quizzes] = await Promise.all([
      readLessonSlides(state.code),
      state.blockId
        ? prisma.quizSession.findMany({ where: { blockId: state.blockId, mode: "AULA" }, select: { chapterId: true } })
        : Promise.resolve([]),
    ]);
    const quizChapterIds = [...new Set(quizzes.map((q) => q.chapterId).filter((x): x is string => Boolean(x)))];
    return await loadCovered({ companyId: state.companyId, seen, chapterSecs, quizChapterIds });
  } catch (e) {
    console.warn("[aula] temi trattati non calcolati", e);
    return [];
  }
}

/** «Termina lezione»: scollega tutti, scrive fine, argomento e secondi sul blocco, restituisce il riepilogo. */
export async function terminateLesson(teacher: AulaTeacher, code: string, now: Date) {
  let state = await loadOwned(teacher, code, now);
  if (state.status !== "RUNNING") throw new LessonError("SESSION_ENDED", 409);
  // Un quiz ancora aperto si chiude prima (Aula l'ha già chiesto), e i risultati si salvano subito: così entrano
  // in «Lezione finita».
  if (state.quizCode) {
    await closeLessonQuiz(state.quizCode);
    state = (await getLessonState(code)) ?? state;
  }
  const { summary } = await closeLesson({ ...state, quizCode: null }, "terminate", now);
  if (!summary) throw new LessonError("SESSION_ENDED", 409);
  return summary;
}

async function closeLessonQuiz(quizCode: string) {
  try {
    const quiz = await getSession(quizCode);
    if (quiz && quiz.status !== "ENDED") await endSession(quizCode);
    await saveAulaResultsToHistory(quizCode);
  } catch (error) {
    console.error("[aula-lesson] chiusura del quiz a «Termina» non riuscita", quizCode, error);
  }
}

/** `GET [code]/summary`: «Lezione finita» anche dopo un refresh (lo stato chiuso resta 2 h). */
export async function lessonSummary(teacher: AulaTeacher, code: string, now: Date): Promise<LessonSummary> {
  const state = await loadOwned(teacher, code, now);
  if (state.status !== "ENDED") throw new LessonError("NOT_ENDED", 409);
  return loadLessonSummary(state, new Date(state.endedAt ?? now.getTime()));
}

// ── Agenda → lezione aperta (§5.19, §5.5) ───────────────────────────────────

/**
 * La segreteria cambia argomento o fine in agenda a lezione aperta: vince la sua scelta. Mai un errore verso
 * l'agenda: se Redis non risponde, la lezione si riallinea alla chiusura (che rilegge il blocco).
 */
export async function syncLessonFromAgenda(
  blockId: string,
  change: { chapterId?: string | null; endsAt?: Date },
  now = new Date(),
): Promise<void> {
  try {
    const code = await blockLessonCode(blockId);
    if (!code) return;
    const state = await getLessonState(code);
    if (!state || state.status !== "RUNNING") return;
    const patch: Partial<LessonState> = {};
    if (change.chapterId !== undefined) {
      patch.topicChapterId = change.chapterId;
      patch.topicSource = change.chapterId ? "chosen" : null;
      patch.topicSince = change.chapterId ? now.getTime() : null;
    }
    if (change.endsAt && change.endsAt.getTime() !== state.endsAt) {
      patch.endsAt = change.endsAt.getTime();
      patch.plannedEndsAt = change.endsAt.getTime();
    }
    if (Object.keys(patch).length) {
      await patchLessonState(code, patch, now.getTime());
      notifyLessonChanged(code);
    }
  } catch (error) {
    console.error("[aula-lesson] sync dall'agenda non riuscito", error);
  }
}

/** La lezione eliminata dall'agenda mentre è aperta: Aula chiude la sessione e scollega tutti (§5.5). */
export async function endLessonForDeletedBlock(blockId: string, now = new Date()): Promise<void> {
  try {
    const code = await blockLessonCode(blockId);
    if (!code) return;
    const state = await getLessonState(code);
    if (!state || state.status !== "RUNNING") return;
    await markLessonEnded(code, now.getTime());
    notifyLessonChanged(code);
  } catch (error) {
    console.error("[aula-lesson] chiusura per blocco eliminato non riuscita", error);
  }
}

// ── Quiz dentro la lezione (§3.7) ───────────────────────────────────────────

/** La lezione aperta del docente in questo momento (per legarle un quiz), già chiusa se scaduta. */
export async function teacherRunningLesson(teacherUserId: string, companyId: string, now = new Date()) {
  const state = await liveTeacherLesson(teacherUserId, now);
  return state && state.companyId === companyId ? state : null;
}

/**
 * Il quiz appena creato nasce legato alla lezione: `quizCode` nello stato (sale `rev`), invito ai collegati e,
 * se il quiz è su un solo capitolo, quel capitolo vale come «aperto» per l'argomento live.
 */
export async function linkQuizToLesson(
  lesson: LessonState,
  quizCode: string,
  chapterId: string | null,
  now = new Date(),
): Promise<void> {
  const t = now.getTime();
  const [quiz, current] = await Promise.all([getSession(quizCode), getLessonState(lesson.code)]);
  const links = (current ?? lesson).quizLinks ?? [];
  const patch: Partial<LessonState> = {
    quizCode,
    quizLinks: [
      ...links.filter((l) => l.code !== quizCode),
      { code: quizCode, createdAt: quiz?.createdAt ?? t, questionCount: quiz?.questionIds.length ?? 0 },
    ],
  };
  if (chapterId) {
    await markChapterOpened(lesson.code, chapterId, t, lessonTtlSeconds(lesson, t));
    if (lesson.topicSource !== "chosen" && lesson.topicChapterId !== chapterId) {
      Object.assign(patch, { topicChapterId: chapterId, topicSource: "live" as const, topicSince: t });
    }
  }
  await patchLessonState(lesson.code, patch, t);
  notifyLessonChanged(lesson.code);
  inviteConnectedToQuiz(lesson.code, quizCode);
}

/** Quiz chiuso: la lezione torna «Sei in lezione» (sale `rev`). */
export async function unlinkQuizFromLesson(blockId: string, quizCode: string, now = new Date()): Promise<void> {
  try {
    const code = await blockLessonCode(blockId);
    if (!code) return;
    const state = await getLessonState(code);
    if (!state || state.status !== "RUNNING" || state.quizCode !== quizCode) return;
    await patchLessonState(code, { quizCode: null }, now.getTime());
    notifyLessonChanged(code);
  } catch (error) {
    console.error("[aula-lesson] scollegamento del quiz non riuscito", error);
  }
}

/**
 * Risultati del quiz chiuso salvati nello storico (dopo `scheduleAulaHistorySave`): il quiz diventa «fatto» in
 * `quizzesDone` e sale `rev`, così l'app rilegge subito e apre il risultato.
 */
export async function markLessonQuizSaved(blockId: string, quizCode: string, now = new Date()): Promise<void> {
  try {
    const code = await blockLessonCode(blockId);
    if (!code) return;
    const state = await getLessonState(code);
    if (!state || state.status !== "RUNNING") return;
    const links = state.quizLinks ?? [];
    if (!links.some((l) => l.code === quizCode)) return;
    const t = now.getTime();
    await patchLessonState(
      code,
      { quizLinks: links.map((l) => (l.code === quizCode ? { ...l, endedAt: l.endedAt ?? t, saved: true } : l)) },
      t,
    );
    notifyLessonChanged(code);
  } catch (error) {
    console.error("[aula-lesson] quiz salvato non segnato nella lezione", error);
  }
}

// ── Home di Aula ────────────────────────────────────────────────────────────

export type AgendaLessonProposal = {
  blockId: string;
  startsAt: string;
  endsAt: string;
  instructorName: string;
  chapter: { number: number; title: string } | null;
  going: number;
};

/**
 * La lezione dell'agenda da proporre in cima ad Aula (§3.4): da 30' prima dell'inizio fino alla fine, non ancora
 * terminata e non avviata da un altro docente. L'istruttore vede le sue, il titolare tutte, con le sue prima.
 * Fra più lezioni vince quella iniziata (o che inizia) per prima.
 */
export async function agendaLessonProposal(teacher: AulaTeacher, now: Date): Promise<AgendaLessonProposal | null> {
  const blocks = await prisma.autoscuolaInstructorBlock.findMany({
    where: {
      companyId: teacher.companyId,
      reason: THEORY_LESSON_REASON,
      startsAt: { lte: new Date(now.getTime() + ATTENDANCE_LEAD_MS) },
      endsAt: { gt: now },
      aulaEndedAt: null,
      OR: [{ origin: null }, { origin: { not: "aula" } }],
      ...(teacher.isOwner ? {} : { instructor: { userId: teacher.userId } }),
    },
    select: {
      id: true,
      startsAt: true,
      endsAt: true,
      instructor: { select: { name: true, userId: true } },
      chapter: { select: { chapterNumber: true, description: true } },
      _count: { select: { rsvps: true } },
    },
    orderBy: { startsAt: "asc" },
    take: 10,
  });
  const ordered = [...blocks].sort(
    (a, b) => Number(b.instructor.userId === teacher.userId) - Number(a.instructor.userId === teacher.userId),
  );
  for (const b of ordered) {
    const code = await blockLessonCode(b.id);
    if (code) {
      const state = await getLessonState(code);
      // Avviata da un altro docente: non è da proporre a questo.
      if (state && state.status === "RUNNING" && state.teacherUserId !== teacher.userId) continue;
    }
    return {
      blockId: b.id,
      startsAt: b.startsAt.toISOString(),
      endsAt: b.endsAt.toISOString(),
      instructorName: b.instructor.name,
      chapter: b.chapter ? { number: b.chapter.chapterNumber, title: b.chapter.description.trim() } : null,
      going: b._count.rsvps,
    };
  }
  return null;
}

/** `GET lesson/home`: la lezione aperta del docente o, senza, quella dell'agenda da avviare. */
export async function aulaLessonHome(teacher: AulaTeacher, now: Date, tabId?: string) {
  const lesson = await currentLesson(teacher, now, tabId);
  return {
    now: now.toISOString(),
    lesson,
    agenda: lesson ? null : await agendaLessonProposal(teacher, now),
  };
}

export type AulaLessonHome = Awaited<ReturnType<typeof aulaLessonHome>>;

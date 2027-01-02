import { prisma } from "@/db/prisma";
import { theoryLessonEnded, theoryLessonRealEnd } from "@/lib/autoscuole/theory-lesson-ended";
import { parseCovered } from "@/lib/aula/lesson-covered";
import { currentAvatarKey } from "@/lib/images/avatar-variant";
import { getSignedAssetUrl } from "@/lib/storage/r2";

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
/** `aula_checkin` = entrato col QR della lezione (lezioni v2); `aula_qr` = proposta dal quiz in aula. */
export type TheoryAttendanceSource = "manual" | "aula_qr" | "aula_checkin";

/** Dal QR dell'Aula si propone la presenza da 15 minuti prima dell'inizio fino alla fine. */
export const AULA_PROPOSAL_LEAD_MS = 15 * 60 * 1000;

/** Lezioni v2 (D3): le presenze si segnano da 30 minuti prima dell'inizio, mai su una lezione futura. */
export const ATTENDANCE_LEAD_MS = 30 * 60 * 1000;

export function attendanceOpensAt(startsAt: Date): Date {
  return new Date(startsAt.getTime() - ATTENDANCE_LEAD_MS);
}

/** «18:30» nel fuso dell'autoscuola (il server gira in UTC). */
export function formatRomeTime(d: Date): string {
  return d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
}

export function attendanceWindowOpen(startsAt: Date, now: Date): boolean {
  return now.getTime() >= attendanceOpensAt(startsAt).getTime();
}

type Existing = { id: string; studentId: string; status: string };

/**
 * Lezioni v2: appello a differenza. Chi è in `add` diventa `present` (un proposto si conferma),
 * chi è in `remove` si toglie, tutti gli altri restano com'erano: un check-in arrivato mentre il
 * pannello era aperto non si perde più. Se un id sta in entrambi vince `remove`.
 */
export function planAttendanceDiff(existing: Existing[], addIds: string[], removeIds: string[]) {
  const remove = new Set(removeIds);
  const add = new Set(addIds.filter((id) => !remove.has(id)));
  const byStudent = new Map(existing.map((e) => [e.studentId, e]));
  const deleteIds = existing.filter((e) => remove.has(e.studentId)).map((e) => e.id);
  const confirmIds = existing.filter((e) => add.has(e.studentId) && e.status !== "present").map((e) => e.id);
  const createStudentIds = [...add].filter((id) => !byStudent.has(id));
  return { deleteIds, confirmIds, createStudentIds };
}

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

type AttendancePlan = ReturnType<typeof planAttendanceReplace>;

async function applyAttendancePlan(input: {
  companyId: string;
  blockId: string;
  plan: AttendancePlan;
  markedByUserId: string;
  now: Date;
}) {
  const { plan, now } = input;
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
    // Lezioni v2: l'appello è stato fatto, anche se con zero presenti (che non lasciano righe).
    prisma.autoscuolaInstructorBlock.update({ where: { id: input.blockId }, data: { attendanceTakenAt: now } }),
  ]);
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
  await applyAttendancePlan({ ...input, plan, now });
  return plan;
}

/** Lezioni v2: appello a differenza (`add` / `remove`), in una transazione. */
export async function applyTheoryAttendanceDiff(input: {
  companyId: string;
  blockId: string;
  add: string[];
  remove: string[];
  markedByUserId: string;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const add = await keepCompanyStudents(input.companyId, uniq(input.add));
  const existing = await prisma.autoscuolaTheoryAttendance.findMany({
    where: { blockId: input.blockId },
    select: { id: true, studentId: true, status: true },
  });
  const plan = planAttendanceDiff(existing, add, uniq(input.remove));
  await applyAttendancePlan({ ...input, plan, now });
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
  /** Lezioni v2: chi ha detto «ci sarò» (anche chi poi è entrato), in ordine di nome. */
  going: { studentId: string; name: string; firstName: string | null; lastName: string | null }[];
  /** Lezioni v2: avviata in Aula e non ancora finita. */
  live: boolean;
  /** Lezioni v2 (D3): da quando si segnano le presenze (30' prima dell'inizio). */
  opensAt: string;
  /** Lezione passata (fine reale, `theoryLessonEnded`): si mostrano solo i presenti, mai i «ci saranno». */
  ended: boolean;
};

export async function readTheoryLessonAttendance(companyId: string, blockId: string): Promise<TheoryLessonAttendance | null> {
  const block = await prisma.autoscuolaInstructorBlock.findFirst({
    where: { id: blockId, companyId, reason: THEORY_LESSON_REASON },
    select: {
      id: true,
      startsAt: true,
      endsAt: true,
      description: true,
      aulaStartedAt: true,
      aulaEndedAt: true,
      instructor: { select: { id: true, name: true } },
      rsvps: { select: { student: { select: { id: true, name: true, firstName: true, lastName: true } } } },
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
      source: (a.source === "aula_qr" || a.source === "aula_checkin" ? a.source : "manual") as TheoryAttendanceSource,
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
    going: block.rsvps
      .map((r) => ({ studentId: r.student.id, name: personName(r.student), firstName: r.student.firstName, lastName: r.student.lastName }))
      .sort((a, b) => `${a.lastName ?? ""} ${a.firstName ?? a.name}`.localeCompare(`${b.lastName ?? ""} ${b.firstName ?? b.name}`, "it")),
    live: Boolean(block.aulaStartedAt && !block.aulaEndedAt),
    opensAt: attendanceOpensAt(block.startsAt).toISOString(),
    ended: theoryLessonEnded(block),
  };
}

export type TheoryLessonChapter = { id: string; chapterNumber: number; title: string };
export type StudentTheoryLessonAulaQuiz = { sessionId: string; correctCount: number; totalQuestions: number };

export type StudentTheoryLesson = {
  blockId: string;
  startsAt: string;
  endsAt: string;
  description: string | null;
  /** `avatarUrl` (02/01/2027, additivo): la foto firmata del docente, null se non ce l'ha (l'app mostra l'iniziale). */
  instructor: TheoryLessonInstructor;
  /** REG-1009: capitolo della lezione (REG-1006), stessa forma del bootstrap dell'agenda. */
  chapter: TheoryLessonChapter | null;
  /** REG-1009: il quiz in Aula fatto dall'allievo durante la lezione (l'ultimo), se c'è. */
  aulaQuiz: StudentTheoryLessonAulaQuiz | null;
  /**
   * Lezioni v2 (M11-M, §3.9): capitoli e temi trattati, dal più presentato. Ogni capitolo ha i suoi `topics`
   * (temi, dal più presentato; vuoto = solo il capitolo). Lezione mai aperta in Aula: il solo capitolo scelto.
   */
  topics: StudentLessonChapter[];
  /** Lezioni v2 (scheda allievo, 09): come è arrivata la presenza. */
  presence: {
    /** `aula_checkin` = in aula col QR della lezione; `aula_qr` = dal quiz in aula; `manual` = appello. */
    source: "aula_checkin" | "aula_qr" | "manual";
    markedAt: string | null;
    markedBy: { id: string; name: string } | null;
  };
};

export type StudentLessonChapter = {
  chapterId: string;
  chapterNumber: number;
  title: string;
  secs: number;
  slides: number;
  topics: { slug: string; title: string; slides: number }[];
};

const chapterSelect = { select: { id: true, chapterNumber: true, description: true } } as const;

export type TheoryLessonInstructor = { id: string; name: string; avatarUrl: string | null };

const instructorSelect = {
  select: { id: true, name: true, user: { select: { image: true, imageAvatar: true } } },
} as const;

type InstructorRow = { id: string; user: { image: string | null; imageAvatar: string | null } | null };

/** Le foto firmate dei docenti (come `theory-live`): una firma per docente, non per lezione; un errore → iniziale. */
async function instructorAvatars(rows: InstructorRow[]): Promise<Map<string, string | null>> {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out = new Map<string, string | null>();
  await Promise.all(
    [...byId.values()].map(async (r) => {
      const image = r.user?.image ?? null;
      const url = image
        ? await getSignedAssetUrl(currentAvatarKey(image, r.user?.imageAvatar) ?? image).catch(() => null)
        : null;
      out.set(r.id, url);
    }),
  );
  return out;
}

function toChapter(c: { id: string; chapterNumber: number; description: string } | null): TheoryLessonChapter | null {
  return c ? { id: c.id, chapterNumber: c.chapterNumber, title: c.description.trim() } : null;
}

/**
 * REG-1009 — abbina i quiz in Aula (`QuizSession` mode `AULA`, chiusa) dell'allievo alle sue lezioni.
 * La sessione non registra il docente: conta l'orario. Ogni quiz va a UNA sola lezione:
 * 1. quella in cui `startedAt` cade dentro l'orario vero (`startsAt`–`endsAt`); se due si toccano
 *    (es. 10–11 e 11–12, quiz alle 11:00) vince quella iniziata per ultima;
 * 2. solo come ripiego, quella che inizia entro 15 minuti (`AULA_PROPOSAL_LEAD_MS`), la più vicina.
 * Se a una lezione toccano più quiz, l'ultimo.
 */
export function matchAulaQuizzes<L extends { startsAt: Date; endsAt: Date }>(
  lessons: L[],
  sessions: { id: string; startedAt: Date; correctCount: number; totalQuestions: number }[],
): (StudentTheoryLessonAulaQuiz | null)[] {
  const best: ((typeof sessions)[number] | null)[] = lessons.map(() => null);
  for (const s of sessions) {
    const t = s.startedAt.getTime();
    let target = -1;
    // 1. dentro l'orario vero: la lezione iniziata per ultima
    lessons.forEach((l, i) => {
      if (l.startsAt.getTime() <= t && t <= l.endsAt.getTime()) {
        if (target < 0 || l.startsAt.getTime() > lessons[target].startsAt.getTime()) target = i;
      }
    });
    // 2. ripiego: nei 15 minuti prima dell'inizio, la lezione più vicina
    if (target < 0) {
      lessons.forEach((l, i) => {
        const start = l.startsAt.getTime();
        if (start - AULA_PROPOSAL_LEAD_MS <= t && t < start) {
          if (target < 0 || start < lessons[target].startsAt.getTime()) target = i;
        }
      });
    }
    if (target < 0) continue;
    const cur = best[target];
    if (!cur || t > cur.startedAt.getTime()) best[target] = s;
  }
  return best.map((b) => (b ? { sessionId: b.id, correctCount: b.correctCount, totalQuestions: b.totalQuestions } : null));
}

/** Le presenze confermate di un allievo, dalla più recente. */
export async function listStudentTheoryAttendance(companyId: string, studentId: string): Promise<StudentTheoryLesson[]> {
  const rows = await prisma.autoscuolaTheoryAttendance.findMany({
    where: { companyId, studentId, status: "present" },
    select: {
      source: true,
      markedAt: true,
      markedByUserId: true,
      block: {
        select: {
          id: true,
          startsAt: true,
          endsAt: true,
          aulaEndedAt: true,
          description: true,
          instructor: instructorSelect,
          chapter: chapterSelect,
          aulaTopics: true,
        },
      },
    },
    orderBy: { block: { startsAt: "desc" } },
    take: 500,
  });
  const blocks = rows.map((r) => r.block);
  let quizzes: (StudentTheoryLessonAulaQuiz | null)[] = blocks.map(() => null);
  if (blocks.length) {
    const minStart = Math.min(...blocks.map((b) => b.startsAt.getTime())) - AULA_PROPOSAL_LEAD_MS;
    const maxEnd = Math.max(...blocks.map((b) => b.endsAt.getTime()));
    const sessions = await prisma.quizSession.findMany({
      where: {
        companyId,
        studentId,
        mode: "AULA",
        status: "completed",
        startedAt: { gte: new Date(minStart), lte: new Date(maxEnd) },
      },
      select: { id: true, startedAt: true, correctCount: true, totalQuestions: true },
      take: 1000,
    });
    quizzes = matchAulaQuizzes(blocks, sessions);
  }
  const avatars = await instructorAvatars(blocks.map((b) => b.instructor));
  const markerIds = uniq(rows.map((r) => r.markedByUserId ?? ""));
  const markers = markerIds.length
    ? await prisma.user.findMany({ where: { id: { in: markerIds } }, select: { id: true, name: true } })
    : [];
  const markerName = new Map(markers.map((m) => [m.id, m.name]));
  return blocks.map((block, i) => {
    const r = rows[i];
    return {
      blockId: block.id,
      startsAt: block.startsAt.toISOString(),
      // Fine reale: chiusa in Aula prima della fine del blocco → è già «seguita».
      endsAt: theoryLessonRealEnd(block).toISOString(),
      description: block.description,
      instructor: { id: block.instructor.id, name: block.instructor.name, avatarUrl: avatars.get(block.instructor.id) ?? null },
      chapter: toChapter(block.chapter ?? null),
      aulaQuiz: quizzes[i] ?? null,
      topics: lessonChapters(block.aulaTopics, toChapter(block.chapter ?? null)),
      presence: {
        source: (r.source === "aula_checkin" || r.source === "aula_qr" ? r.source : "manual") as StudentTheoryLesson["presence"]["source"],
        markedAt: r.markedAt?.toISOString() ?? null,
        markedBy: r.markedByUserId ? { id: r.markedByUserId, name: markerName.get(r.markedByUserId) ?? "" } : null,
      },
    };
  });
}

/** Dai temi salvati a «Termina»; senza (lezione fuori da Aula) il capitolo scelto, senza temi. */
export function lessonChapters(raw: unknown, chosen: TheoryLessonChapter | null): StudentLessonChapter[] {
  const covered = parseCovered(raw);
  if (covered && covered.length) {
    return covered.map((c) => ({ chapterId: c.chapterId, chapterNumber: c.number, title: c.title, secs: c.secs, slides: c.slides, topics: c.topics }));
  }
  return chosen ? [{ chapterId: chosen.id, chapterNumber: chosen.chapterNumber, title: chosen.title, secs: 0, slides: 0, topics: [] }] : [];
}

/**
 * Scheda allievo (09): quante volte ha detto «ci sarò» e non è venuto, contando SOLO le lezioni finite con un
 * registro (Aula avviata o appello salvato, §3.9): senza registro non si accusa nessuno.
 */
export async function countStudentNoShows(companyId: string, studentId: string, now: Date = new Date()): Promise<number> {
  const rsvps = await prisma.autoscuolaTheoryRsvp.findMany({
    where: {
      companyId,
      studentId,
      block: { endsAt: { lt: now }, OR: [{ aulaStartedAt: { not: null } }, { attendanceTakenAt: { not: null } }] },
    },
    select: { blockId: true },
  });
  if (!rsvps.length) return 0;
  const present = await prisma.autoscuolaTheoryAttendance.count({
    where: { studentId, status: "present", blockId: { in: rsvps.map((r) => r.blockId) } },
  });
  return rsvps.length - present;
}

export const UPCOMING_THEORY_WINDOW_DAYS = 30;
export const UPCOMING_THEORY_LIMIT = 20;

export type UpcomingTheoryLesson = {
  blockId: string;
  startsAt: string;
  endsAt: string;
  description: string | null;
  /** `avatarUrl` (02/01/2027, additivo): come nelle lezioni seguite. */
  instructor: TheoryLessonInstructor;
  chapter: TheoryLessonChapter | null;
  /** Il blocco non ha ancora un luogo: sempre null finché non arriva `locationId`. */
  location: { id: string; name: string } | null;
  /** Lezioni v2: l'allievo ha detto «ci sarò». */
  going: boolean;
  /** Lezioni v2 (§3.10): l'argomento è tra i capitoli che l'allievo deve rinforzare. */
  recommended: boolean;
  /** Lezioni v2: avviata in Aula e non ancora finita (in elenco «in corso», senza «ci sarò»). */
  live: boolean;
};

/** §3.10: un capitolo è «da rinforzare» con almeno 20 risposte e meno del 75% giuste; i primi 3. */
export const WEAK_CHAPTER_MIN_ANSWERS = 20;
export const WEAK_CHAPTER_MAX_RATE = 0.75;
export const WEAK_CHAPTER_LIMIT = 3;

export function pickWeakChapters(rows: { chapterId: string; answered: number; correct: number }[]): string[] {
  return rows
    .filter((r) => r.answered >= WEAK_CHAPTER_MIN_ANSWERS && r.correct / r.answered < WEAK_CHAPTER_MAX_RATE)
    .sort((a, b) => a.correct / a.answered - b.correct / b.answered)
    .slice(0, WEAK_CHAPTER_LIMIT)
    .map((r) => r.chapterId);
}

async function weakChapterIds(companyId: string, studentId: string): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ chapterId: string; answered: bigint; correct: bigint }[]>`
    SELECT q."chapterId" AS "chapterId", COUNT(*) AS answered, COUNT(*) FILTER (WHERE s."timesCorrect" > 0) AS correct
    FROM "QuizStudentQuestionStat" s
    JOIN "QuizQuestion" q ON q.id = s."questionId"
    WHERE s."companyId" = ${companyId}::uuid AND s."studentId" = ${studentId}::uuid AND q."retiredAt" IS NULL
    GROUP BY q."chapterId"`;
  return pickWeakChapters(rows.map((r) => ({ chapterId: r.chapterId, answered: Number(r.answered), correct: Number(r.correct) })));
}

/**
 * REG-1009 — le prossime lezioni teoriche dell'autoscuola (intera, non la sede): in corso o che
 * iniziano entro 30 giorni, dalla più vicina, massimo 20.
 */
export async function listUpcomingTheoryLessons(
  companyId: string,
  now: Date = new Date(),
  studentId?: string,
): Promise<UpcomingTheoryLesson[]> {
  const until = new Date(now.getTime() + UPCOMING_THEORY_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const blocks = await prisma.autoscuolaInstructorBlock.findMany({
    // Chiusa in Aula = finita, anche se il blocco in agenda dura ancora (minimo 15'): non è più «in programma».
    where: { companyId, reason: THEORY_LESSON_REASON, aulaEndedAt: null, endsAt: { gte: now }, startsAt: { lte: until } },
    select: {
      id: true,
      startsAt: true,
      endsAt: true,
      description: true,
      aulaStartedAt: true,
      aulaEndedAt: true,
      instructor: instructorSelect,
      chapter: chapterSelect,
    },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: UPCOMING_THEORY_LIMIT,
  });
  const [rsvps, weak] = studentId && blocks.length
    ? await Promise.all([
        prisma.autoscuolaTheoryRsvp.findMany({
          where: { studentId, blockId: { in: blocks.map((b) => b.id) } },
          select: { blockId: true },
        }),
        weakChapterIds(companyId, studentId).catch(() => [] as string[]),
      ])
    : [[], [] as string[]];
  const going = new Set(rsvps.map((r) => r.blockId));
  const weakSet = new Set(weak);
  const avatars = await instructorAvatars(blocks.map((b) => b.instructor));
  return blocks.map((b) => ({
    blockId: b.id,
    startsAt: b.startsAt.toISOString(),
    endsAt: b.endsAt.toISOString(),
    description: b.description,
    instructor: { id: b.instructor.id, name: b.instructor.name, avatarUrl: avatars.get(b.instructor.id) ?? null },
    chapter: toChapter(b.chapter ?? null),
    location: null,
    going: going.has(b.id),
    recommended: Boolean(b.chapter && weakSet.has(b.chapter.id)),
    live: Boolean(b.aulaStartedAt && !b.aulaEndedAt),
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

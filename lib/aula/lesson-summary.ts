import "server-only";

import { prisma } from "@/db/prisma";
import { THEORY_LESSON_REASON } from "@/lib/autoscuole/theory-attendance";
import { chapterById } from "@/lib/aula/lesson-live";
import { readLessonExtras, readLessonSlides, type LessonState, type TopicSource } from "@/lib/aula/lesson-state";

/**
 * «Lezione finita» (anteprime 05-lezione-finita-v3 e -senza-quiz). Si calcola dai dati che restano dopo la
 * chiusura: blocco dell'agenda, presenze, quiz salvati con `blockId`, e in Redis (2 h) secondi e slide.
 * Il calcolo vero è puro (`buildLessonSummary`), così si prova senza DB.
 */

export type SummaryChapter = {
  chapterId: string;
  number: number;
  title: string;
  secs: number;
  /** Slide della presentazione del capitolo mostrate in lezione. */
  slides: number;
  /** Domande dei quiz su questo capitolo e % di risposte giuste; null = nessun quiz. */
  quiz: { questions: number; correctPct: number } | null;
};

export type LessonSummary = {
  code: string;
  blockId: string;
  instructorName: string | null;
  /** Inizio in agenda (o l'avvio) e fine scritta: «18:00–19:34». */
  lessonStartsAt: string;
  startedAt: string;
  endedAt: string;
  endsAt: string;
  presentCount: number;
  /** Secondi dall'avvio alla fine. */
  durationSecs: number;
  slidesPresented: number;
  topic: { chapterId: string; number: number; title: string; source: TopicSource } | null;
  chapters: SummaryChapter[];
  /** null = nessun quiz in lezione: «Lezione finita» mostra durata e slide al posto dei quiz. */
  quizzes: {
    count: number;
    correctPct: number;
    best: { studentId: string; name: string; correct: number; total: number }[];
  } | null;
  /** Prossima lezione di teoria dell'autoscuola, coi «ci saranno» (solo senza quiz). */
  nextLesson: {
    blockId: string;
    startsAt: string;
    chapter: { number: number; title: string } | null;
    instructorName: string | null;
    going: number;
  } | null;
};

export type SummaryQuizRow = {
  studentId: string;
  chapterId: string | null;
  startedAt: Date;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
};

type ChapterInfo = { id: string; number: number; title: string };

const pct = (correct: number, answered: number) => (answered > 0 ? Math.round((correct / answered) * 100) : 0);

/** Riepilogo puro: capitoli in ordine di tempo, quiz per capitolo, i migliori 3 per risposte giuste. */
export function buildLessonSummary(input: {
  base: Omit<LessonSummary, "chapters" | "quizzes" | "slidesPresented" | "durationSecs" | "nextLesson">;
  chapterSecs: Record<string, number>;
  chapterFirst: Record<string, number>;
  slides: { path: string; slide: number }[];
  quizRows: SummaryQuizRow[];
  chapters: Map<string, ChapterInfo>;
  chapterIdByNumber: Map<number, string>;
  studentNames: Map<string, string>;
  nextLesson: LessonSummary["nextLesson"];
}): LessonSummary {
  const { base } = input;

  // Slide per capitolo: `/presenta/{n}#k`; le presentazioni tue contano solo nel totale.
  const slidesByChapter = new Map<string, number>();
  for (const s of input.slides) {
    const m = s.path.match(/^\/presenta\/(\d+)/);
    const id = m ? input.chapterIdByNumber.get(Number(m[1])) : undefined;
    if (id) slidesByChapter.set(id, (slidesByChapter.get(id) ?? 0) + 1);
  }

  // Un quiz in classe = le righe con lo stesso inizio (una per allievo).
  const quizKeys = new Map<string, { chapterId: string | null; questions: number }>();
  for (const r of input.quizRows) {
    const key = `${r.startedAt.getTime()}|${r.chapterId ?? ""}`;
    const prev = quizKeys.get(key);
    quizKeys.set(key, { chapterId: r.chapterId, questions: Math.max(prev?.questions ?? 0, r.totalQuestions) });
  }
  const quizByChapter = new Map<string, { questions: number; correct: number; answered: number; first: number }>();
  for (const q of quizKeys.values()) {
    if (!q.chapterId) continue;
    const cur = quizByChapter.get(q.chapterId) ?? { questions: 0, correct: 0, answered: 0, first: Infinity };
    cur.questions += q.questions;
    quizByChapter.set(q.chapterId, cur);
  }
  for (const r of input.quizRows) {
    if (!r.chapterId) continue;
    const cur = quizByChapter.get(r.chapterId);
    if (!cur) continue;
    cur.correct += r.correctCount;
    cur.answered += r.correctCount + r.wrongCount;
    cur.first = Math.min(cur.first, r.startedAt.getTime());
  }

  const ids = new Set<string>([...Object.keys(input.chapterSecs), ...slidesByChapter.keys(), ...quizByChapter.keys()]);
  const firstAt = (id: string) => Math.min(input.chapterFirst[id] ?? Infinity, quizByChapter.get(id)?.first ?? Infinity);
  const chapters: SummaryChapter[] = [...ids]
    .map((id) => {
      const c = input.chapters.get(id);
      if (!c) return null;
      const q = quizByChapter.get(id);
      return {
        chapterId: id,
        number: c.number,
        title: c.title,
        secs: input.chapterSecs[id] ?? 0,
        slides: slidesByChapter.get(id) ?? 0,
        quiz: q ? { questions: q.questions, correctPct: pct(q.correct, q.answered) } : null,
      };
    })
    .filter((c): c is SummaryChapter => c !== null)
    .sort((a, b) => firstAt(a.chapterId) - firstAt(b.chapterId) || a.number - b.number);

  let quizzes: LessonSummary["quizzes"] = null;
  if (quizKeys.size > 0) {
    const byStudent = new Map<string, { correct: number; total: number }>();
    let correct = 0;
    let answered = 0;
    for (const r of input.quizRows) {
      const s = byStudent.get(r.studentId) ?? { correct: 0, total: 0 };
      s.correct += r.correctCount;
      s.total += r.totalQuestions;
      byStudent.set(r.studentId, s);
      correct += r.correctCount;
      answered += r.correctCount + r.wrongCount;
    }
    const best = [...byStudent.entries()]
      .filter(([, s]) => s.correct > 0)
      .sort((a, b) => b[1].correct - a[1].correct || a[1].total - b[1].total)
      .slice(0, 3)
      .map(([studentId, s]) => ({ studentId, name: input.studentNames.get(studentId) ?? "Allievo", ...s }));
    quizzes = { count: quizKeys.size, correctPct: pct(correct, answered), best };
  }

  const durationSecs = Math.max(0, Math.round((new Date(base.endedAt).getTime() - new Date(base.startedAt).getTime()) / 1000));
  return {
    ...base,
    durationSecs,
    slidesPresented: input.slides.length,
    chapters,
    quizzes,
    nextLesson: quizzes ? null : input.nextLesson,
  };
}

const shortName = (u: { name: string; firstName: string | null; lastName: string | null }) => {
  const first = u.firstName?.trim();
  const last = u.lastName?.trim();
  if (first && last) return `${first} ${last[0].toUpperCase()}.`;
  if (first) return first;
  const parts = (u.name && u.name !== "NO_NAME" ? u.name : "Allievo").trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
};

/** Riepilogo di una lezione chiusa (o che si sta chiudendo), dai dati salvati. */
export async function loadLessonSummary(state: LessonState, endedAt: Date): Promise<LessonSummary> {
  const [extras, slides, block, presentCount, quizRows] = await Promise.all([
    readLessonExtras(state.code),
    readLessonSlides(state.code),
    prisma.autoscuolaInstructorBlock.findUnique({
      where: { id: state.blockId },
      select: { endsAt: true, aulaStartedAt: true, instructor: { select: { name: true } } },
    }),
    prisma.autoscuolaTheoryAttendance.count({ where: { blockId: state.blockId, status: "present" } }),
    prisma.quizSession.findMany({
      where: { blockId: state.blockId, mode: "AULA", studentId: { not: null } },
      select: {
        studentId: true,
        chapterId: true,
        startedAt: true,
        totalQuestions: true,
        correctCount: true,
        wrongCount: true,
      },
    }),
  ]);

  const rows: SummaryQuizRow[] = quizRows
    .filter((r) => r.studentId)
    .map((r) => ({ ...r, studentId: r.studentId as string }));

  // Capitoli toccati: secondi, slide dei capitoli, quiz.
  const numbers = new Set<number>();
  for (const s of slides) {
    const m = s.path.match(/^\/presenta\/(\d+)/);
    if (m) numbers.add(Number(m[1]));
  }
  const ids = new Set<string>([
    ...Object.keys(extras.chapterSecs),
    ...rows.map((r) => r.chapterId).filter((x): x is string => !!x),
    ...(state.topicChapterId ? [state.topicChapterId] : []),
  ]);
  const [byId, byNumber] = await Promise.all([
    prisma.quizChapter.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, chapterNumber: true, description: true },
    }),
    numbers.size
      ? prisma.quizChapter.findMany({
          where: { chapterNumber: { in: [...numbers] } },
          select: { id: true, chapterNumber: true, description: true },
        })
      : Promise.resolve([] as { id: string; chapterNumber: number; description: string }[]),
  ]);
  const chapters = new Map<string, ChapterInfo>();
  const chapterIdByNumber = new Map<number, string>();
  for (const c of [...byId, ...byNumber]) {
    chapters.set(c.id, { id: c.id, number: c.chapterNumber, title: c.description.trim() });
  }
  for (const c of byNumber) chapterIdByNumber.set(c.chapterNumber, c.id);

  const studentIds = [...new Set(rows.map((r) => r.studentId))];
  const users = studentIds.length
    ? await prisma.user.findMany({
        where: { id: { in: studentIds } },
        select: { id: true, name: true, firstName: true, lastName: true },
      })
    : [];
  const studentNames = new Map(users.map((u) => [u.id, shortName(u)]));

  const next = rows.length
    ? null
    : await prisma.autoscuolaInstructorBlock.findFirst({
        where: {
          companyId: state.companyId,
          reason: THEORY_LESSON_REASON,
          startsAt: { gt: endedAt },
          id: { not: state.blockId },
        },
        orderBy: { startsAt: "asc" },
        select: {
          id: true,
          startsAt: true,
          instructor: { select: { name: true } },
          chapter: { select: { chapterNumber: true, description: true } },
          _count: { select: { rsvps: true } },
        },
      });

  const topicInfo = state.topicChapterId ? await chapterById(state.topicChapterId) : null;
  const startedAt = new Date(state.startedAt);
  return buildLessonSummary({
    base: {
      code: state.code,
      blockId: state.blockId,
      instructorName: state.instructorName ?? block?.instructor?.name ?? null,
      lessonStartsAt: new Date(state.lessonStartsAt ?? state.startedAt).toISOString(),
      startedAt: startedAt.toISOString(),
      endedAt: endedAt.toISOString(),
      endsAt: (block?.endsAt ?? new Date(state.endsAt)).toISOString(),
      presentCount,
      topic: topicInfo
        ? {
            chapterId: topicInfo.id,
            number: topicInfo.number,
            title: topicInfo.title,
            source: state.topicSource ?? "live",
          }
        : null,
    },
    chapterSecs: extras.chapterSecs,
    chapterFirst: extras.chapterFirst,
    slides,
    quizRows: rows,
    chapters,
    chapterIdByNumber,
    studentNames,
    nextLesson: next
      ? {
          blockId: next.id,
          startsAt: next.startsAt.toISOString(),
          chapter: next.chapter ? { number: next.chapter.chapterNumber, title: next.chapter.description.trim() } : null,
          instructorName: next.instructor?.name ?? null,
          going: next._count.rsvps,
        }
      : null,
  });
}

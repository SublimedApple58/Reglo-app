/* eslint-disable @typescript-eslint/no-explicit-any -- Prisma finto in memoria: argomenti liberi */
/**
 * REG-1008 — le prove di quiz abbandonate a metà non contano.
 * Contatori per domanda (`quizStudentQuestionStat`), storico e progressi
 * salgono SOLO quando una prova si chiude `completed`: consegnata/finita con
 * `completeQuiz` o chiusa per troppi errori da `answerQuiz`. Abbandonate e
 * lasciate a metà non contano da nessuna parte.
 *
 * Il flusso gira su un Prisma finto in memoria (sessioni, risposte,
 * contatori), con transazioni e update condizionati come quelli veri.
 */

const C = "c1";
const S = "s1";
const CH = "00000000-0000-4000-8000-000000000c01";
const SCHEDA_ID = "00000000-0000-4000-8000-0000000005c1";
const Q = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const QIDS = [1, 2, 3, 4, 5, 6, 7, 8].map(Q);

type Row = Record<string, any>;
const db = {
  sessions: [] as Row[],
  answers: [] as Row[],
  stats: [] as Row[],
  seq: 0,
  clock: 0,
};

const now = () => new Date(Date.UTC(2026, 11, 28, 10, 0, db.clock++));
const nextId = () => `00000000-0000-4000-8000-${String(900000 + ++db.seq).padStart(12, "0")}`;

function applyData(row: Row, data: Row) {
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === "object" && "increment" in v) row[k] = (row[k] ?? 0) + v.increment;
    else row[k] = v;
  }
}
const matches = (row: Row, where: Row) =>
  Object.entries(where).every(([k, v]) => {
    if (v && typeof v === "object" && !(v instanceof Date)) {
      if ("not" in v) return row[k] !== v.not;
      if ("in" in v) return v.in.includes(row[k]);
      return true; // filtri su relazioni (es. question.retiredAt): sempre veri qui
    }
    return row[k] === v;
  });

const fake: any = {
  quizSession: {
    findUnique: async ({ where }: any) => {
      const s = db.sessions.find((r) => r.id === where.id);
      return s ? { ...s } : null;
    },
    findUniqueOrThrow: async ({ where }: any) => ({ ...db.sessions.find((r) => r.id === where.id)! }),
    findFirst: async ({ where, include }: any) => {
      const s = db.sessions.find((r) => matches(r, where));
      if (!s) return null;
      return include?.answers ? { ...s, answers: db.answers.filter((a) => a.sessionId === s.id) } : { ...s };
    },
    findMany: async ({ where }: any) =>
      db.sessions
        .filter((r) => matches(r, where))
        .sort((a, b) => b.startedAt - a.startedAt)
        .map((s) => ({
          ...s,
          topic: null,
          chapter: s.chapterId ? { id: s.chapterId, chapterNumber: 1 } : null,
        })),
    create: async ({ data }: any) => {
      const row = {
        id: nextId(),
        status: "in_progress",
        passed: null,
        correctCount: 0,
        wrongCount: 0,
        completedAt: null,
        chapterId: null,
        schedaId: null,
        startedAt: now(),
        ...data,
      };
      db.sessions.push(row);
      return { ...row };
    },
    update: async ({ where, data }: any) => {
      const s = db.sessions.find((r) => r.id === where.id)!;
      applyData(s, data);
      return { ...s };
    },
    updateMany: async ({ where, data }: any) => {
      const rows = db.sessions.filter((r) => matches(r, where));
      rows.forEach((r) => applyData(r, data));
      return { count: rows.length };
    },
  },
  quizAnswer: {
    findFirst: async ({ where }: any) =>
      db.answers
        .filter((a) => matches(a, where))
        .sort((a, b) => b.answeredAt - a.answeredAt)[0] ?? null,
    findMany: async ({ where }: any) =>
      db.answers.filter((a) => matches(a, where)).sort((a, b) => b.answeredAt - a.answeredAt),
    create: async ({ data }: any) => {
      const row = { id: nextId(), answeredAt: now(), ...data };
      db.answers.push(row);
      return row;
    },
    update: async ({ where, data }: any) => {
      const a = db.answers.find((r) => r.id === where.id)!;
      applyData(a, data);
      return a;
    },
  },
  quizStudentQuestionStat: {
    upsert: async ({ where, create, update }: any) => {
      const k = where.companyId_studentId_questionId;
      const row = db.stats.find(
        (r) => r.companyId === k.companyId && r.studentId === k.studentId && r.questionId === k.questionId,
      );
      if (row) applyData(row, update);
      else db.stats.push({ ...create });
      return null;
    },
    findMany: async ({ where }: any) =>
      db.stats
        .filter((r) => r.studentId === where.studentId && r.companyId === where.companyId)
        .map((r) => ({ ...r, question: { chapterId: CH } })),
    updateMany: async () => {
      throw new Error("REG-1008: answerQuiz non scrive più i contatori");
    },
  },
  quizQuestion: {
    // Tutte le domande hanno risposta giusta «vero».
    findUnique: async ({ where }: any) => ({
      id: where.id,
      correctAnswer: true,
      hint: null,
      argumentId: null,
      chapterId: CH,
    }),
    findMany: async ({ where }: any) =>
      (where.id?.in ?? QIDS).map((id: string) => ({
        id,
        questionText: "Domanda",
        imageKey: null,
        correctAnswer: true,
        chapter: { chapterNumber: 1 },
        hint: null,
      })),
  },
  quizChapter: {
    findMany: async () => [{ id: CH, chapterNumber: 1, description: "Capitolo", _count: { questions: 8 } }],
  },
  quizScheda: {
    findUnique: async () => ({
      id: SCHEDA_ID,
      type: "CHAPTER",
      chapterId: CH,
      setId: null,
      questionIds: QIDS,
      totalQuestions: QIDS.length,
      schedaNumber: 1,
      chapter: { id: CH, chapterNumber: 1, description: "Capitolo" },
    }),
  },
  $transaction: async (fn: any) => fn(fake),
};

jest.mock("@/db/prisma", () => ({ prisma: fake }));
jest.mock("@/lib/autoscuole/fascicolo/app-block", () => ({
  assertStudentAppNotBlocked: jest.fn(async () => undefined),
}));
jest.mock("@/lib/storage/r2", () => ({ getSignedAssetUrl: jest.fn(async (k: string) => `https://cdn/${k}`) }));
jest.mock("@/lib/autoscuole/quiz-theory-service", () => ({
  theoryTopicsForQuestions: jest.fn(async () => new Map()),
  topicQuizPool: jest.fn(),
}));
jest.mock("@/lib/autoscuole/cache", () => ({
  AUTOSCUOLE_CACHE_SEGMENTS: { QUIZ: "quiz" },
  buildAutoscuoleCacheKey: jest.fn(async () => "k"),
  hashCacheInput: jest.fn(() => "h"),
  invalidateAutoscuoleCache: jest.fn(async () => undefined),
  readAutoscuoleCache: jest.fn(async () => null),
  writeAutoscuoleCache: jest.fn(async () => undefined),
}));

import { invalidateAutoscuoleCache } from "@/lib/autoscuole/cache";
import {
  abandonQuiz,
  answerQuiz,
  completeQuiz,
  quizStudentStats,
  startChapterScheda,
} from "@/lib/autoscuole/quiz-service";

const student = { companyId: C, studentId: S };

/** Sessione di prova direttamente nel DB finto (come la crea `startQuiz`). */
function seedSession(mode: string, questionIds = QIDS, extra: Row = {}) {
  const row = {
    id: nextId(),
    companyId: C,
    studentId: S,
    stationId: null,
    mode,
    status: "in_progress",
    passed: null,
    correctCount: 0,
    wrongCount: 0,
    totalQuestions: questionIds.length,
    questionIds,
    chapterId: null,
    schedaId: null,
    completedAt: null,
    startedAt: now(),
    ...extra,
  };
  db.sessions.push(row);
  return row.id as string;
}

const answer = (sessionId: string, n: number, value: boolean, opts?: { allowChange?: boolean }) =>
  answerQuiz(student, { sessionId, questionId: Q(n), answer: value }, opts);

const stat = (n: number) => db.stats.find((r) => r.questionId === Q(n));
const recentIds = async () => ((await quizStudentStats(student)) as any).recentSessions.map((s: any) => s.id);

beforeEach(() => {
  db.sessions.length = 0;
  db.answers.length = 0;
  db.stats.length = 0;
  (invalidateAutoscuoleCache as jest.Mock).mockClear();
});

describe("REG-1008: le prove abbandonate non contano", () => {
  it("1. esercitazione con 5 risposte poi abbandonata: contatori fermi, non nello storico", async () => {
    const id = seedSession("CHAPTER", QIDS, { chapterId: CH });
    for (const n of [1, 2, 3, 4, 5]) await answer(id, n, n % 2 === 0);
    expect(db.stats).toHaveLength(0);
    // Le risposte e i conti della sessione restano come prima.
    expect(db.answers).toHaveLength(5);
    expect(db.sessions[0]).toMatchObject({ correctCount: 2, wrongCount: 3 });
    // Nessuna invalidazione a ogni risposta.
    expect(invalidateAutoscuoleCache).not.toHaveBeenCalled();

    await abandonQuiz(student, { sessionId: id });
    expect(db.stats).toHaveLength(0);
    expect(await recentIds()).toEqual([]);
    expect(((await quizStudentStats(student)) as any).totalSessions).toBe(0);
  });

  it("2. esercitazione finita: contatori +1 per domanda, nello storico col capitolo", async () => {
    const before = { companyId: C, studentId: S, questionId: Q(1), timesAnswered: 2, timesCorrect: 1, lastAnsweredAt: new Date(0) };
    db.stats.push(before);
    const id = seedSession("CHAPTER", QIDS, { chapterId: CH });
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) await answer(id, n, n !== 3);
    expect(db.stats).toHaveLength(1); // ancora niente durante la prova

    const res = await completeQuiz(student, { sessionId: id });
    expect(res).toMatchObject({ sessionId: id, correctCount: 7, wrongCount: 1, totalQuestions: 8, passed: null });
    expect(db.stats).toHaveLength(8);
    expect(stat(1)).toMatchObject({ timesAnswered: 3, timesCorrect: 2 });
    expect(stat(3)).toMatchObject({ timesAnswered: 1, timesCorrect: 0 });
    expect(stat(4)).toMatchObject({ timesAnswered: 1, timesCorrect: 1 });
    expect(stat(4)!.lastAnsweredAt).toEqual(db.answers.find((a) => a.questionId === Q(4))!.answeredAt);
    expect(invalidateAutoscuoleCache).toHaveBeenCalledTimes(1);

    const stats = (await quizStudentStats(student)) as any;
    expect(stats.totalSessions).toBe(1);
    expect(stats.recentSessions[0]).toMatchObject({ id, mode: "CHAPTER", chapter: { id: CH, chapterNumber: 1 } });
  });

  it("3. scheda di capitolo chiusa per 4 errori: auto_failed, contatori delle risposte date, nello storico", async () => {
    const { sessionId } = await startChapterScheda(student, { schedaId: SCHEDA_ID });
    await answer(sessionId, 1, true);
    for (const n of [2, 3, 4]) {
      const r = await answer(sessionId, n, false);
      expect(r.sessionStatus).toBe("in_progress");
    }
    expect(db.stats).toHaveLength(0);
    const last = await answer(sessionId, 5, false);
    expect(last).toMatchObject({ sessionStatus: "auto_failed", wrongCount: 4, correctCount: 1, isCorrect: false });

    expect(db.sessions[0]).toMatchObject({ status: "completed", passed: false });
    expect(db.stats.map((r) => r.questionId).sort()).toEqual([1, 2, 3, 4, 5].map(Q));
    expect(stat(1)).toMatchObject({ timesAnswered: 1, timesCorrect: 1 });
    expect(stat(5)).toMatchObject({ timesAnswered: 1, timesCorrect: 0 });
    expect(invalidateAutoscuoleCache).toHaveBeenCalledTimes(1);

    const stats = (await quizStudentStats(student)) as any;
    expect(stats.recentSessions[0]).toMatchObject({ id: sessionId, mode: "SCHEDA", passed: false, chapter: { id: CH, chapterNumber: 1 } });
  });

  it("4. scheda lasciata a metà: non conta; ripresa e finita conta tutte le risposte, anche quelle di prima", async () => {
    const first = await startChapterScheda(student, { schedaId: SCHEDA_ID });
    for (const n of [1, 2, 3]) await answer(first.sessionId, n, true);
    expect(db.stats).toHaveLength(0);
    expect(await recentIds()).toEqual([]);
    expect(db.sessions[0].status).toBe("in_progress"); // summarizeSchede la dà «in corso»

    const resumed = await startChapterScheda(student, { schedaId: SCHEDA_ID });
    expect(resumed).toMatchObject({ sessionId: first.sessionId, resuming: true, correctCount: 3 });
    for (const n of [4, 5, 6, 7, 8]) await answer(first.sessionId, n, true);
    await completeQuiz(student, { sessionId: first.sessionId });

    expect(db.stats).toHaveLength(8);
    expect(db.stats.every((r) => r.timesAnswered === 1 && r.timesCorrect === 1)).toBe(true);
    expect(await recentIds()).toEqual([first.sessionId]);
  });

  it("5. «Ricomincia»: abandon della scheda a metà e nuova sessione vuota; la vecchia non conta", async () => {
    const first = await startChapterScheda(student, { schedaId: SCHEDA_ID });
    for (const n of [1, 2]) await answer(first.sessionId, n, false);
    await abandonQuiz(student, { sessionId: first.sessionId });

    const again = await startChapterScheda(student, { schedaId: SCHEDA_ID });
    expect(again.sessionId).not.toBe(first.sessionId);
    expect(again).toMatchObject({ resuming: false, correctCount: 0, wrongCount: 0 });
    expect((again.questions as any[]).every((q) => q.answered === null)).toBe(true);

    await answer(again.sessionId, 1, true);
    await completeQuiz(student, { sessionId: again.sessionId });
    expect(db.stats).toHaveLength(1);
    expect(stat(1)).toMatchObject({ timesAnswered: 1, timesCorrect: 1 });
    expect(stat(2)).toBeUndefined();
    expect(await recentIds()).toEqual([again.sessionId]);
  });

  it("6. sala quiz, esame con allowChange: risposta cambiata due volte, una riga per domanda con l'ultimo esito", async () => {
    const id = seedSession("EXAM", [Q(1), Q(2)]);
    await answer(id, 1, true, { allowChange: true });
    await answer(id, 1, false, { allowChange: true });
    await answer(id, 1, true, { allowChange: true });
    await answer(id, 2, false, { allowChange: true });
    await answer(id, 2, true, { allowChange: true });
    await answer(id, 2, false, { allowChange: true });
    expect(db.stats).toHaveLength(0);
    expect(db.answers).toHaveLength(2);

    await completeQuiz(student, { sessionId: id });
    expect(db.stats).toHaveLength(2);
    expect(stat(1)).toMatchObject({ timesAnswered: 1, timesCorrect: 1 });
    expect(stat(2)).toMatchObject({ timesAnswered: 1, timesCorrect: 0 });
  });

  it("6b. risposta ridata alla stessa domanda senza allowChange: conta l'ultima, una volta", async () => {
    const id = seedSession("REVIEW", [Q(1)]);
    await answer(id, 1, false);
    await answer(id, 1, true);
    await completeQuiz(student, { sessionId: id });
    expect(db.stats).toEqual([expect.objectContaining({ questionId: Q(1), timesAnswered: 1, timesCorrect: 1 })]);
  });

  it("7. doppia consegna contemporanea: ne passa una, contatori una volta sola", async () => {
    const id = seedSession("CHAPTER", [Q(1), Q(2)], { chapterId: CH });
    await answer(id, 1, true);
    await answer(id, 2, true);

    const results = await Promise.allSettled([
      completeQuiz(student, { sessionId: id }),
      completeQuiz(student, { sessionId: id }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason.message).toBe("Sessione già completata.");
    expect(db.stats.map((r) => r.timesAnswered)).toEqual([1, 1]);
  });

  it("consegna di una sessione già chiusa: «Sessione già completata.» e nessun conteggio", async () => {
    const id = seedSession("CHAPTER", [Q(1)], { chapterId: CH });
    await answer(id, 1, true);
    await completeQuiz(student, { sessionId: id });
    await expect(completeQuiz(student, { sessionId: id })).rejects.toThrow("Sessione già completata.");
    expect(stat(1)).toMatchObject({ timesAnswered: 1 });
  });

  it("esame app con 4 errori: auto_failed e contatori una volta", async () => {
    const id = seedSession("EXAM", QIDS);
    for (const n of [1, 2, 3]) await answer(id, n, false);
    const r = await answer(id, 4, false);
    expect(r.sessionStatus).toBe("auto_failed");
    expect(db.stats).toHaveLength(4);
    await expect(completeQuiz(student, { sessionId: id })).rejects.toThrow("Sessione già completata.");
    expect(db.stats.every((s) => s.timesAnswered === 1)).toBe(true);
  });

  it("sala quiz anonima: niente contatori neanche alla consegna", async () => {
    const id = seedSession("CHAPTER", [Q(1)], { studentId: null, stationId: "st1" });
    const anon = { companyId: C, studentId: null, stationId: "st1" };
    await answerQuiz(anon, { sessionId: id, questionId: Q(1), answer: true });
    await completeQuiz(anon, { sessionId: id });
    expect(db.stats).toHaveLength(0);
    expect(invalidateAutoscuoleCache).not.toHaveBeenCalled();
  });

  it("storico e prontezza contano solo gli esami completed, non quelli a metà", async () => {
    seedSession("EXAM", QIDS); // a metà
    seedSession("EXAM", QIDS, { status: "abandoned" });
    seedSession("EXAM", QIDS, { status: "completed", passed: true, completedAt: now() });
    const stats = (await quizStudentStats(student)) as any;
    expect(stats.totalSessions).toBe(1);
    expect(stats.examsPassed).toBe(1);
    expect(stats.recentSessions[0]).toMatchObject({ mode: "EXAM", chapter: null });
  });
});

/* eslint-disable @typescript-eslint/no-explicit-any -- mock di Prisma: argomenti liberi */
/**
 * REG-978 fase 7 — quiz di un tema (modalità TOPIC) e ordine di studio.
 *  - le domande sono quelle dei codici del tema, mai le ritirate;
 *  - un tema che l'autoscuola non vede non parte;
 *  - la sessione salva tema e argomento; funziona anche da anonimi in sala.
 */

const TOPIC = "00000000-0000-4000-8000-0000000000a1";
const CH2 = "00000000-0000-4000-8000-000000000c02";
const Q = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Call = { model: string; op: string; args: Record<string, any> };
const calls: Call[] = [];
let topicRow: Record<string, unknown> | null = null;

jest.mock("@/lib/autoscuole/fascicolo/app-block", () => ({
  assertStudentAppNotBlocked: jest.fn(async () => undefined),
}));
jest.mock("@/lib/storage/r2", () => ({ getSignedAssetUrl: jest.fn(async (k: string) => `https://cdn/${k}`) }));
jest.mock("@/lib/autoscuole/cache", () => ({
  AUTOSCUOLE_CACHE_SEGMENTS: { QUIZ: "quiz" },
  buildAutoscuoleCacheKey: jest.fn(),
  hashCacheInput: jest.fn(),
  invalidateAutoscuoleCache: jest.fn(),
  readAutoscuoleCache: jest.fn(),
  writeAutoscuoleCache: jest.fn(),
}));
jest.mock("@/db/prisma", () => {
  const handlers: Record<string, Record<string, (args: any) => unknown>> = {
    quizTheoryTopic: { findFirst: () => topicRow },
    quizStudentQuestionStat: {
      findMany: () => [{ questionId: Q(2), timesAnswered: 2, timesCorrect: 2 }],
    },
    quizQuestion: {
      findMany: (args: any) =>
        args.select?.id && !args.select?.questionText
          ? [{ id: Q(1) }, { id: Q(2) }, { id: Q(3) }]
          : [Q(1), Q(2), Q(3)].map((id) => ({
              id,
              questionText: "Domanda",
              imageKey: null,
              correctAnswer: true,
              chapter: { chapterNumber: 2 },
              hint: null,
            })),
    },
    quizSession: { create: (args: any) => ({ id: "sess", ...args.data }) },
  };
  const model = (name: string) =>
    new Proxy(
      {},
      {
        get: (_t, op: string) =>
          jest.fn(async (args: any) => {
            calls.push({ model: name, op, args });
            return handlers[name]?.[op]?.(args) ?? null;
          }),
      },
    );
  return { prisma: new Proxy({}, { get: (_t, name: string) => model(name) }) };
});

import { startQuiz } from "@/lib/autoscuole/quiz-service";
import { prioritizeByStats } from "@/lib/autoscuole/quiz-engine";

beforeEach(() => {
  calls.length = 0;
  topicRow = {
    id: TOPIC,
    chapterId: CH2,
    arguments: [
      { code: "02001", chapterId: CH2 },
      { code: "02002", chapterId: CH2 },
    ],
  };
});

describe("startQuiz TOPIC", () => {
  it("pesca le domande dei codici del tema e salva tema e argomento", async () => {
    const res = await startQuiz(
      { companyId: "c1", studentId: "s1" },
      { mode: "TOPIC", topicId: TOPIC },
    );

    const lookup = calls.find((c) => c.model === "quizTheoryTopic")!;
    expect(lookup.args.where.id).toBe(TOPIC);
    // Visibile = pubblicato da Reglo oppure copia di QUESTA autoscuola.
    expect(lookup.args.where.OR).toEqual([
      { publishedVersionId: { not: null } },
      { companyCopies: { some: { companyId: "c1" } } },
    ]);

    const pool = calls.find((c) => c.model === "quizQuestion" && c.op === "findMany")!;
    expect(pool.args.where).toEqual({
      retiredAt: null,
      OR: [{ chapterId: CH2, argumentId: { in: ["02001", "02002"] } }],
    });

    const created = calls.find((c) => c.model === "quizSession" && c.op === "create")!;
    expect(created.args.data).toMatchObject({
      mode: "TOPIC",
      topicId: TOPIC,
      chapterId: CH2,
      studentId: "s1",
      totalQuestions: 3,
    });
    // La domanda già fatta giusta va in fondo.
    expect(created.args.data.questionIds[2]).toBe(Q(2));
    expect(res.questions).toHaveLength(3);
  });

  it("anche da anonimi in sala quiz (senza statistiche)", async () => {
    await startQuiz(
      { companyId: "c1", studentId: null, stationId: "st1" },
      { mode: "TOPIC", topicId: TOPIC },
    );
    expect(calls.some((c) => c.model === "quizStudentQuestionStat")).toBe(false);
    const created = calls.find((c) => c.model === "quizSession" && c.op === "create")!;
    expect(created.args.data).toMatchObject({ studentId: null, stationId: "st1", topicId: TOPIC });
  });

  it("tema non visibile all'autoscuola: non parte", async () => {
    topicRow = null;
    await expect(
      startQuiz({ companyId: "c1", studentId: "s1" }, { mode: "TOPIC", topicId: TOPIC }),
    ).rejects.toThrow("Questa lezione non c'è.");
    expect(calls.some((c) => c.model === "quizSession")).toBe(false);
  });

  it("tema senza codici: non parte", async () => {
    topicRow = { id: TOPIC, chapterId: CH2, arguments: [] };
    await expect(
      startQuiz({ companyId: "c1", studentId: "s1" }, { mode: "TOPIC", topicId: TOPIC }),
    ).rejects.toThrow("Questo tema non ha ancora quiz.");
  });

  it("senza topicId: errore", async () => {
    await expect(
      startQuiz({ companyId: "c1", studentId: "s1" }, { mode: "TOPIC" }),
    ).rejects.toThrow("topicId obbligatorio");
  });
});

describe("prioritizeByStats", () => {
  it("mai viste, poi le più sbagliate, poi le giuste; rispetta il limite", () => {
    const ids = ["giusta", "mai", "sbagliata", "metà"];
    const stats = [
      { questionId: "giusta", timesAnswered: 3, timesCorrect: 3 },
      { questionId: "sbagliata", timesAnswered: 2, timesCorrect: 0 },
      { questionId: "metà", timesAnswered: 2, timesCorrect: 1 },
    ];
    expect(prioritizeByStats(ids, stats, 10, () => 0.5)).toEqual([
      "mai",
      "sbagliata",
      "metà",
      "giusta",
    ]);
    expect(prioritizeByStats(ids, stats, 2, () => 0.5)).toEqual(["mai", "sbagliata"]);
  });
});

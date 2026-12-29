/**
 * REG-978 piano 006, fase 5 — «Le tue presentazioni»: si salvano nome,
 * argomento e slide insieme, solo sulle presentazioni della propria
 * autoscuola; il quiz in classe usa le domande scelte nelle slide.
 */

const membership = { companyId: "c1", userId: "u1", autoscuolaRole: "INSTRUCTOR" as string };
const ID = "11111111-1111-4111-8111-111111111111";
const Q1 = "22222222-2222-4222-8222-222222222222";

jest.mock("@/lib/utils", () => ({ formatError: (e: unknown) => (e instanceof Error ? e.message : String(e)) }));
jest.mock("@/lib/service-access", () => ({
  requireServiceAccess: jest.fn(async () => ({
    membership,
    company: { name: "Autoscuola", services: [{ serviceKey: "AUTOSCUOLE", status: "ACTIVE", limits: { aulaEnabled: true } }] },
  })),
}));
jest.mock("@/lib/autoscuole/cache", () => ({
  AUTOSCUOLE_CACHE_SEGMENTS: { AULA: "aula" },
  invalidateAutoscuoleCache: jest.fn(async () => {}),
}));

const lesson = { id: ID, companyId: "c1", chapterId: "ch14", title: "Mia", isTemplate: false, packageR2Key: "aula/c1/x.json" };
const db = {
  aulaLesson: {
    findFirst: jest.fn(async ({ where }: { where: { id: string; companyId: string } }) =>
      where.id === ID && where.companyId === "c1" ? lesson : null,
    ),
    update: jest.fn(async () => lesson),
    create: jest.fn(async () => ({ id: ID })),
    delete: jest.fn(async () => ({})),
  },
  quizChapter: { findFirst: jest.fn(async ({ where }: { where: { chapterNumber: number } }) => (where.chapterNumber === 11 ? { id: "ch11" } : null)) },
  quizQuestion: { findMany: jest.fn(async () => [{ id: "r1" }, { id: "r2" }, { id: "r3" }]) },
};
jest.mock("@/db/prisma", () => ({ prisma: db }));

let stored = { version: 1, slides: [[{ type: "heading", text: "Ciao" }]] as unknown[] };
const savePackage = jest.fn(async () => {});
jest.mock("@/lib/aula/package-store", () => ({
  companyPackageKey: (c: string, id: string) => `aula/${c}/${id}.json`,
  loadPackage: jest.fn(async () => stored),
  savePackage: (...a: unknown[]) => savePackage(...(a as [])),
}));
const createSession = jest.fn(async () => {});
jest.mock("@/lib/aula/live-state", () => ({
  createSession: (...a: unknown[]) => createSession(...(a as [])),
  claimJoinCode: async () => "ABC123",
}));
jest.mock("@/lib/storage/r2", () => ({ getSignedAssetUrl: jest.fn(async () => "https://firmato") }));
jest.mock("@/lib/autoscuole/quiz-theory-service", () => ({ theoryChapter: jest.fn() }));
jest.mock("@/lib/actions/aula.actions", () => ({ createAulaLessonFromTheory: jest.fn() }));

import { createAulaDeck, createAulaDeckLiveSession, saveAulaDeck } from "@/lib/actions/aula-decks.actions";

beforeEach(() => {
  jest.clearAllMocks();
  membership.autoscuolaRole = "INSTRUCTOR";
  stored = { version: 1, slides: [[{ type: "heading", text: "Ciao" }]] };
});

describe("le tue presentazioni", () => {
  it("salva nome, argomento e slide insieme", async () => {
    const slides = [[{ type: "heading" as const, text: "Uno" }], [{ type: "quizRef" as const, questionId: Q1 }]];
    const res = await saveAulaDeck({ id: ID, title: "  Rotonde  ", chapterNumber: 11, slides });
    expect(res).toEqual({ success: true });
    expect(savePackage).toHaveBeenCalledWith("aula/c1/x.json", { version: 1, slides });
    expect(db.aulaLesson.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: ID }, data: expect.objectContaining({ title: "Rotonde", chapterId: "ch11" }) }),
    );
  });

  it("senza argomento il collegamento si toglie", async () => {
    await saveAulaDeck({ id: ID, title: "X", chapterNumber: null, slides: [[]] });
    expect(db.aulaLesson.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ chapterId: null }) }));
  });

  it("non salva una presentazione di un'altra autoscuola, né senza nome o senza slide", async () => {
    const other = "33333333-3333-4333-8333-333333333333";
    expect((await saveAulaDeck({ id: other, title: "X", chapterNumber: null, slides: [[]] })).success).toBe(false);
    expect((await saveAulaDeck({ id: ID, title: "  ", chapterNumber: null, slides: [[]] })).success).toBe(false);
    expect((await saveAulaDeck({ id: ID, title: "X", chapterNumber: null, slides: [] })).success).toBe(false);
    expect(savePackage).not.toHaveBeenCalled();
  });

  it("«Nuova presentazione» nasce con una slide col titolo", async () => {
    const res = await createAulaDeck();
    expect(res).toEqual({ success: true, data: { id: ID } });
    expect(savePackage).toHaveBeenCalledWith(`aula/c1/${ID}.json`, {
      version: 1,
      slides: [[{ type: "heading", text: "Nuova presentazione" }]],
    });
  });

  it("l'allievo non entra", async () => {
    membership.autoscuolaRole = "STUDENT";
    expect(await createAulaDeck()).toEqual({ success: false, message: "FORBIDDEN" });
  });
});

describe("quiz in classe da una presentazione", () => {
  it("usa le domande scelte nelle slide, una volta sola", async () => {
    stored = { version: 1, slides: [[{ type: "quizRef", questionId: Q1 }], [{ type: "quizRef", questionId: Q1 }]] };
    const res = await createAulaDeckLiveSession({ id: ID, mode: "LIVE", count: 10 });
    expect(res).toEqual({ success: true, data: { code: "ABC123" } });
    expect(createSession).toHaveBeenCalledWith(expect.objectContaining({ questionIds: [Q1], title: "Mia", companyId: "c1", lessonId: ID }));
  });

  it("senza domande nelle slide, a caso dall'argomento", async () => {
    await createAulaDeckLiveSession({ id: ID, mode: "EXAM", count: 10 });
    const args = (createSession.mock.calls[0] as unknown as [{ questionIds: string[]; mode: string }])[0];
    expect(args.mode).toBe("EXAM");
    expect([...args.questionIds].sort()).toEqual(["r1", "r2", "r3"]);
  });
});

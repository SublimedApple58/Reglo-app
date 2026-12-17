/* eslint-disable @typescript-eslint/no-explicit-any -- mock di Prisma: argomenti liberi */
/**
 * REG-981 — con l'app bloccata dalla segreteria («Blocca app») si fermano
 * anche i quiz, con lo stesso codice `APP_BLOCKED`:
 *  - servizio quiz: avvio (libero, scheda, scheda d'esame) e risposte;
 *  - azioni dell'app: `{ success: false, code: "APP_BLOCKED" }`;
 *  - sala quiz: l'accesso col codice quiz;
 *  - il quiz anonimo della sala quiz non ha allievo e passa.
 */

const world = { blocked: true };
const blockedCalls: Array<[string, string]> = [];

jest.mock("@/lib/autoscuole/fascicolo/app-block", () => {
  const actual = jest.requireActual("@/lib/autoscuole/fascicolo/app-block");
  const isStudentAppBlocked = jest.fn(async (companyId: string, studentId: string) => {
    blockedCalls.push([companyId, studentId]);
    return world.blocked;
  });
  return {
    ...actual,
    isStudentAppBlocked,
    assertStudentAppNotBlocked: async (companyId: string, studentId: string) => {
      if (await isStudentAppBlocked(companyId, studentId)) throw new actual.AppBlockedError();
    },
  };
});
jest.mock("@/lib/utils", () => ({ formatError: (e: unknown) => (e instanceof Error ? e.message : String(e)) }));
jest.mock("@/lib/storage/r2", () => ({ getSignedAssetUrl: jest.fn(async (k: string) => `https://cdn/${k}`) }));
jest.mock("@/lib/autoscuole/cache", () => ({
  AUTOSCUOLE_CACHE_SEGMENTS: { QUIZ: "quiz" },
  buildAutoscuoleCacheKey: jest.fn(),
  hashCacheInput: jest.fn(),
  invalidateAutoscuoleCache: jest.fn(),
  readAutoscuoleCache: jest.fn(),
  writeAutoscuoleCache: jest.fn(),
}));
jest.mock("@/lib/service-access", () => ({
  requireServiceAccess: jest.fn(async () => ({
    membership: { companyId: "c1", userId: "s1", autoscuolaRole: "STUDENT" },
  })),
}));
jest.mock("@/lib/auth/rate-limit", () => ({
  hitRateLimit: jest.fn(async () => undefined),
  isRateLimited: jest.fn(async () => false),
  clientIp: jest.fn(() => "1.1.1.1"),
}));
jest.mock("next/headers", () => ({ cookies: jest.fn(async () => ({ get: () => undefined, set: () => undefined })) }));

const quizSessionCreate = jest.fn(async (args: any) => ({ id: "sess", ...args.data }));
const stationSessionCreate = jest.fn(async () => ({}));
jest.mock("@/db/prisma", () => {
  const handlers: Record<string, Record<string, (args: any) => unknown>> = {
    quizStudentQuestionStat: { findMany: () => [] },
    quizQuestion: { findMany: () => [] },
    quizSession: { create: (args: any) => quizSessionCreate(args), findMany: () => [] },
    companyMember: {
      findUnique: () => ({ userId: "s1", autoscuolaRole: "STUDENT", quizSeatGrantedAt: new Date() }),
    },
    quizStationSession: { create: () => stationSessionCreate(), updateMany: () => ({ count: 0 }) },
  };
  const model = (name: string) =>
    new Proxy({}, { get: (_t, op: string) => jest.fn(async (args: any) => handlers[name]?.[op]?.(args) ?? null) });
  return { prisma: new Proxy({}, { get: (_t, name: string) => model(name) }) };
});

import { AppBlockedError, APP_BLOCKED_MESSAGE } from "@/lib/autoscuole/fascicolo/app-block";
import { answerQuiz, startChapterScheda, startExamScheda, startQuiz } from "@/lib/autoscuole/quiz-service";
import {
  startExamSchedaSession,
  startQuizSession,
  startSchedaSession,
  submitQuizAnswer,
} from "@/lib/actions/autoscuole-quiz.actions";
import { loginWithQuizCode } from "@/lib/sala-quiz/server";

const STUDENT = { companyId: "c1", studentId: "s1" };
const UUID = "00000000-0000-4000-8000-000000000001";

beforeEach(() => {
  world.blocked = true;
  blockedCalls.length = 0;
  quizSessionCreate.mockClear();
  stationSessionCreate.mockClear();
});

describe("quiz con l'app bloccata (REG-981)", () => {
  it("servizio: niente avvio né risposte, errore APP_BLOCKED", async () => {
    await expect(startQuiz(STUDENT, { mode: "PRACTICE" })).rejects.toBeInstanceOf(AppBlockedError);
    await expect(startChapterScheda(STUDENT, { schedaId: UUID })).rejects.toBeInstanceOf(AppBlockedError);
    await expect(startExamScheda(STUDENT, { schedaId: UUID })).rejects.toBeInstanceOf(AppBlockedError);
    await expect(
      answerQuiz(STUDENT, { sessionId: UUID, questionId: UUID, answer: true }),
    ).rejects.toMatchObject({ code: "APP_BLOCKED", status: 403 });
    expect(quizSessionCreate).not.toHaveBeenCalled();
    expect(blockedCalls.every(([c, s]) => c === "c1" && s === "s1")).toBe(true);
  });

  it("azioni dell'app: rispondono col codice APP_BLOCKED", async () => {
    const expected = { success: false, code: "APP_BLOCKED", message: APP_BLOCKED_MESSAGE };
    expect(await startQuizSession({ mode: "EXAM" })).toEqual(expected);
    expect(await startSchedaSession({ schedaId: UUID })).toEqual(expected);
    expect(await startExamSchedaSession({ schedaId: UUID })).toEqual(expected);
    expect(await submitQuizAnswer({ sessionId: UUID, questionId: UUID, answer: false })).toEqual(expected);
  });

  it("sala quiz: l'allievo bloccato non si collega col codice", async () => {
    const station = { id: "st1", companyId: "c1" } as any;
    await expect(loginWithQuizCode(station, "ABCDEF", "1.1.1.1")).rejects.toMatchObject({ code: "APP_BLOCKED" });
    expect(stationSessionCreate).not.toHaveBeenCalled();
  });

  it("quiz anonimo in sala: nessun allievo, nessun controllo", async () => {
    await startQuiz({ companyId: "c1", studentId: null }, { mode: "PRACTICE" }).catch(() => undefined);
    expect(blockedCalls).toHaveLength(0);
  });

  it("app non bloccata: si va oltre il controllo (qui si ferma solo perché non ci sono domande)", async () => {
    world.blocked = false;
    const err = await startQuiz(STUDENT, { mode: "PRACTICE" }).catch((e) => e);
    expect(err).not.toBeInstanceOf(AppBlockedError);
    expect(err.message).toBe("I quiz non sono ancora disponibili.");
    expect(blockedCalls).toEqual([["c1", "s1"]]);
  });
});

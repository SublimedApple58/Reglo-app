jest.mock("server-only", () => ({}));

import { createFakeRedis, type FakeRedis } from "./fake-redis";

let fake: FakeRedis;
jest.mock("@/lib/cache/redis", () => ({ getRedis: () => fake }));

import { claimJoinCode, generateJoinCode, readCodeKind } from "@/lib/aula/live-state";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

describe("Aula: codici di quiz e lezione nello stesso spazio", () => {
  beforeEach(() => {
    fake = createFakeRedis();
  });

  it("usa tutti i 32 simboli, non solo 16", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) for (const ch of generateJoinCode()) seen.add(ch);
    expect(seen.size).toBe(ALPHABET.length);
    for (const ch of seen) expect(ALPHABET).toContain(ch);
  });

  it("riserva il codice con SET NX e ne ricorda il tipo", async () => {
    const lesson = await claimJoinCode("lesson");
    const quiz = await claimJoinCode("quiz");
    expect(lesson).not.toBe(quiz);
    expect(await readCodeKind(lesson)).toBe("lesson");
    expect(await readCodeKind(quiz)).toBe("quiz");
    expect(await readCodeKind("ZZZZZZ")).toBeNull();
  });

  it("un codice già preso non si riprende: il secondo SET NX fallisce", async () => {
    const first = await claimJoinCode("quiz");
    expect(await fake.set(`aula:code:${first}`, "lesson", { nx: true })).toBeNull();
    expect(await readCodeKind(first)).toBe("quiz");
  });

  it("un quiz nato prima del registro resta un quiz", async () => {
    await fake.set("aula:live:OLD234", { code: "OLD234" });
    expect(await readCodeKind("OLD234")).toBe("quiz");
  });
});

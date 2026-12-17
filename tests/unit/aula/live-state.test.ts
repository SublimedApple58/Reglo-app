jest.mock("server-only", () => ({}));
jest.mock("@/lib/cache/redis", () => ({ getRedis: () => null }));

import { parseStoredAnswer } from "@/lib/aula/live-state";

describe("Aula live: risposte lette da Redis", () => {
  it("«Vero» resta vero anche quando Upstash lo restituisce come numero", () => {
    expect(parseStoredAnswer(1)).toBe(true);
    expect(parseStoredAnswer("1")).toBe(true);
    expect(parseStoredAnswer(true)).toBe(true);
    expect(parseStoredAnswer("true")).toBe(true);
  });
  it("«Falso» resta falso", () => {
    expect(parseStoredAnswer(0)).toBe(false);
    expect(parseStoredAnswer("0")).toBe(false);
    expect(parseStoredAnswer(false)).toBe(false);
    expect(parseStoredAnswer(null)).toBe(false);
  });
});

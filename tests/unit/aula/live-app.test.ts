jest.mock("server-only", () => ({}));
jest.mock("@/db/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/service-access", () => ({ requireServiceAccess: jest.fn() }));
jest.mock("@/lib/aula/live-public", () => ({}));
jest.mock("@/lib/request-origin", () => ({ requestOrigin: async () => "https://x" }));

// Redis finto: solo le operazioni su hash che usa l'ingresso dall'app.
const store = new Map<string, Map<string, unknown>>();
const h = (k: string) => store.get(k) ?? store.set(k, new Map()).get(k)!;
jest.mock("@/lib/cache/redis", () => ({
  getRedis: () => ({
    hgetall: async (k: string) => Object.fromEntries(h(k)),
    hget: async (k: string, f: string) => h(k).get(f) ?? null,
    hset: async (k: string, obj: Record<string, unknown>) => Object.entries(obj).forEach(([f, v]) => h(k).set(f, v)),
    hsetnx: async (k: string, f: string, v: unknown) => (h(k).has(f) ? 0 : (h(k).set(f, v), 1)),
    expire: async () => 1,
  }),
}));

import { joinParticipantAsUser, joinParticipant } from "@/lib/aula/live-state";
import { snapshotRev, normalizeCode, AULA_RESPECTS_APP_BLOCK } from "@/lib/aula/live-app";

beforeEach(() => store.clear());

describe("Aula dall'app: ingresso con l'account", () => {
  it("lo stesso utente riprende lo stesso partecipante", async () => {
    const a = await joinParticipantAsUser({ code: "ABC123", userId: "u1", names: ["Mario R.", "Mario Rossi"] });
    const b = await joinParticipantAsUser({ code: "ABC123", userId: "u1", names: ["Mario R."] });
    expect(b.participantId).toBe(a.participantId);
    expect(a.name).toBe("Mario R.");
  });
  it("nome già preso: passa al successivo, poi NAME_TAKEN", async () => {
    await joinParticipant({ code: "ABC123", name: "mario r." });
    const b = await joinParticipantAsUser({ code: "ABC123", userId: "u2", names: ["Mario R.", "Mario Rossi"] });
    expect(b.name).toBe("Mario Rossi");
    await expect(
      joinParticipantAsUser({ code: "ABC123", userId: "u3", names: ["Mario R.", "Mario Rossi"] }),
    ).rejects.toThrow("NAME_TAKEN");
  });
});

describe("Aula dall'app: rev e codice", () => {
  const base = { status: "QUESTION_OPEN", question: { id: "q", imageUrl: "https://r2/a?sig=1", media: { url: "https://r2/a?sig=1", key: "quiz/images/1.gif" } } };
  it("rev non cambia se cambia solo la firma dell'indirizzo", () => {
    const other = { ...base, question: { ...base.question, imageUrl: "https://r2/a?sig=2", media: { ...base.question.media, url: "https://r2/a?sig=2" } } };
    expect(snapshotRev(base as never)).toBe(snapshotRev(other as never));
  });
  it("rev cambia se cambia lo stato", () => {
    expect(snapshotRev(base as never)).not.toBe(snapshotRev({ ...base, status: "QUESTION_REVEALED" } as never));
  });
  it("il codice si normalizza", () => {
    expect(normalizeCode(" abc 123 ")).toBe("ABC123");
    expect(() => normalizeCode("a/b")).toThrow("SESSION_NOT_FOUND");
  });
  it("«Blocca app» per ora non vale per l'Aula", () => {
    expect(AULA_RESPECTS_APP_BLOCK).toBe(false);
  });
});

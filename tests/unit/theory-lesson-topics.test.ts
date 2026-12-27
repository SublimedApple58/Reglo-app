import { pickRecentTopics, theoryReasonChangeError } from "@/lib/autoscuole/theory-lesson-topics";

jest.mock("@/db/prisma", () => ({ prisma: {} }));

describe("REG-1006 theoryReasonChangeError", () => {
  it("una lezione resta lezione", () => {
    expect(theoryReasonChangeError("theory_lesson", "theory_lesson")).toBeNull();
    expect(theoryReasonChangeError("theory_lesson", "personal")).toMatch(/non si può trasformare/);
    expect(theoryReasonChangeError("theory_lesson", "")).toMatch(/non si può trasformare/);
  });

  it("un evento non diventa lezione, ma può cambiare motivo tra eventi", () => {
    expect(theoryReasonChangeError("personal", "theory_lesson")).toMatch(/creane una nuova/);
    expect(theoryReasonChangeError(null, "theory_lesson")).toMatch(/creane una nuova/);
    expect(theoryReasonChangeError("personal", "meeting")).toBeNull();
  });

  it("senza motivo nella richiesta non c'è niente da controllare", () => {
    expect(theoryReasonChangeError("theory_lesson", undefined)).toBeNull();
  });
});

describe("REG-1006 pickRecentTopics", () => {
  const t = (id: string) => ({ id, title: id, chapterNumber: 5, chapterTitle: "Segnali di precedenza" });
  const all = [t("a"), t("b"), t("c")];
  const d = (day: number) => new Date(Date.UTC(2026, 11, day));

  it("dal più recente, senza doppioni, salta temi sconosciuti o vuoti", () => {
    const r = pickRecentTopics(all, [
      { topicId: "b", startsAt: d(21) },
      { topicId: null, startsAt: d(20) },
      { topicId: "b", startsAt: d(14) },
      { topicId: "x", startsAt: d(13) },
      { topicId: "a", startsAt: d(7) },
    ]);
    expect(r.map((x) => x.id)).toEqual(["b", "a"]);
    expect(r[0].lastLessonAt).toBe(d(21).toISOString());
  });

  it("al massimo max", () => {
    const used = ["a", "b", "c"].map((id, i) => ({ topicId: id, startsAt: d(20 - i) }));
    expect(pickRecentTopics(all, used, 2)).toHaveLength(2);
  });
});

import { pickRecentChapters, theoryReasonChangeError } from "@/lib/autoscuole/theory-lesson-chapters";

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

describe("REG-1006 pickRecentChapters", () => {
  const t = (id: string) => ({ id, title: "Segnali di precedenza", chapterNumber: 5 });
  const all = [t("a"), t("b"), t("c")];
  const d = (day: number) => new Date(Date.UTC(2026, 11, day));

  it("dal più recente, senza doppioni, salta capitoli sconosciuti o vuoti", () => {
    const r = pickRecentChapters(all, [
      { chapterId: "b", startsAt: d(21) },
      { chapterId: null, startsAt: d(20) },
      { chapterId: "b", startsAt: d(14) },
      { chapterId: "x", startsAt: d(13) },
      { chapterId: "a", startsAt: d(7) },
    ]);
    expect(r.map((x) => x.id)).toEqual(["b", "a"]);
    expect(r[0].lastLessonAt).toBe(d(21).toISOString());
  });

  it("al massimo max", () => {
    const used = ["a", "b", "c"].map((id, i) => ({ chapterId: id, startsAt: d(20 - i) }));
    expect(pickRecentChapters(all, used, 2)).toHaveLength(2);
  });
});

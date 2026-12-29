import {
  examKindOf,
  examLabel,
  examLabelForType,
  examTypeFor,
  isAnyExam,
  isDrivingExam,
  isTheoryExam,
} from "@/lib/autoscuole/exam-kind";

describe("exam-kind", () => {
  it("riconosce i due tipi", () => {
    expect(isDrivingExam("esame")).toBe(true);
    expect(isDrivingExam("esame_teoria")).toBe(false);
    expect(isTheoryExam("esame_teoria")).toBe(true);
    expect(isAnyExam("esame_teoria")).toBe(true);
    expect(isAnyExam(" Esame ")).toBe(true);
    expect(isAnyExam("guida")).toBe(false);
    expect(isAnyExam(null)).toBe(false);
  });

  it("tipo ↔ kind", () => {
    expect(examKindOf("esame")).toBe("driving");
    expect(examKindOf("esame_teoria")).toBe("theory");
    expect(examKindOf("guida")).toBeNull();
    expect(examTypeFor("theory")).toBe("esame_teoria");
    expect(examTypeFor("driving")).toBe("esame");
  });

  it("testi unici (D6)", () => {
    expect(examLabel("theory")).toBe("Esame di teoria");
    expect(examLabel("driving", "cell")).toBe("Esame guida");
    expect(examLabel("theory", "short")).toBe("Es. teoria");
    expect(examLabelForType("guida")).toBeNull();
  });
});

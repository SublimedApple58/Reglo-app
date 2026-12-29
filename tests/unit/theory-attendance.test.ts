import { AULA_PROPOSAL_LEAD_MS, pickLessonForAula, planAttendanceReplace } from "@/lib/autoscuole/theory-attendance";

jest.mock("@/db/prisma", () => ({ prisma: {} }));

describe("REG-1004 planAttendanceReplace", () => {
  const existing = [
    { id: "r1", studentId: "a", status: "present" },
    { id: "r2", studentId: "b", status: "proposed" },
    { id: "r3", studentId: "c", status: "proposed" },
  ];

  it("conferma i proposti elencati, toglie i non elencati, crea i nuovi", () => {
    const plan = planAttendanceReplace(existing, ["a", "b", "d"]);
    expect(plan.deleteIds).toEqual(["r3"]);
    expect(plan.confirmIds).toEqual(["r2"]);
    expect(plan.createStudentIds).toEqual(["d"]);
  });

  it("chi era già presente non si riscrive", () => {
    expect(planAttendanceReplace(existing, ["a"]).confirmIds).toEqual([]);
  });

  it("lista vuota = toglie tutti", () => {
    expect(planAttendanceReplace(existing, []).deleteIds).toEqual(["r1", "r2", "r3"]);
  });
});

describe("REG-1004 pickLessonForAula", () => {
  const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 26, h, m));
  const lesson = { id: "L", startsAt: at(18), endsAt: at(19, 30) };

  it("vale da 15 minuti prima dell'inizio alla fine", () => {
    expect(pickLessonForAula([lesson], new Date(at(18).getTime() - AULA_PROPOSAL_LEAD_MS))).toBe(lesson);
    expect(pickLessonForAula([lesson], at(19, 30))).toBe(lesson);
  });

  it("fuori dalla finestra niente proposta", () => {
    expect(pickLessonForAula([lesson], at(17, 40))).toBeNull();
    expect(pickLessonForAula([lesson], at(19, 31))).toBeNull();
  });

  it("con due lezioni attaccate sceglie quella che inizia più vicino", () => {
    const next = { id: "N", startsAt: at(19, 30), endsAt: at(21) };
    expect(pickLessonForAula([lesson, next], at(19, 25))?.id).toBe("N");
    expect(pickLessonForAula([lesson, next], at(18, 30))?.id).toBe("L");
  });
});

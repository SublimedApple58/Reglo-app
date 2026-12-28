jest.mock("@/db/prisma", () => ({ prisma: {} }));

import {
  attendanceOpensAt,
  attendanceWindowOpen,
  formatRomeTime,
  planAttendanceDiff,
} from "@/lib/autoscuole/theory-attendance";
import { availabilityAt, blockKind, type Commitment } from "@/lib/autoscuole/instructor-commitments";

const at = (hhmm: string) => new Date(`2026-12-29T${hhmm}:00+01:00`);

describe("Lezioni v2: appello a differenza", () => {
  const existing = [
    { id: "r1", studentId: "a", status: "present" },
    { id: "r2", studentId: "b", status: "proposed" },
    { id: "r3", studentId: "c", status: "present" }, // check-in arrivato col pannello aperto
  ];

  it("tocca solo chi è in add o remove: il check-in arrivato nel frattempo resta", () => {
    const plan = planAttendanceDiff(existing, ["b", "d"], ["a"]);
    expect(plan.deleteIds).toEqual(["r1"]);
    expect(plan.confirmIds).toEqual(["r2"]);
    expect(plan.createStudentIds).toEqual(["d"]);
  });

  it("chi è già presente non si riscrive", () => {
    const plan = planAttendanceDiff(existing, ["a", "c"], []);
    expect(plan).toEqual({ deleteIds: [], confirmIds: [], createStudentIds: [] });
  });

  it("se un id sta in add e in remove vince remove", () => {
    const plan = planAttendanceDiff(existing, ["a"], ["a"]);
    expect(plan.deleteIds).toEqual(["r1"]);
    expect(plan.createStudentIds).toEqual([]);
  });
});

describe("Lezioni v2 (D3): presenze da 30' prima", () => {
  const start = at("18:00");
  it("si apre alle 17:30", () => {
    expect(formatRomeTime(attendanceOpensAt(start))).toBe("17:30");
    expect(attendanceWindowOpen(start, at("17:29"))).toBe(false);
    expect(attendanceWindowOpen(start, at("17:30"))).toBe(true);
    expect(attendanceWindowOpen(start, at("20:00"))).toBe(true);
  });
});

describe("Lezioni v2: disponibilità dell'istruttore adesso", () => {
  const c = (kind: Commitment["kind"], from: string, to: string): Commitment => ({
    kind,
    startsAt: at(from),
    endsAt: at(to),
  });
  const horizon = at("23:59");

  it("libero con un impegno dopo: disponibile fino all'inizio", () => {
    expect(availabilityAt([c("guida", "19:30", "20:30")], at("18:07"), horizon)).toEqual({
      busy: null,
      freeUntil: at("19:30"),
    });
  });

  it("niente dopo: per tutta la sera", () => {
    expect(availabilityAt([c("guida", "09:00", "10:00")], at("18:07"), horizon)).toEqual({
      busy: null,
      freeUntil: null,
    });
  });

  it("in guida adesso: occupato fino alla fine della catena di impegni attaccati", () => {
    const list = [c("guida", "18:00", "19:00"), c("guida", "19:00", "19:45"), c("guida", "20:30", "21:00")];
    expect(availabilityAt(list, at("18:07"), horizon)).toEqual({
      busy: { kind: "guida", until: at("19:45") },
      freeUntil: null,
    });
  });

  it("ferie e lezioni teoriche si leggono dal reason del blocco", () => {
    expect(blockKind("ferie")).toBe("ferie");
    expect(blockKind("sick_leave")).toBe("malattia");
    expect(blockKind("theory_lesson")).toBe("lezione");
    expect(blockKind("Riunione")).toBe("blocco");
    expect(blockKind(null)).toBe("blocco");
  });

  it("un impegno che finisce adesso non occupa", () => {
    expect(availabilityAt([c("guida", "17:00", "18:07")], at("18:07"), horizon).busy).toBeNull();
  });
});

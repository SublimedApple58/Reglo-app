/**
 * REG-1007 punto 1 — giorni riservati agli allievi prossimi all'esame,
 * calcolati in blocco per il calendario, gli orari e la conferma dell'app.
 */

type Row = Record<string, unknown>;
const db = {
  members: [] as Row[],
  cases: [] as Row[],
  appointments: [] as Row[],
};

const inSet = (value: unknown, cond: unknown) =>
  !cond || typeof cond !== "object" || !("in" in (cond as object))
    ? true
    : ((cond as { in: unknown[] }).in as unknown[]).includes(value);
const inRange = (value: Date | null | undefined, cond?: { gte?: Date; lte?: Date; lt?: Date }) => {
  if (!cond) return true;
  if (!value) return false;
  if (cond.gte && value < cond.gte) return false;
  if (cond.lte && value > cond.lte) return false;
  if (cond.lt && value >= cond.lt) return false;
  return true;
};

jest.mock("@/db/prisma", () => ({
  prisma: {
    companyMember: {
      findMany: jest.fn(async ({ where }: { where: Row }) =>
        db.members.filter((m) => !where.assignedInstructorId || m.assignedInstructorId === where.assignedInstructorId),
      ),
      findFirst: jest.fn(async ({ where }: { where: Row }) => db.members.find((m) => m.userId === where.userId) ?? null),
    },
    autoscuolaCase: {
      findMany: jest.fn(async ({ where }: { where: Row }) =>
        db.cases.filter(
          (c) =>
            inSet(c.studentId, where.studentId) &&
            inRange(c.drivingExamAt as Date, where.drivingExamAt as never),
        ),
      ),
      findFirst: jest.fn(async () => null),
    },
    autoscuolaAppointment: {
      findMany: jest.fn(async ({ where }: { where: Row }) =>
        db.appointments.filter((a) => {
          if (!inSet(a.studentId, where.studentId)) return false;
          if (where.type && a.type !== where.type) return false;
          const status = where.status;
          if (typeof status === "string" && a.status !== status) return false;
          if (status && typeof status === "object" && !inSet(a.status, status)) return false;
          return inRange(a.startsAt as Date, where.startsAt as never);
        }),
      ),
      findFirst: jest.fn(async () => null),
    },
  },
}));

import {
  examPriorityBlockedDays,
  getExamStudentsInScope,
  isSlotInExamPriorityBlock,
} from "@/lib/autoscuole/exam-priority";

const soon = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);

beforeEach(() => {
  db.members = [];
  db.cases = [];
  db.appointments = [];
});

describe("getExamStudentsInScope (in blocco)", () => {
  it("forzati sì, forzati no esclusi, gli altri dalla pratica o dall'esame in agenda", async () => {
    db.members = [
      { userId: "forced", examPriorityOverride: true },
      { userId: "off", examPriorityOverride: false },
      { userId: "case", examPriorityOverride: null },
      { userId: "appt", examPriorityOverride: null },
      { userId: "far", examPriorityOverride: null },
    ];
    db.cases = [
      { studentId: "case", drivingExamAt: soon(5) },
      { studentId: "off", drivingExamAt: soon(5) },
      { studentId: "far", drivingExamAt: soon(40) },
    ];
    db.appointments = [{ studentId: "appt", type: "esame", status: "scheduled", startsAt: soon(3) }];
    const ids = await getExamStudentsInScope({ companyId: "c1", studentInstructorId: null, daysBeforeExam: 14 });
    expect(ids.sort()).toEqual(["appt", "case", "forced"]);
  });
});

describe("examPriorityBlockedDays", () => {
  it("nessun allievo con la priorità → nessun giorno riservato", async () => {
    db.members = [{ userId: "s", examPriorityOverride: null }];
    const blocks = await examPriorityBlockedDays({ companyId: "c1", studentInstructorId: null, days: ["2027-01-11"] });
    expect(blocks.size).toBe(0);
  });

  it("riservato finché l'allievo con la priorità non ha una guida quel giorno (giornata di Roma)", async () => {
    db.members = [{ userId: "x", examPriorityOverride: true }];
    // lun 11/01 00:30 a Roma = dom 10/01 23:30 UTC: conta per l'11, non per il 10.
    db.appointments = [{ studentId: "x", type: "guida", status: "scheduled", startsAt: new Date("2027-01-10T23:30:00Z") }];
    const blocks = await examPriorityBlockedDays({
      companyId: "c1",
      studentInstructorId: null,
      days: ["2027-01-10", "2027-01-11", "2027-01-12"],
    });
    expect(blocks.has("2027-01-11")).toBe(false);
    expect(blocks.get("2027-01-10")).toEqual({ freeFrom: null });
    expect(blocks.get("2027-01-12")).toEqual({ freeFrom: null });
  });

  it("il giorno dell'esame (solo in pratica) è libero dopo la fine dell'esame", async () => {
    db.members = [{ userId: "x", examPriorityOverride: true }];
    db.cases = [{ studentId: "x", drivingExamAt: new Date("2027-01-12T09:00:00Z") }]; // 10:00 a Roma
    const blocks = await examPriorityBlockedDays({ companyId: "c1", studentInstructorId: null, days: ["2027-01-12"] });
    const block = blocks.get("2027-01-12");
    expect(block?.freeFrom?.toISOString()).toBe("2027-01-12T10:00:00.000Z");
    expect(isSlotInExamPriorityBlock(block, new Date("2027-01-12T08:00:00Z"))).toBe(true);
    expect(isSlotInExamPriorityBlock(block, new Date("2027-01-12T10:00:00Z"))).toBe(false);
  });

  it("con due allievi in priorità serve che entrambi abbiano la guida", async () => {
    db.members = [
      { userId: "x", examPriorityOverride: true },
      { userId: "y", examPriorityOverride: true },
    ];
    db.appointments = [{ studentId: "x", type: "guida", status: "confirmed", startsAt: new Date("2027-01-12T09:00:00Z") }];
    const blocks = await examPriorityBlockedDays({ companyId: "c1", studentInstructorId: null, days: ["2027-01-12"] });
    expect(blocks.get("2027-01-12")).toEqual({ freeFrom: null });
  });

  it("un giorno libero non è nella mappa", () => {
    expect(isSlotInExamPriorityBlock(undefined, new Date())).toBe(false);
  });
});

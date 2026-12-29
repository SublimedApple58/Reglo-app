/**
 * REG-1007 punti 4 e 6 — una sola regola per il limite settimanale dell'allievo
 * e per le guide offerte (posti liberati, Passaguida) che non si possono prendere.
 */
let exempt = false;
let priority = false;
let usage: Record<string, { lessons: number; minutes: number }> = {};
let credits = { required: false, unit: "lessons", available: 0 };

jest.mock("@/db/prisma", () => ({
  prisma: { companyMember: { findFirst: jest.fn(async () => ({ weeklyBookingLimitExempt: exempt })) } },
}));
jest.mock("@/lib/autoscuole/exam-priority", () => ({ hasExamPriority: jest.fn(async () => priority) }));
jest.mock("@/lib/autoscuole/payments", () => ({ checkLessonCredits: jest.fn(async () => credits) }));
jest.mock("@/lib/autoscuole/weekly-lessons", () => {
  const actual = jest.requireActual("@/lib/autoscuole/weekly-lessons");
  return { ...actual, studentWeeklyUsageByWeek: jest.fn(async () => usage) };
});

import { buildStudentTakeBlockChecker, resolveStudentWeeklyLimit } from "@/lib/autoscuole/student-weekly-limit";

const settings = {
  weeklyBookingLimitEnabled: true,
  weeklyBookingLimit: 2,
  weeklyBookingLimitUnit: "lessons" as const,
  weeklyBookingLimitMinutes: 240,
};
const base = { companyId: "c1", studentId: "s1", limits: { examPriorityEnabled: true }, settings };

beforeEach(() => {
  exempt = false;
  priority = false;
  usage = {};
  credits = { required: false, unit: "lessons", available: 0 };
});

describe("resolveStudentWeeklyLimit", () => {
  it("limite acceso, allievo normale → vale", async () => {
    expect(await resolveStudentWeeklyLimit(base)).toEqual({
      limit: { unit: "lessons", lessons: 2, minutes: 240 },
      includeGroupLessons: true,
    });
  });
  it("spento, esente o con priorità esami → non vale", async () => {
    expect(await resolveStudentWeeklyLimit({ ...base, settings: { ...settings, weeklyBookingLimitEnabled: false } })).toBeNull();
    exempt = true;
    expect(await resolveStudentWeeklyLimit(base)).toBeNull();
    exempt = false;
    priority = true;
    expect(await resolveStudentWeeklyLimit(base)).toBeNull();
    // priorità esami spenta nell'autoscuola: la priorità dell'allievo non conta
    expect(await resolveStudentWeeklyLimit({ ...base, limits: {} })).not.toBeNull();
  });
});

describe("buildStudentTakeBlockChecker", () => {
  const range = { from: new Date("2027-01-11T08:00:00Z"), to: new Date("2027-01-20T08:00:00Z") };
  it("settimana piena (lunedì di Roma) → week_full, l'altra settimana libera", async () => {
    usage = { "2027-01-11": { lessons: 2, minutes: 120 } };
    const check = await buildStudentTakeBlockChecker({ ...base, ...range });
    expect(check(new Date("2027-01-13T09:00:00Z"), new Date("2027-01-13T10:00:00Z"))).toBe("week_full");
    expect(check(new Date("2027-01-18T09:00:00Z"), new Date("2027-01-18T10:00:00Z"))).toBeNull();
  });
  it("crediti a minuti che non coprono la durata → credits", async () => {
    credits = { required: true, unit: "minutes", available: 60 };
    const check = await buildStudentTakeBlockChecker({ ...base, ...range });
    expect(check(new Date("2027-01-13T09:00:00Z"), new Date("2027-01-13T10:00:00Z"))).toBeNull();
    expect(check(new Date("2027-01-13T09:00:00Z"), new Date("2027-01-13T10:30:00Z"))).toBe("credits");
  });
});

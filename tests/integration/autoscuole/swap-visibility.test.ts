/**
 * Passaguida, a chi arriva una guida ceduta (piano 008 mobile, fase 6): il
 * recupero della casella usa la stessa regola di «Prendi». Caso reale su
 * staging: allievo con patente A1 manuale, guida su auto B automatica → la
 * riga «lascia una guida» non deve arrivargli.
 */
const ME = "00000000-0000-4000-8000-0000000000a1";

let viewer: Record<string, unknown> | null = null;
let offers: Array<Record<string, unknown>> = [];
let myAppointments: Array<{ startsAt: Date; endsAt: Date | null }> = [];
let takeBlockFor: (startsAt: Date) => string | null = () => null;

jest.mock("@/lib/autoscuole/cached-service", () => ({
  getCachedCompanyServiceLimits: jest.fn(async () => ({})),
}));
jest.mock("@/lib/autoscuole/instructor-clusters", () => ({
  buildCompanyBookingDefaults: jest.fn(() => ({})),
  resolveEffectiveBookingSettings: jest.fn(async () => ({})),
}));
jest.mock("@/lib/autoscuole/student-weekly-limit", () => ({
  buildStudentTakeBlockChecker: jest.fn(async () => (startsAt: Date) => takeBlockFor(startsAt)),
}));

jest.mock("@/lib/actions/autoscuole-settings.actions", () => ({
  getAutoscuolaSettingsForCompany: jest.fn(async () => ({ vehiclesEnabled: true })),
}));
jest.mock("@/lib/autoscuole/location-booking", () => ({
  loadLocationAssignmentContext: jest.fn(async () => ({
    enabled: false,
    students: new Map(),
    defaultLocationId: null,
  })),
  studentCanTakeLocation: jest.fn(() => true),
}));
jest.mock("@/db/prisma", () => ({
  prisma: {
    companyMember: {
      findFirst: jest.fn(async () => viewer),
      findMany: jest.fn(async () => []),
    },
    autoscuolaSwapOffer: { findMany: jest.fn(async () => offers) },
    autoscuolaAppointment: { findMany: jest.fn(async () => myAppointments) },
  },
}));

import { listSwapOffersVisibleTo } from "@/lib/autoscuole/swap-visibility";

const offer = (id: string, vehicle: Record<string, unknown> | null, startsAt = "2026-12-16T15:00:00Z") => ({
  id,
  companyId: "c1",
  appointmentId: `a-${id}`,
  requestingStudentId: "other",
  requestingStudent: { name: "Aurora Costa" },
  status: "broadcasted",
  sentAt: new Date("2026-12-15T00:37:00Z"),
  expiresAt: new Date("2026-12-16T14:00:00Z"),
  responses: [],
  appointment: {
    startsAt: new Date(startsAt),
    endsAt: new Date(new Date(startsAt).getTime() + 60 * 60 * 1000),
    type: "guida",
    locationId: null,
    location: null,
    instructor: { name: "Marco" },
    vehicle,
  },
});

const now = new Date("2026-12-15T10:00:00Z");

beforeEach(() => {
  viewer = {
    assignedInstructorId: null,
    assignedInstructor: null,
    licenseCategory: "A1",
    transmission: "manual",
    bookingBlocked: false,
    bookingBlockUntil: null,
  };
  myAppointments = [];
  takeBlockFor = () => null;
  offers = [
    offer("auto-b", { name: "Panda", licenseCategory: "B", transmission: "automatic" }),
    offer("moto-a1", { name: "MT-125", licenseCategory: "A1", transmission: "manual" }, "2026-12-17T09:00:00Z"),
  ];
});

describe("listSwapOffersVisibleTo", () => {
  it("hides the guida whose vehicle does not suit the student's licence", async () => {
    const list = await listSwapOffersVisibleTo({ companyId: "c1", studentId: ME, limit: 20, now });
    expect(list.map((o) => o.id)).toEqual(["moto-a1"]);
  });

  it("hides a guida that overlaps one of the student's", async () => {
    myAppointments = [{ startsAt: new Date("2026-12-17T09:30:00Z"), endsAt: null }];
    const list = await listSwapOffersVisibleTo({ companyId: "c1", studentId: ME, limit: 20, now });
    expect(list).toEqual([]);
  });

  it("shows nothing to a student whose bookings are blocked", async () => {
    viewer = { ...viewer, bookingBlocked: true };
    const list = await listSwapOffersVisibleTo({ companyId: "c1", studentId: ME, limit: 20, now });
    expect(list).toEqual([]);
  });

  it("shows nothing to someone who is not a student of the school", async () => {
    viewer = null;
    const list = await listSwapOffersVisibleTo({ companyId: "c1", studentId: ME, limit: 20, now });
    expect(list).toEqual([]);
  });

  it("REG-1007: hides a guida the student could not take (week full or credits)", async () => {
    takeBlockFor = (startsAt) => (startsAt.toISOString().startsWith("2026-12-17") ? "week_full" : null);
    const list = await listSwapOffersVisibleTo({ companyId: "c1", studentId: ME, limit: 20, now });
    expect(list).toEqual([]);
  });
});

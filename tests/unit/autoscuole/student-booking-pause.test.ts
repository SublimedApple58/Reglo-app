/**
 * REG-1007 — la pausa delle prenotazioni: UNA regola per la conferma
 * (BOOKING_SUSPENDED / UNPAID_THRESHOLD) e per le liste delle offerte
 * (posti liberati, Passaguida, recupero della casella), che con la pausa
 * attiva tornano vuote.
 */
let limits: Record<string, unknown> = {};
let unpaid = { count: 0, minutes: 0 };
const released: string[] = [];

jest.mock("@/db/prisma", () => ({ prisma: { companyMember: { findFirst: jest.fn(async () => null) } } }));
jest.mock("@/lib/autoscuole/cached-service", () => ({
  getCachedCompanyServiceLimits: jest.fn(async () => limits),
}));
jest.mock("@/lib/autoscuole/booking-block-expiry", () => ({
  releaseExpiredManualBlocks: jest.fn(async ({ userId }: { userId: string }) => {
    released.push(userId);
  }),
}));
jest.mock("@/lib/autoscuole/unpaid-auto-block", () => {
  const actual = jest.requireActual("@/lib/autoscuole/unpaid-auto-block");
  return {
    ...actual,
    getStudentUnpaidTotals: jest.fn(async () => unpaid),
    // La decisione vera (`resolveUnpaidAutoBlock`), senza scrivere sul DB.
    reconcileUnpaidAutoBlock: jest.fn(async ({ state, unpaid: u, settings }) => {
      const decision = actual.resolveUnpaidAutoBlock(state, u, settings);
      return decision.changed ? decision : state;
    }),
  };
});

import {
  resolveStudentBookingPause,
  studentBookingPauseCode,
  type StudentBookingPauseState,
} from "@/lib/autoscuole/student-booking-pause";

const member = (over: Partial<StudentBookingPauseState> = {}): StudentBookingPauseState => ({
  bookingBlocked: false,
  bookingBlockReason: null,
  bookingBlockUntil: null,
  unpaidBlockClearedAtCount: null,
  unpaidBlockClearedAtMinutes: null,
  ...over,
});
const resolve = (m: StudentBookingPauseState | null) =>
  resolveStudentBookingPause({ companyId: "c1", studentId: "s1", member: m });

beforeEach(() => {
  limits = {};
  unpaid = { count: 0, minutes: 0 };
  released.length = 0;
});

describe("resolveStudentBookingPause", () => {
  it("allievo esente dal blocco per pagamenti: debito oltre soglia ma prenota (Robatto)", async () => {
    limits = { autoBookingBlockEnabled: true, autoBookingBlockThreshold: 3 };
    unpaid = { count: 8, minutes: 480 };
    expect(await resolve(member({ unpaidAutoBlockExempt: true }))).toEqual({ paused: false, reason: null });
    // già bloccato per debito prima dell'esenzione → si scioglie
    expect(
      await resolve(member({ unpaidAutoBlockExempt: true, bookingBlocked: true, bookingBlockReason: "unpaid_threshold" })),
    ).toEqual({ paused: false, reason: null });
    // la pausa della segreteria resta
    expect(
      await resolve(member({ unpaidAutoBlockExempt: true, bookingBlocked: true, bookingBlockReason: "manual" })),
    ).toEqual({ paused: true, reason: "manual" });
  });

  it("nessuna pausa", async () => {
    expect(await resolve(member())).toEqual({ paused: false, reason: null });
  });

  it("pausa della segreteria → BOOKING_SUSPENDED", async () => {
    const pause = await resolve(member({ bookingBlocked: true, bookingBlockReason: "manual" }));
    expect(pause).toEqual({ paused: true, reason: "manual" });
    expect(studentBookingPauseCode(pause)).toBe("BOOKING_SUSPENDED");
  });

  it("pausa a tempo scaduta → rilasciata, l'allievo può prendere guide", async () => {
    const pause = await resolve(
      member({ bookingBlocked: true, bookingBlockReason: "manual", bookingBlockUntil: new Date("2020-01-01T00:00:00Z") }),
    );
    expect(pause.paused).toBe(false);
    expect(released).toEqual(["s1"]);
  });

  it("debito oltre la soglia (riga non ancora bloccata) → pausa per debito, UNPAID_THRESHOLD", async () => {
    limits = { autoBookingBlockEnabled: true, autoBookingBlockThreshold: 3 };
    unpaid = { count: 3, minutes: 180 };
    const pause = await resolve(member());
    expect(pause).toEqual({ paused: true, reason: "unpaid_threshold" });
    expect(studentBookingPauseCode(pause)).toBe("UNPAID_THRESHOLD");
  });

  it("debito sotto la soglia → nessuna pausa", async () => {
    limits = { autoBookingBlockEnabled: true, autoBookingBlockThreshold: 3 };
    unpaid = { count: 2, minutes: 120 };
    expect((await resolve(member())).paused).toBe(false);
  });

  it("non è un allievo dell'autoscuola → nessuna pausa", async () => {
    expect((await resolve(null)).paused).toBe(false);
  });
});

/**
 * REG-822 — permessi per ruolo sulle server action dell'autoscuola.
 *
 * `requireServiceAccess` dice solo «è un membro dell'autoscuola», allievi
 * compresi. Queste action leggevano o modificavano dati di tutta la scuola
 * senza guardare il ruolo. Qui ogni action viene chiamata come allievo,
 * istruttore e titolare: l'allievo deve essere rifiutato PRIMA di qualunque
 * lettura sul DB, lo staff deve passare la guardia.
 */

const FORBIDDEN = "Operazione non consentita.";
const ME = "00000000-0000-4000-8000-0000000000a1";
const UUID = "00000000-0000-4000-8000-0000000000b2";

let membership: Record<string, unknown> = {};
const dbCalls: string[] = [];

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("@/lib/utils", () => ({ formatError: (e: unknown) => String(e), cn: () => "" }));
jest.mock("@/lib/service-access", () => ({
  requireServiceAccess: jest.fn(async () => ({ membership, activeCompanyId: "c1" })),
}));
jest.mock("@/lib/autoscuole/cache", () => ({
  AUTOSCUOLE_CACHE_SEGMENTS: { AGENDA: "agenda", PAYMENTS: "payments", SETTINGS: "settings" },
  invalidateAutoscuoleCache: jest.fn(),
  buildAutoscuoleCacheKey: jest.fn(async () => "k"),
  hashCacheInput: jest.fn(() => "h"),
  readAutoscuoleCache: jest.fn(async () => null),
  writeAutoscuoleCache: jest.fn(),
}));
jest.mock("@/lib/autoscuole/cached-service", () => ({
  getCachedCompanyServiceLimits: jest.fn(async () => ({})),
}));
jest.mock("@/lib/autoscuole/push", () => ({
  sendAutoscuolaPushToUsers: jest.fn(async () => ({ sent: 0, failed: 0 })),
}));
jest.mock("@/lib/autoscuole/notify", () => ({
  EVENT_CHANNELS_WITH_WHATSAPP: [],
  PUSH_ONLY: [],
  notifyAutoscuolaUser: jest.fn(),
  notifyAutoscuolaUsers: jest.fn(),
}));
jest.mock("@/db/prisma", () => {
  const model = (name: string) =>
    new Proxy(
      {},
      {
        get: (_t, op: string) =>
          jest.fn(async () => {
            dbCalls.push(`${name}.${op}`);
            if (op === "findMany" || op === "groupBy") return [];
            if (op === "count") return 0;
            if (op === "deleteMany" || op === "updateMany") return { count: 0 };
            return null;
          }),
      },
    );
  const cache: Record<string, unknown> = {
    $queryRaw: jest.fn(async () => {
      dbCalls.push("$queryRaw");
      return [];
    }),
    $transaction: jest.fn(async () => {
      dbCalls.push("$transaction");
      return [];
    }),
  };
  return { prisma: new Proxy(cache, { get: (t, k: string) => t[k] ?? (t[k] = model(k)) }) };
});

import * as actions from "@/lib/actions/autoscuole.actions";
import * as availability from "@/lib/actions/autoscuole-availability.actions";
import * as communications from "@/lib/actions/autoscuola-communications.actions";
import * as locations from "@/lib/actions/autoscuola-locations.actions";
import * as settings from "@/lib/actions/autoscuole-settings.actions";
import * as locationInvites from "@/lib/actions/autoscuole-location-invites.actions";
import * as licensePaths from "@/lib/actions/autoscuole-license-paths.actions";

const student = { companyId: "c1", userId: ME, role: "member", autoscuolaRole: "STUDENT" };
const instructor = { companyId: "c1", userId: "u-i", role: "member", autoscuolaRole: "INSTRUCTOR" };
const owner = { companyId: "c1", userId: "u-o", role: "admin", autoscuolaRole: "OWNER" };

type Result = { success: boolean; message?: string | null };
type Call = () => Promise<Result>;
const call = (fn: unknown, ...args: unknown[]): Call =>
  () => (fn as (...a: unknown[]) => Promise<Result>)(...args);

/** Letture e scritture dello staff: titolare e istruttore sì, allievo no. */
const STAFF_ONLY: Record<string, Call> = {
  getAutoscuolaOverview: call(actions.getAutoscuolaOverview),
  getAutoscuolaAgendaBootstrapAction: call(actions.getAutoscuolaAgendaBootstrapAction, {
    from: "2026-12-01T00:00:00Z",
    to: "2026-12-08T00:00:00Z",
  }),
  getInstructorAvailabilityForAgenda: call(actions.getInstructorAvailabilityForAgenda, {
    from: "2026-12-01",
    to: "2026-12-08",
  }),
  getAutoscuolaDeadlines: call(actions.getAutoscuolaDeadlines),
  getAutoscuolaStudentsWithProgress: call(actions.getAutoscuolaStudentsWithProgress),
  getAutoscuolaStudentLessonCredits: call(actions.getAutoscuolaStudentLessonCredits, UUID),
  getAutoscuolaCases: call(actions.getAutoscuolaCases),
  createAutoscuolaCase: call(actions.createAutoscuolaCase, { studentId: UUID }),
  updateAutoscuolaCaseStatus: call(actions.updateAutoscuolaCaseStatus, { caseId: UUID, status: "iscritto" }),
  getAutoscuolaLatestStudentAppointmentNote: call(actions.getAutoscuolaLatestStudentAppointmentNote, {
    studentId: UUID,
  }),
  getAutoscuolaPaymentsOverviewAction: call(actions.getAutoscuolaPaymentsOverviewAction),
  getAutoscuolaPaymentsAppointmentsAction: call(actions.getAutoscuolaPaymentsAppointmentsAction),
  getAutoscuolaPaymentAppointmentLogsAction: call(actions.getAutoscuolaPaymentAppointmentLogsAction, UUID),
  updateAutoscuolaAppointmentStatus: call(actions.updateAutoscuolaAppointmentStatus, {
    appointmentId: UUID,
    status: "no_show",
  }),
  getAutoscuolaInstructorsDashboard: call(actions.getAutoscuolaInstructorsDashboard),
  getAutoscuolaVehicles: call(actions.getAutoscuolaVehicles),
  createAutoscuolaVehicle: call(actions.createAutoscuolaVehicle, { name: "Panda" }),
  getVoiceCallbackTasks: call(actions.getVoiceCallbackTasks),
  markVoiceCallbackTaskDone: call(actions.markVoiceCallbackTaskDone, UUID),
  getAutoscuolaInstructorWeeklyAvailabilities: call(actions.getAutoscuolaInstructorWeeklyAvailabilities),
  getAutoscuolaVehicleWeeklyAvailabilities: call(actions.getAutoscuolaVehicleWeeklyAvailabilities),
  getAutoscuolaStudentsList: call(actions.getAutoscuolaStudentsList),
  getCompanyInviteCode: call(actions.getCompanyInviteCode),
  listInstructorSickLeaves: call(actions.listInstructorSickLeaves, UUID),
  listInstructorFerie: call(actions.listInstructorFerie, UUID),
  getGroupLessonsForAgenda: call(actions.getGroupLessonsForAgenda),
  listEligibleGroupLessonInvitees: call(actions.listEligibleGroupLessonInvitees, UUID),
  getPaymentMode: call(actions.getPaymentMode),
  getLateCancellations: call(actions.getLateCancellations),
  getStudentsCompletedDrivingMinutes: call(actions.getStudentsCompletedDrivingMinutes),
  createAutoscuolaLocation: call(locations.createAutoscuolaLocation, { name: "Piazza", isPrecise: false }),
  getAutoscuolaCommunications: call(communications.getAutoscuolaCommunications),
  getChannelReachAction: call(settings.getChannelReachAction),
  getLocationInviteCodes: call(locationInvites.getLocationInviteCodes),
  getInstructorPublishedWeeks: call(availability.getInstructorPublishedWeeks, { instructorId: UUID }),
  getWeeklyAvailabilityOverrides: call(availability.getWeeklyAvailabilityOverrides, {
    ownerType: "instructor",
    ownerId: UUID,
  }),
  getDailyAvailabilityOverrides: call(availability.getDailyAvailabilityOverrides, {
    ownerType: "instructor",
    ownerId: UUID,
  }),
  "getGroupLessonInvites (di un altro allievo)": call(availability.getGroupLessonInvites, { studentId: UUID }),
  "getStudentLicensePaths (di un altro allievo)": call(licensePaths.getStudentLicensePaths, { studentId: UUID }),
};

/** Solo titolare (o admin): nemmeno l'istruttore. */
const OWNER_ONLY: Record<string, Call> = {
  sendBroadcastPush: call(actions.sendBroadcastPush, { title: "t", body: "b" }),
  clearPushDevices: call(actions.clearPushDevices),
  sendTestPushToStudent: call(actions.sendTestPushToStudent, UUID),
  createAutoscuolaInstructor: call(actions.createAutoscuolaInstructor, { userId: UUID }),
  generateTestPaymentReceipt: call(actions.generateTestPaymentReceipt, { studentId: UUID }),
  updateAutoscuolaTemplate: call(communications.updateAutoscuolaTemplate, { id: UUID, body: "x" }),
  updateAutoscuolaRule: call(communications.updateAutoscuolaRule, { id: UUID }),
  createAutoscuolaRule: call(communications.createAutoscuolaRule, {}),
  deleteAutoscuolaRule: call(communications.deleteAutoscuolaRule, { id: UUID }),
};

const run = async (fn: Call): Promise<Result> => {
  try {
    return await fn();
  } catch (error) {
    // Oltre la guardia i mock «vuoti» possono far fallire la action: a questi
    // test interessa solo se la guardia di ruolo ha lasciato passare.
    return { success: false, message: `threw: ${String(error)}` };
  }
};

beforeEach(() => {
  dbCalls.length = 0;
});

describe("REG-822 action dello staff", () => {
  describe.each(Object.entries(STAFF_ONLY))("%s", (_name, fn) => {
    it("allievo: rifiutato senza toccare il DB", async () => {
      membership = student;
      const res = await fn();
      expect(res).toMatchObject({ success: false, message: FORBIDDEN });
      expect(dbCalls).toEqual([]);
    });

    it("istruttore: passa la guardia", async () => {
      membership = instructor;
      expect((await run(fn)).message).not.toBe(FORBIDDEN);
    });

    it("titolare: passa la guardia", async () => {
      membership = owner;
      expect((await run(fn)).message).not.toBe(FORBIDDEN);
    });
  });
});

describe("REG-822 action del solo titolare", () => {
  describe.each(Object.entries(OWNER_ONLY))("%s", (_name, fn) => {
    it.each([
      ["allievo", student],
      ["istruttore", instructor],
    ])("%s: rifiutato senza toccare il DB", async (_role, who) => {
      membership = who;
      const res = await fn();
      expect(res).toMatchObject({ success: false, message: FORBIDDEN });
      expect(dbCalls).toEqual([]);
    });

    it("titolare: passa la guardia", async () => {
      membership = owner;
      expect((await run(fn)).message).not.toBe(FORBIDDEN);
    });
  });
});

describe("REG-822 dati propri dell'allievo", () => {
  it("vede i propri inviti di gruppo", async () => {
    membership = student;
    const res = await run(call(availability.getGroupLessonInvites, { studentId: ME }));
    expect(res.message).not.toBe(FORBIDDEN);
  });

  it("vede i propri percorsi patente", async () => {
    membership = student;
    const res = await run(call(licensePaths.getStudentLicensePaths, { studentId: ME }));
    expect(res.message).not.toBe(FORBIDDEN);
  });
});

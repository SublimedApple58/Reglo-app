/**
 * REG-836: Road si chiude da sola. Qui il servizio (lotti di punti, punti
 * arrivati dopo la chiusura, «Continua», chiusura dal telefono) con un DB finto.
 */

const at = (hm: string) => new Date(`2026-12-03T${hm}:00.000Z`);

type Row = {
  id: string;
  companyId: string;
  appointmentId: string;
  instructorId: string;
  studentId: string | null;
  startedById: string;
  status: string;
  mode: string;
  surface: string;
  startedAt: Date;
  endedAt: Date | null;
  autoEndAt: Date | null;
  autoClosed: boolean;
  lastSeq: number;
  lastLat: number | null;
  lastLng: number | null;
  lastPointAt: Date | null;
  groupLessonId: null;
  plan: null;
  planReached: null;
  [k: string]: unknown;
};

const state: { session: Row; batches: Array<{ seq: number; points: number[][] }>; lessonStatus: string } = {
  session: null as never,
  batches: [],
  lessonStatus: "checked_in",
};

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("@/lib/utils", () => ({ formatError: (e: unknown) => String(e), cn: () => "" }));
jest.mock("@/lib/service-access", () => ({
  requireServiceAccess: jest.fn(async () => ({
    membership: { companyId: "c1", userId: "u1", role: "admin", autoscuolaRole: "OWNER" },
  })),
}));
jest.mock("@/lib/autoscuole/cached-service", () => ({
  getCachedCompanyServiceLimits: jest.fn(async () => ({ roadEnabled: true })),
}));
jest.mock("@/lib/autoscuole/cache", () => ({
  AUTOSCUOLE_CACHE_SEGMENTS: { AGENDA: "agenda", ROAD: "road" },
  invalidateAutoscuoleCache: jest.fn(async () => undefined),
}));

jest.mock("@/db/prisma", () => {
  const empty = () => new Proxy({}, { get: () => jest.fn(async () => null) });
  const applyData = (data: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === "object" && "increment" in (v as object)) {
        state.session[k] = ((state.session[k] as number) ?? 0) + (v as { increment: number }).increment;
      } else state.session[k] = v;
    }
  };
  const models: Record<string, unknown> = {
    roadSession: {
      findFirst: jest.fn(async () => ({ ...state.session })),
      findUnique: jest.fn(async () => ({ ...state.session, appointment: { startsAt: at("19:00") } })),
      findUniqueOrThrow: jest.fn(async () => ({ ...state.session, appointment: { startsAt: at("19:00") } })),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => applyData(data)),
      updateMany: jest.fn(async ({ where, data }: { where: { status?: string }; data: Record<string, unknown> }) => {
        if (where.status && where.status !== state.session.status) return { count: 0 };
        applyData(data);
        return { count: 1 };
      }),
    },
    roadPointBatch: {
      create: jest.fn(async ({ data }: { data: { seq: number; points: number[][] } }) => state.batches.push(data)),
      findMany: jest.fn(async () => state.batches.map((b) => ({ points: b.points }))),
    },
    autoscuolaAppointment: {
      findUnique: jest.fn(async () => ({ startsAt: at("19:00"), endsAt: at("20:00") })),
      updateMany: jest.fn(async ({ data }: { data: { status?: string } }) => {
        if (data.status) state.lessonStatus = data.status;
        return { count: 1 };
      }),
    },
    roadMarker: { findMany: jest.fn(async () => []) },
  };
  return { prisma: new Proxy(models, { get: (t, k: string) => t[k] ?? (t[k] = empty()) }) };
});

import { appendRoadPoints, endRoadSession, extendRoadSession } from "@/lib/autoscuole/road/service";

const point = (hm: string, sec = 0) => [at(hm).getTime() + sec * 1000, 44.4 + sec * 0.00001, 8.9, 10, 0, 5];

/** Guida 19:00–20:00 partita alle 19:07: fine prevista 20:07, si chiude da sola alle 20:22. */
const session = (over: Partial<Row> = {}): Row => ({
  id: "s1",
  companyId: "c1",
  appointmentId: "a1",
  instructorId: "i1",
  studentId: "st1",
  startedById: "u1",
  status: "active",
  mode: "lesson",
  surface: "road",
  startedAt: at("19:07"),
  endedAt: null,
  autoEndAt: null,
  autoClosed: false,
  lastSeq: -1,
  lastLat: null,
  lastLng: null,
  lastPointAt: null,
  groupLessonId: null,
  plan: null,
  planReached: null,
  distanceMeters: 0,
  durationSec: 0,
  pointCount: 0,
  ...over,
});

const now = (hm: string) => jest.setSystemTime(at(hm));

beforeEach(() => {
  jest.useFakeTimers();
  state.session = session();
  state.batches = [];
  state.lessonStatus = "checked_in";
});
afterEach(() => jest.useRealTimers());

describe("REG-836 lotti di punti a guida in corso", () => {
  it("prima della scadenza: accettati, la guida resta aperta", async () => {
    now("20:10");
    const res = await appendRoadPoints("s1", { seq: 0, points: [point("20:09"), point("20:10")] });
    expect(res).toMatchObject({ success: true, data: { accepted: true } });
    expect(state.session.status).toBe("active");
    expect(state.batches[0].points).toHaveLength(2);
  });

  it("oltre la scadenza: tiene i punti fino alle 20:22, chiude da sola e dice al telefono di spegnere il GPS", async () => {
    now("20:23");
    const res = await appendRoadPoints("s1", { seq: 0, points: [point("20:21"), point("20:22", 30), point("20:23")] });
    expect(res).toMatchObject({ success: true, data: { accepted: false, reason: "AUTO_ENDED" } });
    expect(state.batches[0].points).toHaveLength(1);
    expect(state.session).toMatchObject({ status: "completed", autoClosed: true, endedAt: at("20:22") });
    expect(state.lessonStatus).toBe("completed");
  });

  it("telefono tornato in rete dopo la scadenza con punti vecchi: li prende tutti e chiude", async () => {
    now("20:40");
    const res = await appendRoadPoints("s1", { seq: 0, points: [point("20:05"), point("20:06")] });
    expect(res).toMatchObject({ success: true, data: { accepted: true } });
    expect(state.batches[0].points).toHaveLength(2);
    expect(state.session).toMatchObject({ status: "completed", autoClosed: true, endedAt: at("20:22") });
  });

  it("orologio del telefono avanti: prima della scadenza del server non chiude niente", async () => {
    now("20:10");
    const res = await appendRoadPoints("s1", { seq: 0, points: [point("20:30")] });
    expect(res).toMatchObject({ data: { accepted: true } });
    expect(state.session.status).toBe("active");
  });

  it("Road Exam non si chiude da solo", async () => {
    state.session = session({ mode: "exam" });
    now("21:30");
    const res = await appendRoadPoints("s1", { seq: 0, points: [point("21:29")] });
    expect(res).toMatchObject({ data: { accepted: true } });
    expect(state.session.status).toBe("active");
  });
});

describe("REG-836 punti arrivati dopo la chiusura", () => {
  it("chiusa da sola: i punti del rientro si scartano, la fine non si sposta, GPS da spegnere", async () => {
    state.session = session({ status: "completed", autoClosed: true, endedAt: at("20:22") });
    now("20:40");
    const res = await appendRoadPoints("s1", { seq: 3, points: [point("20:38"), point("20:39")] });
    expect(res).toMatchObject({ success: true, data: { accepted: false, reason: "SESSION_CLOSED" } });
    expect(state.batches).toHaveLength(0);
    expect(state.session.endedAt).toEqual(at("20:22"));
  });

  it("chiusa da sola: gli ultimi punti di PRIMA della scadenza valgono ancora", async () => {
    state.session = session({ status: "completed", autoClosed: true, endedAt: at("20:22") });
    now("20:40");
    const res = await appendRoadPoints("s1", { seq: 3, points: [point("20:20"), point("20:21")] });
    expect(res).toMatchObject({ data: { accepted: true, late: true } });
    expect(state.batches[0].points).toHaveLength(2);
    expect(state.session.endedAt).toEqual(at("20:22"));
  });

  it("abbandonata (bug del 28/11): la fine non insegue più i punti oltre la scadenza", async () => {
    state.session = session({ status: "abandoned", endedAt: at("20:20"), lastPointAt: at("20:20") });
    now("21:40");
    const res = await appendRoadPoints("s1", { seq: 9, points: [point("20:21"), point("21:39")] });
    expect(res).toMatchObject({ data: { accepted: false, reason: "SESSION_CLOSED" } });
    expect(state.batches[0].points).toHaveLength(1);
    expect(state.session.endedAt).toEqual(at("20:21"));
  });

  it("chiusa con «Termina»: come prima, i punti in ritardo si accettano senza spostare la fine", async () => {
    state.session = session({ status: "completed", endedAt: at("20:05") });
    now("20:10");
    const res = await appendRoadPoints("s1", { seq: 4, points: [point("20:04")] });
    expect(res).toMatchObject({ data: { accepted: true, late: true } });
    expect(state.session.endedAt).toEqual(at("20:05"));
  });
});

describe("REG-836 «Continua 15 min»", () => {
  it("a fine orario sposta la chiusura dalle 20:22 alle 20:37", async () => {
    now("20:07");
    const res = await extendRoadSession("s1");
    expect(res).toMatchObject({ success: true, data: { roadAutoEndAt: at("20:37").toISOString(), extended: true } });
    expect(state.session.autoEndAt).toEqual(at("20:37"));
    now("20:30");
    expect(await appendRoadPoints("s1", { seq: 0, points: [point("20:29")] })).toMatchObject({ data: { accepted: true } });
    expect(state.session.status).toBe("active");
  });

  it("richiesta ripetuta: la scadenza non si sposta due volte", async () => {
    now("20:07");
    await extendRoadSession("s1");
    const again = await extendRoadSession("s1");
    expect(again).toMatchObject({ success: true, data: { roadAutoEndAt: at("20:37").toISOString(), extended: false } });
  });

  it("dalla card di fine orario (20:00, scadenza a 22 minuti): con `from` si sposta, il doppio tocco no", async () => {
    now("20:00");
    const from = at("20:22").toISOString();
    expect(await extendRoadSession("s1", { from })).toMatchObject({ data: { roadAutoEndAt: at("20:37").toISOString(), extended: true } });
    expect(await extendRoadSession("s1", { from })).toMatchObject({ data: { roadAutoEndAt: at("20:37").toISOString(), extended: false } });
  });

  it("a scadenza passata la guida è chiusa", async () => {
    now("20:30");
    const res = await extendRoadSession("s1");
    expect(res).toMatchObject({ success: false, code: "SESSION_CLOSED" });
    expect(state.session).toMatchObject({ status: "completed", autoClosed: true, endedAt: at("20:22") });
  });

  it("Road Exam: niente da prolungare", async () => {
    state.session = session({ mode: "exam" });
    now("20:07");
    expect(await extendRoadSession("s1")).toMatchObject({ success: false, code: "EXAM_MODE" });
  });
});

describe("REG-836 chiusura mandata dal telefono", () => {
  it("`auto`: completata e segnata «chiusa da sola», mai oltre la scadenza", async () => {
    now("20:50");
    await endRoadSession("s1", { endedAt: at("20:45").toISOString(), auto: true });
    expect(state.session).toMatchObject({ status: "completed", autoClosed: true, endedAt: at("20:22") });
    expect(state.lessonStatus).toBe("completed");
  });

  it("«Termina» toccato senza rete alle 20:05, arrivato dopo la chiusura automatica: torna chiusa a mano alle 20:05", async () => {
    state.session = session({ status: "completed", autoClosed: true, endedAt: at("20:22") });
    now("21:00");
    await endRoadSession("s1", { endedAt: at("20:05").toISOString() });
    expect(state.session).toMatchObject({ status: "completed", autoClosed: false, endedAt: at("20:05") });
  });
});

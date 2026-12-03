import {
  extendRoadAutoEnd,
  roadAutoEndAt,
  roadAutoEnds,
  roadExpectedEnd,
  splitPointsAt,
} from "@/lib/autoscuole/road/auto-end";
import type { RoadPoint } from "@/lib/autoscuole/road/geo";
import { autoCloseRoadSession, runRoadMaintenance } from "@/lib/autoscuole/road/maintenance";

const at = (hm: string) => new Date(`2026-12-03T${hm}:00.000Z`);
const lesson = { startsAt: at("19:00"), endsAt: at("20:00") };

describe("REG-836 fine prevista e scadenza", () => {
  it("guida partita in orario: scade a fine prenotata + 15 min", () => {
    expect(roadExpectedEnd(lesson, at("19:00"))).toEqual(at("20:00"));
    expect(roadAutoEndAt({ startedAt: at("19:00") }, lesson)).toEqual(at("20:15"));
  });

  it("caso Robatto: partita alle 19:07, la fine prevista è l'avvio + la durata (20:07), scade alle 20:22", () => {
    expect(roadExpectedEnd(lesson, at("19:07"))).toEqual(at("20:07"));
    expect(roadAutoEndAt({ startedAt: at("19:07") }, lesson)).toEqual(at("20:22"));
  });

  it("partita in anticipo: vale la fine prenotata, non si accorcia", () => {
    expect(roadAutoEndAt({ startedAt: at("18:50") }, lesson)).toEqual(at("20:15"));
  });

  it("guida senza fine: un'ora", () => {
    expect(roadAutoEndAt({ startedAt: at("19:00") }, { startsAt: at("19:00"), endsAt: null })).toEqual(at("20:15"));
  });

  it("«Continua» già toccato: vale la scadenza spostata", () => {
    expect(roadAutoEndAt({ startedAt: at("19:00"), autoEndAt: at("20:30") }, lesson)).toEqual(at("20:30"));
  });

  it("una scadenza salvata più bassa di quella calcolata non accorcia", () => {
    expect(roadAutoEndAt({ startedAt: at("19:20"), autoEndAt: at("20:15") }, lesson)).toEqual(at("20:35"));
  });

  it("esami esclusi, guide singole e di gruppo dentro", () => {
    expect(roadAutoEnds("exam")).toBe(false);
    expect(roadAutoEnds("lesson")).toBe(true);
    expect(roadAutoEnds("group")).toBe(true);
    expect(roadAutoEnds(undefined)).toBe(true);
  });
});

describe("REG-836 «Continua 15 min»", () => {
  it("a fine orario sposta la scadenza di 15 minuti", () => {
    expect(extendRoadAutoEnd(at("20:15"), at("20:00"))).toEqual({ autoEndAt: at("20:30"), outcome: "extended" });
  });

  it("doppio tocco: la seconda richiesta non sposta ancora (mancano più di 20 minuti)", () => {
    const first = extendRoadAutoEnd(at("20:15"), at("20:00"));
    expect(extendRoadAutoEnd(first.autoEndAt, at("20:00"))).toEqual({ autoEndAt: at("20:30"), outcome: "unchanged" });
  });

  it("si può continuare ancora quando la nuova scadenza si avvicina", () => {
    expect(extendRoadAutoEnd(at("20:30"), at("20:25"))).toEqual({ autoEndAt: at("20:45"), outcome: "extended" });
  });

  it("con `from`: vale anche lontano dalla scadenza (guida partita tardi), ma una sola volta", () => {
    // Guida 19:00–20:00 partita alle 19:07: a fine orario (20:00) la scadenza è 20:22, a 22 minuti.
    expect(extendRoadAutoEnd(at("20:22"), at("20:00"), at("20:22"))).toEqual({ autoEndAt: at("20:37"), outcome: "extended" });
    expect(extendRoadAutoEnd(at("20:37"), at("20:00"), at("20:22"))).toEqual({ autoEndAt: at("20:37"), outcome: "unchanged" });
  });

  it("partita un attimo prima della scadenza vale ancora, oltre il minuto no", () => {
    expect(extendRoadAutoEnd(at("20:15"), new Date(at("20:15").getTime() + 30_000)).outcome).toBe("extended");
    expect(extendRoadAutoEnd(at("20:15"), at("20:17"))).toEqual({ autoEndAt: at("20:15"), outcome: "closed" });
  });
});

describe("REG-836 punti oltre la scadenza", () => {
  const p = (hm: string): RoadPoint => [at(hm).getTime(), 44.4, 8.9, 10, 0, 5];

  it("tiene i punti fino alla scadenza e dice se ce n'erano dopo", () => {
    const cut = splitPointsAt([p("20:13"), p("20:15"), p("20:16")], at("20:15"));
    expect(cut.keep).toHaveLength(2);
    expect(cut.over).toBe(true);
  });

  it("lotto tutto dentro: niente da scartare", () => {
    expect(splitPointsAt([p("20:10"), p("20:14")], at("20:15"))).toEqual({ keep: [p("20:10"), p("20:14")], over: false });
  });
});

type Session = {
  id: string;
  companyId: string;
  appointmentId: string;
  mode: string;
  status: string;
  startedAt: Date;
  autoEndAt: Date | null;
  lastPointAt: Date | null;
  endedAt?: Date;
  autoClosed?: boolean;
  appointment: { startsAt: Date; endsAt: Date | null };
};

/** DB finta: sessioni attive, guide e posti del gruppo. */
function fakeDb(sessions: Session[], participants: Record<string, string[]> = {}) {
  const lessons: Array<{ ids: string[]; data: Record<string, unknown> }> = [];
  const groupWrites: string[] = [];
  const db = {
    roadSession: {
      findMany: jest.fn(async () => sessions.filter((s) => s.status === "active")),
      findUniqueOrThrow: jest.fn(async ({ where }: { where: { id: string } }) => sessions.find((s) => s.id === where.id)),
      updateMany: jest.fn(async ({ where, data }: { where: { id: string; status: string }; data: Partial<Session> }) => {
        const s = sessions.find((x) => x.id === where.id && x.status === where.status);
        if (!s) return { count: 0 };
        Object.assign(s, data);
        return { count: 1 };
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<Session> }) =>
        Object.assign(sessions.find((s) => s.id === where.id)!, data),
      ),
      deleteMany: jest.fn(async () => ({ count: 0 })),
    },
    roadPointBatch: { findMany: jest.fn(async () => []) },
    autoscuolaAppointment: {
      updateMany: jest.fn(async ({ where, data }: { where: { id: string | { in: string[] } }; data: Record<string, unknown> }) => {
        lessons.push({ ids: typeof where.id === "string" ? [where.id] : where.id.in, data });
        return { count: 1 };
      }),
    },
    roadSessionParticipant: {
      findMany: jest.fn(async ({ where }: { where: { sessionId: string } }) =>
        (participants[where.sessionId] ?? []).map((appointmentId) => ({ appointmentId })),
      ),
      updateMany: jest.fn(async () => groupWrites.push("left")),
    },
    roadSessionTurn: { updateMany: jest.fn(async () => groupWrites.push("turn")) },
  };
  return { db: db as never, lessons, groupWrites };
}

const session = (over: Partial<Session> = {}): Session => ({
  id: "s1",
  companyId: "c1",
  appointmentId: "a1",
  mode: "lesson",
  status: "active",
  startedAt: at("19:07"),
  autoEndAt: null,
  lastPointAt: at("20:40"),
  appointment: lesson,
  ...over,
});

describe("REG-836 job di manutenzione", () => {
  it("prima della scadenza non tocca niente", async () => {
    const s = session();
    const { db, lessons } = fakeDb([s]);
    const res = await runRoadMaintenance(db, at("20:21"));
    expect(res).toMatchObject({ closed: 0, autoClosed: 0, companies: [] });
    expect(s.status).toBe("active");
    expect(lessons).toHaveLength(0);
  });

  it("oltre la scadenza chiude da sola: completata, fine = la scadenza (non l'ultimo punto), guida completata", async () => {
    const s = session();
    const { db, lessons } = fakeDb([s]);
    const res = await runRoadMaintenance(db, at("20:45"));
    expect(res).toMatchObject({ closed: 0, autoClosed: 1, companies: ["c1"] });
    expect(s).toMatchObject({ status: "completed", autoClosed: true, endedAt: at("20:22") });
    expect(lessons).toEqual([{ ids: ["a1"], data: { status: "completed" } }]);
  });

  it("rispetta la scadenza spostata da «Continua»", async () => {
    const s = session({ autoEndAt: at("20:52") });
    const { db } = fakeDb([s]);
    expect((await runRoadMaintenance(db, at("20:45"))).autoClosed).toBe(0);
    expect((await runRoadMaintenance(db, at("20:53"))).autoClosed).toBe(1);
    expect(s.endedAt).toEqual(at("20:52"));
  });

  it("uscita di gruppo: presenti completati e turni chiusi, niente orari cambiati", async () => {
    const s = session({ mode: "group", startedAt: at("19:00") });
    const { db, lessons, groupWrites } = fakeDb([s], { s1: ["a1", "a2"] });
    await runRoadMaintenance(db, at("20:16"));
    expect(s).toMatchObject({ status: "completed", autoClosed: true, endedAt: at("20:15") });
    expect(groupWrites).toEqual(["left", "turn"]);
    expect(lessons).toEqual([{ ids: ["a1", "a2"], data: { status: "completed" } }]);
  });

  it("esame: resta la regola di prima, abbandonata a fine + 30 min sull'ultimo punto", async () => {
    const s = session({ mode: "exam", startedAt: at("19:00"), lastPointAt: at("20:10") });
    const { db, lessons } = fakeDb([s]);
    expect(await runRoadMaintenance(db, at("20:20"))).toMatchObject({ closed: 0, autoClosed: 0 });
    expect(await runRoadMaintenance(db, at("20:31"))).toMatchObject({ closed: 1, autoClosed: 0 });
    expect(s).toMatchObject({ status: "abandoned", endedAt: at("20:10") });
    expect(s.autoClosed).toBeUndefined();
    expect(lessons).toHaveLength(0);
  });

  it("già chiusa da «Termina» nel frattempo: non la riscrive", async () => {
    const s = session({ status: "completed", endedAt: at("20:05") });
    const { db, lessons } = fakeDb([s]);
    expect(await autoCloseRoadSession(db, s, at("20:22"))).toBe(false);
    expect(s.endedAt).toEqual(at("20:05"));
    expect(lessons).toHaveLength(0);
  });
});

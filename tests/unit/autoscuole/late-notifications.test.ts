/** @jest-environment node */
const db = {
  autoscuolaAppointment: { findMany: jest.fn(), fields: { penaltyCutoffAt: "cutoff" } },
  autoscuolaNotification: {
    findMany: jest.fn(),
    updateMany: jest.fn(async () => ({ count: 0 })),
    deleteMany: jest.fn(async () => ({ count: 0 })),
    createMany: jest.fn(async () => ({ count: 1 })),
    createManyAndReturn: jest.fn(async (x: { data: unknown[] }) => x.data),
  },
  companyMember: { findMany: jest.fn(async () => [{ userId: "owner" }]) },
  $transaction: jest.fn(async (x: Promise<unknown>[] | ((tx: unknown) => unknown)): Promise<unknown> => (typeof x === "function" ? x(db) : Promise.all(x))),
};
const notify = jest.fn(async () => undefined);
jest.mock("@/db/prisma", () => ({ get prisma() { return db; } }));
jest.mock("@/lib/autoscuole/notify", () => ({ PUSH_ONLY: ["push"], notifyAutoscuolaUsers: (...a: unknown[]) => notify(...(a as [])) }));
jest.mock("@/lib/cache/redis", () => ({ getRedis: () => null }));

import { lateNoticeText } from "@/lib/autoscuole/late-notices";
import { syncLateNotifications } from "@/lib/autoscuole/late-notifications";

const START = { id: "s", dedupeKey: "late:start", meta: null, hiddenAt: new Date() };
const late = (id: string, cancelledAt: Date) => ({
  id,
  status: "cancelled",
  studentId: "a",
  startsAt: new Date(cancelledAt.getTime() + 3 * 3_600_000),
  endsAt: null,
  cancelledAt,
  outcomeAt: null,
  type: "guida",
  creditApplied: false,
  student: { name: "Anna" },
  instructor: null,
});
const created = () => db.autoscuolaNotification.createManyAndReturn.mock.calls.flatMap(([x]) => x.data as Array<Record<string, unknown>>);

beforeEach(() => jest.clearAllMocks());

it("una tardiva nuova: riga da leggere e push a titolare e istruttore-titolare", async () => {
  db.autoscuolaNotification.findMany.mockResolvedValue([START]);
  db.autoscuolaAppointment.findMany.mockResolvedValue([late("g1", new Date())]);
  await syncLateNotifications("c1");
  expect(created()).toEqual([expect.objectContaining({ dedupeKey: "late:g1", appointmentId: "g1", kind: "late_cancellation" })]);
  expect(created()[0]).not.toHaveProperty("readAt");
  expect(db.companyMember.findMany).toHaveBeenCalledWith(
    expect.objectContaining({ where: { companyId: "c1", autoscuolaRole: { in: ["OWNER", "INSTRUCTOR_OWNER"] } } }),
  );
  expect(notify).toHaveBeenCalledWith([{ userId: "owner" }], expect.objectContaining({ title: "Guida di Anna annullata 3 h prima" }));
});

it("primo allineamento: gli arretrati entrano letti e senza push, quella appena successa no", async () => {
  const old = new Date("2026-06-22T10:00:00Z");
  db.autoscuolaNotification.findMany.mockResolvedValue([]);
  db.autoscuolaAppointment.findMany.mockResolvedValue([late("old", old), late("new", new Date())]);
  await syncLateNotifications("c1");
  expect(created()).toEqual([
    expect.objectContaining({ dedupeKey: "late:old", createdAt: old, readAt: expect.any(Date) }),
    expect.objectContaining({ dedupeKey: "late:new" }),
  ]);
  expect(notify).toHaveBeenCalledTimes(1);
});

it("decisa: la riga si risolve, quella nascosta con «Cancella tutte» sparisce; niente push", async () => {
  db.autoscuolaNotification.findMany.mockResolvedValue([
    START,
    { id: "n1", dedupeKey: "late:g1", meta: {}, hiddenAt: null },
    { id: "n2", dedupeKey: "late:g2", meta: {}, hiddenAt: new Date() },
  ]);
  db.autoscuolaAppointment.findMany.mockResolvedValue([]);
  await syncLateNotifications("c1");
  expect(db.autoscuolaNotification.updateMany).toHaveBeenLastCalledWith({ where: { id: { in: ["n1"] } }, data: { resolvedAt: expect.any(Date), dedupeKey: null } });
  expect(db.autoscuolaNotification.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["n2"] } } });
  expect(notify).not.toHaveBeenCalled();
});

it("nascosta e ancora da decidere: non rinasce", async () => {
  db.autoscuolaNotification.findMany.mockResolvedValue([START, { id: "n1", dedupeKey: "late:g1", meta: {}, hiddenAt: new Date() }]);
  db.autoscuolaAppointment.findMany.mockResolvedValue([late("g1", new Date())]);
  await syncLateNotifications("c1");
  expect(db.autoscuolaNotification.createManyAndReturn).not.toHaveBeenCalled();
});

it("parole: ora italiana, credito o da pagare, mai «addebita»", () => {
  expect(lateNoticeText("Anna", "2026-12-15T14:00:00Z", { absent: true, notice: null, credit: false })).toEqual({
    title: "Anna assente, nessun preavviso",
    sub: "Mar 15 dic, 15:00. La segni da pagare?",
  });
  expect(lateNoticeText("Anna", null, { absent: false, notice: 45, credit: true })).toEqual({ title: "Guida di Anna annullata 45 min prima", sub: "Trattieni il credito?" });
});

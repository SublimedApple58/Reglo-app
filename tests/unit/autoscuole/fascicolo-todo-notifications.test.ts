/** @jest-environment node */
const db = {
  autoscuolaNotification: {
    findMany: jest.fn(),
    updateMany: jest.fn(async () => ({ count: 0 })),
    deleteMany: jest.fn(async () => ({ count: 0 })),
    createManyAndReturn: jest.fn(),
  },
  companyMember: { findMany: jest.fn(async () => [{ userId: "owner" }]) },
  $transaction: jest.fn(async (x: Promise<unknown>[]) => Promise.all(x)),
};
const notify = jest.fn(async () => undefined);
const gestionale = { on: true };
jest.mock("@/db/prisma", () => ({ get prisma() { return db; } }));
jest.mock("@/lib/autoscuole/notify", () => ({ PUSH_ONLY: ["push"], notifyAutoscuolaUsers: (...a: unknown[]) => notify(...(a as [])) }));
jest.mock("@/lib/cache/redis", () => ({ getRedis: () => null }));
jest.mock("@/lib/services", () => ({ isGestionaleEnabled: () => gestionale.on, normalizeCompanyServices: (x: unknown) => x }));

import { syncTodoNotifications } from "@/lib/autoscuole/fascicolo/todo-notifications";
import type { FascicoloTodo } from "@/lib/autoscuole/fascicolo/todo";

const company = { id: "c1", services: [] as never };
const todo: FascicoloTodo = {
  count: 1,
  ready: [{ studentId: "a", name: "Anna", firstName: "Anna", lastName: "" }],
  notReady: [],
  toReview: [],
  expiring: [],
  sentBack: [],
};

beforeEach(() => {
  jest.clearAllMocks();
  gestionale.on = true;
  db.autoscuolaNotification.findMany.mockResolvedValue([]);
});

it("push solo a titolare e istruttore-titolare, mai all'istruttore semplice", async () => {
  db.autoscuolaNotification.createManyAndReturn.mockResolvedValue([{ studentName: "Anna", meta: { type: "go" } }]);
  await syncTodoNotifications(company, todo);
  expect(db.companyMember.findMany).toHaveBeenCalledWith(
    expect.objectContaining({ where: { companyId: "c1", autoscuolaRole: { in: ["OWNER", "INSTRUCTOR_OWNER"] } } }),
  );
  expect(notify).toHaveBeenCalledWith([{ userId: "owner" }], expect.objectContaining({ kind: "gestionale_todo", supports: ["push"], title: "Anna aspetta il via" }));
});

it("se un altro controllo l'ha già creata non parte una seconda push", async () => {
  db.autoscuolaNotification.createManyAndReturn.mockResolvedValue([]);
  await syncTodoNotifications(company, todo);
  expect(db.autoscuolaNotification.createManyAndReturn).toHaveBeenCalledWith(expect.objectContaining({ skipDuplicates: true }));
  expect(notify).not.toHaveBeenCalled();
});

it("risolta: resta nell'elenco e libera la chiave; a modulo spento non fa niente", async () => {
  db.autoscuolaNotification.findMany.mockResolvedValue([{ id: "n1", dedupeKey: "go:z", meta: {}, hiddenAt: null }]);
  await syncTodoNotifications(company, { ...todo, count: 0, ready: [] });
  expect(db.autoscuolaNotification.updateMany).toHaveBeenLastCalledWith({ where: { id: { in: ["n1"] } }, data: { resolvedAt: expect.any(Date), dedupeKey: null } });
  expect(db.autoscuolaNotification.deleteMany).not.toHaveBeenCalled();

  jest.clearAllMocks();
  gestionale.on = false;
  await syncTodoNotifications(company, todo);
  expect(db.autoscuolaNotification.findMany).not.toHaveBeenCalled();
});

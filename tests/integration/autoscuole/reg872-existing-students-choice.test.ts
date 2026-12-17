/**
 * REG-872 — la scelta del titolare sugli allievi già iscritti
 * (`chooseExistingStudentsMode`, dialog della web app): una volta sola, solo
 * titolare o admin, a modulo Gestionale acceso; cache delle impostazioni
 * svuotata dopo.
 */
const COMPANY = "2473cba9-6b1a-4d53-a856-edf029a2ff49";
const world = {
  membership: { companyId: COMPANY, role: "admin", autoscuolaRole: "OWNER" } as Record<string, unknown>,
  moduleOn: true,
  limits: {} as Record<string, unknown>,
};
const updates: unknown[] = [];
const invalidate = jest.fn(async (..._args: unknown[]) => undefined);

jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("@/lib/utils", () => ({ formatError: (e: unknown) => (e instanceof Error ? e.message : String(e)), cn: () => "" }));
jest.mock("@/lib/service-access", () => ({
  GESTIONALE_NOT_ACTIVE: "GESTIONALE_NOT_ACTIVE",
  requireGestionaleAccess: jest.fn(async () => {
    if (!world.moduleOn) throw new Error("GESTIONALE_NOT_ACTIVE");
    return { membership: world.membership, company: { id: COMPANY, services: [] } };
  }),
}));
jest.mock("@/lib/autoscuole/cache", () => ({
  AUTOSCUOLE_CACHE_SEGMENTS: { SETTINGS: "settings" },
  invalidateAutoscuoleCache: (...args: unknown[]) => invalidate(...args),
}));
jest.mock("@/lib/actions/autoscuole.actions", () => ({ updateStudentPhase: jest.fn() }));
jest.mock("@/lib/autoscuole/fascicolo/load-staff-fascicolo", () => ({ loadGoReadiness: jest.fn() }));
jest.mock("@/lib/autoscuole/notify", () => ({ PUSH_ONLY: [], notifyAutoscuolaUser: jest.fn() }));
jest.mock("@/db/prisma", () => {
  const tx = {
    companyService: {
      findFirst: jest.fn(async () => ({ id: "s1", limits: world.limits })),
      update: jest.fn(async (args: { data: { limits: Record<string, unknown> } }) => {
        updates.push(args);
        world.limits = args.data.limits;
        return {};
      }),
    },
  };
  return { prisma: { $transaction: jest.fn(async (fn: (client: unknown) => unknown) => fn(tx)) } };
});

import { chooseExistingStudentsMode } from "@/lib/actions/autoscuole-fascicolo.actions";

beforeEach(() => {
  world.membership = { companyId: COMPANY, role: "admin", autoscuolaRole: "OWNER" };
  world.moduleOn = true;
  world.limits = { gestionaleEnabled: true, gestionaleSince: "2026-12-15T09:00:00.000Z" };
  updates.length = 0;
  invalidate.mockClear();
});

it("il titolare sceglie: si salva accanto agli altri limits e la cache si svuota", async () => {
  const res = await chooseExistingStudentsMode({ mode: "dossier" });
  expect(res).toEqual({ success: true, data: { mode: "dossier" } });
  expect(world.limits).toEqual({
    gestionaleEnabled: true,
    gestionaleSince: "2026-12-15T09:00:00.000Z",
    gestionaleExistingStudents: "dossier",
  });
  expect(invalidate).toHaveBeenCalledWith({ companyId: COMPANY, segments: ["settings"] });
});

it("una volta sola: se c'è già (anche dal backoffice) resta quella e torna indietro", async () => {
  world.limits = { ...world.limits, gestionaleExistingStudents: "skip" };
  const res = await chooseExistingStudentsMode({ mode: "dossier" });
  expect(res).toEqual({ success: true, data: { mode: "skip" } });
  expect(updates).toEqual([]);
});

it("istruttore: non può scegliere", async () => {
  world.membership = { companyId: COMPANY, role: "member", autoscuolaRole: "INSTRUCTOR" };
  const res = await chooseExistingStudentsMode({ mode: "skip" });
  expect(res.success).toBe(false);
  expect(updates).toEqual([]);
});

it("modulo spento: niente", async () => {
  world.moduleOn = false;
  const res = await chooseExistingStudentsMode({ mode: "skip" });
  expect(res).toEqual({ success: false, message: "Modulo Gestionale non attivo." });
  expect(updates).toEqual([]);
});

it("valori diversi rifiutati", async () => {
  const res = await chooseExistingStudentsMode({ mode: "tutti" as never });
  expect(res.success).toBe(false);
  expect(updates).toEqual([]);
});

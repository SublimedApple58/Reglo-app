/**
 * REG-822 — le rotte rispondono 403 (non 400) quando il rifiuto è per ruolo,
 * e le due rotte con logica propria rifiutano l'allievo prima di leggere.
 */

let membership: Record<string, unknown> = {};
const dbCalls: string[] = [];

jest.mock("@/lib/utils", () => ({ formatError: (e: unknown) => String(e), cn: () => "" }));
jest.mock("@/lib/service-access", () => ({
  requireServiceAccess: jest.fn(async () => ({ membership })),
}));
jest.mock("@/db/prisma", () => {
  const model = (name: string) =>
    new Proxy({}, { get: (_t, op: string) => jest.fn(async () => (dbCalls.push(`${name}.${op}`), [])) });
  const cache: Record<string, unknown> = {};
  return { prisma: new Proxy(cache, { get: (t, k: string) => t[k] ?? (t[k] = model(k)) }) };
});
jest.mock("@/lib/actions/autoscuole.actions", () => ({
  createInstructorBlock: jest.fn(),
  updateAutoscuolaAppointmentStatus: jest.fn(async () => ({
    success: false,
    message: "Operazione non consentita.",
  })),
  getAutoscuolaCases: jest.fn(async () => ({ success: false, message: "Qualcosa è andato storto." })),
  createAutoscuolaCase: jest.fn(),
}));

import { actionHttpStatus } from "@/lib/autoscuole/access";
import { GET as getBlocks } from "@/app/api/autoscuole/instructor-blocks/route";
import { PATCH as patchStatus } from "@/app/api/autoscuole/appointments/[id]/status/route";
import { GET as getCases } from "@/app/api/autoscuole/cases/route";

const student = { companyId: "c1", userId: "s1", role: "member", autoscuolaRole: "STUDENT" };
const instructor = { companyId: "c1", userId: "u-i", role: "member", autoscuolaRole: "INSTRUCTOR" };

beforeEach(() => {
  dbCalls.length = 0;
});

describe("actionHttpStatus", () => {
  it("200 se riuscita, 403 se rifiutata per ruolo, 400 negli altri casi", () => {
    expect(actionHttpStatus({ success: true })).toBe(200);
    expect(actionHttpStatus({ success: false, message: "Operazione non consentita." })).toBe(403);
    expect(actionHttpStatus({ success: false, message: "Data non valida." })).toBe(400);
    expect(actionHttpStatus({ success: false })).toBe(400);
  });
});

describe("rotte sottili", () => {
  it("PATCH appointments/[id]/status: il rifiuto per ruolo esce come 403", async () => {
    const res = await patchStatus(
      new Request("https://reglo.test/api/autoscuole/appointments/a1/status", {
        method: "PATCH",
        body: JSON.stringify({ status: "no_show" }),
      }),
      { params: Promise.resolve({ id: "a1" }) },
    );
    expect(res.status).toBe(403);
  });

  it("un errore qualunque resta 400", async () => {
    const res = await getCases();
    expect(res.status).toBe(400);
  });
});

describe("GET instructor-blocks", () => {
  const request = () => new Request("https://reglo.test/api/autoscuole/instructor-blocks?reason=sick_leave");

  it("allievo: 403 senza leggere i blocchi", async () => {
    membership = student;
    const res = await getBlocks(request());
    expect(res.status).toBe(403);
    expect(dbCalls).toEqual([]);
  });

  it("istruttore: 200", async () => {
    membership = instructor;
    const res = await getBlocks(request());
    expect(res.status).toBe(200);
    expect(dbCalls).toEqual(["autoscuolaInstructorBlock.findMany"]);
  });
});

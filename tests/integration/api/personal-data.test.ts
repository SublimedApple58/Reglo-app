/**
 * REG-845: GET/PATCH /api/students/{me|id}/personal-data. Modulo Gestionale
 * obbligatorio; allievo e segreteria scrivono, l'istruttore legge.
 */
const membership = { userId: "stud-1", companyId: "c1", role: "member", autoscuolaRole: "STUDENT" };
jest.mock("@/lib/service-access", () => ({
  GESTIONALE_NOT_ACTIVE: "GESTIONALE_NOT_ACTIVE",
  requireGestionaleAccess: jest.fn(async () => ({ membership })),
}));
const user = {
  id: "stud-1",
  name: "Sara Bianchi",
  birthDate: null as Date | null,
  firstName: null as string | null,
  lastName: null as string | null,
  taxCode: null,
  sex: null,
  birthMunicipalityCode: null,
  birthProvince: null,
  birthCountry: null,
  birthForeignPlace: null,
  citizenship: null,
  residenceProvince: null,
  residenceMunicipalityCode: null,
  residenceStreetType: null,
  residenceStreet: null,
  residenceNumber: null,
  residencePostalCode: null,
  personalDataConfirmedAt: null,
  personalDataConfirmedById: null,
};
jest.mock("@/db/prisma", () => ({
  prisma: {
    user: {
      findUnique: jest.fn(async () => ({ ...user })),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => Object.assign(user, data)),
    },
    companyMember: { findFirst: jest.fn(async () => ({ autoscuolaRole: "STUDENT" })) },
    autoscuolaInstructor: { updateMany: jest.fn(async () => ({ count: 0 })) },
  },
}));

import { GET, PATCH } from "@/app/api/students/[studentUserId]/personal-data/route";
import { prisma } from "@/db/prisma";
import { requireGestionaleAccess } from "@/lib/service-access";

const STUDENT_ID = "11111111-1111-4111-8111-111111111111";
const params = (studentUserId: string) => ({ params: Promise.resolve({ studentUserId }) });
const patch = (id: string, body: unknown) =>
  PATCH(new Request("https://reglo.test/x", { method: "PATCH", body: JSON.stringify(body) }), params(id));
const get = (id: string) => GET(new Request("https://reglo.test/x"), params(id));

beforeEach(() => {
  Object.assign(membership, { userId: "stud-1", role: "member", autoscuolaRole: "STUDENT" });
  jest.mocked(prisma.user.update).mockClear();
});

describe("personal-data", () => {
  it("l'allievo legge la sua anagrafica, con la divisione proposta", async () => {
    const res = await get("me");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.suggestedSplit).toEqual({ firstName: "Sara", lastName: "Bianchi" });
    expect(body.checks).toHaveLength(3);
  });

  it("l'allievo scrive e conferma; provincia ricavata dal comune", async () => {
    const res = await patch("me", { firstName: "Sara", lastName: "Bianchi", residenceMunicipalityCode: "F205", confirm: true });
    expect(res.status).toBe(200);
    expect(jest.mocked(prisma.user.update).mock.calls[0][0]).toMatchObject({
      where: { id: "stud-1" },
      data: { firstName: "Sara", lastName: "Bianchi", residenceMunicipalityCode: "F205", residenceProvince: "MI", personalDataConfirmedById: "stud-1" },
    });
    expect((await res.json()).fields.residence.municipality).toEqual({ code: "F205", name: "Milano", province: "MI" });
    // REG-966: `name` derivato da nome e cognome, copia dell'istruttore allineata.
    expect(user.name).toBe("Sara Bianchi");
    expect(prisma.autoscuolaInstructor.updateMany).toHaveBeenCalledWith({ where: { userId: "stud-1" }, data: { name: "Sara Bianchi" } });
  });

  it("dati non validi: 400; comune non valido: 422 con il messaggio", async () => {
    expect((await patch("me", { firstName: "x".repeat(40) })).status).toBe(400);
    expect((await patch("me", { unknown: 1 })).status).toBe(400);
    const res = await patch("me", { residenceMunicipalityCode: "H579" });
    expect(res.status).toBe(422);
    expect((await res.json()).code).toBe("residence_municipality_invalid");
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("la segreteria scrive per un allievo della sua autoscuola", async () => {
    Object.assign(membership, { userId: "owner-1", role: "admin", autoscuolaRole: "OWNER" });
    expect((await patch(STUDENT_ID, { sex: "F" })).status).toBe(200);
  });

  it("l'istruttore legge ma non scrive; un altro allievo non vede niente", async () => {
    Object.assign(membership, { userId: "instr-1", role: "member", autoscuolaRole: "INSTRUCTOR" });
    expect((await get(STUDENT_ID)).status).toBe(200);
    expect((await patch(STUDENT_ID, { sex: "F" })).status).toBe(403);
    Object.assign(membership, { userId: "stud-2", role: "member", autoscuolaRole: "STUDENT" });
    expect((await get(STUDENT_ID)).status).toBe(403);
  });

  it("allievo di un'altra autoscuola: 404", async () => {
    Object.assign(membership, { userId: "owner-1", role: "admin", autoscuolaRole: "OWNER" });
    jest.mocked(prisma.companyMember.findFirst).mockResolvedValueOnce(null);
    expect((await get(STUDENT_ID)).status).toBe(404);
  });

  it("a modulo Gestionale spento: 403 e nessuna scrittura", async () => {
    jest.mocked(requireGestionaleAccess).mockRejectedValueOnce(new Error("GESTIONALE_NOT_ACTIVE"));
    expect((await get("me")).status).toBe(403);
    jest.mocked(requireGestionaleAccess).mockRejectedValueOnce(new Error("GESTIONALE_NOT_ACTIVE"));
    expect((await patch("me", { sex: "F" })).status).toBe(403);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});

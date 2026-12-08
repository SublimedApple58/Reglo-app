/**
 * REG-851: GET/PUT /api/students/{me|id}/medical-certificate sulla pratica aperta.
 */
const membership = { userId: "stud-1", companyId: "c1", role: "member", autoscuolaRole: "STUDENT" };
jest.mock("@/lib/service-access", () => ({
  GESTIONALE_NOT_ACTIVE: "GESTIONALE_NOT_ACTIVE",
  requireGestionaleAccess: jest.fn(async () => ({ membership, company: { id: "c1", services: [] } })),
}));
const blank = {
  medicalProtocol: null,
  medicalVisitAt: null,
  medicalDoctorType: null,
  medicalExpiresAt: null,
  medicalRestrictions: null,
  licensePath: { licenseCategory: "B" },
};
let cases: Array<Record<string, unknown>> = [];
jest.mock("@/db/prisma", () => ({
  prisma: {
    companyMember: { findFirst: jest.fn(async () => ({ autoscuolaRole: "STUDENT" })) },
    autoscuolaCase: {
      findMany: jest.fn(async () => cases),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) =>
        Object.assign(cases.find((c) => c.id === where.id)!, data),
      ),
    },
  },
}));

import { GET, PUT } from "@/app/api/students/[studentUserId]/medical-certificate/route";
import { prisma } from "@/db/prisma";
import { requireGestionaleAccess } from "@/lib/service-access";

const p = (id = "me") => ({ params: Promise.resolve({ studentUserId: id }) });
const put = (body: unknown) => PUT(new Request("https://reglo.test/x", { method: "PUT", body: JSON.stringify(body) }), p());
const CASE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CASE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

beforeEach(() => {
  cases = [{ id: CASE_A, ...blank }];
  jest.mocked(prisma.autoscuolaCase.update).mockClear();
});

describe("certificato medico", () => {
  it("l'allievo scrive protocollo e visita; la scadenza la calcola Reglo", async () => {
    const res = await put({ protocol: "ab 12345", visitAt: "2026-12-01", doctorType: "commission", restrictionCodes: ["01.01"] });
    expect(res.status).toBe(200);
    const { certificate } = await res.json();
    expect(certificate).toMatchObject({ protocol: "AB12345", doctorType: "commission", restrictionCodes: ["01.01"], licenseCategory: "B" });
    expect(certificate.expiresAt).toBe("2027-06-01");
    const body = await (await GET(new Request("https://reglo.test/x"), p())).json();
    expect(body.certificates).toHaveLength(1);
  });

  it("più pratiche aperte: bisogna scegliere", async () => {
    cases = [{ id: CASE_A, ...blank }, { id: CASE_B, ...blank }];
    expect((await put({ protocol: "AB12345" })).status).toBe(409);
    expect((await put({ caseId: CASE_B, protocol: "AB12345" })).status).toBe(200);
    expect(cases[1].medicalProtocol).toBe("AB12345");
  });

  it("nessuna pratica: 404; visita nel futuro: 422; testo libero: 400", async () => {
    expect((await put({ visitAt: "2099-01-01" })).status).toBe(422);
    expect((await put({ diagnosis: "x" })).status).toBe(400);
    cases = [];
    expect((await put({ protocol: "AB12345" })).status).toBe(404);
    expect(prisma.autoscuolaCase.update).not.toHaveBeenCalled();
  });

  it("istruttore solo lettura; modulo spento 403", async () => {
    Object.assign(membership, { userId: "instr-1", autoscuolaRole: "INSTRUCTOR" });
    const id = "11111111-1111-4111-8111-111111111111";
    expect((await GET(new Request("https://reglo.test/x"), p(id))).status).toBe(200);
    expect((await PUT(new Request("https://reglo.test/x", { method: "PUT", body: "{}" }), p(id))).status).toBe(403);
    Object.assign(membership, { userId: "stud-1", autoscuolaRole: "STUDENT" });
    jest.mocked(requireGestionaleAccess).mockRejectedValueOnce(new Error("GESTIONALE_NOT_ACTIVE"));
    expect((await put({ protocol: "AB12345" })).status).toBe(403);
  });
});

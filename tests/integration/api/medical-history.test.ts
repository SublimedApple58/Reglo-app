/**
 * REG-962: spunta del certificato anamnestico (solo segreteria, contenuto mai salvato).
 */
const membership = { userId: "owner-1", companyId: "c1", role: "admin", autoscuolaRole: "OWNER" };
jest.mock("@/lib/service-access", () => ({
  GESTIONALE_NOT_ACTIVE: "GESTIONALE_NOT_ACTIVE",
  requireGestionaleAccess: jest.fn(async () => ({ membership, company: { id: "c1", services: [] } })),
}));
let cases: Array<Record<string, unknown>> = [];
jest.mock("@/db/prisma", () => ({
  prisma: {
    companyMember: { findFirst: jest.fn(async () => ({ autoscuolaRole: "STUDENT" })) },
    user: { findMany: jest.fn(async () => [{ id: "owner-1", name: "Giulia Segreteria" }]) },
    autoscuolaCase: {
      findMany: jest.fn(async () => cases),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) =>
        Object.assign(cases.find((c) => c.id === where.id)!, data),
      ),
    },
  },
}));

import { GET, PUT } from "@/app/api/students/[studentUserId]/medical-history/route";
import { prisma } from "@/db/prisma";
import { requireGestionaleAccess } from "@/lib/service-access";

const STUDENT = "11111111-1111-4111-8111-111111111111";
const CASE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const p = (id = STUDENT) => ({ params: Promise.resolve({ studentUserId: id }) });
const put = (body: unknown, id = STUDENT) =>
  PUT(new Request("https://reglo.test/x", { method: "PUT", body: JSON.stringify(body) }), p(id));
const blank = { medicalHistoryVerifiedAt: null, medicalHistoryVerifiedById: null, licensePath: { licenseCategory: "B" } };

beforeEach(() => {
  cases = [{ id: CASE_A, ...blank }];
  Object.assign(membership, { userId: "owner-1", role: "admin", autoscuolaRole: "OWNER" });
  jest.mocked(prisma.autoscuolaCase.update).mockClear();
});

describe("certificato anamnestico", () => {
  it("la segreteria mette e toglie la spunta: quando e chi", async () => {
    let body = await (await put({ verified: true })).json();
    expect(body.cases[0]).toMatchObject({ caseId: CASE_A, verifiedBy: "Giulia Segreteria" });
    expect(body.cases[0].verifiedAt).toEqual(expect.any(String));
    body = await (await put({ verified: false })).json();
    expect(body.cases[0]).toMatchObject({ verifiedAt: null, verifiedBy: null });
  });

  it("nessun contenuto accettato", async () => {
    expect((await put({ verified: true, notes: "allergie" })).status).toBe(400);
    expect(prisma.autoscuolaCase.update).not.toHaveBeenCalled();
  });

  it("l'allievo vede ma non spunta; l'istruttore nemmeno", async () => {
    Object.assign(membership, { userId: "stud-1", role: "member", autoscuolaRole: "STUDENT" });
    expect((await GET(new Request("https://reglo.test/x"), p("me"))).status).toBe(200);
    expect((await put({ verified: true }, "me")).status).toBe(403);
    Object.assign(membership, { userId: "instr-1", role: "member", autoscuolaRole: "INSTRUCTOR" });
    expect((await put({ verified: true })).status).toBe(403);
    expect(prisma.autoscuolaCase.update).not.toHaveBeenCalled();
  });

  it("senza pratica 404, con due 409; modulo spento 403", async () => {
    cases = [];
    expect((await put({ verified: true })).status).toBe(404);
    cases = [{ id: CASE_A, ...blank }, { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", ...blank }];
    expect((await put({ verified: true })).status).toBe(409);
    jest.mocked(requireGestionaleAccess).mockRejectedValueOnce(new Error("GESTIONALE_NOT_ACTIVE"));
    expect((await put({ verified: true })).status).toBe(403);
  });
});

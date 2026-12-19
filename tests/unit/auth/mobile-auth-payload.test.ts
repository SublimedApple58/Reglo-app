const findMany = jest.fn();
jest.mock("@/db/prisma", () => ({
  prisma: { companyMember: { findMany: (...a: unknown[]) => findMany(...a) }, user: { update: jest.fn() } },
}));
jest.mock("@/lib/mobile-auth", () => ({
  issueMobileToken: async () => ({ token: "t", expiresAt: new Date(0) }),
}));
jest.mock("@/lib/storage/r2", () => ({ getSignedAssetUrl: async () => null }));
jest.mock("@/lib/autoscuole/instructors", () => ({ getOrCreateInstructorForUser: jest.fn() }));

import { buildMobileAuthPayload } from "@/lib/mobile-auth-payload";

const company = (id: string, limits: Record<string, unknown>) => ({
  id,
  name: id,
  logoKey: null,
  maintenanceScope: null,
  services: [{ serviceKey: "AUTOSCUOLE", status: "ACTIVE", limits }],
});

describe("payload di login mobile: aulaEnabled", () => {
  it("c'è in ogni company, calcolato come in /api/mobile/me", async () => {
    findMany.mockResolvedValue([
      { companyId: "con-aula", role: "member", autoscuolaRole: "STUDENT", company: company("con-aula", { aulaEnabled: true }) },
      { companyId: "senza", role: "member", autoscuolaRole: "STUDENT", company: company("senza", {}) },
    ]);
    const res = await buildMobileAuthPayload({ id: "u1", activeCompanyId: "con-aula", name: "A", email: "a@x.it" } as never);
    expect(res?.companies.map((c) => [c.id, c.aulaEnabled])).toEqual([
      ["con-aula", true],
      ["senza", false],
    ]);
  });
});

/** @jest-environment node */
const member = { role: "member", autoscuolaRole: "INSTRUCTOR" };
jest.mock("@/lib/service-access", () => ({ requireServiceAccess: jest.fn(async () => ({ membership: member })) }));
jest.mock("@/lib/utils", () => ({ formatError: String }));
jest.mock("@/lib/actions/autoscuole.actions", () => ({
  getLateCancellations: jest.fn(async () => ({ success: true, data: [{ id: "1" }] })),
  getDecidedLateCancellations: jest.fn(async () => ({ success: true, data: [] })),
}));

import { GET } from "@/app/api/autoscuole/late-cancellations/route";

it.each([
  ["member", "INSTRUCTOR", 403],
  ["admin", "INSTRUCTOR_OWNER", 200],
  ["admin", "OWNER", 200],
])("cancellazioni tardive in Agenda: %s %s → %i", async (role, autoscuolaRole, status) => {
  Object.assign(member, { role, autoscuolaRole });
  expect((await GET()).status).toBe(status);
});

/**
 * REG-966: PATCH /api/mobile/profile. Nome e cognome separati; a modulo
 * Gestionale acceso il nome lo cambia solo la segreteria.
 */
const user = { id: "u1", name: "Sara Bianchi", firstName: "Sara" as string | null, lastName: "Bianchi" as string | null, activeCompanyId: "c1", email: "s@x.it", role: "user", phone: null as string | null };
let gestionale = false;

jest.mock("@/lib/mobile-auth", () => ({
  parseBearerToken: () => "tok",
  getMobileToken: async () => ({ userId: "u1" }),
}));
jest.mock("@/lib/autoscuole/gestionale", () => ({ isGestionaleEnabled: async () => gestionale }));
jest.mock("@/lib/utils", () => ({ formatError: (e: unknown) => String(e) }));
jest.mock("@/lib/phone-e164", () => ({ toStoredPhone: (p: string) => p }));
jest.mock("@/db/prisma", () => ({
  prisma: {
    user: {
      findUnique: jest.fn(async () => ({ ...user })),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => Object.assign(user, data)),
    },
    autoscuolaInstructor: { updateMany: jest.fn(async () => ({ count: 1 })) },
  },
}));

import { PATCH } from "@/app/api/mobile/profile/route";
import { prisma } from "@/db/prisma";

const call = (body: unknown) =>
  PATCH(new Request("https://reglo.test/api/mobile/profile", { method: "PATCH", headers: { authorization: "Bearer tok" }, body: JSON.stringify(body) }));

beforeEach(() => {
  Object.assign(user, { name: "Sara Bianchi", firstName: "Sara", lastName: "Bianchi", phone: null });
  gestionale = false;
  jest.clearAllMocks();
});

describe("mobile profile — nome", () => {
  it("modulo spento: nome e cognome separati, name derivato", async () => {
    const res = await call({ firstName: "Sara Maria", lastName: "Bianchi" });
    expect(res.status).toBe(200);
    expect(user).toMatchObject({ firstName: "Sara Maria", lastName: "Bianchi", name: "Sara Maria Bianchi" });
    expect(prisma.autoscuolaInstructor.updateMany).toHaveBeenCalledWith({ where: { userId: "u1" }, data: { name: "Sara Maria Bianchi" } });
  });

  it("modulo acceso: un nome diverso è rifiutato", async () => {
    gestionale = true;
    const res = await call({ firstName: "Sara", lastName: "Verdi" });
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("name_locked");
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("modulo acceso: vecchia app che rimanda lo stesso nome col cellulare passa", async () => {
    gestionale = true;
    const res = await call({ name: "Sara Bianchi", phone: "+393331234567" });
    expect(res.status).toBe(200);
    expect(user).toMatchObject({ name: "Sara Bianchi", firstName: "Sara", phone: "+393331234567" });
    expect(prisma.autoscuolaInstructor.updateMany).not.toHaveBeenCalled();
  });

  it("solo uno dei due campi è rifiutato", async () => {
    const res = await call({ firstName: "Sara" });
    expect(res.status).toBe(400);
  });
});

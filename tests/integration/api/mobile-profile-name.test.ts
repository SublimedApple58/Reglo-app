/**
 * REG-966: PATCH /api/mobile/profile. Nome e cognome separati; a modulo
 * Gestionale acceso il nome dell'allievo lo cambia solo la segreteria.
 * REG-872: il cellulare si salva anche col nome rifiutato; lo staff e i già
 * iscritti con la scelta «non disturbarli» non sono bloccati.
 */
const user = { id: "u1", name: "Sara Bianchi", firstName: "Sara" as string | null, lastName: "Bianchi" as string | null, activeCompanyId: "c1", email: "s@x.it", role: "user", phone: null as string | null };
let gestionale = false;
let existingMode: "skip" | "dossier" = "skip";
const SINCE = new Date("2026-12-10T00:00:00Z");
const member = { autoscuolaRole: "STUDENT", createdAt: new Date("2026-12-12T00:00:00Z") };

jest.mock("@/lib/mobile-auth", () => ({
  parseBearerToken: () => "tok",
  getMobileToken: async () => ({ userId: "u1" }),
}));
jest.mock("@/lib/autoscuole/fascicolo/existing-students-server", () => ({
  loadExistingStudentsPolicy: async () => (gestionale ? { since: SINCE, mode: existingMode, chosen: true } : null),
}));
jest.mock("@/lib/utils", () => ({ formatError: (e: unknown) => String(e) }));
jest.mock("@/lib/phone-e164", () => ({ toStoredPhone: (p: string) => p }));
jest.mock("@/db/prisma", () => ({
  prisma: {
    user: {
      findUnique: jest.fn(async () => ({ ...user })),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => Object.assign(user, data)),
    },
    autoscuolaInstructor: { updateMany: jest.fn(async () => ({ count: 1 })) },
    companyMember: { findFirst: jest.fn(async () => ({ ...member })) },
  },
}));

import { PATCH } from "@/app/api/mobile/profile/route";
import { prisma } from "@/db/prisma";

const call = (body: unknown) =>
  PATCH(new Request("https://reglo.test/api/mobile/profile", { method: "PATCH", headers: { authorization: "Bearer tok" }, body: JSON.stringify(body) }));

beforeEach(() => {
  Object.assign(user, { name: "Sara Bianchi", firstName: "Sara", lastName: "Bianchi", phone: null });
  gestionale = false;
  existingMode = "skip";
  Object.assign(member, { autoscuolaRole: "STUDENT", createdAt: new Date("2026-12-12T00:00:00Z") });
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

  it("REG-872: nome rifiutato ma cellulare cambiato → il cellulare si salva e il 403 lo dice", async () => {
    gestionale = true;
    const res = await call({ name: "Sara Verdi", phone: "+393331234567" });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body).toMatchObject({ code: "name_locked", phoneSaved: true });
    expect(body.message).toMatch(/cellulare è salvato/);
    expect(user).toMatchObject({ name: "Sara Bianchi", phone: "+393331234567" });
  });

  it("REG-872: nome rifiutato col cellulare di prima → niente scritto, messaggio di sempre", async () => {
    gestionale = true;
    Object.assign(user, { phone: "+393331234567" });
    const res = await call({ name: "Sara Verdi", phone: "+393331234567" });
    expect(res.status).toBe(403);
    expect((await res.json()).phoneSaved).toBeUndefined();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("REG-872: lo staff cambia il nome anche a modulo acceso", async () => {
    gestionale = true;
    member.autoscuolaRole = "INSTRUCTOR";
    const res = await call({ firstName: "Sara", lastName: "Verdi" });
    expect(res.status).toBe(200);
    expect(user).toMatchObject({ name: "Sara Verdi" });
  });

  it("REG-872: già iscritto all'accensione — libero con «non disturbarli», bloccato con «fascicolo»", async () => {
    gestionale = true;
    member.createdAt = new Date("2026-11-01T00:00:00Z");
    expect((await call({ firstName: "Sara", lastName: "Verdi" })).status).toBe(200);
    Object.assign(user, { name: "Sara Bianchi", firstName: "Sara", lastName: "Bianchi" });
    existingMode = "dossier";
    expect((await call({ firstName: "Sara", lastName: "Verdi" })).status).toBe(403);
  });

  it("solo uno dei due campi è rifiutato", async () => {
    const res = await call({ firstName: "Sara" });
    expect(res.status).toBe(400);
  });
});

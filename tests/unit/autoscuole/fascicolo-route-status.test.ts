/**
 * GET /api/autoscuole/me/fascicolo: senza login 401 (prima il catch dava 400
 * a tutto), a modulo spento resta 200 { enabled: false }, errori della
 * richiesta 400, errori inattesi 500.
 */
const mockRequireServiceAccess = jest.fn();
const mockIsGestionaleEnabled = jest.fn();
/** `loadAppDossier` (il fascicolo letto dal DB). */
const mockFindUnique = jest.fn();

jest.mock("next/server", () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }),
  },
}));
jest.mock("@/lib/utils", () => ({ formatError: (e: Error) => e.message }));
jest.mock("@/lib/service-access", () => ({ requireServiceAccess: () => mockRequireServiceAccess() }));
// REG-872: la route legge interruttore e scelta sui già iscritti dai limits.
const mockLimits = jest.fn();
jest.mock("@/lib/autoscuole/cached-service", () => ({
  getCachedCompanyServiceLimits: async () =>
    (await mockIsGestionaleEnabled())
      ? { gestionaleEnabled: true, gestionaleSince: "2026-12-10T00:00:00.000Z", ...(mockLimits() ?? {}) }
      : {},
}));
const mockMember = { dossierGate: "pending_review" as string | null, dossierApprovedAt: null, createdAt: new Date("2026-12-16T00:00:00Z") };
jest.mock("@/lib/company-context", () => ({
  ACTIVE_COMPANY_REQUIRED: "ACTIVE_COMPANY_REQUIRED",
  NO_COMPANY_FOUND: "NO_COMPANY_FOUND",
}));
jest.mock("@/lib/maintenance", () => ({ COMPANY_MAINTENANCE: "COMPANY_MAINTENANCE" }));
// REG-866: la route legge il cancello dell'allievo accanto al fascicolo.
jest.mock("@/db/prisma", () => ({
  prisma: { companyMember: { findFirst: () => Promise.resolve({ ...mockMember }) } },
}));
jest.mock("@/lib/autoscuole/student-checks/load-app-dossier", () => ({
  loadAppDossier: () => mockFindUnique(),
}));

import { GET } from "@/app/api/autoscuole/me/fascicolo/route";

const student = { membership: { autoscuolaRole: "STUDENT", companyId: "c1", userId: "u1" } };

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
});

const call = async () => (await GET()) as unknown as { status: number; body: Record<string, unknown> };

it("senza login risponde 401", async () => {
  mockRequireServiceAccess.mockRejectedValue(new Error("USER_NOT_AUTHENTICATED"));
  expect((await call()).status).toBe(401);
});

it("utente senza autoscuola risponde 401", async () => {
  mockRequireServiceAccess.mockRejectedValue(new Error("NO_COMPANY_FOUND"));
  expect((await call()).status).toBe(401);
});

it("manutenzione e servizio spento restano 400 col messaggio di sempre", async () => {
  mockRequireServiceAccess.mockRejectedValue(new Error("COMPANY_MAINTENANCE"));
  expect(await call()).toEqual({ status: 400, body: { success: false, message: "COMPANY_MAINTENANCE" } });
  mockRequireServiceAccess.mockRejectedValue(new Error("SERVICE_NOT_ACTIVE"));
  expect((await call()).status).toBe(400);
});

it("errore inatteso risponde 500 senza dettagli", async () => {
  mockRequireServiceAccess.mockResolvedValue(student);
  mockIsGestionaleEnabled.mockResolvedValue(true);
  mockFindUnique.mockRejectedValue(new Error("connection refused"));
  expect(await call()).toEqual({ status: 500, body: { success: false, message: "Errore interno." } });
});

it("a modulo spento resta 200 { enabled: false }", async () => {
  mockRequireServiceAccess.mockResolvedValue(student);
  mockIsGestionaleEnabled.mockResolvedValue(false);
  expect(await call()).toEqual({ status: 200, body: { success: true, data: { enabled: false } } });
});

it("non allievo resta 403", async () => {
  mockRequireServiceAccess.mockResolvedValue({ membership: { ...student.membership, autoscuolaRole: "OWNER" } });
  expect((await call()).status).toBe(403);
});

it("allievo con modulo acceso risponde 200 col fascicolo", async () => {
  mockRequireServiceAccess.mockResolvedValue(student);
  mockIsGestionaleEnabled.mockResolvedValue(true);
  mockFindUnique.mockResolvedValue({ enabled: true, done: 0, total: 7, complete: false, items: [] });
  const res = await call();
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ success: true, data: { enabled: true, gate: "pending_review", approvedAt: null } });
});

describe("REG-872: allievo già iscritto all'accensione del modulo", () => {
  beforeEach(() => {
    mockRequireServiceAccess.mockResolvedValue(student);
    mockIsGestionaleEnabled.mockResolvedValue(true);
    mockFindUnique.mockResolvedValue({ enabled: true, done: 0, total: 7, complete: false, items: [] });
    Object.assign(mockMember, { dossierGate: null, createdAt: new Date("2026-11-01T00:00:00Z") });
  });
  afterAll(() => {
    Object.assign(mockMember, { dossierGate: "pending_review", createdAt: new Date("2026-12-16T00:00:00Z") });
  });

  it("scelta «non disturbarli» (o non ancora fatta): per l'app il fascicolo non c'è", async () => {
    mockLimits.mockReturnValue({ gestionaleExistingStudents: "skip" });
    expect(await call()).toEqual({ status: 200, body: { success: true, data: { enabled: false } } });
    mockLimits.mockReturnValue({});
    expect(await call()).toEqual({ status: 200, body: { success: true, data: { enabled: false } } });
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("scelta «fascicolo a tutti»: fascicolo e cancello chiuso finché non c'è il via", async () => {
    mockLimits.mockReturnValue({ gestionaleExistingStudents: "dossier" });
    const res = await call();
    expect(res.body).toMatchObject({ success: true, data: { enabled: true, gate: "pending_review" } });
  });
});

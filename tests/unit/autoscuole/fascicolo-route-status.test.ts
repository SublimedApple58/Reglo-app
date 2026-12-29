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
const mockMember = {
  dossierGate: "pending_review" as string | null,
  dossierApprovedAt: null as Date | null,
  dossierRevokedAt: null as Date | null,
  dossierRevokedById: null as string | null,
  dossierRevokeNote: null as string | null,
  dossierActivatedAt: null as Date | null,
  createdAt: new Date("2026-12-16T00:00:00Z"),
};
const mockUserFindUnique = jest.fn();
const mockRedoCount = jest.fn();
jest.mock("@/lib/company-context", () => ({
  ACTIVE_COMPANY_REQUIRED: "ACTIVE_COMPANY_REQUIRED",
  NO_COMPANY_FOUND: "NO_COMPANY_FOUND",
}));
jest.mock("@/lib/maintenance", () => ({ COMPANY_MAINTENANCE: "COMPANY_MAINTENANCE" }));
// REG-866: la route legge il cancello dell'allievo accanto al fascicolo.
jest.mock("@/db/prisma", () => ({
  prisma: {
    companyMember: { findFirst: () => Promise.resolve({ ...mockMember }) },
    // Piano 012: le richieste aperte di un già iscritto «non disturbarli».
    autoscuolaDossierRedo: { count: () => mockRedoCount() },
    // REG-981: il nome di chi ha tolto il via.
    user: { findUnique: (args: unknown) => mockUserFindUnique(args) },
  },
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

const call = async () => (await GET(new Request("https://app.reglo.it/api/autoscuole/me/fascicolo"))) as unknown as { status: number; body: Record<string, unknown> };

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
  mockFindUnique.mockResolvedValue({ enabled: true, done: 0, total: 7, complete: false, items: [], extraDocuments: [] });
  const res = await call();
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ success: true, data: { enabled: true, gate: "pending_review", approvedAt: null } });
});

describe("REG-872: allievo già iscritto all'accensione del modulo", () => {
  beforeEach(() => {
    mockRequireServiceAccess.mockResolvedValue(student);
    mockIsGestionaleEnabled.mockResolvedValue(true);
    mockFindUnique.mockResolvedValue({ enabled: true, done: 0, total: 7, complete: false, items: [], extraDocuments: [] });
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

describe("REG-981: il via e cosa resta da fare", () => {
  const item = (key: string, state: string, extra: Record<string, unknown> = {}) => ({
    key,
    title: key,
    state,
    detail: null,
    value: null,
    fields: [`${key}.first`],
    issues: [],
    redo: [],
    ...extra,
  });
  const redo = { target: "photo", field: "photo", reasons: [], note: null, message: "Rifai la foto.", requestedAt: "2026-12-17T09:00:00.000Z", requestedBy: "Giulia" };

  beforeEach(() => {
    mockRequireServiceAccess.mockResolvedValue(student);
    mockIsGestionaleEnabled.mockResolvedValue(true);
    mockLimits.mockReturnValue({});
    mockUserFindUnique.mockResolvedValue({ firstName: "Giulia" });
    mockFindUnique.mockResolvedValue({
      enabled: true,
      done: 1,
      total: 4,
      complete: false,
      items: [
        item("personal_data", "done"),
        item("tax_code", "todo"),
        item("photo_signature", "todo", { redo: [redo] }),
        item("guardian", "waiting"),
        item("medical_certificate", "review"),
      ],
      extraDocuments: [
        { requirement: "other:patente", label: "Patente", state: "todo", redo: { ...redo, target: "other:patente", field: "other:patente" } },
        { requirement: "other:visto", label: "Visto", state: "review", redo: null },
      ],
    });
  });
  afterEach(() => {
    Object.assign(mockMember, { dossierGate: "pending_review", dossierApprovedAt: null, dossierRevokedAt: null, dossierRevokedById: null, dossierRevokeNote: null });
  });

  it("mai avuto il via: waiting_go, senza revoca", async () => {
    const res = await call();
    expect(res.body.data).toMatchObject({
      gate: "pending_review",
      access: { status: "waiting_go", revokedAt: null, revokedBy: null, revokeNote: null },
    });
    expect(mockUserFindUnique).not.toHaveBeenCalled();
  });

  it("dentro a fascicolo incompleto: inside, e outstanding dice cosa manca, cosa è rimandato e cosa si aspetta", async () => {
    Object.assign(mockMember, { dossierGate: "approved", dossierApprovedAt: new Date("2026-12-17T10:00:00Z") });
    const res = await call();
    const data = res.body.data as Record<string, unknown>;
    expect(data).toMatchObject({ gate: "approved", access: { status: "inside" } });
    expect(data.outstanding).toEqual({
      any: true,
      todo: [{ key: "tax_code", title: "tax_code", field: "tax_code.first", target: null, requestedAt: null, requestedBy: null, note: null, message: null }],
      redo: [
        { ...redo, key: "photo_signature" },
        { ...redo, target: "other:patente", field: "other:patente", key: "other:patente" },
      ],
      waiting: [{ key: "guardian", title: "guardian" }],
    });
  });

  it("via tolto: revoked con quando, chi (nome di battesimo) e la nota", async () => {
    Object.assign(mockMember, {
      dossierRevokedAt: new Date("2026-12-17T11:00:00Z"),
      dossierRevokedById: "00000000-0000-4000-8000-0000000000a1",
      dossierRevokeNote: "Rimanda il certificato.",
    });
    const res = await call();
    expect(res.body.data).toMatchObject({
      gate: "pending_review",
      access: {
        status: "revoked",
        revokedAt: "2026-12-17T11:00:00.000Z",
        revokedBy: "Giulia",
        revokeNote: "Rimanda il certificato.",
      },
    });
  });

  it("fascicolo completo: outstanding vuoto", async () => {
    Object.assign(mockMember, { dossierGate: "approved" });
    mockFindUnique.mockResolvedValue({ enabled: true, done: 1, total: 1, complete: true, items: [item("tax_code", "done")], extraDocuments: [] });
    const res = await call();
    expect((res.body.data as Record<string, unknown>).outstanding).toEqual({ any: false, todo: [], redo: [], waiting: [] });
  });
});

describe("piano 012: richieste singole a un già iscritto «non disturbarli»", () => {
  const photoItem = (over: Record<string, unknown> = {}) => ({
    key: "photo_signature",
    title: "Foto e firma",
    state: "todo",
    detail: null,
    value: "Da rifare",
    fields: ["photo", "signature"],
    issues: [],
    redo: [
      { target: "photo", field: "photo", reasons: [], note: null, message: "Foto da rifare.", requestedAt: "2026-12-26T08:00:00.000Z", requestedBy: "Marta" },
    ],
    requests: [],
    ...over,
  });
  const taxItem = { key: "tax_code", title: "Codice fiscale", state: "todo", detail: null, value: null, fields: ["taxCode"], issues: [], redo: [], requests: [] };
  const withSupports = async (supports?: string) =>
    (await GET(new Request(`https://app.reglo.it/api/autoscuole/me/fascicolo${supports ? `?supports=${supports}` : ""}`))) as unknown as {
      status: number;
      body: { success: boolean; data: Record<string, unknown> };
    };

  beforeEach(() => {
    mockRequireServiceAccess.mockResolvedValue(student);
    mockIsGestionaleEnabled.mockResolvedValue(true);
    mockLimits.mockReturnValue({ gestionaleExistingStudents: "skip" });
    Object.assign(mockMember, { dossierGate: null, createdAt: new Date("2026-11-01T00:00:00Z") });
    mockFindUnique.mockResolvedValue({ enabled: true, done: 0, total: 2, complete: false, items: [photoItem(), taxItem], extraDocuments: [] });
  });
  afterAll(() => {
    Object.assign(mockMember, { dossierGate: "pending_review", createdAt: new Date("2026-12-16T00:00:00Z"), dossierActivatedAt: null });
  });

  it("le app di oggi (senza supports) ricevono sempre enabled: false", async () => {
    mockRedoCount.mockResolvedValue(1);
    expect((await withSupports()).body.data).toEqual({ enabled: false });
    expect(mockRedoCount).not.toHaveBeenCalled();
  });

  it("con supports=requests ma nessuna richiesta aperta: enabled: false", async () => {
    mockRedoCount.mockResolvedValue(0);
    expect((await withSupports("requests")).body.data).toEqual({ enabled: false });
  });

  it("con supports=requests e una richiesta aperta: scope requests, solo quella voce, dentro l'app", async () => {
    mockRedoCount.mockResolvedValue(1);
    const data = (await withSupports("requests")).body.data;
    expect(data).toMatchObject({
      enabled: true,
      scope: "requests",
      gate: "approved",
      approvedAt: null,
      access: { status: "inside", revokedAt: null, revokedBy: null, revokeNote: null },
      total: 1,
      complete: false,
    });
    expect((data.items as Array<{ key: string }>).map((i) => i.key)).toEqual(["photo_signature"]);
    expect(data.outstanding).toMatchObject({ any: true, todo: [], waiting: [], redo: [expect.objectContaining({ key: "photo_signature", target: "photo" })] });
  });

  it("attivato (totale): risposta piena con scope full", async () => {
    Object.assign(mockMember, { dossierActivatedAt: new Date("2026-12-26T09:00:00Z") });
    const data = (await withSupports("requests")).body.data;
    expect(data).toMatchObject({ enabled: true, scope: "full", gate: "approved", access: { status: "inside" } });
    expect((data.items as unknown[]).length).toBe(2);
    Object.assign(mockMember, { dossierActivatedAt: null });
  });
});

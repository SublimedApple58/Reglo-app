/**
 * REG-849: documenti del fascicolo — elenco, URL di caricamento, scrittura per
 * voce. Modulo Gestionale obbligatorio; file solo con URL firmati.
 */
const membership = { userId: "stud-1", companyId: "c1", role: "member", autoscuolaRole: "STUDENT" };
const company = { id: "c1", services: [] };
jest.mock("@/lib/service-access", () => ({
  GESTIONALE_NOT_ACTIVE: "GESTIONALE_NOT_ACTIVE",
  requireGestionaleAccess: jest.fn(async () => ({ membership, company })),
}));
jest.mock("@/lib/storage/document-files", () => {
  const actual = jest.requireActual("@/lib/storage/document-files");
  return {
    ...actual,
    presignDocumentUpload: jest.fn(async (key: string) => `https://r2.test/put/${key}?sig=1`),
    presignDocumentView: jest.fn(async (key: string) => `https://r2.test/get/${key}?sig=1`),
    documentFileExists: jest.fn(async () => true),
  };
});
jest.mock("@/lib/storage/r2", () => ({ getR2Bucket: () => "b", getR2Client: () => ({}) }));
type Doc = Record<string, unknown>;
const docs: Doc[] = [];
jest.mock("@/db/prisma", () => ({
  prisma: {
    user: { findUnique: jest.fn(async () => ({ citizenship: "ITA", birthDate: new Date("2000-01-01T00:00:00Z") })) },
    autoscuolaLicensePath: { findFirst: jest.fn(async () => ({ licenseCategory: "B" })) },
    companyMember: { findFirst: jest.fn(async () => ({ autoscuolaRole: "STUDENT" })) },
    autoscuolaStudentGuardian: { findUnique: jest.fn(async () => null) },
    autoscuolaDocument: {
      findMany: jest.fn(async () => docs),
      create: jest.fn(async ({ data }: { data: Doc }) => {
        const d = { id: "d1", updatedAt: new Date(), readData: null, readAt: null, issuer: null, issuedAt: null, documentType: null, backKey: null, confirmedById: null, ...data };
        docs.push(d);
        return d;
      }),
      // Come Prisma: i campi `undefined` non si toccano.
      update: jest.fn(async ({ data }: { data: Doc }) =>
        Object.assign(docs[0], Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)), { updatedAt: new Date() }),
      ),
    },
  },
}));

import { GET } from "@/app/api/students/[studentUserId]/documents/route";
import { PUT } from "@/app/api/students/[studentUserId]/documents/[requirement]/route";
import { POST as UPLOAD } from "@/app/api/students/[studentUserId]/documents/uploads/route";
import { prisma } from "@/db/prisma";
import { requireGestionaleAccess } from "@/lib/service-access";
import { documentFileExists } from "@/lib/storage/document-files";

const KEY = "fascicolo/c1/stud-1/123e4567-e89b-42d3-a456-426614174000.jpg";
const p = (studentUserId: string, requirement?: string) => ({ params: Promise.resolve({ studentUserId, requirement: requirement ?? "" }) });
const req = (method: string, body?: unknown) =>
  new Request("https://reglo.test/x", { method, body: body === undefined ? undefined : JSON.stringify(body) });

beforeEach(() => {
  docs.length = 0;
  Object.assign(membership, { userId: "stud-1", role: "member", autoscuolaRole: "STUDENT" });
});

describe("documenti del fascicolo", () => {
  it("elenco: voci richieste per l'allievo, tutte mancanti", async () => {
    const res = await GET(req("GET"), p("me"));
    expect(res.status).toBe(200);
    const { items } = await res.json();
    expect(items.map((i: { requirement: { key: string }; status: string }) => `${i.requirement.key}:${i.status}`)).toEqual([
      "identity:missing",
      "health_card:missing",
      "medical_receipt:missing",
    ]);
  });

  it("URL di caricamento: chiave casuale sotto la cartella dell'allievo; tipi e misure limitati", async () => {
    const res = await UPLOAD(req("POST", { contentType: "image/jpeg", size: 2_000_000 }), p("me"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.key).toMatch(/^fascicolo\/c1\/stud-1\/[0-9a-f-]{36}\.jpg$/);
    expect(body.uploadUrl).toContain("sig=");
    expect((await UPLOAD(req("POST", { contentType: "text/html", size: 10 }), p("me"))).status).toBe(400);
    expect((await UPLOAD(req("POST", { contentType: "image/jpeg", size: 11 * 1024 * 1024 }), p("me"))).status).toBe(400);
  });

  it("scrive il documento d'identità, poi la conferma; cambiare i dati toglie la conferma", async () => {
    let res = await PUT(req("PUT", { documentType: "identity_card", frontKey: KEY, number: "CA12345AB", expiresAt: "2031-04-12" }), p("me", "identity"));
    expect(res.status).toBe(200);
    let { item } = await res.json();
    expect(item.status).toBe("review");
    expect(item.document.front).toBe(`https://r2.test/get/${KEY}?sig=1`);

    res = await PUT(req("PUT", { confirm: true }), p("me", "identity"));
    ({ item } = await res.json());
    expect(item.status).toBe("ok");

    res = await PUT(req("PUT", { number: "CA99999ZZ" }), p("me", "identity"));
    ({ item } = await res.json());
    expect(item.status).toBe("review");
  });

  it("documento scaduto", async () => {
    const res = await PUT(req("PUT", { frontKey: KEY, number: "X", expiresAt: "2020-01-01", confirm: true }), p("me", "identity"));
    expect((await res.json()).item.status).toBe("expired");
  });

  it("registra chi ha caricato fronte e retro; salvare i dati non cambia l'autore (REG-965)", async () => {
    const SID = "22222222-2222-4222-8222-222222222222";
    const file = (n: number) => `fascicolo/c1/${SID}/${n}23e4567-e89b-42d3-a456-426614174000.jpg`;
    const ok = async (res: Response | Promise<Response>) => expect((await res).status).toBe(200);
    // L'allievo carica il fronte.
    Object.assign(membership, { userId: SID });
    await ok(PUT(req("PUT", { frontKey: file(1), number: "CA12345AB", expiresAt: "2031-04-12" }), p("me", "identity")));
    expect(docs[0]).toMatchObject({ frontUploadedById: SID });
    expect(docs[0].backUploadedById ?? null).toBeNull();

    // La segreteria aggiunge il retro e corregge il numero: il fronte resta dell'allievo.
    Object.assign(membership, { userId: "own-1", autoscuolaRole: "OWNER" });
    await ok(PUT(req("PUT", { backKey: file(2), number: "CA12345AC", confirm: true }), p(SID, "identity")));
    expect(docs[0]).toMatchObject({ frontUploadedById: SID, backUploadedById: "own-1", confirmedById: "own-1" });

    // Rimandare la stessa chiave non è un caricamento nuovo.
    await ok(PUT(req("PUT", { frontKey: file(1), backKey: file(2) }), p(SID, "identity")));
    expect(docs[0]).toMatchObject({ frontUploadedById: SID, backUploadedById: "own-1" });

    // La segreteria sostituisce il fronte: ora è suo.
    await ok(PUT(req("PUT", { frontKey: file(3), confirm: true }), p(SID, "identity")));
    expect(docs[0]).toMatchObject({ frontKey: file(3), frontUploadedById: "own-1", backUploadedById: "own-1" });
  });

  it("rifiuta file di altri, file non caricati, voci non richieste", async () => {
    expect((await PUT(req("PUT", { frontKey: "fascicolo/c1/altro/123e4567-e89b-42d3-a456-426614174000.jpg" }), p("me", "identity"))).status).toBe(400);
    jest.mocked(documentFileExists).mockResolvedValueOnce(false);
    expect((await PUT(req("PUT", { frontKey: KEY }), p("me", "identity"))).status).toBe(409);
    expect((await PUT(req("PUT", { number: "X" }), p("me", "residence_permit"))).status).toBe(404);
    expect((await PUT(req("PUT", { documentType: "passport" }), p("me", "health_card"))).status).toBe(400);
  });

  it("istruttore: legge ma non carica né scrive", async () => {
    Object.assign(membership, { userId: "instr-1", autoscuolaRole: "INSTRUCTOR" });
    const id = "11111111-1111-4111-8111-111111111111";
    expect((await GET(req("GET"), p(id))).status).toBe(200);
    expect((await UPLOAD(req("POST", { contentType: "image/jpeg", size: 10 }), p(id))).status).toBe(403);
    expect((await PUT(req("PUT", { number: "X" }), p(id, "identity"))).status).toBe(403);
  });

  it("a modulo Gestionale spento: 403 ovunque, niente scritto", async () => {
    jest.mocked(requireGestionaleAccess).mockRejectedValue(new Error("GESTIONALE_NOT_ACTIVE"));
    try {
      expect((await GET(req("GET"), p("me"))).status).toBe(403);
      expect((await UPLOAD(req("POST", { contentType: "image/jpeg", size: 10 }), p("me"))).status).toBe(403);
      expect((await PUT(req("PUT", { number: "X" }), p("me", "identity"))).status).toBe(403);
      expect(prisma.autoscuolaDocument.create).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ number: "X" }) }));
    } finally {
      jest.mocked(requireGestionaleAccess).mockImplementation(async () => ({ membership, company }) as never);
    }
  });
});

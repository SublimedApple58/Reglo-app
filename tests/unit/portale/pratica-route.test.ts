/**
 * REG-882 piano 022 fase 2 — POST `/api/autoscuole/portale/pratica` («Aggiorna dal Portale» di una pratica):
 * modulo e permessi, pratica della stessa autoscuola con Marca Operativa, lettura `pratica` URGENTE in coda con
 * il solo id nei parametri; una lettura automatica già in coda diventa urgente invece di raddoppiare.
 */
let gestionaleOn = true;
let ruolo: { role: string; autoscuolaRole: string | null } = { role: "member", autoscuolaRole: "OWNER" };
let pratiche: Record<string, { companyId: string; marcaOperativa: string | null }> = {};
let credential: { companyId: string } | null = { companyId: "c1" };
let consent = true;
let workerOn = true;

jest.mock("next/server", () => ({
  NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, body }) },
}));
jest.mock("@/lib/gestionale/route-guard", () => ({
  guardGestionaleRoute: async () =>
    gestionaleOn
      ? { context: { company: { id: "c1" }, membership: { userId: "u1", ...ruolo } } }
      : { denied: { status: 403, body: { error: "Modulo Gestionale non attivo" } } },
}));
jest.mock("@/db/prisma", () => ({
  prisma: {
    portaleCredential: { findUnique: async () => credential },
    autoscuolaCase: {
      findFirst: async (a: { where: { id: string; companyId: string } }) => {
        const p = pratiche[a.where.id];
        return p && p.companyId === a.where.companyId ? { marcaOperativa: p.marcaOperativa } : null;
      },
    },
  },
}));
jest.mock("@/lib/portale/consent", () => ({ hasActivePortaleConsent: async () => consent }));
jest.mock("@/lib/portale/worker/client", () => ({ portaleWorkerClientFromEnv: () => (workerOn ? {} : null) }));
jest.mock("@/lib/portale/coda/repo", () => {
  const vero = jest.requireActual("@/lib/portale/coda/repo");
  const g = globalThis as unknown as { __repo: unknown };
  g.__repo = vero.memoryCodaRepo();
  return { ...vero, prismaCodaRepo: () => g.__repo };
});

import { POST } from "@/app/api/autoscuole/portale/pratica/route";
import { chiaveOperazione } from "@/lib/portale/coda/chiave";
import type { CodaRepo } from "@/lib/portale/coda/repo";

const repo = (globalThis as unknown as { __repo: CodaRepo }).__repo;
type R = { status: number; body: { data?: { coda?: boolean; id?: string }; error?: string } };
const post = (corpo: unknown) => POST(new Request("http://x/api/autoscuole/portale/pratica", { method: "POST", body: JSON.stringify(corpo) })) as unknown as Promise<R>;

const MIA = "11111111-1111-4111-8111-111111111111";
const ALTRA = "22222222-2222-4222-8222-222222222222";
const SENZA = "33333333-3333-4333-8333-333333333333";

beforeEach(() => {
  gestionaleOn = true;
  ruolo = { role: "member", autoscuolaRole: "OWNER" };
  pratiche = { [MIA]: { companyId: "c1", marcaOperativa: "MO123" }, [ALTRA]: { companyId: "c2", marcaOperativa: "MO9" }, [SENZA]: { companyId: "c1", marcaOperativa: null } };
  credential = { companyId: "c1" };
  consent = true;
  workerOn = true;
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});

describe("POST /api/autoscuole/portale/pratica", () => {
  it("modulo spento 403; istruttore o allievo 403", async () => {
    gestionaleOn = false;
    expect((await post({ caseId: MIA })).status).toBe(403);
    gestionaleOn = true;
    ruolo = { role: "member", autoscuolaRole: "INSTRUCTOR" };
    expect((await post({ caseId: MIA })).status).toBe(403);
    ruolo = { role: "member", autoscuolaRole: "STUDENT" };
    expect((await post({ caseId: MIA })).status).toBe(403);
  });

  it("id non valido 400; pratica di un'altra autoscuola o inesistente 404; senza Marca Operativa 422", async () => {
    expect((await post({ caseId: "x" })).status).toBe(400);
    expect((await post(null)).status).toBe(400);
    expect((await post({ caseId: ALTRA })).status).toBe(404);
    expect((await post({ caseId: "44444444-4444-4444-8444-444444444444" })).status).toBe(404);
    expect((await post({ caseId: SENZA })).status).toBe(422);
  });

  it("senza worker, credenziali o consenso: niente coda", async () => {
    workerOn = false;
    expect((await post({ caseId: MIA })).body).toEqual({ data: { coda: false } });
    workerOn = true;
    consent = false;
    expect((await post({ caseId: MIA })).body).toEqual({ data: { coda: false } });
  });

  it("titolare (o admin): lettura `pratica` urgente col solo id; la seconda richiesta si fonde", async () => {
    const r = await post({ caseId: MIA });
    expect(r.status).toBe(200);
    const op = await repo.trova(r.body.data!.id!);
    expect(op).toMatchObject({ companyId: "c1", natura: "lettura", tipo: "pratica", parametri: { caseId: MIA }, urgente: true, requestedById: "u1" });
    expect(JSON.stringify(op)).not.toContain("MO123");
    ruolo = { role: "admin", autoscuolaRole: null };
    expect((await post({ caseId: MIA })).body.data!.id).toBe(op!.id);
  });

  it("una lettura automatica già in coda diventa urgente", async () => {
    const ALTRA_MIA = "55555555-5555-4555-8555-555555555555";
    pratiche[ALTRA_MIA] = { companyId: "c1", marcaOperativa: "MO5" };
    const giro = await repo.inserisci(
      { companyId: "c1", natura: "lettura", tipo: "pratica", chiave: chiaveOperazione({ natura: "lettura", tipo: "pratica", parametri: { caseId: ALTRA_MIA } }), parametri: { caseId: ALTRA_MIA }, urgente: false },
      new Date(),
    );
    const r = await post({ caseId: ALTRA_MIA });
    expect(r.body.data!.id).toBe(giro.id);
    expect((await repo.trova(giro.id))!.urgente).toBe(true);
  });
});

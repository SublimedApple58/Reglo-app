/**
 * REG-882 — «Aggiorna dal Portale»: route di Reglo. Dal piano 020 (fase 3) le letture vanno nella CODA
 * (registro `PortaleOperazione`), non più al `/lavori` del worker. Modulo spento = 403; senza worker,
 * credenziali o consenso niente coda; lo stato di una lettura solo per la sua autoscuola.
 */
let gestionaleOn = true;
let credential: { companyId: string } | null = { companyId: "c1" };
let consent = true;
let workerOn = true;

jest.mock("next/server", () => ({
  NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, body }) },
}));
jest.mock("@/lib/gestionale/route-guard", () => ({
  guardGestionaleRoute: async () =>
    gestionaleOn ? { context: { company: { id: "c1" }, membership: { userId: "u1" } } } : { denied: { status: 403, body: { error: "Modulo Gestionale non attivo" } } },
}));
jest.mock("@/db/prisma", () => ({ prisma: { portaleCredential: { findUnique: async () => credential } } }));
jest.mock("@/lib/portale/consent", () => ({ hasActivePortaleConsent: async () => consent }));
jest.mock("@/lib/portale/worker/client", () => ({ portaleWorkerClientFromEnv: () => (workerOn ? {} : null) }));
jest.mock("@/lib/portale/coda/repo", () => {
  const vero = jest.requireActual("@/lib/portale/coda/repo");
  const g = globalThis as unknown as { __repo: unknown };
  g.__repo = vero.memoryCodaRepo();
  return { ...vero, prismaCodaRepo: () => g.__repo };
});

import { GET } from "@/app/api/autoscuole/portale/aggiorna/[id]/route";
import { POST } from "@/app/api/autoscuole/portale/aggiorna/route";
import type { CodaRepo, Operazione } from "@/lib/portale/coda/repo";

const repo = (globalThis as unknown as { __repo: CodaRepo }).__repo;
type R = { status: number; body: { data?: { coda?: boolean; id?: string; stato?: string; finito?: boolean }; error?: string } };
const get = (id: string) => GET(new Request("http://x"), { params: Promise.resolve({ id }) }) as unknown as Promise<R>;
const post = (vista?: string) => POST(new Request(`http://x/api/autoscuole/portale/aggiorna${vista ? `?vista=${vista}` : ""}`, { method: "POST" })) as unknown as Promise<R>;

beforeEach(() => {
  gestionaleOn = true;
  credential = { companyId: "c1" };
  consent = true;
  workerOn = true;
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});

describe("POST /api/autoscuole/portale/aggiorna", () => {
  it("modulo Gestionale spento: 403", async () => {
    gestionaleOn = false;
    expect((await post()).status).toBe(403);
  });

  it("senza worker, senza credenziali o senza consenso: niente coda (la pagina rilegge l'ultima lettura)", async () => {
    workerOn = false;
    expect((await post()).body).toEqual({ data: { coda: false } });
    workerOn = true;
    credential = null;
    expect((await post()).body).toEqual({ data: { coda: false } });
    credential = { companyId: "c1" };
    consent = false;
    expect((await post()).body).toEqual({ data: { coda: false } });
  });

  it("con tutto: due letture `sedute` (GUIDA e QUIZ) urgenti in coda; chiesto di nuovo = le stesse (fuse)", async () => {
    const r = await post();
    expect(r.body.data?.coda).toBe(true);
    const op = (await repo.trova(r.body.data!.id!)) as Operazione;
    expect([op.companyId, op.natura, op.tipo, op.urgente, op.requestedById, op.stato]).toEqual(["c1", "lettura", "sedute", true, "u1", "in-coda"]);
    expect(op.parametri).toEqual(expect.objectContaining({ tipoEsame: "QUIZ" }));
    const altra = await repo.attivaConChiave("c1", op.chiave.replace("tipoEsame=QUIZ", "tipoEsame=GUIDA"));
    expect(altra?.tipo).toBe("sedute");
    expect((await post()).body.data?.id).toBe(op.id);
  });
});

describe("POST /api/autoscuole/portale/aggiorna?vista= (piano 021)", () => {
  it("candidati: DA PRENOTARE e PRENOTATI GUIDA e QUIZ; pagamenti: ultimi 7 giorni; vista sconosciuta = 400", async () => {
    const c = await post("candidati");
    const op = (await repo.trova(c.body.data!.id!)) as Operazione;
    expect(op.tipo).toBe("situazione-candidati");
    expect(await repo.attivaConChiave("c1", op.chiave)).toBeTruthy();
    const p = await post("pagamenti");
    const opp = (await repo.trova(p.body.data!.id!)) as Operazione;
    expect([opp.tipo, opp.urgente]).toEqual(["pagamenti", true]);
    expect(Object.keys(opp.parametri as object).sort()).toEqual(["a", "da"]);
    expect((await post("verbali")).status).toBe(400);
  });
});

describe("GET /api/autoscuole/portale/aggiorna/:id", () => {
  it("solo stato e fine, mai l'esito; di un'altra autoscuola o non una lettura = 404", async () => {
    const id = (await post()).body.data!.id!;
    expect(await get(id)).toMatchObject({ status: 200, body: { data: { stato: "in-coda", finito: false } } });
    await repo.aggiorna(id, { stato: "fatta" } as never, new Date());
    expect((await get(id)).body.data).toEqual({ stato: "fatta", finito: true });
    const altra = await repo.inserisci({ companyId: "c2", natura: "lettura", tipo: "servizi", chiave: "lettura:servizi:", parametri: null } as never, new Date());
    expect((await get(altra.id)).status).toBe(404);
    expect((await get("../x")).status).toBe(404);
    expect((await get("00000000-0000-0000-0000-000000000000")).status).toBe(404);
  });

  it("modulo spento: 403", async () => {
    gestionaleOn = false;
    expect((await get("00000000-0000-0000-0000-000000000000")).status).toBe(403);
  });
});

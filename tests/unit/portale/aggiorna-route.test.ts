/**
 * REG-882 — «Aggiorna dal Portale» (worker fase 4): route di Reglo. Modulo
 * Gestionale spento = 403 e nessuna chiamata al worker; senza worker o senza
 * consenso niente coda; lo stato di un lavoro solo per la sua autoscuola.
 */
let gestionaleOn = true;
let credential: { companyId: string } | null = { companyId: "c1" };
let consent = true;
const client = { enqueue: jest.fn(), job: jest.fn(), closeSession: jest.fn() };
let workerOn = true;

jest.mock("next/server", () => ({
  NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, body }) },
}));
jest.mock("@/lib/gestionale/route-guard", () => ({
  guardGestionaleRoute: async () =>
    gestionaleOn ? { context: { company: { id: "c1" } } } : { denied: { status: 403, body: { error: "Modulo Gestionale non attivo" } } },
}));
jest.mock("@/db/prisma", () => ({ prisma: { portaleCredential: { findUnique: async () => credential } } }));
jest.mock("@/lib/portale/consent", () => ({ hasActivePortaleConsent: async () => consent }));
jest.mock("@/lib/portale/worker/client", () => ({ portaleWorkerClientFromEnv: () => (workerOn ? client : null) }));

import { GET } from "@/app/api/autoscuole/portale/aggiorna/[id]/route";
import { POST } from "@/app/api/autoscuole/portale/aggiorna/route";

const ID = "11111111-2222-3333-4444-555555555555";
const get = (id = ID) => GET(new Request("http://x"), { params: Promise.resolve({ id }) }) as unknown as Promise<{ status: number; body: unknown }>;
const post = () => POST() as unknown as Promise<{ status: number; body: unknown }>;

beforeEach(() => {
  gestionaleOn = true;
  credential = { companyId: "c1" };
  consent = true;
  workerOn = true;
  jest.clearAllMocks();
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});

describe("POST /api/autoscuole/portale/aggiorna", () => {
  it("modulo Gestionale spento: 403, il worker non viene chiamato", async () => {
    gestionaleOn = false;
    expect((await post()).status).toBe(403);
    expect(client.enqueue).not.toHaveBeenCalled();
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
    expect(client.enqueue).not.toHaveBeenCalled();
  });

  it("con tutto: una lettura in coda per la propria autoscuola", async () => {
    client.enqueue.mockResolvedValue({ ok: true, id: ID });
    expect((await post()).body).toEqual({ data: { coda: true, id: ID } });
    expect(client.enqueue).toHaveBeenCalledWith("c1", "lettura");
  });

  it("troppo presto: niente coda; worker giù: 502", async () => {
    client.enqueue.mockResolvedValue({ ok: false, reason: "troppo-presto", retryAfterSec: 300 });
    expect((await post()).body).toEqual({ data: { coda: false, riprovaTraSec: 300 } });
    client.enqueue.mockResolvedValue({ ok: false, reason: "errore", message: "worker 500" });
    expect((await post()).status).toBe(502);
  });
});

describe("GET /api/autoscuole/portale/aggiorna/:id", () => {
  it("solo stato e fine, mai l'esito; lavoro di un'altra autoscuola = 404", async () => {
    client.job.mockResolvedValue({ id: ID, companyId: "c1", stato: "fatto", finito: "2027-01-01", esito: { riepilogo: { x: 1 } } });
    expect(await get()).toMatchObject({ status: 200, body: { data: { stato: "fatto", finito: true } } });
    client.job.mockResolvedValue({ id: ID, companyId: "c2", stato: "fatto", finito: "2027-01-01", esito: {} });
    expect((await get()).status).toBe(404);
    expect((await get("../x")).status).toBe(404);
  });

  it("modulo spento: 403", async () => {
    gestionaleOn = false;
    expect((await get()).status).toBe(403);
    expect(client.job).not.toHaveBeenCalled();
  });
});

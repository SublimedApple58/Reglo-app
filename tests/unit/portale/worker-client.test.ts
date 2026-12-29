/**
 * REG-882 — client del worker del Portale (fase 4): configurazione dalle
 * variabili, coda, stato, chiusura. Niente rete: `fetch` finto.
 */
import { createPortaleWorkerClient, portaleWorkerConfig } from "@/lib/portale/worker/client";

const TOKEN = "t".repeat(40);

describe("portaleWorkerConfig", () => {
  beforeEach(() => jest.spyOn(console, "warn").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it("senza URL: nessun worker (Reglo come prima)", () => {
    expect(portaleWorkerConfig({})).toBeNull();
    expect(portaleWorkerConfig({ PORTALE_WORKER_TOKEN: TOKEN })).toBeNull();
  });

  it("token corto o URL non valida: worker ignorato", () => {
    expect(portaleWorkerConfig({ PORTALE_WORKER_URL: "https://w.example", PORTALE_WORKER_TOKEN: "corto" })).toBeNull();
    expect(portaleWorkerConfig({ PORTALE_WORKER_URL: "non un url", PORTALE_WORKER_TOKEN: TOKEN })).toBeNull();
  });

  it("https ovunque; http solo loopback e mai su Vercel, staging o prod", () => {
    expect(portaleWorkerConfig({ PORTALE_WORKER_URL: "https://w.example/", PORTALE_WORKER_TOKEN: TOKEN })).toEqual({ url: "https://w.example", token: TOKEN });
    expect(portaleWorkerConfig({ PORTALE_WORKER_URL: "http://127.0.0.1:8080", PORTALE_WORKER_TOKEN: TOKEN })?.url).toBe("http://127.0.0.1:8080");
    expect(portaleWorkerConfig({ PORTALE_WORKER_URL: "http://w.example", PORTALE_WORKER_TOKEN: TOKEN })).toBeNull();
    expect(portaleWorkerConfig({ PORTALE_WORKER_URL: "http://127.0.0.1:8080", PORTALE_WORKER_TOKEN: TOKEN, VERCEL: "1" })).toBeNull();
    expect(portaleWorkerConfig({ PORTALE_WORKER_URL: "http://127.0.0.1:8080", PORTALE_WORKER_TOKEN: TOKEN, APP_ENV: "staging" })).toBeNull();
  });
});

describe("client del worker", () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const reply = (status: number, body: unknown) => jest.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  const cfg = { url: "https://w.example", token: TOKEN };

  beforeEach(() => (calls.length = 0));

  it("enqueue: token nell'header, corpo con autoscuola e tipo, id del lavoro", async () => {
    const r = await createPortaleWorkerClient(cfg, reply(202, { id: "abc" })).enqueue("c1", "lettura");
    expect(r).toEqual({ ok: true, id: "abc" });
    expect(calls[0].url).toBe("https://w.example/lavori");
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ companyId: "c1", tipo: "lettura" });
  });

  it("enqueue: 429 = troppo presto; errori e rete giù = errore, senza secondo tentativo", async () => {
    expect(await createPortaleWorkerClient(cfg, reply(429, { riprovaTraSec: 120 })).enqueue("c1", "lettura")).toEqual({ ok: false, reason: "troppo-presto", retryAfterSec: 120 });
    expect(await createPortaleWorkerClient(cfg, reply(500, {})).enqueue("c1", "lettura")).toMatchObject({ ok: false, reason: "errore" });
    const down = jest.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect(await createPortaleWorkerClient(cfg, down).enqueue("c1", "lettura")).toMatchObject({ ok: false, reason: "errore" });
    expect(down).toHaveBeenCalledTimes(1);
  });

  it("job: 404 = null; closeSession: POST su /sessioni/:id/chiudi, false se il worker non risponde", async () => {
    expect(await createPortaleWorkerClient(cfg, reply(404, {})).job("x")).toBeNull();
    expect(await createPortaleWorkerClient(cfg, reply(200, { ok: true })).closeSession("c1")).toBe(true);
    expect(calls.at(-1)).toMatchObject({ url: "https://w.example/sessioni/c1/chiudi", init: { method: "POST" } });
    expect(await createPortaleWorkerClient(cfg, reply(500, {})).closeSession("c1")).toBe(false);
  });
});

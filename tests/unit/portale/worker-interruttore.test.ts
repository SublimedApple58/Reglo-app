/**
 * REG-882 — interruttore a mano dal backoffice: rotte `/coda/interruttore` del worker (piano 018, fase 4).
 * Nessun browser: sessioni finte, store in memoria.
 */
import http from "http";
import type { AddressInfo } from "net";

import { memoryInterruttore } from "@/lib/portale/coda/interruttore";
import { createPortaleWorker } from "@/lib/portale/worker/server";

const TOKEN = "t".repeat(40);
let server: http.Server | null = null;
let base = "";

async function avvia(interruttore?: ReturnType<typeof memoryInterruttore>) {
  const w = createPortaleWorker({
    token: TOKEN,
    sessionFor: () => {
      throw new Error("nessuna sessione in questa prova");
    },
    resetSession: async () => undefined,
    closeSession: async () => undefined,
    openSessions: () => [],
    runners: {} as never,
    interruttore,
    now: () => new Date("2026-12-29T10:00:00+01:00").getTime(),
  });
  server = http.createServer((req, res) => void w.handler(req, res));
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const chiama = (method: string, body?: unknown, token: string | null = TOKEN) =>
  fetch(`${base}/coda/interruttore`, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, json: (await r.json()) as Record<string, unknown> }));

afterEach(async () => {
  await new Promise((r) => (server ? server.close(r) : r(null)));
  server = null;
});

describe("interruttore a mano (worker)", () => {
  it("senza token 401; coda spenta 409", async () => {
    await avvia();
    expect((await chiama("GET", undefined, null)).status).toBe(401);
    expect((await chiama("GET")).status).toBe(409);
  });

  it("pausa e riapri a mano; azione o chi non validi → 400", async () => {
    const sw = memoryInterruttore();
    await avvia(sw);
    expect((await chiama("GET")).json.stato).toBe("chiuso");
    const p = await chiama("POST", { azione: "pausa", motivo: "manutenzione", chi: "utente-1" });
    expect(p.status).toBe(200);
    expect(p.json).toMatchObject({ stato: "pausa", manuale: true, motivo: "manutenzione", aggiornatoDa: "utente-1", finoA: null });
    expect((await chiama("POST", { azione: "spegni" })).status).toBe(400);
    expect((await chiama("POST", { azione: "pausa", chi: "../x" })).status).toBe(400);
    const r = await chiama("POST", { azione: "riapri", chi: "utente-1" });
    expect(r.json.stato).toBe("chiuso");
  });

  it("riapri con autoscuole colpite → riapertura graduale", async () => {
    const sw = memoryInterruttore({ stato: "pausa", finoA: new Date("2026-12-29T10:15:00+01:00"), colpite: ["c1", "c2"] });
    await avvia(sw);
    const r = await chiama("POST", { azione: "riapri" });
    expect(r.json).toMatchObject({ stato: "riapertura", riaperte: [] });
  });
});

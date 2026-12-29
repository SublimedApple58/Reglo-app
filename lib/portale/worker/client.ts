import "server-only";

/**
 * REG-882 — CLIENT del worker del Portale (piano 013, «Worker del Portale
 * sempre acceso», fase 4). Lo usa solo Reglo, lato server: il token non va mai
 * al browser.
 *
 * Configurato solo con `PORTALE_WORKER_URL` + `PORTALE_WORKER_TOKEN` (≥ 32
 * caratteri, lo stesso del worker). Senza, Reglo si comporta come prima: niente
 * coda, «Aggiorna dal Portale» rilegge l'ultima lettura salvata.
 * URL in https; http solo verso loopback e mai in produzione o su Vercel.
 */
import type { PortaleJob, PortaleJobKind } from "./server";

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

export type PortaleWorkerConfig = { url: string; token: string };

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);
const TIMEOUT_MS = 8_000;

/** `null` = worker non configurato (o configurato male: lo si tratta come assente e lo si dice nel log). */
export function portaleWorkerConfig(env: Env = process.env): PortaleWorkerConfig | null {
  const raw = env.PORTALE_WORKER_URL?.trim();
  const token = env.PORTALE_WORKER_TOKEN ?? "";
  if (!raw) return null;
  if (token.length < 32) {
    console.warn("[portale-worker] PORTALE_WORKER_TOKEN mancante o troppo corto: worker ignorato.");
    return null;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    console.warn("[portale-worker] PORTALE_WORKER_URL non valida: worker ignorato.");
    return null;
  }
  const prod = Boolean(env.VERCEL) || env.APP_ENV === "production" || env.APP_ENV === "staging";
  const ok = url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.has(url.hostname) && !prod);
  if (!ok) {
    console.warn("[portale-worker] PORTALE_WORKER_URL deve essere https (http solo in locale): worker ignorato.");
    return null;
  }
  return { url: url.origin + url.pathname.replace(/\/+$/, ""), token };
}

export type EnqueueResult =
  | { ok: true; id: string }
  | { ok: false; reason: "troppo-presto"; retryAfterSec: number }
  | { ok: false; reason: "errore"; message: string };

export function createPortaleWorkerClient(config: PortaleWorkerConfig, f: Fetch = fetch) {
  const call = async (method: "GET" | "POST", path: string, body?: unknown) => {
    const res = await f(config.url + path, {
      method,
      headers: { authorization: `Bearer ${config.token}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    let json: Record<string, unknown> = {};
    try {
      json = (await res.json()) as Record<string, unknown>;
    } catch {
      // risposta non JSON: resta vuota
    }
    return { status: res.status, json };
  };

  return {
    /** Mette in coda un lavoro dell'autoscuola. Mai un secondo tentativo. */
    async enqueue(companyId: string, tipo: PortaleJobKind): Promise<EnqueueResult> {
      try {
        const r = await call("POST", "/lavori", { companyId, tipo });
        if (r.status === 202 && typeof r.json.id === "string") return { ok: true, id: r.json.id };
        if (r.status === 429) return { ok: false, reason: "troppo-presto", retryAfterSec: Number(r.json.riprovaTraSec) || 60 };
        return { ok: false, reason: "errore", message: `worker ${r.status}` };
      } catch (e) {
        return { ok: false, reason: "errore", message: e instanceof Error ? e.name : "errore" };
      }
    },

    /** Stato del lavoro; `null` se non esiste (o il worker è ripartito e l'ha scordato). */
    async job(id: string): Promise<PortaleJob | null> {
      const r = await call("GET", `/lavori/${encodeURIComponent(id)}`);
      if (r.status === 404) return null;
      if (r.status !== 200) throw new Error(`worker ${r.status}`);
      return r.json as unknown as PortaleJob;
    },

    /** Revoca / «Togli credenziali»: chiude la sessione e cancella i cookie salvati dal worker. */
    async closeSession(companyId: string): Promise<boolean> {
      try {
        const r = await call("POST", `/sessioni/${encodeURIComponent(companyId)}/chiudi`);
        return r.status === 200;
      } catch {
        return false;
      }
    },
  };
}

/** Client dalle variabili d'ambiente; `null` se il worker non è configurato. */
export function portaleWorkerClientFromEnv(env: Env = process.env, f?: Fetch) {
  const config = portaleWorkerConfig(env);
  return config ? createPortaleWorkerClient(config, f) : null;
}

/**
 * Dopo revoca o «Togli credenziali»: dice al worker di chiudere. Non fa mai
 * fallire l'azione (la riga cifrata nel DB è già cancellata e il worker, prima
 * di ogni lavoro, ricontrolla consenso e credenziali e chiude da solo).
 */
export async function closePortaleWorkerSession(companyId: string) {
  const client = portaleWorkerClientFromEnv();
  if (!client) return;
  const ok = await client.closeSession(companyId);
  if (!ok) console.warn(`[portale-worker] chiusura della sessione non confermata (${companyId.slice(0, 8)}).`);
}

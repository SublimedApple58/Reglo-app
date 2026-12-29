/**
 * REG-882 — WORKER del Portale sempre acceso (piano 013, «Worker del Portale
 * sempre acceso», fase 1). Indipendente dal provider: un processo Node che
 * tiene le sessioni (`PortaleSession`, una per autoscuola, con la sua coda) e
 * risponde a un endpoint INTERNO che chiama solo Reglo.
 *
 * Endpoint (tutto JSON):
 * - GET  /salute                       → `{ ok: true }` senza token (per il controllo del provider). Non tocca il Portale.
 * - GET  /stato                        → sessioni aperte (solo stato e contatori). Token.
 * - POST /salute/portale {companyId}   → controllo AFFIDABILE: servizi + ingresso nell'app (mai PIN, mai login). Token.
 * - POST /lavori {companyId, tipo}     → 202 `{ id }`: lavoro in coda sulla sessione dell'autoscuola. Token.
 * - GET  /lavori/:id                   → stato ed esito (solo numeri e passi, mai dati di persone). Token.
 * - POST /sessioni/:companyId/riparti  → una sessione ferma riparte: lo decide una persona. Token.
 * - POST /sessioni/:companyId/chiudi   → revoca o «Togli credenziali»: chiude la sessione e cancella lo stato salvato. Token.
 *
 * Lo stesso lavoro della stessa autoscuola, già in coda o in corso, non si
 * duplica (si ridà il suo id). Una «lettura» per autoscuola non parte prima di
 * `letturaIntervalMs` dalla precedente (429 con `riprovaTraSec`): il firewall
 * del Portale ha già risposto 403 a tre accessi in 50 minuti.
 *
 * Regole del Portale (Tiziano/Hiro): nessun retry, mai raffiche di login (le
 * fa rispettare `PortaleSession`), un'operazione alla volta per autoscuola,
 * nessun dato letto nei log né nelle risposte oltre ai numeri.
 */
import crypto from "crypto";
import http from "http";

import { pausaAMano, riapriAMano, vistaInterruttore, type InterruttoreStore } from "@/lib/portale/coda/interruttore";

import type { PortaleSession } from "@/lib/portale/session";

export type PortaleJobKind = "lettura" | "controllo";
export type PortaleJobState = "in-coda" | "in-corso" | "fatto" | "fermo";

export type PortaleJob = {
  id: string;
  companyId: string;
  tipo: PortaleJobKind;
  stato: PortaleJobState;
  creato: string;
  finito: string | null;
  /** Solo numeri, passi ed esiti: mai nomi, codici fiscali, date di persone. */
  esito: Record<string, unknown> | null;
  errore: string | null;
};

/** Cosa fa il worker per ogni tipo di lavoro: iniettato (i test usano il Portale finto). */
export type PortaleJobRunner = (session: PortaleSession, job: PortaleJob) => Promise<{ ok: boolean; esito: Record<string, unknown>; errore?: string | null }>;

export type PortaleWorkerOptions = {
  /** Token condiviso con Reglo (`PORTALE_WORKER_TOKEN`), almeno 32 caratteri. */
  token: string;
  sessionFor: (companyId: string) => PortaleSession;
  resetSession: (companyId: string) => Promise<void>;
  /** Chiude la sessione E cancella lo stato salvato (cookie cifrati). */
  closeSession: (companyId: string) => Promise<void>;
  openSessions: () => { companyId: string; session: PortaleSession }[];
  runners: Record<PortaleJobKind, PortaleJobRunner>;
  /** Quanti lavori finiti tenere in memoria (i più vecchi si scordano). */
  keepJobs?: number;
  /** Distanza minima fra due letture della stessa autoscuola (predefinita 15 min). */
  letturaIntervalMs?: number;
  /** Interruttore generale della coda (fase 4): senza, le rotte `/coda/interruttore` rispondono 409. */
  interruttore?: InterruttoreStore;
  now?: () => number;
  log?: (line: string) => void;
};

const CHI = /^[a-zA-Z0-9_-]{1,64}$/;

const COMPANY_ID = /^[a-zA-Z0-9-]{1,64}$/;
const MAX_BODY = 4_096;

function safeEqual(a: string, b: string) {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function createPortaleWorker(opts: PortaleWorkerOptions) {
  if (!opts.token || opts.token.length < 32) throw new Error("PORTALE_WORKER_TOKEN mancante o troppo corto (servono almeno 32 caratteri).");
  const jobs = new Map<string, PortaleJob>();
  const log = opts.log ?? (() => undefined);
  const keep = opts.keepJobs ?? 500;
  const interval = opts.letturaIntervalMs ?? 15 * 60_000;
  const now = opts.now ?? Date.now;
  /** Ultima lettura partita, per autoscuola. */
  const lastLettura = new Map<string, number>();

  const forget = () => {
    const done = [...jobs.values()].filter((j) => j.finito);
    for (const j of done.slice(0, Math.max(0, done.length - keep))) jobs.delete(j.id);
  };

  const start = (companyId: string, tipo: PortaleJobKind) => {
    const job: PortaleJob = { id: crypto.randomUUID(), companyId, tipo, stato: "in-coda", creato: new Date().toISOString(), finito: null, esito: null, errore: null };
    jobs.set(job.id, job);
    const session = opts.sessionFor(companyId);
    log(`lavoro ${job.id.slice(0, 8)} ${tipo} in coda`);
    void (async () => {
      try {
        const r = await opts.runners[tipo](session, job);
        job.stato = r.ok ? "fatto" : "fermo";
        job.esito = r.esito;
        job.errore = r.errore ?? null;
      } catch (e) {
        job.stato = "fermo";
        job.errore = e instanceof Error ? e.message.split("\n")[0].slice(0, 300) : "Lavoro interrotto";
      } finally {
        job.finito = new Date().toISOString();
        log(`lavoro ${job.id.slice(0, 8)} ${job.stato}`);
        forget();
      }
    })();
    return job;
  };

  const handler = async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      res.end(JSON.stringify(body));
    };
    try {
      const url = new URL(req.url ?? "/", "http://worker");
      const path = url.pathname;
      if (req.method === "GET" && path === "/salute") return send(200, { ok: true });

      const auth = req.headers.authorization ?? "";
      const given = auth.startsWith("Bearer ") ? auth.slice(7) : "";
      if (!given || !safeEqual(given, opts.token)) return send(401, { error: "Non autorizzato." });

      let body: Record<string, unknown> = {};
      if (req.method === "POST") {
        const raw = await new Promise<string>((resolve, reject) => {
          let b = "";
          req.on("data", (c: Buffer) => {
            b += c;
            if (b.length > MAX_BODY) reject(new Error("Richiesta troppo grande."));
          });
          req.on("end", () => resolve(b));
          req.on("error", reject);
        });
        try {
          body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        } catch {
          return send(400, { error: "JSON non valido." });
        }
      }

      if (req.method === "GET" && path === "/stato") {
        return send(200, {
          sessioni: opts.openSessions().map(({ companyId, session }) => ({
            companyId,
            ferma: session.stopped,
            ultimoLogin: session.lastLogin,
            contatori: session.stats,
          })),
          lavori: { inCoda: [...jobs.values()].filter((j) => !j.finito).length, totali: jobs.size },
        });
      }

      // Interruttore generale a mano (backoffice; la pagina arriva con la fase 5).
      if (path === "/coda/interruttore" && (req.method === "GET" || req.method === "POST")) {
        if (!opts.interruttore) return send(409, { error: "Coda spenta: nessun interruttore." });
        if (req.method === "POST") {
          const azione = String(body.azione ?? "");
          const chi = body.chi == null ? null : String(body.chi);
          if (chi !== null && !CHI.test(chi)) return send(400, { error: "chi non valido." });
          const at = new Date(now());
          let ok: boolean;
          if (azione === "pausa") ok = await pausaAMano(opts.interruttore, { motivo: String(body.motivo ?? "").slice(0, 300), chi, now: at });
          else if (azione === "riapri") ok = await riapriAMano(opts.interruttore, { chi, now: at });
          else return send(400, { error: "azione: «pausa» o «riapri»." });
          if (!ok) return send(409, { error: "L'interruttore è cambiato nel frattempo: ricarica e riprova." });
          log(`interruttore a mano: ${azione}${chi ? ` (${chi.slice(0, 8)})` : ""}`);
        }
        return send(200, vistaInterruttore(await opts.interruttore.leggi()));
      }

      if (req.method === "POST" && path === "/salute/portale") {
        const companyId = String(body.companyId ?? "");
        if (!COMPANY_ID.test(companyId)) return send(400, { error: "companyId non valido." });
        const p = await opts.sessionFor(companyId).probe();
        return send(200, { stato: p.state, app: "app" in p ? (p.app ?? null) : null, messaggio: p.message });
      }

      if (req.method === "POST" && path === "/lavori") {
        const companyId = String(body.companyId ?? "");
        const tipo = String(body.tipo ?? "") as PortaleJobKind;
        if (!COMPANY_ID.test(companyId)) return send(400, { error: "companyId non valido." });
        if (!(tipo in opts.runners)) return send(400, { error: "Tipo di lavoro sconosciuto." });
        const running = [...jobs.values()].find((j) => j.companyId === companyId && j.tipo === tipo && !j.finito);
        if (running) return send(202, { id: running.id, giaInCoda: true });
        if (tipo === "lettura") {
          const last = lastLettura.get(companyId);
          if (last !== undefined && now() - last < interval) {
            return send(429, { error: "Lettura troppo ravvicinata.", riprovaTraSec: Math.ceil((interval - (now() - last)) / 1000) });
          }
          lastLettura.set(companyId, now());
        }
        const job = start(companyId, tipo);
        return send(202, { id: job.id });
      }

      const m = /^\/lavori\/([0-9a-f-]{36})$/.exec(path);
      if (req.method === "GET" && m) {
        const job = jobs.get(m[1]);
        return job ? send(200, job) : send(404, { error: "Lavoro non trovato." });
      }

      const r = /^\/sessioni\/([a-zA-Z0-9-]{1,64})\/riparti$/.exec(path);
      if (req.method === "POST" && r) {
        await opts.resetSession(r[1]);
        log(`sessione ${r[1].slice(0, 8)} ripartita a mano`);
        return send(200, { ok: true });
      }

      const c = /^\/sessioni\/([a-zA-Z0-9-]{1,64})\/chiudi$/.exec(path);
      if (req.method === "POST" && c) {
        await opts.closeSession(c[1]);
        lastLettura.delete(c[1]);
        log(`sessione ${c[1].slice(0, 8)} chiusa e cancellata`);
        return send(200, { ok: true });
      }

      return send(404, { error: "Non trovato." });
    } catch (e) {
      return send(500, { error: e instanceof Error ? e.message.split("\n")[0].slice(0, 200) : "Errore" });
    }
  };

  return { handler, jobs };
}

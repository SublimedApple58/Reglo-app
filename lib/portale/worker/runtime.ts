/**
 * REG-882 — sessioni e lavori del worker (fase 1). Una `PortaleSession` per
 * autoscuola nel processo; il PIN arriva dal segreto cifrato dell'autoscuola
 * (DB) solo per la durata del lavoro e poi si scorda.
 */
import { getPortaleCredentialStatus, loadPortaleSecretForReader, recordPortaleCheck } from "@/lib/portale/credentials";
import type { PortaleReaderDeps } from "@/lib/portale/reader";
import type { EsitoTentativo } from "@/lib/portale/coda/esecutore";
import { eseguiLettura } from "@/lib/portale/coda/letture";
import type { Operazione } from "@/lib/portale/coda/repo";
import { runPercorsoSuSessione } from "@/lib/portale/reading/percorso";
import { PortaleSession, type PortaleSessionOptions, type PortaleSessionStore } from "@/lib/portale/session";

import type { PortaleJob, PortaleJobKind, PortaleJobRunner } from "./server";

export type PortaleRuntimeOptions = {
  store: PortaleSessionStore;
  /** Solo per il Portale finto (`http://127.0.0.1:<porta>`); vuoto = Portale vero. */
  origin?: string;
  deps?: PortaleReaderDeps;
  authWaitMs?: number;
  /** Pausa fra le pagine (predefinita del percorso 3-6 s). */
  pause?: () => Promise<void>;
  today?: () => Date;
  log?: (line: string) => void;
  /** Solo prove: opzioni in più della sessione (es. `portaleGiuRiprovaMs`). */
  sessione?: Partial<Pick<PortaleSessionOptions, "portaleGiuRiprovaMs" | "minLoginGapMs" | "staleAfterMs">>;
};

export function createPortaleRuntime(opts: PortaleRuntimeOptions) {
  const deps: PortaleReaderDeps = opts.deps ?? { getStatus: getPortaleCredentialStatus, loadSecret: loadPortaleSecretForReader, recordCheck: recordPortaleCheck };
  const sessions = new Map<string, { session: PortaleSession; pin: { value: string | null } }>();
  const log = opts.log ?? (() => undefined);

  const entry = (companyId: string) => {
    let e = sessions.get(companyId);
    if (!e) {
      const pin = { value: null as string | null };
      const session = new PortaleSession({
        ...opts.sessione,
        companyId,
        origin: opts.origin,
        deps,
        store: opts.store,
        screenshots: false,
        authWaitMs: opts.authWaitMs,
        // Richiesta patenti + SUPE possono chiedere il PIN una volta ciascuna.
        maxPinSubmits: 2,
        pinProvider: () => pin.value,
        log: (l) => log(`[${companyId.slice(0, 8)}] ${l}`),
      });
      e = { session, pin };
      sessions.set(companyId, e);
    }
    return e;
  };

  /** Il PIN dell'autoscuola, solo per la durata di `fn`. */
  const withPin = async <T>(companyId: string, fn: () => Promise<T>) => {
    const e = entry(companyId);
    const secret = (await deps.loadSecret(companyId)) as { pin?: string | null } | null;
    e.pin.value = secret?.pin ?? null;
    try {
      return await fn();
    } finally {
      e.pin.value = null;
    }
  };

  /**
   * Prima di ogni lavoro: senza consenso o senza credenziali (revocati in Reglo
   * mentre il worker teneva la sessione) non si riusa nessun cookie.
   */
  const allowed = async (companyId: string) => {
    const st = (await deps.getStatus(companyId)) as { configured?: boolean; consent?: unknown } | null;
    if (st?.configured && st.consent) return true;
    await closeSession(companyId);
    return false;
  };
  const NOT_ALLOWED = { ok: false, esito: { stato: "senza-consenso" }, errore: "Consenso o credenziali assenti: sessione chiusa." };

  const closeSession = async (companyId: string) => {
    const e = sessions.get(companyId);
    sessions.delete(companyId);
    await e?.session.close();
    await opts.store.clear(companyId);
  };

  const lettura: PortaleJobRunner = async (session, job: PortaleJob) => {
    if (!(await allowed(job.companyId))) return NOT_ALLOWED;
    return withPin(job.companyId, async () => {
      const r = await runPercorsoSuSessione(session, {
        only: "sedute-situazione",
        readonlyDates: "dom",
        pause: opts.pause,
        today: opts.today?.(),
        onStart: () => void (job.stato = "in-corso"),
      });
      return {
        ok: r.outcome === "completo",
        esito: {
          percorso: r.outcome,
          login: r.login,
          passi: r.steps.map((x) => ({ passo: x.step, stato: x.status })),
          riepilogo: r.summary,
        },
        errore: r.stop,
      };
    });
  };

  const controllo: PortaleJobRunner = async (session, job) => {
    if (!(await allowed(job.companyId))) return NOT_ALLOWED;
    job.stato = "in-corso";
    const p = await session.probe();
    return { ok: p.state === "viva", esito: { stato: p.state, app: "app" in p ? (p.app ?? null) : null }, errore: p.state === "viva" ? null : p.message };
  };

  const runners: Record<PortaleJobKind, PortaleJobRunner> = { lettura, controllo };

  /**
   * Coda delle operazioni (piano 018, fase 2): UN tentativo di un'operazione presa dall'esecutore.
   * Stessi controlli dei lavori (consenso e credenziali, PIN solo per la durata del tentativo).
   * `riprendi`: la coda ha deciso questo tentativo dopo la sua attesa; se la sessione era ferma si
   * riprende, senza chiudere il browser né rifare il login qui.
   */
  const eseguiOperazione = async (op: Operazione, o: { riprendi: boolean }): Promise<EsitoTentativo> => {
    if (op.natura !== "lettura") return { ok: false, codice: "vietato", errore: "Scritture dalla coda: non ancora (fase 3)." };
    // Senza consenso o credenziali non si tenta: per la coda è come una credenziale da sistemare.
    if (!(await allowed(op.companyId))) return { ok: false, codice: "credenziali", errore: NOT_ALLOWED.errore };
    const session = entry(op.companyId).session;
    if (o.riprendi) await session.riprendi(`tentativo ${op.tentativi} di ${op.tipo}`);
    return withPin(op.companyId, () => eseguiLettura(session, op.tipo, op.parametri, { log: (l) => log(`[${op.companyId.slice(0, 8)}] ${l}`) }));
  };

  return {
    sessionFor: (companyId: string) => entry(companyId).session,
    resetSession: async (companyId: string) => {
      const e = sessions.get(companyId);
      sessions.delete(companyId);
      await e?.session.close();
    },
    closeSession,
    openSessions: () => [...sessions.entries()].map(([companyId, e]) => ({ companyId, session: e.session })),
    runners,
    eseguiOperazione,
    closeAll: async () => {
      await Promise.all([...sessions.values()].map((e) => e.session.close()));
      sessions.clear();
    },
  };
}

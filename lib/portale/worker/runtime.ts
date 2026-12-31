/**
 * REG-882 — sessioni e lavori del worker (fase 1). Una `PortaleSession` per
 * autoscuola nel processo; il PIN arriva dal segreto cifrato dell'autoscuola
 * (DB) solo per la durata del lavoro e poi si scorda.
 */
import { getPortaleCredentialStatus, loadPortaleSecretForReader, recordPortaleCheck } from "@/lib/portale/credentials";
import type { PortaleReaderDeps } from "@/lib/portale/reader";
import type { EsitoTentativo, Scrittore } from "@/lib/portale/coda/esecutore";
import { eseguiLettura } from "@/lib/portale/coda/letture";
import { inviaSuSessione, verificaSuSessione, type DatiScrittura } from "@/lib/portale/coda/scritture-finto";
import type { Operazione } from "@/lib/portale/coda/repo";
import type { BotEscalation } from "@/lib/portale/bot/escalation";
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
  /**
   * Scritture dalla coda (piano 018, fase 3): dati della scrittura com'è OGGI in Reglo. Lo scrittore
   * esiste SOLO con il Portale finto (`origin` di loopback): sul Portale vero non c'è.
   */
  datiScrittura?: (op: Operazione) => Promise<DatiScrittura | null>;
  /** Attesa della ricevuta dopo «Conferma» (predefinita 12 s). */
  attesaConfermaMs?: number;
  /**
   * Ogni escalation di una lettura in coda (piano 020 fase 5): la consegna al backoffice. Un errore qui non
   * cambia l'esito del tentativo (resta escalation, famiglia D).
   */
  onEscalation?: (op: Operazione, e: BotEscalation) => Promise<void>;
  /** Dati della pratica per la lettura `pratica` (piano 022), sempre dentro l'autoscuola dell'operazione. */
  datiPratica?: (companyId: string, caseId: string) => Promise<import("@/lib/portale/coda/pratica").DatiPratica | null>;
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
  /** Prima di ogni passo di una scrittura: consenso e credenziali, poi (se deciso dalla coda) la ripresa della sessione. */
  const preparaScrittura = async (op: Operazione, riprendi: boolean) => {
    if (!(await allowed(op.companyId))) return null;
    const session = entry(op.companyId).session;
    if (riprendi) await session.riprendi(`tentativo ${op.tentativi} di ${op.tipo}`);
    return session;
  };
  const logDi = (op: Operazione) => (l: string) => log(`[${op.companyId.slice(0, 8)}] ${l}`);
  const datiScrittura = opts.datiScrittura;
  const scrittore: Scrittore | undefined =
    opts.origin && datiScrittura
      ? {
          hashAttuale: async (op) => (await datiScrittura(op))?.dataHash ?? null,
          invia: async (op, o) => {
            const dati = await datiScrittura(op);
            if (!dati) return { esito: "non-partita", codice: "vietato", errore: "Dati della scrittura assenti." };
            const session = await preparaScrittura(op, o.riprendi);
            if (!session) return { esito: "non-partita", codice: "credenziali", errore: NOT_ALLOWED.errore };
            return withPin(op.companyId, () => inviaSuSessione(session, dati, { log: logDi(op), attesaConfermaMs: opts.attesaConfermaMs }));
          },
          verifica: async (op, o) => {
            const dati = await datiScrittura(op);
            if (!dati) return { esito: "non-verificabile", codice: "escalation", errore: "Dati della scrittura assenti: verifica a mano." };
            const session = await preparaScrittura(op, o.riprendi);
            if (!session) return { esito: "non-verificabile", codice: "credenziali", errore: NOT_ALLOWED.errore };
            return withPin(op.companyId, () => verificaSuSessione(session, dati, { log: logDi(op) }));
          },
        }
      : undefined;

  const eseguiOperazione = async (op: Operazione, o: { riprendi: boolean }): Promise<EsitoTentativo> => {
    if (op.natura !== "lettura") return { ok: false, codice: "vietato", errore: "Le scritture passano dallo scrittore, non da qui." };
    // Senza consenso o credenziali non si tenta: per la coda è come una credenziale da sistemare.
    if (!(await allowed(op.companyId))) return { ok: false, codice: "credenziali", errore: NOT_ALLOWED.errore };
    const session = entry(op.companyId).session;
    if (o.riprendi) await session.riprendi(`tentativo ${op.tentativi} di ${op.tipo}`);
    return withPin(op.companyId, () =>
      eseguiLettura(session, op.tipo, op.parametri, {
        datiPratica: opts.datiPratica ? (caseId) => opts.datiPratica!(op.companyId, caseId) : undefined,
        log: (l) => log(`[${op.companyId.slice(0, 8)}] ${l}`),
        onEscalation: opts.onEscalation
          ? (e) => opts.onEscalation!(op, e).catch(() => log(`[${op.companyId.slice(0, 8)}] escalation NON consegnata al backoffice (errore del DB)`))
          : undefined,
      }),
    );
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
    scrittore,
    closeAll: async () => {
      await Promise.all([...sessions.values()].map((e) => e.session.close()));
      sessions.clear();
    },
  };
}

/**
 * REG-882 — AVVIO del worker del Portale (piano 013, «Worker del Portale
 * sempre acceso», fase 3). Legge le variabili d'ambiente, controlla che ci sia
 * tutto PRIMA di accendere il server (meglio non partire che partire a metà),
 * accende l'endpoint interno e alla chiusura (SIGTERM del provider) chiude le
 * sessioni e i browser.
 *
 * Variabili (documentate in `docs/features/portale-automobilista.md`):
 * - `PORT` (predefinita 8080) e `HOST` (predefinito 0.0.0.0);
 * - `PORTALE_WORKER_TOKEN` (≥ 32 caratteri, lo stesso che ha Reglo);
 * - `PORTALE_SESSION_KEY`, `PORTALE_SESSION_STORE` (`file`|`db`),
 *   `PORTALE_SESSION_DIR` (con `file`), `PORTALE_SESSION_MAX_AGE_MIN` (facoltativa);
 * - `DATABASE_URL` e `PORTALE_CREDENTIALS_KEY`: il worker legge stato e PIN
 *   dell'autoscuola dal DB, cifrati come li salva Reglo;
 * - `PORTALE_LETTURA_INTERVALLO_MIN` (facoltativa, predefinita 15): distanza
 *   minima fra due letture della stessa autoscuola;
 * - `PORTALE_ORIGIN`: SOLO per il Portale finto in locale, accetta soltanto
 *   indirizzi di loopback. Vuota = Portale vero.
 * - `PORTALE_CODA` (`on` per accenderla, predefinita spenta) e `PORTALE_CODA_GIRO_SEC`
 *   (predefinita 60): la coda durevole delle operazioni (piano 018), che il worker smaltisce a giri
 *   dalla tabella `PortaleOperazione`. Spenta, il worker fa solo i lavori di `/lavori`.
 */
import http from "http";

import type { PortaleReaderDeps } from "@/lib/portale/reader";

import { createPortaleRuntime } from "./runtime";
import { createPortaleWorker } from "./server";
import { sessionStoreFromEnv } from "./session-store";

type Env = Record<string, string | undefined>;

export type PortaleWorkerStartOverrides = {
  /** Solo prove contro il Portale finto: stato e PIN senza DB. */
  deps?: PortaleReaderDeps;
  /** Solo prove: pausa fra le pagine. */
  pause?: () => Promise<void>;
  log?: (line: string) => void;
};

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** Il Portale finto e basta: un `PORTALE_ORIGIN` che non è loopback blocca l'avvio. */
export function portaleOriginFromEnv(env: Env): string | undefined {
  const raw = env.PORTALE_ORIGIN?.trim();
  if (!raw) return undefined;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("PORTALE_ORIGIN non valida.");
  }
  if (url.protocol !== "http:" || !LOOPBACK.has(url.hostname)) {
    throw new Error("PORTALE_ORIGIN serve solo per il Portale finto in locale (http://127.0.0.1:<porta>).");
  }
  return url.origin;
}

function checkCredentialsKey(env: Env) {
  const raw = env.PORTALE_CREDENTIALS_KEY;
  if (!raw) throw new Error("PORTALE_CREDENTIALS_KEY non impostata.");
  if (Buffer.from(raw, "base64").length !== 32) throw new Error("PORTALE_CREDENTIALS_KEY deve essere di 32 byte (base64).");
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL non impostata.");
}

export async function startPortaleWorkerFromEnv(env: Env = process.env, overrides: PortaleWorkerStartOverrides = {}) {
  const log = overrides.log ?? ((line: string) => console.log(`${new Date().toISOString()} ${line}`));

  // Tutti i controlli prima di accendere qualcosa.
  const token = env.PORTALE_WORKER_TOKEN ?? "";
  if (token.length < 32) throw new Error("PORTALE_WORKER_TOKEN mancante o troppo corto (servono almeno 32 caratteri).");
  const port = env.PORT ? Number(env.PORT) : 8080;
  if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new Error("PORT non valida.");
  const host = env.HOST || "0.0.0.0";
  const origin = portaleOriginFromEnv(env);
  const intervalMin = env.PORTALE_LETTURA_INTERVALLO_MIN ? Number(env.PORTALE_LETTURA_INTERVALLO_MIN) : 15;
  if (!Number.isFinite(intervalMin) || intervalMin < 1 || intervalMin > 24 * 60) throw new Error("PORTALE_LETTURA_INTERVALLO_MIN non valida (minuti, da 1 a 1440).");
  if (!overrides.deps) checkCredentialsKey(env);
  const store = await sessionStoreFromEnv(env, log);

  let deps = overrides.deps;
  if (!deps) {
    // Import tardivo: con i deps finti il worker non tocca DB né chiavi delle credenziali.
    const c = await import("@/lib/portale/credentials");
    deps = { getStatus: c.getPortaleCredentialStatus, loadSecret: c.loadPortaleSecretForReader, recordCheck: c.recordPortaleCheck };
  }

  const codaOn = env.PORTALE_CODA === "on";
  // Scritture in coda («Invia» della pratica): SOLO col Portale finto (`origin`), dati dall'invio confermato.
  // Col Portale vero niente scrittore: le scritture restano ferme in coda (pagine vere = W1).
  const datiScrittura =
    codaOn && origin && env.DATABASE_URL
      ? async (op: import("@/lib/portale/coda/repo").Operazione) => {
          const [{ prisma }, { datiScritturaDaInvio }, { loadPortalePreviews }, { previewHash }] = await Promise.all([
            import("@/db/prisma"),
            import("@/lib/portale/coda/invii"),
            import("@/lib/portale/exam-request/load"),
            import("@/lib/portale/submit/hash"),
          ]);
          const dati = await datiScritturaDaInvio(prisma as never, op);
          if (!dati || !op.studentId) return null;
          // L'impronta di OGGI in Reglo: se i dati sono cambiati dopo la conferma, la coda si ferma.
          const oggi = (await loadPortalePreviews(op.companyId, op.studentId))?.previews.find((p) => p.kind === op.tipo);
          return oggi ? { ...dati, dataHash: previewHash(oggi) } : null;
        }
      : undefined;
  // Escalation consegnate al backoffice (piano 020 fase 5): con il DB, salvo `PORTALE_ESCALATION_DB=off`.
  const onEscalation =
    codaOn && env.DATABASE_URL && env.PORTALE_ESCALATION_DB !== "off"
      ? async (op: import("@/lib/portale/coda/repo").Operazione, e: import("@/lib/portale/bot/escalation").BotEscalation) => {
          const [{ prisma }, { createEscalationBackoffice }] = await Promise.all([import("@/db/prisma"), import("@/lib/portale/coda/escalation-backoffice")]);
          await createEscalationBackoffice(prisma as never, (l) => log(`[coda] ${l}`))(op, e);
        }
      : undefined;
  // Lettura per pratica (piano 022): Marca Operativa e cognome dal DB al momento del tentativo.
  const datiPratica =
    codaOn && env.DATABASE_URL
      ? async (companyId: string, caseId: string) => {
          const [{ prisma }, { prismaDatiPratica }] = await Promise.all([import("@/db/prisma"), import("@/lib/portale/coda/pratica")]);
          return prismaDatiPratica(prisma as never)(companyId, caseId);
        }
      : undefined;
  const runtime = createPortaleRuntime({ store, origin, deps, pause: overrides.pause, log, datiScrittura, onEscalation, datiPratica });
  const giroSec = env.PORTALE_CODA_GIRO_SEC ? Number(env.PORTALE_CODA_GIRO_SEC) : 60;
  if (codaOn && (!Number.isFinite(giroSec) || giroSec < 10 || giroSec > 3600)) throw new Error("PORTALE_CODA_GIRO_SEC non valida (secondi, da 10 a 3600).");
  let giri: { ferma: () => Promise<void> } | null = null;
  let pianificatore: { ferma: () => Promise<void> } | null = null;
  let interruttore: import("@/lib/portale/coda/interruttore").InterruttoreStore | undefined;
  if (codaOn) {
    if (!env.DATABASE_URL) throw new Error("PORTALE_CODA=on richiede DATABASE_URL.");
    const [{ prisma }, { prismaCodaRepo }, { createEsecutore, avviaGiri }, { prismaInterruttore }, { createAvvisiGestionale }, { specchioInvii, allineaInvio }] = await Promise.all([
      import("@/db/prisma"),
      import("@/lib/portale/coda/repo"),
      import("@/lib/portale/coda/esecutore"),
      import("@/lib/portale/coda/interruttore"),
      import("@/lib/portale/coda/avvisi"),
      import("@/lib/portale/coda/invii"),
    ]);
    const { conRiprovaDb } = await import("@/lib/portale/coda/db-riprova");
    const { createRisultatiLetture } = await import("@/lib/portale/coda/risultati");
    const { applicaPratica } = await import("@/lib/portale/coda/pratica");
    // Risultati delle letture salvati (piano 020): solo con PORTALE_APPLY_READING=1 (regola del 22/12).
    const risultati = createRisultatiLetture(prisma as never, { attivo: env.PORTALE_APPLY_READING === "1", log: (l) => log(`[coda] ${l}`) });
    // Avvisi al titolare solo nella campanella del Gestionale (piano 018 §5); un errore qui non ferma la coda.
    const avvisi = createAvvisiGestionale(prisma as never);
    interruttore = conRiprovaDb(prismaInterruttore(prisma as never), (l) => log(`[coda] ${l}`));
    const statoCredenziali = deps.getStatus as (c: string) => Promise<{ updatedAt?: string | null } | null>;
    // Con 60 s fra due ricerche (31/12) una lettura lunga supera i 10 minuti: tetto da env (minuti).
    const durataMin = env.PORTALE_CODA_TENTATIVO_MIN ? Number(env.PORTALE_CODA_TENTATIVO_MIN) : 10;
    if (!Number.isFinite(durataMin) || durataMin < 1 || durataMin > 60) throw new Error("PORTALE_CODA_TENTATIVO_MIN non valida (minuti, da 1 a 60).");
    const esecutore = createEsecutore({
      durataMaxMs: durataMin * 60_000,
      // Ogni cambio di stato di un'operazione legata a un invio aggiorna l'invio (il fascicolo lo legge da lì).
      // Ogni query della coda: UN nuovo tentativo sul DB se la connessione era caduta [VERO 29/12 13:13].
      repo: specchioInvii(conRiprovaDb(prismaCodaRepo(prisma as never), (l) => log(`[coda] ${l}`)), prisma as never, (l) => log(`[coda] ${l}`)),
      esegui: runtime.eseguiOperazione,
      scrittore: runtime.scrittore,
      interruttore,
      avvisa: (op, motivo) => avvisi.avvisa(op, motivo).catch(() => log(`[coda] avviso per ${op.id.slice(-8)} non scritto`)),
      onFatta: async (op, valore) => {
        if (op.submissionId) await allineaInvio(prisma as never, op, valore).catch(() => log(`[coda] ricevuta di ${op.id.slice(-8)} non scritta`));
        await risultati.salva(op, valore).catch(() => log(`[coda] risultato di ${op.tipo} ${op.id.slice(-8)} NON salvato (errore del DB)`));
        // Lettura per pratica (piano 022): stato e foglio rosa sulla pratica, solo con PORTALE_APPLY_READING=1.
        if (op.tipo === "pratica" && risultati.attivo) {
          const caseId = typeof op.parametri?.caseId === "string" ? op.parametri.caseId : "";
          await applicaPratica(prisma as never, { companyId: op.companyId, caseId, valore: valore as never, lettoAt: new Date(), attivo: true })
            .then((e) => log(`[coda] pratica ${op.id.slice(-8)}: ${e}`))
            .catch(() => log(`[coda] pratica ${op.id.slice(-8)} NON aggiornata (errore del DB)`));
        }
        await avvisi.onFatta(op).catch(() => log(`[coda] notifica per ${op.id.slice(-8)} non scritta`));
      },
      credenzialiAggiornateAt: async (c) => {
        const u = (await statoCredenziali(c))?.updatedAt;
        return u ? new Date(u) : null;
      },
      log: (l) => log(`[coda] ${l}`),
    });
    await esecutore.recuperaInterrotte();
    giri = avviaGiri(esecutore, giroSec * 1000, (l) => log(`[coda] ${l}`));
    // Giro programmato delle letture (piano 020 fase 3): spento di default, `PORTALE_GIRO_LETTURE=on`.
    if (env.PORTALE_GIRO_LETTURE === "on") {
      const [{ createPianificatore, prismaPianificatore, avviaPianificatore }, { PORTALE_CONSENT_VERSION }, { isGestionaleEnabled, normalizeCompanyServices }] = await Promise.all([
        import("@/lib/portale/coda/pianificatore"),
        import("@/lib/portale/consent-text"),
        import("@/lib/services"),
      ]);
      const p = createPianificatore({
        ...prismaPianificatore(prisma as never, {
          versioneConsenso: PORTALE_CONSENT_VERSION,
          gestionaleAcceso: (s) => isGestionaleEnabled(normalizeCompanyServices(s as never)),
        }),
        accoda: async (companyId, v) => esecutore.accoda({ companyId, natura: "lettura", tipo: v.tipo, parametri: v.parametri }),
        log: (l) => log(`[coda] ${l}`),
      });
      pianificatore = avviaPianificatore(p, 5 * 60_000, (l) => log(`[coda] ${l}`));
    }
  }
  const worker = createPortaleWorker({ token, ...runtime, interruttore, letturaIntervalMs: intervalMin * 60_000, log });
  const server = http.createServer((req, res) => void worker.handler(req, res));
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve());
  });
  const address = server.address();
  const boundPort = typeof address === "object" && address ? address.port : port;
  log(`worker del Portale in ascolto su ${host}:${boundPort} (store ${env.PORTALE_SESSION_STORE}, ${origin ? "Portale FINTO" : "Portale vero"}, coda ${codaOn ? `accesa, un giro ogni ${giroSec} s${pianificatore ? ", giro delle letture acceso" : ""}` : "spenta"})`);

  let closing: Promise<void> | null = null;
  const close = () => {
    closing ??= (async () => {
      log("chiusura: niente lavori nuovi, chiudo sessioni e browser");
      await new Promise<void>((r) => server.close(() => r()));
      server.closeAllConnections?.();
      // Il tentativo in corso finisce: non lo si interrompe a metà.
      await pianificatore?.ferma();
      await giri?.ferma();
      await runtime.closeAll();
      log("chiuso");
    })();
    return closing;
  };

  return { server, port: boundPort, worker, runtime, close };
}

/** Per lo script d'avvio: SIGTERM/SIGINT chiudono in ordine; un secondo segnale esce subito. */
export function closeOnSignals(close: () => Promise<void>, exit: (code: number) => void = process.exit) {
  let seen = false;
  const onSignal = (sig: NodeJS.Signals) => {
    if (seen) return exit(1);
    seen = true;
    console.log(`${new Date().toISOString()} ${sig} ricevuto`);
    close().then(
      () => exit(0),
      () => exit(1),
    );
  };
  process.on("SIGTERM", onSignal);
  process.on("SIGINT", onSignal);
}

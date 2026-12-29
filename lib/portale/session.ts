import "server-only";

import fs from "fs";
import path from "path";

import type { Page } from "@playwright/test";

import { getPortaleCredentialStatus, loadPortaleSecretForReader, recordPortaleCheck } from "@/lib/portale/credentials";
import {
  loginPrecheck,
  openPortaleBrowser,
  PORTALE_APPS,
  resolveOrigin,
  type PortaleApp,
  type PortaleAfterLoginHelpers,
  type PortaleBrowser,
  type PortaleBrowserOptions,
  type PortaleProbe,
  type PortaleReaderDeps,
  type PortaleStorageState,
} from "@/lib/portale/reader";

/**
 * REG-882 — SESSIONE PERSISTENTE e CODA per autoscuola (Tiziano, 23/12).
 *
 * - Un login, poi la stessa sessione per tutte le operazioni. Prima di ogni
 *   operazione UNA GET leggera (la pagina «Accesso ai servizi» vista dopo il
 *   login): viva = niente login; scaduta = UN login; bloccata = stop.
 * - Mai raffiche: se la sessione appena rifatta muore di nuovo entro
 *   `minLoginGapMs` ci si ferma; un login fallito ferma la sessione (e il
 *   lettore resta fermo finché il titolare non risalva le credenziali).
 * - Il PIN si rimanda solo se il Portale lo chiede (una volta per operazione).
 * - Coda: per autoscuola un solo browser e una sola operazione alla volta,
 *   in fila sulla stessa sessione. Due login in parallelo non possono esistere.
 * - Lo stato della sessione (cookie + storage) passa SOLO da `PortaleSessionStore`:
 *   in locale un file nel profilo dell'autoscuola, in staging/prod uno store
 *   cifrato per autoscuola (piano 013, «Sessione persistente in prod»).
 */

/** Stato salvato di una sessione: dato sensibile (i cookie valgono un accesso). */
export type PortaleSessionState = {
  storageState: PortaleStorageState;
  /** Pagina del controllo leggero (origine + percorso, niente dati). */
  servicesUrl: string | null;
  loginAt: string;
  savedAt: string;
};

/** Interfaccia unica dello stato della sessione, uguale in tutti gli ambienti. */
export interface PortaleSessionStore {
  load(companyId: string): Promise<PortaleSessionState | null>;
  save(companyId: string, state: PortaleSessionState): Promise<void>;
  clear(companyId: string): Promise<void>;
}

/**
 * In locale: file `sessione.json` (permessi 600) nel profilo dell'autoscuola,
 * fuori dal repo, accanto al profilo del browser. Mai in staging/prod.
 */
export function localProfileStore(baseDir: string): PortaleSessionStore {
  if (process.env.VERCEL || process.env.APP_ENV === "staging" || process.env.APP_ENV === "production") {
    throw new Error("Store locale della sessione del Portale: solo in locale.");
  }
  const file = (companyId: string) => path.join(baseDir, companyId.replace(/[^a-zA-Z0-9-]/g, ""), "sessione.json");
  return {
    async load(companyId) {
      try {
        return JSON.parse(fs.readFileSync(file(companyId), "utf8")) as PortaleSessionState;
      } catch {
        return null;
      }
    },
    async save(companyId, state) {
      const f = file(companyId);
      fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
      fs.writeFileSync(f, JSON.stringify(state), { mode: 0o600 });
    },
    async clear(companyId) {
      fs.rmSync(file(companyId), { force: true });
    },
  };
}

/** Solo test: in memoria. */
export function memoryStore(): PortaleSessionStore & { data: Map<string, PortaleSessionState> } {
  const data = new Map<string, PortaleSessionState>();
  return {
    data,
    load: async (c) => data.get(c) ?? null,
    save: async (c, s) => void data.set(c, s),
    clear: async (c) => void data.delete(c),
  };
}

/**
 * Sessione salvata su disco (Tiziano, 28/12): cookie e indirizzo dei servizi sopravvivono al riavvio del
 * browser e alla ricarica del codice. Si riapre e si è già dentro; il login si rifà solo se il Portale
 * dice che la sessione è scaduta. Il file (JSON, una riga per companyId) sta FUORI dal repo, con permessi
 * 600; va insieme a un profilo del browser persistente (`profileDir` fisso), che tiene davvero i cookie.
 * Niente dati personali: solo cookie di sessione, indirizzo dei servizi e istanti.
 */
export function fileStore(filePath: string): PortaleSessionStore {
  const leggi = (): Record<string, PortaleSessionState> => {
    try {
      return JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, PortaleSessionState>;
    } catch {
      return {};
    }
  };
  const scrivi = (tutto: Record<string, PortaleSessionState>) => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(tutto), { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, filePath);
    fs.chmodSync(filePath, 0o600);
  };
  return {
    load: async (c) => leggi()[c] ?? null,
    save: async (c, s) => {
      const tutto = leggi();
      tutto[c] = s;
      scrivi(tutto);
    },
    clear: async (c) => {
      const tutto = leggi();
      if (c in tutto) {
        delete tutto[c];
        scrivi(tutto);
      }
    },
  };
}

export type PortaleOperation<T> = (page: Page, helpers: PortaleAfterLoginHelpers) => Promise<T>;

export type PortaleOpResult<T> = {
  ok: boolean;
  /** riusata = sessione viva, nessun login; fatto = UN login in questa operazione; nessuno = fermi prima */
  login: "riusata" | "fatto" | "nessuno";
  probe: PortaleProbe | null;
  /** Esito del secondo ingresso nell'app quando il primo controllo ha dato «app-scaduta». */
  rientro?: PortaleProbe["state"];
  value?: T;
  /** Motivo dello stop (sessione ferma, login fallito, blocco, errore dell'operazione). */
  error?: string;
  loginOutcome?: string;
};

export type PortaleSessionOptions = Omit<PortaleBrowserOptions, "storageState"> & {
  /**
   * Profilo persistente di Playwright (24/12, Tiziano): cookie e sessione restano nel profilo del
   * browser, che resta aperto tra un'operazione e l'altra. Con il profilo lo `storageState` dello
   * store non si applica (il profilo ha già i suoi cookie).
   */
  profileDir?: string;
  store: PortaleSessionStore;
  /** Una sessione rifatta che muore di nuovo prima di questo intervallo ferma tutto (niente raffiche). Predefinito 10 min. */
  minLoginGapMs?: number;
  /** Portale non disponibile al login (guasto del Portale, non delle credenziali): dopo quanto si può riprovare. Predefinito 30 minuti. */
  portaleGiuRiprovaMs?: number;
  /**
   * App su cui si fa il controllo (predefinita SUPE): il controllo entra davvero
   * nell'app, perché «servizi raggiungibili» non vuol dire «app utilizzabili»
   * (Portale vero 23/12 18:56). `null` = solo la pagina dei servizi (vecchio
   * controllo leggero, NON affidabile: solo per i test).
   */
  app?: PortaleApp | null;
  /**
   * Sessione ferma da più di tanto (predefinito `SESSIONE_FERMA_DOPO_MS`, 15 min): la si considera
   * morta e NON si fanno controlli con i suoi cookie, si va dritti al login
   * (diagnosi del 24/12: i controlli a vuoto prima del login precedevano il 403).
   */
  staleAfterMs?: number;
  now?: () => number;
  log?: (line: string) => void;
};

/**
 * [VERO 29/12 12:12] Il Portale chiude la sessione dopo ~20 min senza richieste (ferma dalle 11:49, alle 12:12
 * il clic sull'app portava alla home pubblica da non collegati). Sotto quella soglia con margine: una sessione
 * ferma da più di 15 min si considera scaduta e si fa il login, senza scoprirlo cliccando. Niente keep-alive.
 */
export const SESSIONE_FERMA_DOPO_MS = 15 * 60_000;

export class PortaleSession {
  private tail: Promise<unknown> = Promise.resolve();
  private browser: PortaleBrowser | null = null;
  private servicesUrl: string | null = null;
  private loginAt: string | null = null;
  /** Ultimo uso della sessione (salvataggio), nel tempo di `now()`. */
  private lastUsedMs: number | null = null;
  private lastLoginMs: number | null = null;
  /** Portale non disponibile al login (Tiziano, 25/12): niente login prima di questo istante, ma la sessione NON si ferma. */
  private portaleGiuFinoMs: number | null = null;
  private portaleGiuMotivo = "";
  /** Motivo per cui la sessione è ferma: nessuna operazione finché non si crea una sessione nuova. */
  stopped: string | null = null;
  readonly stats = { logins: 0, probes: 0, ops: 0 };
  private readonly deps: PortaleReaderDeps;

  constructor(private readonly opts: PortaleSessionOptions) {
    this.deps = opts.deps ?? { getStatus: getPortaleCredentialStatus, loadSecret: loadPortaleSecretForReader, recordCheck: recordPortaleCheck };
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.tail.then(fn, fn);
    this.tail = next.catch(() => undefined);
    return next;
  }

  private log(line: string) {
    this.opts.log?.(line);
  }

  private now() {
    return this.opts.now?.() ?? Date.now();
  }

  private async ensureBrowser() {
    if (this.browser) return this.browser;
    const saved = await this.opts.store.load(this.opts.companyId);
    this.servicesUrl = saved?.servicesUrl ?? null;
    this.loginAt = saved?.loginAt ?? null;
    this.lastUsedMs = saved?.savedAt ? Date.parse(saved.savedAt) : null;
    this.browser = await openPortaleBrowser({ ...this.opts, deps: this.deps, storageState: saved?.storageState ?? null });
    return this.browser;
  }

  private async persist() {
    if (!this.browser || !this.loginAt) return;
    const state: PortaleSessionState = {
      storageState: await this.browser.storageState(),
      servicesUrl: this.servicesUrl,
      loginAt: this.loginAt,
      savedAt: new Date(this.now()).toISOString(),
    };
    this.lastUsedMs = this.now();
    await this.opts.store.save(this.opts.companyId, state);
  }

  private stop(reason: string) {
    this.stopped = reason;
    this.log(`sessione ferma: ${reason}`);
  }

  private check(b: PortaleBrowser, url: string) {
    return this.opts.app === null ? b.probe(url) : b.probeApp(url, this.opts.app ?? PORTALE_APPS.supe);
  }

  /** Controllo (servizi + ingresso nell'app), senza login e senza rientro. In coda come ogni altra cosa. */
  probe(): Promise<PortaleProbe | { state: "nessuna"; status: null; message: string }> {
    return this.enqueue(async () => {
      if (this.stopped) return { state: "nessuna" as const, status: null, message: this.stopped };
      const b = await this.ensureBrowser();
      if (!this.servicesUrl) return { state: "nessuna" as const, status: null, message: "Nessuna sessione salvata." };
      this.stats.probes++;
      const p = await this.check(b, this.servicesUrl);
      this.log(`controllo: ${p.state}${p.app ? `/${p.app}` : ""}${p.status ? ` (${p.status})` : ""}`);
      if (p.state === "bloccata") this.stop(p.message ?? "controllo bloccato");
      if (p.state === "viva") await this.persist();
      if (p.state === "scaduta") {
        this.servicesUrl = null;
        await this.opts.store.clear(this.opts.companyId);
      }
      return p;
    });
  }

  /** Un'operazione in fila: controllo leggero, UN login solo se serve, poi l'operazione. Nessun retry. */
  run<T>(name: string, op: PortaleOperation<T>, runOpts: { noLogin?: boolean; noProbe?: boolean } = {}): Promise<PortaleOpResult<T>> {
    return this.enqueue(async () => {
      if (this.stopped) return { ok: false, login: "nessuno" as const, probe: null, error: this.stopped };
      const b = await this.ensureBrowser();
      b.resetPinBudget();
      this.stats.ops++;
      let probe: PortaleProbe | null = null;
      let rientro: PortaleProbe["state"] | undefined;
      let login: PortaleOpResult<T>["login"] = "riusata";
      if (this.servicesUrl && this.lastUsedMs !== null && this.now() - this.lastUsedMs > (this.opts.staleAfterMs ?? SESSIONE_FERMA_DOPO_MS)) {
        this.log(`${name}: sessione ferma da ${Math.round((this.now() - this.lastUsedMs) / 60_000)} min: niente controllo, login`);
        this.servicesUrl = null;
      }
      // `noProbe` (giro a clic, 24/12): nessun controllo che apra indirizzi a mano. Sessione recente =
      // si riusa così com'è e l'operazione naviga a clic; sessione ferma = login.
      if (this.servicesUrl && runOpts.noProbe) {
        probe = { state: "viva", status: null, message: "riusata senza controllo" } as PortaleProbe;
        this.log(`${name}: sessione recente, nessun controllo (giro a clic)`);
      } else if (this.servicesUrl) {
        this.stats.probes++;
        probe = await this.check(b, this.servicesUrl);
        this.log(`${name}: controllo ${probe.state}${probe.app ? `/${probe.app}` : ""}`);
        if (probe.state === "bloccata") {
          this.stop(probe.message ?? "controllo bloccato");
          return { ok: false, login: "nessuno" as const, probe, error: this.stopped! };
        }
        // App scadute con la sessione SSO viva: UN nuovo ingresso nell'app (non il login completo).
        if (probe.state === "app-scaduta") {
          this.stats.probes++;
          const again = await this.check(b, this.servicesUrl);
          rientro = again.state;
          this.log(`${name}: rientro nell'app ${again.state}${again.app ? `/${again.app}` : ""}`);
          if (again.state === "bloccata") {
            this.stop(again.message ?? "rientro bloccato");
            return { ok: false, login: "nessuno" as const, probe, rientro, error: this.stopped! };
          }
          if (again.state === "viva") probe = again;
        }
      }
      if (!probe || probe.state !== "viva") {
        // Solo sessione già aperta: niente login, ci si ferma qui (la sessione non diventa «ferma»).
        if (runOpts.noLogin) {
          this.log(`${name}: sessione ${probe ? probe.state : "assente"}, niente login (richiesto)`);
          const error = !probe ? "Nessuna sessione salvata: niente login." : probe.state === "app-scaduta" ? "App scadute anche dopo il rientro: niente login." : "Sessione scaduta: niente login.";
          return { ok: false, login: "nessuno" as const, probe, rientro, error };
        }
        if (this.portaleGiuFinoMs !== null && this.now() < this.portaleGiuFinoMs) {
          const error = `${this.portaleGiuMotivo} (si riprova dopo ${new Date(this.portaleGiuFinoMs).toISOString()})`;
          return { ok: false, login: "nessuno" as const, probe, rientro, error, loginOutcome: "portal-system-error" };
        }
        if (this.lastLoginMs !== null && this.now() - this.lastLoginMs < (this.opts.minLoginGapMs ?? 10 * 60_000)) {
          this.stop("La sessione è scaduta poco dopo il login: niente nuovo login (mai raffiche).");
          return { ok: false, login: "nessuno" as const, probe, rientro, error: this.stopped! };
        }
        const pre = await loginPrecheck(this.opts.companyId, this.deps);
        if (!pre.ok) {
          this.stop(pre.message);
          return { ok: false, login: "nessuno" as const, probe, error: pre.message };
        }
        this.stats.logins++;
        this.lastLoginMs = this.now();
        const r = await b.login(pre.secret);
        this.log(`${name}: login ${r.outcome}`);
        if (!r.ok && r.outcome === "portal-system-error") {
          // Guasto del Portale (pagina «non è momentaneamente disponibile», eccezione LDAP, 5xx): NON è un login
          // fallito (Tiziano, 25/12). La sessione non si ferma e le credenziali restano buone: si riprova più tardi,
          // una volta, dopo `portaleGiuRiprovaMs` (mai raffiche).
          this.lastLoginMs = null;
          this.portaleGiuFinoMs = this.now() + (this.opts.portaleGiuRiprovaMs ?? 30 * 60_000);
          this.portaleGiuMotivo = r.message ?? "Guasto del Portale";
          return { ok: false, login: "fatto" as const, probe, error: r.message ?? r.outcome, loginOutcome: r.outcome };
        }
        if (!r.ok) {
          this.stop(r.message ?? r.outcome);
          await this.opts.store.clear(this.opts.companyId);
          return { ok: false, login: "fatto" as const, probe, error: this.stopped!, loginOutcome: r.outcome };
        }
        login = "fatto";
        this.portaleGiuFinoMs = null;
        this.servicesUrl = r.servicesUrl;
        this.loginAt = new Date(this.now()).toISOString();
        await this.persist();
      }
      try {
        const value = await op(b.page, b.helpers);
        await this.persist();
        return { ok: true, login, probe, rientro, value };
      } catch (err) {
        const msg = err instanceof Error ? err.message.split("\n")[0].slice(0, 300) : "Operazione interrotta";
        if (/firewall|403|429/i.test(msg)) this.stop(msg);
        return { ok: false, login, probe, rientro, error: msg };
      }
    });
  }

  /**
   * La sessione si è rivelata scaduta DURANTE un'operazione (il Portale ha riportato al login o alla
   * pagina iniziale): l'operazione dopo farà UN login. Nessun nuovo tentativo qui.
   */
  forget(): Promise<void> {
    return this.enqueue(async () => {
      this.servicesUrl = null;
      this.lastUsedMs = null;
      await this.opts.store.clear(this.opts.companyId);
    });
  }

  /**
   * Coda delle operazioni (piano 018): il «fermo» si toglie SOLO quando la coda decide un nuovo
   * tentativo, dopo la sua attesa a scalare (≥ 5 min), o dopo che il titolare ha risalvato le
   * credenziali. Browser, cookie e sessione restano quelli di prima (un browser, una sessione):
   * nessun login qui, e le guardie di `run()` (`minLoginGapMs`, Portale giù) restano valide.
   */
  riprendi(motivo: string): Promise<boolean> {
    return this.enqueue(async () => {
      if (!this.stopped) return false;
      this.log(`sessione ripresa dalla coda (${motivo}); era ferma: ${this.stopped}`);
      this.stopped = null;
      return true;
    });
  }

  /** Origine del Portale di questa sessione (vero, o il finto in locale). */
  get origin() {
    return resolveOrigin(this.opts.origin);
  }

  /** Pagina «Accesso ai servizi» della sessione in uso (quella del controllo leggero). */
  get servicesPage() {
    return this.servicesUrl;
  }

  /** POST passati e richieste bloccate dal browser della sessione (copie, per gli esiti). */
  get traffic() {
    return { allowedPosts: [...(this.browser?.allowedPosts ?? [])], blockedRequests: [...new Set(this.browser?.blockedRequests ?? [])] };
  }

  /** Quando è stato fatto l'ultimo login della sessione in uso (ISO), se c'è. */
  get lastLogin() {
    return this.loginAt;
  }

  close(): Promise<void> {
    return this.enqueue(async () => {
      await this.browser?.close();
      this.browser = null;
    });
  }
}

/**
 * Una sessione (e quindi una coda e un browser) per autoscuola, nello stesso
 * processo. Una sessione ferma resta ferma: si riparte solo con
 * `resetPortaleSession`, deciso da una persona (mai da solo).
 */
const sessions = new Map<string, PortaleSession>();

export function portaleSessionFor(opts: PortaleSessionOptions): PortaleSession {
  const existing = sessions.get(opts.companyId);
  if (existing) return existing;
  const s = new PortaleSession(opts);
  sessions.set(opts.companyId, s);
  return s;
}

export async function resetPortaleSession(companyId: string) {
  await sessions.get(companyId)?.close();
  sessions.delete(companyId);
}

/** Solo test e spegnimento del processo. */
export async function closeAllPortaleSessions() {
  await Promise.all([...sessions.values()].map((s) => s.close()));
  sessions.clear();
}

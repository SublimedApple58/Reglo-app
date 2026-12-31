import "server-only";

import fs from "fs";
import os from "os";
import path from "path";

import type { BrowserContext, Page, Route } from "@playwright/test";

import { getPortaleCredentialStatus, loadPortaleSecretForReader, recordPortaleCheck } from "@/lib/portale/credentials";
import { classifyPortaleAuthText, PORTALE_AUTH_FAILURE_LABEL } from "@/lib/portale/login-outcome";

/**
 * Lettore del Portale dell'Automobilista, SOLO LETTURA (REG-882, piano
 * gestionale 011, fase b). Regole, tutte applicate qui dentro:
 *
 * - La rete lascia passare solo GET e HEAD. L'unico POST ammesso è quello del
 *   form di login verso `LOGIN_POST_PATH`, e una volta sola: il permesso si
 *   arma subito prima del clic su «Accedi» e si consuma alla prima richiesta.
 *   Ogni altro POST/PUT/PATCH/DELETE viene bloccato e annotato (metodo + URL
 *   senza query, mai il corpo).
 * - Un solo tentativo, nessun retry. Se l'ultimo accesso è fallito il lettore
 *   non riparte: il titolare deve prima risalvare le credenziali, che azzera
 *   l'esito (`savePortaleCredential`).
 * - Esito sempre su `recordPortaleCheck`. Password e PIN non si loggano, non
 *   finiscono negli errori e non compaiono negli screenshot (lo screenshot si
 *   fa solo dopo che il campo password è sparito o è stato svuotato).
 */

export const PORTALE_ORIGIN = "https://www.ilportaledellautomobilista.it";
export const LOGIN_PAGE_PATH = "/web/portale-automobilista/loginspid";
export const LOGIN_PAGE_URL = `${PORTALE_ORIGIN}${LOGIN_PAGE_PATH}`;
export const LOGIN_POST_PATH = "/SSO/SSOLogin/Login_initAction.action";
export const DISPATCH_POST_PATH = "/SSO/SSOLogin/DispatcherEntry_executeDispatch.action";

const SEL = {
  username: "#LoginFom_loginView_beanUtente_userName",
  password: "#LoginFom_loginView_beanUtente_password",
  submit: "#LoginFom_button_value_login",
};

const NAV_TIMEOUT_MS = 45_000;
/** Attesa della risposta dopo l'invio di login o PIN (22/12: il login è rimasto senza risposta oltre 45 s). */
export const AUTH_WAIT_MS = 90_000;

async function visibleText(page: Page) {
  return page.evaluate(() => (document.body?.innerText ?? "").slice(0, 4000)).catch(() => "");
}

// Nessuna maschera dello User-Agent (Tiziano, 28/12): il browser dichiara quello che è. Sul Portale vero
// gira in modalità visibile (headful), così lo UA e `sec-ch-ua` sono quelli di un Chromium normale, senza
// «HeadlessChrome» e senza finti valori. Non si nasconde l'automazione: è un'autoscuola autorizzata.

/**
 * POST automatici del sensore del firewall del Portale (es. `/c99a4269-…`):
 * telemetria del browser, non toccano dati. Consentiti da Tiziano il 21/12.
 * Solo verso il dominio del Portale e solo su un percorso radice a forma di UUID.
 */
function isFirewallSensorPost(u: URL, origin: string) {
  return u.origin === origin && /^\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u.pathname);
}

/** Testo esatto di una voce (spazi normalizzati). */
export function exactText(text: string) {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`);
}

/**
 * Clic su una voce e attesa della pagina nuova (Playwright normale: è il
 * percorso che fa una persona, con la pagina di provenienza). Ridà la risposta
 * della navigazione principale, `null` se non c'è stata.
 */
/**
 * Ritmo da persona: una pausa casuale (di norma 2–6 s) PRIMA di un'azione che parte verso il Portale,
 * così non si inviano richieste a raffica (il WAF Radware del Portale legge le raffiche come bot; il 403
 * del 28/12 arrivava dopo più azioni in pochi secondi, mentre a mano il ritmo è lento). Non nasconde
 * nulla: è l'utenza di un'autoscuola autorizzata che lavora piano. Sul Portale finto (localhost) nessuna
 * attesa, così i test restano veloci.
 */
export const RITMO_UMANO_MS: readonly [number, number] = [2_000, 6_000];
/** Pausa DOPO ogni pagina nuova (Tiziano, 28/12): un umano guarda la pagina prima di agire. Più lunga del ritmo pre-azione. */
export const PAUSA_CARICAMENTO_MS: readonly [number, number] = [4_000, 8_000];
/** Ritardo per tasto nella scrittura a mano (Tiziano, 28/12): nei campi si digita, non si incolla di colpo. */
export const RITARDO_TASTO_MS: readonly [number, number] = [55, 150];

/**
 * Pausa minima fra due RICERCHE (o «Dettaglio») sul Portale vero, anche dentro la stessa lettura (Tiziano,
 * 31/12, dopo il 403 delle 10:44: due ricerche a 25 s l'una dall'altra). 60 s fissi + margine casuale.
 */
export const PAUSA_RICERCA_MS = 60_000;
export const MARGINE_RICERCA_MS = 15_000;

/** Quanto aspettare prima di una ricerca, data l'ora dell'ultima (null = nessuna ancora). Pura, per le prove. */
export function attesaRicerca(ultima: number | null, ora: number, caso = Math.random()): number {
  if (ultima === null) return 0;
  return Math.max(0, ultima + PAUSA_RICERCA_MS + Math.floor(caso * MARGINE_RICERCA_MS) - ora);
}

/** Ultima ricerca per browser: vale per tutta la sessione, quindi anche fra una lettura e l'altra. */
const ultimaRicerca = new WeakMap<object, number>();

/** Prima di ogni ricerca o «Dettaglio» sul vero: aspetta il minimo dall'ultima, poi la segna. Sul finto niente. */
export async function pausaRicerca(page: Page, log?: (l: string) => void) {
  if (!portaleRemoto(page)) return;
  const chiave = page.context();
  const attesa = attesaRicerca(ultimaRicerca.get(chiave) ?? null, Date.now());
  if (attesa > 0) {
    log?.(`pausa di ${Math.round(attesa / 1000)} s prima della ricerca (minimo 60 s fra due ricerche)`);
    await page.waitForTimeout(attesa);
  }
  ultimaRicerca.set(chiave, Date.now());
}

function portaleRemoto(page: Page) {
  try {
    const u = new URL(page.url());
    return (u.protocol === "http:" || u.protocol === "https:") && u.hostname !== "127.0.0.1" && u.hostname !== "localhost";
  } catch {
    return false; // about:blank, url vuoto: non è il Portale vero, nessuna attesa
  }
}

export async function ritmoUmano(page: Page, range: readonly [number, number] = RITMO_UMANO_MS) {
  const [min, max] = range;
  if (!portaleRemoto(page) || max <= 0) return;
  await page.waitForTimeout(min + Math.floor(Math.random() * Math.max(1, max - min)));
}

/** Pausa dopo il caricamento di una pagina. Sul finto/localhost è 0, così i test restano veloci. */
export async function pausaDopoCaricamento(page: Page) {
  return ritmoUmano(page, PAUSA_CARICAMENTO_MS);
}

/**
 * Scrive un valore in un campo come una persona: carattere per carattere, con un piccolo ritardo tra i
 * tasti (sul Portale vero), non un `fill` istantaneo. Il valore non si logga mai. Sul finto/localhost il
 * ritardo è 0. Prima porta il focus col mouse (click sull'elemento) e svuota il campo.
 */
export async function scriviUmano(page: Page, target: import("@playwright/test").Locator, valore: string) {
  const remoto = portaleRemoto(page);
  await target.click({ timeout: 15_000 }).catch(() => null);
  await target.fill("").catch(() => null);
  await target.pressSequentially(valore, remoto ? { delay: RITARDO_TASTO_MS[0] + Math.floor(Math.random() * (RITARDO_TASTO_MS[1] - RITARDO_TASTO_MS[0])) } : undefined);
}

export async function clickAndWait(page: Page, target: import("@playwright/test").Locator, timeout = 60_000) {
  await ritmoUmano(page);
  // Movimento del mouse sull'elemento prima del clic (come una persona). Playwright poi clicca con eventi
  // di mouse veri. Se l'hover fallisce (elemento che apre una nuova scheda, ecc.) si clicca comunque.
  await target.hover({ timeout: 5_000 }).catch(() => null);
  const nav = page.waitForNavigation({ waitUntil: "domcontentloaded", timeout }).catch(() => null);
  await target.click({ timeout: 15_000, noWaitAfter: true });
  const res = await nav;
  await page.waitForLoadState("load").catch(() => null);
  await page.waitForTimeout(1_000);
  // Pausa dopo il caricamento della pagina nuova (0 sul finto).
  await pausaDopoCaricamento(page);
  return res;
}

/** Pagina di blocco del firewall (403 + «Transaction ID») o challenge: ci si ferma subito. */
export async function detectFirewallBlock(page: Page, status: number | null): Promise<string | null> {
  if (status === 403 || status === 429) return `Il Portale ha risposto ${status}.`;
  const text = await page.evaluate(() => (document.body?.innerText ?? "").slice(0, 600)).catch(() => "");
  if (/403 Forbidden|Transaction ID|Access Denied|Request Rejected|captcha|challenge/i.test(text)) {
    return `Blocco del firewall del Portale: «${text.replace(/\s+/g, " ").trim().slice(0, 120)}».`;
  }
  return null;
}

/** Accesso al DB del lettore: sostituibile solo nei test (Portale finto). */
export type PortaleReaderDeps = {
  getStatus: typeof getPortaleCredentialStatus;
  loadSecret: typeof loadPortaleSecretForReader;
  recordCheck: typeof recordPortaleCheck;
};

/**
 * Origine del Portale: quella vera, oppure il Portale finto in locale
 * (`http://127.0.0.1:<porta>`) e solo fuori produzione.
 */
export function resolveOrigin(requested: string | undefined) {
  if (!requested || requested === PORTALE_ORIGIN) return PORTALE_ORIGIN;
  if (process.env.NODE_ENV === "production" || !/^http:\/\/127\.0\.0\.1:\d+$/.test(requested)) {
    throw new Error("Origine del Portale non ammessa");
  }
  return requested;
}

export type PortaleRunMode = "dry-run" | "login";

/** Esito del form PIN (accesso alle app «Richiesta patenti» / «Prenotazione esame»). */
export type PortalePinResult = {
  ok: boolean;
  outcome: "pin-ok" | "pin-rejected" | "pin-locked" | "account-locked" | "pin-timeout" | "pin-form-missing" | "pin-unavailable" | "pin-already-used";
  message: string | null;
};

export type PortaleAfterLoginHelpers = {
  /**
   * Compila e invia UNA volta il form PIN della pagina «SSO - Pin Validation»
   * (campo `loginView.pin`). Il POST passa solo verso l'action di quel form e
   * una volta sola; dopo, per 20 secondi, passano al massimo 2 POST di
   * navigazione del passaggio SSO verso l'app (pagina che si invia da sola).
   * PIN rifiutato = `recordPortaleCheck(false)`: il lettore non riparte da solo.
   */
  submitPin: (page: Page) => Promise<PortalePinResult>;
  /**
   * Arma UN POST verso l'action di un form d'invio. Funziona SOLO sul Portale
   * finto: sul dominio vero del Portale non si arma mai (ritorna false).
   */
  armSubmit: (actionUrl: string) => boolean;
  /**
   * Arma UN POST di sola RICERCA (percorso fisso approvato da Hiro il 23/12):
   * passa solo verso esattamente `actionUrl` (origine + percorso), come
   * navigazione, e solo se nel corpo c'è un unico bottone Struts `action:…` ed
   * è esattamente `submitName`. `submitName` deve essere una ricerca
   * (`action:Read…_paging…`): conferme, selezioni, prenotazioni non si armano.
   */
  armSearch: (actionUrl: string, submitName: string) => boolean;
  /**
   * Permessi per il POST di passaggio SSO verso un'app (`DISPATCH_POST_PATH`)
   * dati dall'operazione in corso: `n` passaggi, poi 0. Serve quando il browser
   * è di una sessione persistente e non di un giro singolo. Si azzera con
   * `resetPinBudget` (cioè a ogni operazione).
   */
  allowDispatch: (n: number) => void;
  /**
   * Arma UN POST di sola RICERCA fatto dalle app nuove (Portale dei pagamenti, 24/12, via di Tiziano
   * per «Avvia Ricerca» di I miei pagamenti): stessa origine, entro 20 s, percorso con un nome da
   * lettura (`READ_POST_PATH`) e senza parole di scrittura. Uno solo, poi si spegne. Mai sul finto.
   */
  armReadPost?: () => void;
  /**
   * TT2112 (via di Hiro/Tiziano del 28/12), solo verso `/prenotazionePatente/`, con un tetto per browser:
   * «Visualizza» (`TT2112_VISUALIZZA`) al massimo 2 volte (il clic di prova e quello per arrivare al PDF),
   * «Genera pdf TT2112» (`TT2112_GENERA`) una volta sola. Poi mai più.
   */
  armTt2112?: (actionUrl: string, submitName: string) => boolean;
};

/** «Visualizza» di Prenotazione → Gestione: solo per il TT2112 (28/12). Mai nel bot. */
export const TT2112_VISUALIZZA = /^action:Select_viewElement$/;
/** «Genera pdf TT2112» nel dettaglio di «Visualizza» [VERO 28/12 10:56]: UNA volta (via di Tiziano, 28/12). Mai nel bot. */
export const TT2112_GENERA = /^action:Visualizza_stampaDocumentoAgenzia$/;
const TT2112_TETTO: [RegExp, number][] = [
  [TT2112_VISUALIZZA, 2],
  [TT2112_GENERA, 1],
];

/** Percorsi dei POST di sola lettura ammessi una volta con `armReadPost`. */
export const READ_POST_PATH = /(ricerc|search|cerca|visualizz|lista|list|find|read|filtr|consult)/i;
export const WRITE_POST_PATH = /(conferm|salva|save|invia|inoltr|genera|generate|crea|create|insert|inserisci|aggiung|add|elimin|delete|remove|cancell|annull|paga|pay|checkout|carrello|cart|voucher|riscatt)/i;

/** Bottoni Struts ammessi per le ricerche: solo letture con paginazione. */
export const SEARCH_SUBMIT = /^action:Read[A-Za-z]*_paging[A-Za-z]*$/;
/** Bottoni «DETTAGLIO» di sola lettura ammessi dalla rete, per nome esatto (visti sul vero, ok di Tiziano). */
// [VERO 28/12] «Dettaglio» di Verbali Svolti = `Select_viewDetailVerbale` (via di Tiziano a armarlo: sola lettura).
export const DETAIL_SUBMIT = /^action:(SelectSituazioneCandidati_viewElementSituazioneCandidati|Select_listCandidati|SearchEsGuida_pagingEsercitazioniGuida|SpostaDaSessione_pagingOrigineSpostaDaSessione|SelectSessione_viewPrenotazioneToInsert|Select_viewDetailVerbale)$/;

/** Nomi `action:…` nel corpo di un POST (urlencoded o multipart). */
export function postActionKeys(body: string | null, contentType: string | null): string[] {
  if (!body) return [];
  if (/multipart\/form-data/i.test(contentType ?? "")) {
    return [...body.matchAll(/name="(action:[^"]+)"/g)].map((m) => m[1]);
  }
  return [...new URLSearchParams(body).keys()].filter((k) => k.startsWith("action:"));
}

export type PortaleRunResult = {
  mode: PortaleRunMode;
  ok: boolean;
  /** login-page-ready | logged-in | credentials-rejected | account-locked | password-expired | login-timeout | unknown-step | firewall-blocked | refused | error */
  outcome: string;
  message: string | null;
  finalUrl: string | null;
  title: string | null;
  blockedRequests: string[];
  /** POST consentiti oltre a login e sensore (es. passaggio SSO), per il resoconto. */
  allowedPosts: string[];
  screenshot: string | null;
  /** Dopo l'accesso: voci e link visibili (testo + URL senza query), solo lettura del DOM. */
  links: { text: string; href: string }[];
};

function stripQuery(url: string) {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`;
  } catch {
    return url.split("?")[0];
  }
}

/** Testo d'errore visibile nella pagina (Struts: .errorMessage/.actionError, o avvisi generici). */
async function readVisibleError(page: Page): Promise<string | null> {
  const text = await page
    .$$eval(
      ".errorMessage, .actionError, .alert-danger, .alert-error, .error, [class*='errore'], [role='alert']",
      (els) =>
        els
          .filter((e) => (e as HTMLElement).offsetParent !== null)
          .map((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim())
          .filter(Boolean)
          .join(" · "),
    )
    .catch(() => "");
  return text ? text.slice(0, 300) : null;
}

/** Opzioni comuni del browser del Portale (giro singolo e sessione persistente). */
export type PortaleBrowserOptions = {
  companyId: string;
  /** Fonte del PIN, letta solo al momento dell'invio e mai conservata. Senza fonte il form PIN non si tocca. */
  pinProvider?: () => string | null;
  /** Quanti invii del form PIN prima di `resetPinBudget` (uno per app). Predefinito 1. */
  maxPinSubmits?: number;
  /**
   * POST di passaggio SSO verso un'applicazione del Portale (`DISPATCH_POST_PATH`):
   * passa solo se questa funzione dice sì. Consentito da Tiziano il 21/12 solo
   * per entrare in «Richiesta patenti» e «Prenotazione esame».
   */
  takeDispatchPermit?: () => boolean;
  /** Attesa dopo l'invio di login/PIN (predefinita `AUTH_WAIT_MS`); più corta solo nei test. */
  authWaitMs?: number;
  /** Solo test: Portale finto su 127.0.0.1. */
  origin?: string;
  /** Solo test: credenziali ed esiti senza DB. */
  deps?: PortaleReaderDeps;
  /** false = nessuno screenshot (le pagine dopo il login hanno dati dell'autoscuola). */
  screenshots?: boolean;
  shotsDir?: string;
  /** Profilo del browser persistente (cookie del firewall tra un giro e l'altro). Fuori dal repo. */
  profileDir?: string;
  /** Stato della sessione da riprendere (cookie + storage, da `PortaleSessionStore`). Alternativo a `profileDir`. */
  storageState?: PortaleStorageState | null;
};

/** Stato del browser (cookie e storage) come lo dà Playwright: dato sensibile, mai in chiaro fuori dallo store. */
export type PortaleStorageState = Awaited<ReturnType<BrowserContext["storageState"]>>;

export type PortaleLoginResult = Pick<PortaleRunResult, "ok" | "outcome" | "message" | "finalUrl" | "title" | "screenshot" | "links"> & {
  /** Pagina «Accesso ai servizi» vista dopo il login (origine + percorso): è la pagina del controllo leggero. */
  servicesUrl: string | null;
};

/** Esito del controllo leggero (UNA GET) della sessione. */
export type PortaleProbe = {
  /**
   * viva | app-scaduta (il portale risponde ma l'ingresso nell'app rimanda alla
   * home pubblica: sessione SSO viva ≠ app utilizzabili, Portale vero 23/12
   * 18:56) | scaduta (form di login) | bloccata (firewall/4xx-5xx: ci si ferma)
   */
  state: "viva" | "app-scaduta" | "scaduta" | "bloccata";
  status: number | null;
  message: string | null;
  /** Solo col controllo sull'app: entrata nell'app, o l'app chiede il PIN (SSO valida, PIN da dare nell'operazione). */
  app?: "entrata" | "pin";
};

/** Un'app del Portale: voce in «Accesso ai servizi» e percorsi d'arrivo ammessi. */
export type PortaleApp = { entry: string; landingPrefix: string };
export const PORTALE_APPS = {
  supe: { entry: "Sistema Unico Prenotazione Esame", landingPrefix: "/prenotazione/" },
  patenti: { entry: "Richiesta patenti", landingPrefix: "/RichiestaPatenti/" },
} as const satisfies Record<string, PortaleApp>;

/** Home pubblica del Portale: ci rimanda l'ingresso nelle app quando la loro sessione è scaduta. */
export const PUBLIC_HOME_PATH = "/web/portale-automobilista/home";

export type PortaleBrowser = {
  page: Page;
  origin: string;
  blockedRequests: string[];
  allowedPosts: string[];
  /** Apre la pagina di login e controlla il form (nessun POST). */
  openLoginPage: () => Promise<{ ok: true } | { ok: false; outcome: string; message: string }>;
  /** UN invio del form di login con le credenziali date (che poi si dimenticano). */
  login: (secret: { username: string; password: string }) => Promise<PortaleLoginResult>;
  /** UNA GET verso `url` per sapere se la sessione è ancora viva. Nessun login. */
  probe: (url: string) => Promise<PortaleProbe>;
  /**
   * Controllo AFFIDABILE: la pagina dei servizi E l'ingresso in un'app (GET
   * della voce + UN passaggio SSO). Non invia mai il PIN: se l'app lo chiede
   * la sessione è viva con `app: "pin"`.
   */
  probeApp: (servicesUrl: string, app: PortaleApp) => Promise<PortaleProbe>;
  helpers: PortaleAfterLoginHelpers;
  /** Nuova operazione: il PIN si può rimandare (una volta) se il Portale lo richiede. */
  resetPinBudget: () => void;
  /** Stato attuale della sessione (cookie + storage) da passare allo store. */
  storageState: () => Promise<PortaleStorageState>;
  close: () => Promise<void>;
};

const ctxOptions = { locale: "it-IT", viewport: { width: 1280, height: 800 }, timezoneId: "Europe/Rome" };

/**
 * Apre il browser del Portale con la guardia di rete (vedi in cima al file).
 * Non fa login: lo fa `login`, una volta, quando lo chiede chi lo usa.
 */
export async function openPortaleBrowser(opts: PortaleBrowserOptions): Promise<PortaleBrowser> {
  const { companyId } = opts;
  const origin = resolveOrigin(opts.origin);
  const authWait = opts.authWaitMs ?? AUTH_WAIT_MS;
  const deps: PortaleReaderDeps = opts.deps ?? {
    getStatus: getPortaleCredentialStatus,
    loadSecret: loadPortaleSecretForReader,
    recordCheck: recordPortaleCheck,
  };
  const shotsDir = opts.shotsDir ?? path.join(os.tmpdir(), "reglo-portale");
  if (opts.screenshots !== false) fs.mkdirSync(shotsDir, { recursive: true });

  const blockedRequests: string[] = [];
  const allowedPosts: string[] = [];
  let loginPostArmed = false;
  let loginPostUsed = false;
  // Form PIN: permesso armato su origin+path dell'action del form, consumato alla prima richiesta.
  let pinPostPermit: string | null = null;
  let submitPostPermit: string | null = null;
  let searchPostPermit: { target: string; submit: string } | null = null;
  let readPostUntil = 0;
  const tt2112Usati = new Map<string, number>();
  let pinSubmits = 0;
  /** Passaggi SSO concessi dall'operazione in corso (`helpers.allowDispatch`). */
  let opDispatch = 0;
  const takeOpDispatch = () => {
    if (opDispatch <= 0) return false;
    opDispatch--;
    return true;
  };
  let ssoHandoffUntil = 0;
  let ssoHandoffLeft = 0;

  const { chromium } = await import("@playwright/test");
  let context: BrowserContext;
  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  // Headless/headful = interruttore (Tiziano, 28/12): DEFAULT HEADLESS (su Railway è più semplice), headful
  // solo sul vero con PORTALE_HEADFUL=1. In entrambi i casi ONESTO: nessuna maschera dello UA (headless
  // dichiara «HeadlessChrome», ed è la verità). Il finto in locale resta sempre headless (test veloci).
  const headful = origin === PORTALE_ORIGIN && process.env.PORTALE_HEADFUL === "1";
  const headless = !headful;
  // [VERO 31/12 14:34] Playwright chiude il browser da solo a SIGTERM/SIGINT/SIGHUP: così il tentativo in corso
  // moriva a metà (eccezione «browser has been closed» → finta escalation) anche se il worker vuole farlo finire
  // (`close()` aspetta il giro). Il browser lo chiude solo il worker, in ordine (`runtime.closeAll`); se il
  // processo muore lo stesso, Chromium si chiude con lui.
  const segnali = { handleSIGTERM: false, handleSIGINT: false, handleSIGHUP: false } as const;
  if (opts.profileDir) {
    fs.mkdirSync(opts.profileDir, { recursive: true });
    context = await chromium.launchPersistentContext(opts.profileDir, { headless, ...segnali, ...ctxOptions });
    // Il profilo persistente NON conserva i cookie di SESSIONE (senza scadenza) tra un riavvio e l'altro
    // (Chromium non li scrive su disco). Per far sopravvivere davvero la sessione a riavvii del browser e
    // ricariche del codice (A, Tiziano 28/12), si riapplicano i cookie salvati nello storageState del
    // `fileStore`. Se sono scaduti lato Portale, il primo passo troverà la home pubblica e si farà UN login.
    if (opts.storageState?.cookies?.length) await context.addCookies(opts.storageState.cookies).catch(() => null);
  } else {
    browser = await chromium.launch({ headless, ...segnali });
    context = await browser.newContext({ ...ctxOptions, ...(opts.storageState ? { storageState: opts.storageState } : {}) });
  }
  const page = context.pages()[0] ?? (await context.newPage());
  page.setDefaultTimeout(NAV_TIMEOUT_MS);

  await context.route("**/*", (route: Route) => {
    const req = route.request();
    const method = req.method().toUpperCase();
    if (method === "GET" || method === "HEAD") {
      // Mai uscire dalla sessione o seguire link di disconnessione.
      if (/logout|logoff|signout|esci/i.test(stripQuery(req.url()))) {
        blockedRequests.push(`${method} ${stripQuery(req.url())}`);
        return route.abort("blockedbyclient");
      }
      return route.continue();
    }
    let isLoginPost = false;
    try {
      const u = new URL(req.url());
      isLoginPost = method === "POST" && u.origin === origin && u.pathname === LOGIN_POST_PATH;
    } catch {
      isLoginPost = false;
    }
    try {
      const u = new URL(req.url());
      if (method === "POST" && isFirewallSensorPost(u, origin)) return route.continue();
      if (method === "POST" && submitPostPermit && origin !== PORTALE_ORIGIN && `${u.origin}${u.pathname}` === submitPostPermit) {
        submitPostPermit = null;
        allowedPosts.push(`POST ${u.pathname} (invio, Portale finto)`);
        return route.continue();
      }
      if (method === "POST" && searchPostPermit && req.isNavigationRequest() && `${u.origin}${u.pathname}` === searchPostPermit.target) {
        const permit = searchPostPermit;
        searchPostPermit = null;
        const keys = postActionKeys(req.postData(), req.headers()["content-type"] ?? null);
        if (keys.length === 1 && keys[0] === permit.submit) {
          allowedPosts.push(`POST ${u.pathname} (ricerca ${permit.submit})`);
          return route.continue();
        }
      }
      if (method === "POST" && readPostUntil > Date.now() && u.origin === origin && READ_POST_PATH.test(u.pathname) && !WRITE_POST_PATH.test(u.pathname)) {
        readPostUntil = 0;
        allowedPosts.push(`POST ${u.pathname} (ricerca ammessa una volta)`);
        return route.continue();
      }
      if (method === "POST" && pinPostPermit && `${u.origin}${u.pathname}` === pinPostPermit) {
        pinPostPermit = null;
        allowedPosts.push(`POST ${u.pathname} (PIN)`);
        return route.continue();
      }
      // Il POST del login non è mai un «passaggio dopo il PIN»: passa solo dal suo permesso, qui sotto
      // (un login entro 20 s da un PIN risultava «non inviato»: coda, piano 018 fase 3).
      if (method === "POST" && !isLoginPost && u.origin === origin && req.isNavigationRequest() && Date.now() < ssoHandoffUntil && ssoHandoffLeft > 0) {
        ssoHandoffLeft--;
        allowedPosts.push(`POST ${u.pathname} (passaggio dopo il PIN)`);
        return route.continue();
      }
      if (method === "POST" && u.origin === origin && u.pathname === DISPATCH_POST_PATH && (opts.takeDispatchPermit?.() || takeOpDispatch())) {
        allowedPosts.push(`POST ${DISPATCH_POST_PATH}`);
        return route.continue();
      }
    } catch {
      /* URL non valido: si blocca sotto */
    }
    if (isLoginPost && loginPostArmed && !loginPostUsed) {
      loginPostUsed = true;
      loginPostArmed = false;
      return route.continue();
    }
    blockedRequests.push(`${method} ${stripQuery(req.url())}`);
    return route.abort("blockedbyclient");
  });

  const openLoginPage: PortaleBrowser["openLoginPage"] = async () => {
    // Login nuovo = sessione pulita: i cookie vecchi (sessione morta o app scadute) si buttano,
    // così la home mostra la voce di accesso come a chi entra da zero.
    await context.clearCookies();
    // Come una persona (Tiziano, 24/12): si apre SOLO la home del Portale, poi si clicca la voce
    // che porta al login. Nessun indirizzo aperto a mano oltre alla home.
    const home = await page.goto(`${origin}${PUBLIC_HOME_PATH}`, { waitUntil: "domcontentloaded" });
    const blockedHome = await detectFirewallBlock(page, home?.status() ?? null);
    if (blockedHome) return { ok: false, outcome: "firewall-blocked", message: blockedHome };
    const voce = await page
      .$$eval(
        "a[href]",
        (els, want) => els.findIndex((e) => (e as HTMLElement).offsetParent !== null && new URL((e as HTMLAnchorElement).href).pathname === want),
        LOGIN_PAGE_PATH,
      )
      .catch(() => -1);
    if (voce < 0) {
      // Home sostituita dalla pagina di servizio (o 5xx): guasto del Portale, non nostro né delle credenziali.
      const down = portaleSystemError(home?.status() ?? null, await visibleText(page));
      if (down) return { ok: false, outcome: "portal-system-error", message: down };
      return { ok: false, outcome: "error", message: "Nella home del Portale non c'è la voce che porta al login: fermo." };
    }
    const first = await clickAndWait(page, page.locator("a[href]").nth(voce));
    const blocked = await detectFirewallBlock(page, first?.status() ?? null);
    if (blocked) return { ok: false, outcome: "firewall-blocked", message: blocked };
    await page.waitForSelector(SEL.password, { state: "visible" });
    await page.waitForSelector(SEL.username, { state: "visible" });
    await page.waitForSelector(SEL.submit, { state: "visible" });
    return { ok: true };
  };

  const login: PortaleBrowser["login"] = async (secretIn) => {
    let secret: typeof secretIn | null = secretIn;
    const r: PortaleLoginResult = { ok: false, outcome: "error", message: null, finalUrl: null, title: null, screenshot: null, links: [], servicesUrl: null };
    loginPostUsed = false;
    try {
      const opened = await openLoginPage();
      if (!opened.ok) return { ...r, outcome: opened.outcome, message: opened.message };

      await scriviUmano(page, page.locator(SEL.username), secret.username);
      await scriviUmano(page, page.locator(SEL.password), secret.password);
      secret = null;

      loginPostArmed = true;
      // Un solo clic; la risposta si aspetta fino a 90 s. Il clic non aspetta la navigazione (noWaitAfter).
      const navP = page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: authWait }).catch(() => null);
      await page.click(SEL.submit, { noWaitAfter: true, timeout: 15_000 });
      const nav = await navP;
      loginPostArmed = false;
      if (!nav) {
        // Nessuna risposta: esito sconosciuto. Si svuota la password e ci si ferma.
        await page.fill(SEL.password, "", { timeout: 5_000 }).catch(() => null);
        r.outcome = loginPostUsed ? "login-timeout" : "error";
        r.message = loginPostUsed ? PORTALE_AUTH_FAILURE_LABEL.timeout : "Il form di login non ha inviato la richiesta attesa: nessun accesso fatto.";
        if (loginPostUsed) await deps.recordCheck(companyId, false, r.message);
        return r;
      }
      await page.waitForLoadState("load", { timeout: authWait }).catch(() => null);
      await page.waitForTimeout(1500);

      r.finalUrl = stripQuery(page.url());
      r.title = await page.title().catch(() => null);

      // Se il campo password è ancora lì lo svuoto prima di qualsiasi screenshot.
      const passwordStillThere = await page.$(SEL.password).then((h) => Boolean(h));
      if (passwordStillThere) await page.fill(SEL.password, "").catch(() => null);
      if (opts.screenshots !== false) {
        const shot = path.join(shotsDir, `login-${Date.now()}.png`);
        await page.screenshot({ path: shot }).catch(() => null);
        r.screenshot = shot;
      }

      // Blocco del firewall dopo l'invio: non è un errore di credenziali.
      const blockedAfterLogin = await detectFirewallBlock(page, nav.status());
      if (blockedAfterLogin) return { ...r, outcome: "firewall-blocked", message: blockedAfterLogin };

      if (!loginPostUsed) {
        r.outcome = "error";
        r.message = "Il form di login non ha inviato la richiesta attesa: nessun accesso fatto.";
        await deps.recordCheck(companyId, false, r.message);
        return r;
      }

      const errorText = await readVisibleError(page);
      // Guasto del Portale dopo l'invio (24/12 21:23: «Errore di sistema … java.lang.NullPointerException …
      // LDAPAuthUtils»; servizio non disponibile; risposta 5xx): NON è un esito delle credenziali, quindi niente
      // segno «ultimo accesso fallito». Si riprova dopo un'attesa (decisione di Tiziano, 24/12 22:00).
      const systemError = portaleSystemError(nav.status(), `${errorText ?? ""} ${await visibleText(page)}`);
      if (systemError) return { ...r, outcome: "portal-system-error", message: errorText ?? systemError };
      // Utenza bloccata, password scaduta, credenziali errate: stop, nessun nuovo tentativo.
      const failure = classifyPortaleAuthText(`${errorText ?? ""} ${await visibleText(page)}`, "login");
      if (failure && failure !== "pin-locked" && failure !== "pin-rejected") {
        r.outcome = failure;
        r.message = errorText ? `${PORTALE_AUTH_FAILURE_LABEL[failure]} («${errorText}»)` : PORTALE_AUTH_FAILURE_LABEL[failure];
        await deps.recordCheck(companyId, false, r.message);
        return r;
      }
      if (passwordStillThere) {
        r.outcome = "credentials-rejected";
        r.message = errorText ?? "Il Portale ha rifiutato l'accesso.";
        await deps.recordCheck(companyId, false, r.message);
        return r;
      }

      // Fuori dal form. Una pagina che chiede PIN/OTP o altro non si tocca: ci si ferma.
      const asksSecondFactor = await page
        .$$eval("input[type='password'], input[name*='pin' i], input[name*='otp' i]", (els) => els.length > 0)
        .catch(() => false);
      if (asksSecondFactor) {
        r.outcome = "unknown-step";
        r.message = "Dopo il login il Portale chiede un altro codice (PIN/OTP): fermo qui.";
        await deps.recordCheck(companyId, false, r.message);
        return r;
      }

      r.links = await page
        .$$eval("a[href]", (els) =>
          els
            .filter((e) => (e as HTMLElement).offsetParent !== null)
            .map((e) => ({ text: (e.textContent ?? "").replace(/\s+/g, " ").trim(), href: (e as HTMLAnchorElement).href.split("?")[0] }))
            .filter((l) => l.text),
        )
        .catch(() => []);
      // Indirizzo INTERO della voce «Accesso ai servizi» (con la sua query): tagliandola
      // si ricaricava la home invece del menu dei servizi (diagnosi del 24/12).
      const serviziHref = await page
        .$$eval("a[href]", (els) => {
          const a = els.find((e) => (e as HTMLElement).offsetParent !== null && (e.textContent ?? "").replace(/\s+/g, " ").trim() === "Accesso ai servizi");
          return a ? (a as HTMLAnchorElement).href.split("#")[0] : null;
        })
        .catch(() => null);
      r.servicesUrl = serviziHref && new URL(serviziHref).origin === origin ? serviziHref : r.finalUrl;
      r.ok = true;
      r.outcome = "logged-in";
      r.message = errorText;
      await deps.recordCheck(companyId, true, null);
      return r;
    } catch (err) {
      const msg = err instanceof Error ? err.message.split("\n")[0].slice(0, 300) : "Errore sconosciuto";
      // Un errore tecnico prima dell'invio non è un esito di accesso: lo registro solo se il login è partito.
      if (loginPostUsed) await deps.recordCheck(companyId, false, msg).catch(() => null);
      return { ...r, outcome: "error", message: msg };
    } finally {
      secret = null;
      loginPostArmed = false;
    }
  };

  const probe: PortaleBrowser["probe"] = async (url) => {
    const u = new URL(url);
    if (u.origin !== origin) return { state: "bloccata", status: null, message: "Pagina del controllo fuori dal Portale." };
    const res = await page.goto(url, { waitUntil: "domcontentloaded" }).catch((e: unknown) => e as Error);
    if (res instanceof Error) return { state: "bloccata", status: null, message: res.message.split("\n")[0].slice(0, 200) };
    const status = res?.status() ?? null;
    const blocked = await detectFirewallBlock(page, status);
    if (blocked) return { state: "bloccata", status, message: blocked };
    const here = new URL(page.url());
    const loginForm = await page.$(SEL.password).then((h) => Boolean(h));
    if (loginForm || here.pathname === LOGIN_PAGE_PATH || here.pathname === LOGIN_POST_PATH) return { state: "scaduta", status, message: null };
    if (status !== null && status >= 400) return { state: "bloccata", status, message: `Il Portale ha risposto ${status}.` };
    if (here.origin !== origin) return { state: "bloccata", status, message: "Il controllo è finito fuori dal Portale." };
    return { state: "viva", status, message: null };
  };

  const probeApp: PortaleBrowser["probeApp"] = async (servicesUrl, app) => {
    const base = await probe(servicesUrl);
    if (base.state !== "viva") return base;
    const href = await page
      .$$eval(
        "a[href]",
        (els, want) => {
          const a = els.find((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim() === want);
          return a ? (a as HTMLAnchorElement).href : null;
        },
        app.entry,
      )
      .catch(() => null);
    if (!href || new URL(href).origin !== origin) return { state: "app-scaduta", status: base.status, message: `Voce «${app.entry}» non trovata nei servizi.` };
    opDispatch = 1;
    // Clic sulla voce vera del menu (come una persona), non l'indirizzo aperto a mano.
    const res = await clickAndWait(page, page.locator("a[href]:visible").filter({ hasText: exactText(app.entry) }).first()).catch((e: unknown) => e as Error);
    await page.waitForTimeout(1_000);
    opDispatch = 0;
    if (res instanceof Error) return { state: "bloccata", status: null, message: res.message.split("\n")[0].slice(0, 200) };
    const status = res?.status() ?? null;
    const blocked = await detectFirewallBlock(page, status);
    if (blocked) return { state: "bloccata", status, message: blocked };
    const here = new URL(page.url());
    if (await page.$(SEL.password).then((h) => Boolean(h))) return { state: "scaduta", status, message: null };
    if (here.origin !== origin) return { state: "bloccata", status, message: "L'ingresso nell'app è finito fuori dal Portale." };
    if (await page.$("input[name='loginView.pin']").then((h) => Boolean(h))) return { state: "viva", status, message: null, app: "pin" };
    if (here.pathname.startsWith(app.landingPrefix)) return { state: "viva", status, message: null, app: "entrata" };
    if (status !== null && status >= 400) return { state: "bloccata", status, message: `Il Portale ha risposto ${status}.` };
    return {
      state: "app-scaduta",
      status,
      message: here.pathname === PUBLIC_HOME_PATH ? "L'ingresso nell'app rimanda alla home pubblica." : `L'ingresso nell'app è arrivato a ${here.pathname}.`,
    };
  };

  const submitPin = async (p: Page): Promise<PortalePinResult> => {
    if (pinSubmits >= (opts.maxPinSubmits ?? 1)) {
      return { ok: false, outcome: "pin-already-used", message: "Form PIN già inviato in questo giro: niente altri invii." };
    }
    const field = await p.$("input[name='loginView.pin']");
    if (!field) return { ok: false, outcome: "pin-form-missing", message: "La pagina non ha il campo PIN atteso." };
    const action = await field.evaluate((el) => {
      const f = (el as HTMLInputElement).form;
      return f ? f.action : null;
    });
    if (!action) return { ok: false, outcome: "pin-form-missing", message: "Il campo PIN non sta in un form." };
    const target = new URL(action, p.url());
    if (target.origin !== origin) return { ok: false, outcome: "pin-form-missing", message: "Il form PIN punta fuori dal Portale: fermo." };
    let pin = opts.pinProvider?.() ?? null;
    if (!pin) return { ok: false, outcome: "pin-unavailable", message: "PIN non disponibile." };
    pinSubmits++;
    await scriviUmano(p, p.locator("input[name='loginView.pin']").first(), pin);
    pin = null;
    pinPostPermit = `${target.origin}${target.pathname}`;
    ssoHandoffUntil = Date.now() + 20_000;
    ssoHandoffLeft = 2;
    const submit =
      (await p.$("input[type='submit'][name*='Pin_executePinValidation'], button[name*='Pin_executePinValidation']")) ??
      (await p.$("form input[type='submit'], form button[type='submit']"));
    if (!submit) {
      pinPostPermit = null;
      await field.fill("").catch(() => null);
      return { ok: false, outcome: "pin-form-missing", message: "Bottone «Conferma» del PIN non trovato." };
    }
    const navP = p.waitForNavigation({ waitUntil: "domcontentloaded", timeout: authWait }).catch(() => null);
    await submit.click({ noWaitAfter: true, timeout: 15_000 });
    const nav = await navP;
    pinPostPermit = null;
    if (!nav) {
      await p.fill("input[name='loginView.pin']", "", { timeout: 5_000 }).catch(() => null);
      await deps.recordCheck(companyId, false, `PIN: ${PORTALE_AUTH_FAILURE_LABEL.timeout}`);
      return { ok: false, outcome: "pin-timeout", message: PORTALE_AUTH_FAILURE_LABEL.timeout };
    }
    await p.waitForLoadState("load", { timeout: authWait }).catch(() => null);
    await p.waitForTimeout(2000);
    const stillPin = await p.$("input[name='loginView.pin']").then((h) => Boolean(h));
    if (stillPin) await p.fill("input[name='loginView.pin']", "").catch(() => null);
    const err = await readVisibleError(p);
    const failure = classifyPortaleAuthText(`${err ?? ""} ${await visibleText(p)}`, "pin");
    if (failure || stillPin) {
      const outcome = failure === "pin-locked" || failure === "account-locked" ? failure : "pin-rejected";
      const message = err ?? PORTALE_AUTH_FAILURE_LABEL[outcome];
      await deps.recordCheck(companyId, false, `PIN: ${message}`);
      return { ok: false, outcome, message };
    }
    return { ok: true, outcome: "pin-ok", message: null };
  };

  const helpers: PortaleAfterLoginHelpers = {
    submitPin,
    armSubmit: (actionUrl: string) => {
      // Invio vero sul Portale: vietato. Solo il Portale finto in locale.
      if (origin === PORTALE_ORIGIN) return false;
      const t = new URL(actionUrl, page.url());
      if (t.origin !== origin) return false;
      submitPostPermit = `${t.origin}${t.pathname}`;
      return true;
    },
    allowDispatch: (n: number) => {
      opDispatch = Math.max(0, Math.min(2, Math.floor(n)));
    },
    armReadPost: () => {
      readPostUntil = Date.now() + 20_000;
    },
    armTt2112: (actionUrl: string, submitName: string) => {
      const tetto = TT2112_TETTO.find(([r]) => r.test(submitName))?.[1] ?? 0;
      const usati = tt2112Usati.get(submitName) ?? 0;
      if (usati >= tetto) return false;
      const t = new URL(actionUrl, page.url());
      if (t.origin !== origin || t.search || !t.pathname.includes("/prenotazionePatente/")) return false;
      tt2112Usati.set(submitName, usati + 1);
      searchPostPermit = { target: `${t.origin}${t.pathname}`, submit: submitName };
      return true;
    },
    armSearch: (actionUrl: string, submitName: string) => {
      if (!SEARCH_SUBMIT.test(submitName) && !DETAIL_SUBMIT.test(submitName)) return false;
      const t = new URL(actionUrl, page.url());
      if (t.origin !== origin || t.search) return false;
      searchPostPermit = { target: `${t.origin}${t.pathname}`, submit: submitName };
      return true;
    },
  };

  return {
    page,
    origin,
    blockedRequests,
    allowedPosts,
    openLoginPage,
    login,
    probe,
    probeApp,
    helpers,
    resetPinBudget: () => {
      opDispatch = 0;
      pinSubmits = 0;
      submitPostPermit = null;
      searchPostPermit = null;
      readPostUntil = 0;
    },
    storageState: () => context.storageState(),
    close: async () => {
      await context.close().catch(() => null);
      await browser?.close().catch(() => null);
    },
  };
}

/** Giro singolo: apre, UN login, `afterLogin`, chiude. Per i giri ripetuti c'è `PortaleSession` (session.ts). */
export async function runPortaleReader(
  opts: PortaleBrowserOptions & {
    mode: PortaleRunMode;
    /** Dopo un accesso riuscito, nella stessa sessione (un solo login per giro). */
    afterLogin?: (page: Page, helpers: PortaleAfterLoginHelpers) => Promise<void>;
  },
): Promise<PortaleRunResult> {
  const { companyId, mode } = opts;
  resolveOrigin(opts.origin);
  const deps: PortaleReaderDeps = opts.deps ?? {
    getStatus: getPortaleCredentialStatus,
    loadSecret: loadPortaleSecretForReader,
    recordCheck: recordPortaleCheck,
  };
  const result: PortaleRunResult = {
    mode,
    ok: false,
    outcome: "error",
    message: null,
    finalUrl: null,
    title: null,
    blockedRequests: [],
    allowedPosts: [],
    screenshot: null,
    links: [],
  };

  // Prima di aprire il browser: in modalità login servono credenziali salvate e
  // nessun fallimento precedente non ancora corretto.
  const pre = mode === "login" ? await loginPrecheck(companyId, deps) : null;
  if (pre && !pre.ok) return { ...result, outcome: "refused", message: pre.message };

  let b: PortaleBrowser | null = null;
  try {
    b = await openPortaleBrowser({ ...opts, deps });
    result.blockedRequests = b.blockedRequests;
    result.allowedPosts = b.allowedPosts;
    if (mode === "dry-run") {
      const opened = await b.openLoginPage();
      if (!opened.ok) return { ...result, outcome: opened.outcome, message: opened.message };
      const shotsDir = opts.shotsDir ?? path.join(os.tmpdir(), "reglo-portale");
      fs.mkdirSync(shotsDir, { recursive: true });
      const shot = path.join(shotsDir, `dry-run-${Date.now()}.png`);
      await b.page.screenshot({ path: shot });
      return { ...result, ok: true, outcome: "login-page-ready", finalUrl: b.page.url(), title: await b.page.title(), screenshot: shot };
    }
    const secret = pre && pre.ok ? pre.secret : null;
    const login = await b.login(secret!);
    Object.assign(result, {
      ok: login.ok,
      outcome: login.outcome,
      message: login.message,
      finalUrl: login.finalUrl,
      title: login.title,
      screenshot: login.screenshot,
      links: login.links,
    });
    if (!login.ok || !opts.afterLogin) return result;
    // Un errore durante l'esplorazione non cambia l'esito dell'accesso.
    try {
      await opts.afterLogin(b.page, b.helpers);
    } catch (err) {
      result.message = err instanceof Error ? err.message.split("\n")[0].slice(0, 300) : "Esplorazione interrotta";
      if (/firewall|403|429/i.test(result.message)) result.outcome = "firewall-blocked";
    }
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message.split("\n")[0].slice(0, 300) : "Errore sconosciuto";
    return { ...result, ok: false, outcome: "error", message: msg };
  } finally {
    await b?.close();
  }
}

/**
 * Errore di sistema del Portale (non delle credenziali): risposta 5xx, eccezione Java/LDAP a schermo,
 * servizio non disponibile. Restituisce la descrizione, o null se la pagina non lo è.
 */
export function portaleSystemError(status: number | null | undefined, text: string): string | null {
  if (status && status >= 500) return `Il Portale ha risposto ${status} (errore del servizio)`;
  if (/NullPointerException|java\.lang\.\w+Exception|LDAPAuthUtils|com\.sun\.identity\.\w+/.test(text)) return "Errore di sistema del Portale (eccezione del servizio di autenticazione)";
  // Tiziano, 25/12: questa pagina è un problema del Portale, non nostro (esito «portale non disponibile» del bot).
  if (/Il\s+Portale\s+dell.Automobilista\s+non\s+(è|e')\s+momentaneamente\s+disponibile/i.test(text)) return "Il Portale dell'Automobilista non è momentaneamente disponibile";
  if (/servizio\s+(momentaneamente\s+|temporaneamente\s+)?non\s+disponibile|non\s+è\s+momentaneamente\s+disponibile|service\s+unavailable/i.test(text)) return "Servizio del Portale non disponibile";
  return null;
}

/** Controlli prima di un login: credenziali, consenso, nessun fallimento precedente non corretto. */
export async function loginPrecheck(
  companyId: string,
  deps: PortaleReaderDeps,
): Promise<{ ok: true; secret: { username: string; password: string } } | { ok: false; message: string }> {
  const status = await deps.getStatus(companyId);
  if (!status.configured) return { ok: false, message: "Credenziali del Portale non salvate." };
  if (!status.consent) return { ok: false, message: "Manca il consenso del titolare (REG-983)." };
  if (status.lastCheckOk === false) {
    return { ok: false, message: "L'ultimo accesso è fallito: nessun nuovo tentativo finché il titolare non risalva le credenziali." };
  }
  const secret = await deps.loadSecret(companyId);
  if (!secret) return { ok: false, message: "Credenziali del Portale non salvate." };
  return { ok: true, secret };
}

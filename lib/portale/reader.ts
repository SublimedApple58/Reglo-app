import "server-only";

import fs from "fs";
import os from "os";
import path from "path";

import type { BrowserContext, Page, Route } from "@playwright/test";

import { getPortaleCredentialStatus, loadPortaleSecretForReader, recordPortaleCheck } from "@/lib/portale/credentials";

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
export const LOGIN_PAGE_URL = `${PORTALE_ORIGIN}/web/portale-automobilista/loginspid`;
export const LOGIN_POST_PATH = "/SSO/SSOLogin/Login_initAction.action";
export const DISPATCH_POST_PATH = "/SSO/SSOLogin/DispatcherEntry_executeDispatch.action";

const SEL = {
  username: "#LoginFom_loginView_beanUtente_userName",
  password: "#LoginFom_loginView_beanUtente_password",
  submit: "#LoginFom_button_value_login",
};

const NAV_TIMEOUT_MS = 45_000;

/** User agent di un Chrome desktop normale (stessa versione del Chromium di Playwright), mai «HeadlessChrome». */
const DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36";

/**
 * POST automatici del sensore del firewall del Portale (es. `/c99a4269-…`):
 * telemetria del browser, non toccano dati. Consentiti da Tiziano il 21/12.
 * Solo verso il dominio del Portale e solo su un percorso radice a forma di UUID.
 */
function isFirewallSensorPost(u: URL) {
  return u.origin === PORTALE_ORIGIN && /^\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u.pathname);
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

export type PortaleRunMode = "dry-run" | "login";

export type PortaleRunResult = {
  mode: PortaleRunMode;
  ok: boolean;
  /** login-page-ready | logged-in | credentials-rejected | unknown-step | refused | error */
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

export async function runPortaleReader(opts: {
  companyId: string;
  mode: PortaleRunMode;
  shotsDir?: string;
  /** Dopo un accesso riuscito, nella stessa sessione (un solo login per giro). Solo navigazione GET. */
  afterLogin?: (page: Page) => Promise<void>;
  /**
   * POST di passaggio SSO verso un'applicazione del Portale
   * (`DISPATCH_POST_PATH`): passa solo se questa funzione dice sì (una volta
   * per apertura, la decide chi esplora). Consentito da Tiziano il 21/12 solo
   * per entrare in «Richiesta patenti» e «Prenotazione esame».
   */
  takeDispatchPermit?: () => boolean;
  /** Profilo del browser persistente (cookie del firewall tra un giro e l'altro). Fuori dal repo. */
  profileDir?: string;
}): Promise<PortaleRunResult> {
  const { companyId, mode } = opts;
  const shotsDir = opts.shotsDir ?? path.join(os.tmpdir(), "reglo-portale");
  fs.mkdirSync(shotsDir, { recursive: true });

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
  let secret: Awaited<ReturnType<typeof loadPortaleSecretForReader>> = null;
  if (mode === "login") {
    const status = await getPortaleCredentialStatus(companyId);
    if (!status.configured) {
      return { ...result, outcome: "refused", message: "Credenziali del Portale non salvate." };
    }
    if (!status.consent) {
      return { ...result, outcome: "refused", message: "Manca il consenso del titolare (REG-983)." };
    }
    if (status.lastCheckOk === false) {
      return {
        ...result,
        outcome: "refused",
        message: "L'ultimo accesso è fallito: nessun nuovo tentativo finché il titolare non risalva le credenziali.",
      };
    }
    secret = await loadPortaleSecretForReader(companyId);
    if (!secret) return { ...result, outcome: "refused", message: "Credenziali del Portale non salvate." };
  }

  const { chromium } = await import("@playwright/test");
  let context: BrowserContext | null = null;
  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  let loginPostArmed = false;
  let loginPostUsed = false;

  try {
    const ctxOpts = { locale: "it-IT", userAgent: DESKTOP_UA, viewport: { width: 1280, height: 800 }, timezoneId: "Europe/Rome" };
    if (opts.profileDir) {
      fs.mkdirSync(opts.profileDir, { recursive: true });
      context = await chromium.launchPersistentContext(opts.profileDir, { headless: true, ...ctxOpts });
    } else {
      browser = await chromium.launch({ headless: true });
      context = await browser.newContext(ctxOpts);
    }
    const page = context.pages()[0] ?? (await context.newPage());
    page.setDefaultTimeout(NAV_TIMEOUT_MS);

    await context.route("**/*", (route: Route) => {
      const req = route.request();
      const method = req.method().toUpperCase();
      if (method === "GET" || method === "HEAD") {
        // Mai uscire dalla sessione o seguire link di disconnessione.
        if (/logout|logoff|signout|esci/i.test(stripQuery(req.url()))) {
          result.blockedRequests.push(`${method} ${stripQuery(req.url())}`);
          return route.abort("blockedbyclient");
        }
        return route.continue();
      }
      let isLoginPost = false;
      try {
        const u = new URL(req.url());
        isLoginPost = method === "POST" && u.origin === PORTALE_ORIGIN && u.pathname === LOGIN_POST_PATH;
      } catch {
        isLoginPost = false;
      }
      try {
        const u = new URL(req.url());
        if (method === "POST" && isFirewallSensorPost(u)) return route.continue();
        if (
          method === "POST" &&
          u.origin === PORTALE_ORIGIN &&
          u.pathname === DISPATCH_POST_PATH &&
          opts.takeDispatchPermit?.()
        ) {
          result.allowedPosts.push(`POST ${DISPATCH_POST_PATH}`);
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
      result.blockedRequests.push(`${method} ${stripQuery(req.url())}`);
      return route.abort("blockedbyclient");
    });

    const first = await page.goto(LOGIN_PAGE_URL, { waitUntil: "domcontentloaded" });
    const blockedAtStart = await detectFirewallBlock(page, first?.status() ?? null);
    if (blockedAtStart) return { ...result, outcome: "firewall-blocked", message: blockedAtStart };
    await page.waitForSelector(SEL.password, { state: "visible" });
    await page.waitForSelector(SEL.username, { state: "visible" });
    await page.waitForSelector(SEL.submit, { state: "visible" });

    if (mode === "dry-run") {
      const shot = path.join(shotsDir, `dry-run-${Date.now()}.png`);
      await page.screenshot({ path: shot });
      return {
        ...result,
        ok: true,
        outcome: "login-page-ready",
        finalUrl: page.url(),
        title: await page.title(),
        screenshot: shot,
      };
    }

    // ---- Login: un solo invio ----
    await page.fill(SEL.username, secret!.username);
    await page.fill(SEL.password, secret!.password);
    secret = null;

    loginPostArmed = true;
    const [nav] = await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded" }).catch(() => null),
      page.click(SEL.submit),
    ]);
    loginPostArmed = false;
    await page.waitForLoadState("load").catch(() => null);
    await page.waitForTimeout(1500);

    result.finalUrl = stripQuery(page.url());
    result.title = await page.title().catch(() => null);

    // Se il campo password è ancora lì lo svuoto prima di qualsiasi screenshot.
    const passwordStillThere = await page.$(SEL.password).then((h) => Boolean(h));
    if (passwordStillThere) await page.fill(SEL.password, "").catch(() => null);
    const shot = path.join(shotsDir, `login-${Date.now()}.png`);
    await page.screenshot({ path: shot }).catch(() => null);
    result.screenshot = shot;

    // Blocco del firewall dopo l'invio: non è un errore di credenziali, non si registra come accesso fallito.
    const blockedAfterLogin = await detectFirewallBlock(page, nav?.status() ?? null);
    if (blockedAfterLogin) {
      result.outcome = "firewall-blocked";
      result.message = blockedAfterLogin;
      return result;
    }

    if (!loginPostUsed) {
      result.outcome = "error";
      result.message = "Il form di login non ha inviato la richiesta attesa: nessun accesso fatto.";
      await recordPortaleCheck(companyId, false, result.message);
      return result;
    }

    const errorText = await readVisibleError(page);
    if (passwordStillThere) {
      // Siamo ancora sul form di login: credenziali respinte (o altro errore del Portale).
      result.outcome = "credentials-rejected";
      result.message = errorText ?? "Il Portale ha rifiutato l'accesso.";
      await recordPortaleCheck(companyId, false, result.message);
      return result;
    }

    // Fuori dal form. Una pagina che chiede PIN/OTP o altro non si tocca: ci si ferma.
    const asksSecondFactor = await page
      .$$eval("input[type='password'], input[name*='pin' i], input[name*='otp' i]", (els) => els.length > 0)
      .catch(() => false);
    if (asksSecondFactor) {
      result.outcome = "unknown-step";
      result.message = "Dopo il login il Portale chiede un altro codice (PIN/OTP): fermo qui.";
      await recordPortaleCheck(companyId, false, result.message);
      return result;
    }

    result.links = await page
      .$$eval("a[href]", (els) =>
        els
          .filter((e) => (e as HTMLElement).offsetParent !== null)
          .map((e) => ({ text: (e.textContent ?? "").replace(/\s+/g, " ").trim(), href: (e as HTMLAnchorElement).href.split("?")[0] }))
          .filter((l) => l.text),
      )
      .catch(() => []);
    result.ok = true;
    result.outcome = "logged-in";
    result.message = errorText;
    await recordPortaleCheck(companyId, true, null);
    if (opts.afterLogin) {
      // Un errore durante l'esplorazione non cambia l'esito dell'accesso.
      try {
        await opts.afterLogin(page);
      } catch (err) {
        result.message = err instanceof Error ? err.message.split("\n")[0].slice(0, 300) : "Esplorazione interrotta";
        if (/firewall|403|429/i.test(result.message)) result.outcome = "firewall-blocked";
      }
    }
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message.split("\n")[0].slice(0, 300) : "Errore sconosciuto";
    result.outcome = "error";
    result.message = msg;
    // Un errore tecnico prima dell'invio non è un esito di accesso: lo registro solo se il login è partito.
    if (mode === "login" && loginPostUsed) await recordPortaleCheck(companyId, false, msg).catch(() => null);
    return result;
  } finally {
    await context?.close().catch(() => null);
    await browser?.close().catch(() => null);
  }
}

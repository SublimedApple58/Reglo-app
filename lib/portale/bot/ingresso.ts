/**
 * REG-882 — BOT del Portale: dove si è e come si entra nelle app, tutto a clic (piano 015, fase 1).
 *
 * Percorso di una persona [VERO 24/12, ricognizione 00, 01, 02-03, 06]:
 *   home del Portale (l'unico indirizzo aperto a mano, solo a browser appena aperto)
 *   → HOME (immagine) se si è nella home pubblica → «Accesso ai servizi» → voce dell'app
 *   → PIN (SUPE e Richiesta patenti; il Portale dei pagamenti non lo chiede) → menu dell'app.
 * Per uscire da un'app: il logo «Il portale dell'Automobilista» riporta all'area riservata
 * [VERO 24/12 17:54, da SUPE].
 */
import { clickAndWait, PUBLIC_HOME_PATH } from "@/lib/portale/reader";

import { BotStop, clicVoce, controlla, inHomePubblica, percorso, type BotCtx, type OpzioniVoce } from "./pagina";
import { esitoDelLogin } from "./esiti";
import { paginaPortaleNonDisponibile } from "./regole";

export type BotApp = {
  /** Voce in «Accesso ai servizi». */
  voce: string;
  /** Inizio del percorso delle pagine dell'app. */
  prefisso: string;
  /** Una voce del menu dell'app: se si vede, si è già dentro. */
  voceMenu: string;
  pin: boolean;
};

export const BOT_APPS = {
  // [VERO 24/12] PIN chiesto una volta all'ingresso, poi `/prenotazione/menu/LoadMenu_execute.action`.
  supe: { voce: "Sistema Unico Prenotazione Esame", prefisso: "/prenotazione/", voceMenu: "Pren. Esame da Candidato", pin: true },
  // [VERO 24/12] PIN, poi `/RichiestaPatenti/menu/LoadMenu_execute.action`.
  patenti: { voce: "Richiesta patenti", prefisso: "/RichiestaPatenti/", voceMenu: "Esercitazioni di Guida", pin: true },
  // [VERO 24/12] Stessa scheda, niente PIN, niente secondo login: `/sistema-pagamenti/`.
  pagamenti: { voce: "Pagamento pratiche online PagoPA", prefisso: "/sistema-pagamenti", voceMenu: "Verifiche", pin: false },
} as const satisfies Record<string, BotApp>;

export type BotAppNome = keyof typeof BOT_APPS;

// Stessa etichetta di `segna` (pagina.ts): testo, poi alt o title dell'immagine. [VERO 28/12 12:04] Il logo
// «Il portale dell'Automobilista» in Richiesta patenti è un link fatto solo di un'immagine: col solo testo il
// bot non lo vedeva e si fermava (escalation) invece di uscire dall'app.
export const visibile = async (ctx: BotCtx, testo: string) =>
  ctx.page.evaluate((t) => {
    const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
    const label = (e: Element) =>
      norm(
        [e.textContent, e.querySelector("img")?.getAttribute("alt"), e.getAttribute("title"), e.querySelector("img")?.getAttribute("title")]
          .map((x) => String(x ?? "").replace(/\s+/g, " ").trim())
          .find(Boolean) ?? "",
      );
    return Array.from(document.querySelectorAll("a, button, [role=button], [role=menuitem]")).some(
      (e) => (e as HTMLElement).getClientRects().length > 0 && label(e) === norm(t),
    );
  }, testo);

/** Siamo già dentro l'app (pagina dell'app con il suo menu)? */
export async function dentroApp(ctx: BotCtx, app: BotApp) {
  return percorso(ctx.page).startsWith(app.prefisso) && (await visibile(ctx, app.voceMenu));
}

/**
 * Bottone «HOME» della home pubblica da loggati: è un'immagine [VERO 24/12 10:19]. Si riconosce
 * dalla scritta, dall'immagine (alt/title/file) o dalla posizione subito prima di «PROFILO».
 */
async function segnaHome(ctx: BotCtx) {
  return ctx.page.evaluate(() => {
    document.querySelectorAll("[data-reglo-bot]").forEach((e) => e.removeAttribute("data-reglo-bot"));
    const vis = (e: Element) => (e as HTMLElement).getClientRects().length > 0;
    const as = Array.from(document.querySelectorAll("a[href]")).filter(vis);
    const sig = (a: Element) => {
      const img = a.querySelector("img");
      return [a.textContent ?? "", a.getAttribute("title") ?? "", img?.getAttribute("alt") ?? "", img?.getAttribute("title") ?? "", (img?.getAttribute("src") ?? "").split("/").pop() ?? ""]
        .join(" ")
        .toLowerCase();
    };
    const a =
      as.find((x) => /^\s*home\s*$/i.test(x.textContent ?? "")) ??
      as.find((x) => x.querySelector("img") && /(^|[^a-z])home/.test(sig(x))) ??
      (() => {
        const i = as.findIndex((x) => /profilo/.test(sig(x)));
        return i > 0 ? as[i - 1] : undefined;
      })();
    if (!a) return false;
    a.setAttribute("data-reglo-bot", "1");
    return true;
  });
}

/**
 * Porta all'area riservata, dove c'è «Accesso ai servizi». Da dentro un'app col logo, dalla home
 * pubblica col bottone HOME, da un browser appena aperto con la home del Portale.
 */
export async function vaiAreaRiservata(ctx: BotCtx, passo: string) {
  if (await visibile(ctx, "Accesso ai servizi")) return;
  const qui = percorso(ctx.page);
  let fuori = true;
  try {
    fuori = new URL(ctx.page.url()).origin !== ctx.origin;
  } catch {
    fuori = true;
  }
  // Dalla pagina «non è momentaneamente disponibile» non c'è nessun link del Portale (solo quello del Ministero,
  // [VERO 25/12]): si riparte dalla home, come all'apertura del browser [FINTO].
  if (!fuori) {
    const testo = await ctx.page.evaluate(() => (document.body?.innerText ?? "").slice(0, 4000)).catch(() => "");
    if (paginaPortaleNonDisponibile({ percorso: qui, testo, conMenu: false })) fuori = true;
  }
  if (fuori) {
    // Browser appena aperto (sessione ripresa dallo store): l'unico indirizzo aperto a mano è la home.
    const r = await ctx.page.goto(`${ctx.origin}${PUBLIC_HOME_PATH}`, { waitUntil: "domcontentloaded" });
    await ctx.page.waitForLoadState("load").catch(() => null);
    await controlla(ctx, r, `${passo} home`);
    ctx.log(`${passo}: home del Portale (inizio)`);
  } else if (/^\/(prenotazione|RichiestaPatenti|sistema-pagamenti)\b/.test(qui)) {
    // Logo del Portale in alto [VERO 24/12 17:54 da SUPE]; nel Portale dei pagamenti il link si chiama
    // «Portale dell'automobilista» (ricognizione 01) [FINTO].
    const logo = (await visibile(ctx, "Il portale dell'Automobilista")) ? "Il portale dell'Automobilista" : "Portale dell'automobilista";
    // Da Richiesta patenti il logo apre una scheda nuova sulla home pubblica [VERO 24/12 20:37]: il bot resta
    // nella stessa scheda (poi HOME → area riservata, come nel giro vero).
    await clicVoce(ctx, logo, `${passo} uscita dall'app`, { stessaScheda: true });
  }
  if (await visibile(ctx, "Accesso ai servizi")) return;
  if (!inHomePubblica(ctx.page)) throw new BotStop("escalation", `${passo}: né «Accesso ai servizi» né la home pubblica (${percorso(ctx.page)})`);
  if (!(await segnaHome(ctx))) {
    // Home pubblica senza HOME = non si è collegati.
    throw new BotStop("sessione", `${passo}: home pubblica senza il bottone HOME (non collegati)`);
  }
  const r = await clickAndWait(ctx.page, ctx.page.locator("[data-reglo-bot='1']").first());
  await controlla(ctx, r, `${passo} HOME`);
  ctx.log(`${passo}: HOME → ${percorso(ctx.page)}`);
  if (!(await visibile(ctx, "Accesso ai servizi"))) throw new BotStop("escalation", `${passo}: dopo HOME manca «Accesso ai servizi»`);
}

/**
 * Apre l'elenco delle app di «Accesso ai servizi» SOLO se non è già aperto. [VERO 29/12 11:49] La lettura
 * prima (mappa dei servizi) aveva lasciato la pagina sull'area riservata con l'elenco aperto; il clic su
 * «Accesso ai servizi» del giro dopo l'ha richiuso e la voce dell'app non si vedeva più (escalation).
 * `voce` = una voce dell'elenco: se si vede, l'elenco è aperto e non si clicca niente.
 */
export async function apriServizi(ctx: BotCtx, voce: string, passo: string) {
  if (await visibile(ctx, voce)) {
    ctx.log(`${passo}: elenco delle app già aperto`);
    return;
  }
  await clicVoce(ctx, "Accesso ai servizi", passo);
}

/** Righe che sembrano un avviso di servizio (fermo, manutenzione…): al massimo 600 caratteri. */
const PAROLE_AVVISO = /manutenzion|non (è |e' )?disponibil|sospes|interrott|indisponibil|fermo|chius|avviso|comunicazione|attenzione|dal giorno|fino al/i;
async function righeAvviso(ctx: BotCtx): Promise<string> {
  const testo = await ctx.page.evaluate(() => (document.body?.innerText ?? "").slice(0, 20000)).catch(() => "");
  const righe = testo.split("\n").map((r) => r.trim()).filter((r) => r.length > 12 && r.length < 400 && PAROLE_AVVISO.test(r));
  return [...new Set(righe)].join(" / ").slice(0, 600);
}

/**
 * La voce dell'app non c'è dopo «Accesso ai servizi» [VERO 31/12 09:03]: esito riconosciuto, mai un errore
 * generico. Si legge l'avviso della pagina e, se c'è il link, la «Comunicazione di servizio» (solo lettura:
 * è un link del menu Professionista); la pagina resta lì, così l'escalation ne salva il testo mascherato.
 */
async function servizioAssente(ctx: BotCtx, app: BotApp, passo: string): Promise<never> {
  const qui = await righeAvviso(ctx);
  let comunicazione = "";
  if (await visibile(ctx, "Comunicazione di servizio")) {
    try {
      await clicVoce(ctx, "Comunicazione di servizio", `${passo} comunicazione`);
      comunicazione = await righeAvviso(ctx);
    } catch (e) {
      if (e instanceof BotStop && (e.tipo === "blocco" || e.tipo === "vietato")) throw e;
      comunicazione = "(non aperta)";
    }
  }
  const avviso = [qui && `pagina: ${qui}`, comunicazione && `comunicazione di servizio: ${comunicazione}`].filter(Boolean).join(" | ") || "nessun avviso trovato";
  throw new BotStop("servizio-assente", `${passo}: «${app.voce}» assente dopo «Accesso ai servizi» (${percorso(ctx.page)}); ${avviso}`);
}

async function entraUnaVolta(ctx: BotCtx, app: BotApp, passo: string) {
  await vaiAreaRiservata(ctx, passo);
  await apriServizi(ctx, app.voce, `${passo} servizi`);
  if (!(await visibile(ctx, app.voce))) await servizioAssente(ctx, app, passo);
  ctx.helpers.allowDispatch(1);
  try {
    await clicVoce(ctx, app.voce, passo);
  } finally {
    ctx.helpers.allowDispatch(0);
  }
}

/**
 * Entra nell'app (o resta dove si è, se si è già dentro). PIN dal codice, una volta per operazione.
 * Rientri, uno solo ciascuno:
 * - dopo il PIN il Portale può riportare alla home: si rientra da «Accesso ai servizi» [VERO 24/12];
 * - app scaduta (l'ingresso porta alla home pubblica con la sessione viva): si rientra una volta
 *   [FINTO; sul vero visto il 24/12 19:53 solo da dentro l'app, senza rientro].
 */
export async function entraInApp(ctx: BotCtx, nome: BotAppNome, passo: string) {
  const app = BOT_APPS[nome];
  if (await dentroApp(ctx, app)) return;
  await entraUnaVolta(ctx, app, passo);
  if (app.pin && (await ctx.page.$("input[name='loginView.pin']"))) {
    const pin = await ctx.helpers.submitPin(ctx.page);
    ctx.log(`${passo}: PIN ${pin.outcome}`);
    // PIN rifiutato o bloccato: credenziali da sistemare (mai un secondo PIN); senza risposta: guasto del Portale.
    if (!pin.ok) {
      const e = esitoDelLogin(pin.outcome, pin.message);
      throw new BotStop(e === "login" ? "escalation" : e, `${passo}: PIN ${pin.outcome}`);
    }
    // [VERO 24/12] dopo il PIN il Portale torna alla home: si rientra UNA volta (è il percorso normale).
    // [VERO 28/12 12:40–12:55] se anche quel rientro torna alla home, le app non si aprono: stop, nessun altro tentativo.
    if (inHomePubblica(ctx.page)) {
      await entraUnaVolta(ctx, app, `${passo} dopo il PIN`);
      if (await ctx.page.$("input[name='loginView.pin']")) throw new BotStop("escalation", `${passo}: il Portale chiede di nuovo il PIN`);
      if (inHomePubblica(ctx.page))
        throw new BotStop("app-non-disponibili", `${passo}: PIN accettato ma «${app.voce}» rimanda alla home pubblica anche dopo il rientro`);
    }
  }
  if (inHomePubblica(ctx.page)) {
    // [VERO 29/12 12:13] Home pubblica SENZA il bottone HOME dell'area riservata = non più collegati: la
    // sessione è scaduta (non l'app). Niente rientro: «sessione», la coda riprova con UN login.
    if (!(await segnaHome(ctx))) throw new BotStop("sessione", `${passo}: «${app.voce}» porta alla home pubblica da non collegati (sessione scaduta)`);
    ctx.log(`${passo}: app scaduta, si rientra una volta`);
    await entraUnaVolta(ctx, app, `${passo} rientro`);
    if (inHomePubblica(ctx.page)) throw new BotStop("app-scaduta", `${passo}: l'ingresso in «${app.voce}» rimanda alla home pubblica`);
  }
  await controlla(ctx, null, passo);
  // [VERO 25/12 10:57] `/prenotazione` senza menu: la pagina del Portale non disponibile, riconosciuta anche dall'indirizzo.
  if (!(await dentroApp(ctx, app))) {
    const testo = await ctx.page.evaluate(() => (document.body?.innerText ?? "").slice(0, 4000)).catch(() => "");
    if (paginaPortaleNonDisponibile({ percorso: percorso(ctx.page), testo, conMenu: false }))
      throw new BotStop("portale-non-disponibile", `${passo}: il Portale dell'Automobilista non è momentaneamente disponibile (${percorso(ctx.page)})`);
  }
  if (!percorso(ctx.page).startsWith(app.prefisso)) throw new BotStop("escalation", `${passo}: arrivati a ${percorso(ctx.page)} invece che nell'app`);
  // [VERO 24/12 22:40] login e PIN ok ma `/prenotazione` senza menu: SUPE chiusa (pagina di servizio).
  if (!(await dentroApp(ctx, app))) throw new BotStop("escalation", `${passo}: «${app.voce}» aperta ma senza il suo menu`);
}

/**
 * Voce del menu di un'app. Se la voce porta alla home pubblica l'app è scaduta: si rientra nell'app
 * una volta e si ripete la voce una volta [FINTO].
 */
export async function voceApp(ctx: BotCtx, nome: BotAppNome, etichetta: string, passo: string, o: OpzioniVoce = {}) {
  await entraInApp(ctx, nome, passo);
  await clicVoce(ctx, etichetta, passo, o);
  if (!inHomePubblica(ctx.page)) return;
  ctx.log(`${passo}: app scaduta dentro il menu, si rientra una volta`);
  await entraInApp(ctx, nome, `${passo} rientro`);
  await clicVoce(ctx, etichetta, `${passo} rientro`, o);
  if (inHomePubblica(ctx.page)) throw new BotStop("app-scaduta", `${passo}: «${etichetta}» rimanda alla home pubblica anche dopo il rientro`);
}

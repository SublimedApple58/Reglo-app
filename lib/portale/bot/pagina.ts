/**
 * REG-882 — BOT del Portale: i gesti di base su una pagina (piano 015, fase 1).
 *
 * Ogni gesto è quello di una persona: clic su una voce visibile, campo compilato
 * per etichetta, tendina scelta per voce, riga spuntata, bottone premuto. Nessun
 * indirizzo digitato. Prima di ogni clic: etichetta e indirizzo contro le regole
 * (`regole.ts`). Dopo ogni pagina: 403/firewall, login ricomparso, pagina di
 * servizio, home pubblica (app scaduta).
 *
 * I valori letti (nomi, codici, date) tornano solo a chi ha chiamato il flusso:
 * nei log vanno solo passi, percorsi senza query e numeri.
 */
import type { Page, Response } from "@playwright/test";

import { clickAndWait, detectFirewallBlock, pausaDopoCaricamento, pausaRicerca, PUBLIC_HOME_PATH, ritmoUmano, scriviUmano, type PortaleAfterLoginHelpers } from "@/lib/portale/reader";
import { maskPersonalText } from "@/lib/portale/reading/percorso";
import { TABLE_EXTRACTOR, type PortaleTable } from "@/lib/portale/reading/parse";

import { esitoDelMessaggio, type CodiceEsito } from "./esiti";
import { FRASE_NESSUN_RISULTATO_NEL_TESTO, invioAmmesso, linkVietato, nessunRisultato, paginaPortaleNonDisponibile, SERVIZIO_NON_DISPONIBILE, tastoVietato } from "./regole";

/**
 * Perché il bot si è fermato: un codice del catalogo unico (`esiti.ts`), che dice anche cosa fa chi lo
 * chiama. Tutto ciò che il bot non conosce è `escalation` (passa all'agente con contesto e cattura
 * mascherata): mai improvvisare un'altra strada.
 */
export type BotStopTipo = CodiceEsito;

export class BotStop extends Error {
  constructor(
    readonly tipo: BotStopTipo,
    message: string,
  ) {
    super(message);
  }
}

export type BotCtx = {
  page: Page;
  origin: string;
  helpers: PortaleAfterLoginHelpers;
  /** Solo passi, percorsi e numeri: mai valori letti. */
  log: (line: string) => void;
  /** Cose «da ricognire» che non fermano il flusso (escalation leggera): finiscono in `EsitoBot.avvisi`. */
  avviso?: (a: AvvisoBot) => void;
};

/** Escalation leggera: il bot ha letto quello che poteva e dice cosa ha lasciato fuori. */
export type AvvisoBot = { codice: "paginazione-da-ricognire"; passo: string; motivo: string };

export const percorso = (page: Page) => {
  try {
    return new URL(page.url()).pathname;
  } catch {
    return "";
  }
};

const testoPagina = (page: Page) => page.evaluate(() => (document.body?.innerText ?? "").slice(0, 6000)).catch(() => "");

/**
 * Controllo dopo ogni navigazione. L'ordine conta: prima il blocco (stop di tutto), poi il login
 * ricomparso, poi la pagina di servizio (errore di sistema), poi gli errori 5xx.
 */
export async function controlla(ctx: BotCtx, resp: Response | null, passo: string) {
  const status = resp?.status() ?? null;
  // [VERO 24/12] Il Tariffario del Portale dei pagamenti chiede un CAPTCHA dentro l'app (menu dei pagamenti
  // presente, nessun 403): non è la sfida di Radware. Il bot non lo affronta mai, passa all'agente.
  if (status !== 403 && status !== 429 && percorso(ctx.page).startsWith("/sistema-pagamenti")) {
    const captcha = await ctx.page.$("img[src*=captcha i], input[name*=captcha i], [id*=captcha i]").catch(() => null);
    if (captcha) throw new BotStop("captcha", `${passo}: la pagina chiede un CAPTCHA (${percorso(ctx.page)})`);
  }
  const fw = await detectFirewallBlock(ctx.page, status);
  if (fw) throw new BotStop("blocco", `${passo}: ${fw}`);
  if (await ctx.page.$("input[type=password]:not([name='loginView.pin'])")) throw new BotStop("sessione", `${passo}: il Portale chiede di nuovo il login`);
  const text = await testoPagina(ctx.page);
  // [VERO 24/12 22:08 e 22:40, 25/12 10:57] SUPE → `/prenotazione` «Il Portale dell'Automobilista non è momentaneamente disponibile».
  if (paginaPortaleNonDisponibile({ percorso: percorso(ctx.page), testo: text, conMenu: false }))
    throw new BotStop("portale-non-disponibile", `${passo}: il Portale dell'Automobilista non è momentaneamente disponibile (${percorso(ctx.page)})`);
  if (SERVIZIO_NON_DISPONIBILE.test(text)) throw new BotStop("sistema", `${passo}: servizio del Portale non disponibile (${percorso(ctx.page)})`);
  if (status !== null && status >= 500) throw new BotStop("sistema", `${passo}: il Portale ha risposto ${status}`);
  // [VERO 24/12 mattina e 18:27] HOME che porta a «/» con una pagina bianca = sessione chiusa.
  if (percorso(ctx.page) === "/" && !text.trim()) throw new BotStop("sessione", `${passo}: sessione chiusa (pagina bianca)`);
  try {
    if (new URL(ctx.page.url()).origin !== ctx.origin) throw new BotStop("escalation", `${passo}: pagina fuori dal Portale`);
  } catch (e) {
    if (e instanceof BotStop) throw e;
  }
}

/** Siamo nella home pubblica? Dentro un'app vuol dire «app scaduta» [VERO 24/12 19:53]. */
export const inHomePubblica = (page: Page) => percorso(page) === PUBLIC_HOME_PATH;

type Trovato = { ok: true; etichetta: string; href: string; tag: string; nome: string; tipo: string } | { ok: false; why: string };

/**
 * Segna nella pagina l'n-esimo elemento cliccabile visibile con l'etichetta esatta (valore, testo,
 * alt dell'immagine o title: il primo non vuoto). `href`: se c'è, solo i link il cui percorso
 * corrisponde (stessa etichetta in due menu, es. «Gestione» di Prenotazione e di Richiesta Esame).
 */
async function segna(page: Page, etichetta: string, n: number, href: string | null, tipi: "voci" | "invii"): Promise<Trovato> {
  return page.evaluate(
    ({ etichetta, n, href, tipi }) => {
      const norm = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim().toLowerCase();
      const vis = (e: Element) => (e as HTMLElement).getClientRects().length > 0;
      document.querySelectorAll("[data-reglo-bot]").forEach((e) => e.removeAttribute("data-reglo-bot"));
      const sel = tipi === "invii" ? "input[type=submit], button[type=submit], button:not([type])" : "a, button, input[type=button], [role=button], [role=menuitem]";
      const label = (e: Element) =>
        norm(
          [(e as HTMLInputElement).value, e.textContent, e.querySelector("img")?.getAttribute("alt"), e.getAttribute("title"), e.querySelector("img")?.getAttribute("title")]
            .map((x) => String(x ?? "").replace(/\s+/g, " ").trim())
            .find(Boolean) ?? "",
        );
      let hits = Array.from(document.querySelectorAll(sel))
        .filter(vis)
        .filter((e) => label(e) === norm(etichetta));
      if (href) hits = hits.filter((e) => e.tagName === "A" && new URL((e as HTMLAnchorElement).href, location.href).pathname === href);
      if (hits.length < n) return { ok: false as const, why: hits.length ? `trovata solo ${hits.length} volte` : "non trovata" };
      const e = hits[n - 1];
      // Link fatto solo di un'immagine: il clic va sull'immagine (24/12, il link vuoto non lo riceve).
      const img = e.tagName === "A" && !(e.textContent ?? "").trim() ? e.querySelector("img") : null;
      (img ?? e).setAttribute("data-reglo-bot", "1");
      return {
        ok: true as const,
        etichetta: label(e),
        href: e.tagName === "A" ? (e.getAttribute("href") ?? "") : "",
        tag: e.tagName.toLowerCase(),
        nome: (e as HTMLInputElement).name ?? "",
        tipo: (e as HTMLInputElement).type ?? "",
      };
    },
    { etichetta, n, href, tipi },
  );
}

/**
 * Clic su una voce di menu o un link (mai un invio di modulo). `n`: quale, se la stessa etichetta
 * compare più volte (in SUPE l'intestazione arancione ripete la prima voce: si usa la seconda
 * [VERO 24/12]). Ridà la risposta della navigazione, se c'è stata.
 */
export type OpzioniVoce = {
  n?: number;
  href?: string;
  /** La voce apre solo un sottomenu o una finestra, senza cambiare pagina (Portale dei pagamenti) [VERO 24/12]. */
  senzaPagina?: boolean;
  /**
   * La voce apre una scheda nuova (`target=_blank`): si toglie il `target` prima del clic e si resta
   * nella stessa scheda, con la stessa richiesta. Sul vero il logo di Richiesta patenti apriva una
   * scheda nuova [VERO 24/12 20:37]; la stessa scheda è provata solo sul finto [FINTO].
   */
  stessaScheda?: boolean;
};

export async function clicVoce(ctx: BotCtx, etichetta: string, passo: string, o: OpzioniVoce = {}) {
  if (tastoVietato(etichetta)) throw new BotStop("vietato", `${passo}: «${etichetta}» è tra i tasti che il bot non preme`);
  const t = await segna(ctx.page, etichetta, o.n ?? 1, o.href ?? null, "voci");
  if (!t.ok) throw new BotStop("escalation", `${passo}: voce «${etichetta}» ${t.why} (${percorso(ctx.page)})`);
  if (t.tag === "a") {
    if (linkVietato(t.href) && !/^javascript:void|^#/i.test(t.href.trim())) throw new BotStop("vietato", `${passo}: il link di «${etichetta}» porta a una pagina vietata`);
    if (t.href && !t.href.startsWith("#") && !/^javascript:/i.test(t.href)) {
      const u = new URL(t.href, ctx.page.url());
      if (u.origin !== ctx.origin) throw new BotStop("vietato", `${passo}: «${etichetta}» porta fuori dal Portale`);
    }
  }
  if (t.tipo === "submit") throw new BotStop("vietato", `${passo}: «${etichetta}» invia un modulo: si usa \`invia\``);
  const el = ctx.page.locator("[data-reglo-bot='1']").first();
  // Un link senza indirizzo vero («#», «javascript:void(0)») apre un menu o una finestra, non una pagina.
  const soloLocale = t.tag === "a" && (!t.href.trim() || t.href.trim().startsWith("#") || /^javascript:void/i.test(t.href.trim()));
  if (o.senzaPagina || soloLocale) {
    await ritmoUmano(ctx.page);
    await el.hover({ timeout: 5_000 }).catch(() => null);
    await el.click({ timeout: 15_000 });
    await ctx.page.waitForTimeout(600);
    ctx.log(`${passo}: «${etichetta}» aperto`);
    return null;
  }
  if (o.stessaScheda) await el.evaluate((e) => (e.closest("a") ?? e).removeAttribute("target"));
  const resp = await clickAndWait(ctx.page, el);
  await controlla(ctx, resp, passo);
  ctx.log(`${passo}: «${etichetta}» → ${percorso(ctx.page)}`);
  return resp;
}

/**
 * Preme il bottone d'invio con l'etichetta data, SOLO se il suo nome Struts è `nome` ed è tra gli
 * invii del bot (`INVII_DEL_BOT`). Il POST si arma in rete per quel modulo e quel bottone, una volta.
 * `nome: null` = modulo in GET senza nome Struts (Portale dei pagamenti, «Avvia Ricerca» [VERO 24/12]).
 */
export async function invia(ctx: BotCtx, etichetta: string, nome: string | null, passo: string, o: { senzaPagina?: boolean } = {}) {
  if (nome !== null && !invioAmmesso(nome)) throw new BotStop("vietato", `${passo}: invio ${nome} non ammesso nel bot`);
  if (tastoVietato(etichetta)) throw new BotStop("vietato", `${passo}: «${etichetta}» è tra i tasti che il bot non preme`);
  const t = await segna(ctx.page, etichetta, 1, null, "invii");
  if (!t.ok) throw new BotStop("escalation", `${passo}: bottone «${etichetta}» ${t.why} (${percorso(ctx.page)})`);
  const el = ctx.page.locator("[data-reglo-bot='1']").first();
  const form = await el.evaluate((b) => {
    const f = (b as HTMLInputElement).form;
    return f ? { action: f.action || location.href, method: (f.getAttribute("method") ?? "get").toLowerCase(), nome: (b as HTMLInputElement).name ?? "" } : null;
  });
  if (!form) throw new BotStop("escalation", `${passo}: «${etichetta}» non sta in un modulo`);
  if (nome === null) {
    if (form.method !== "get") throw new BotStop("vietato", `${passo}: «${etichetta}» invia in POST un modulo che il bot conosce solo in GET`);
  } else {
    if (form.nome !== nome) throw new BotStop("escalation", `${passo}: il bottone «${etichetta}» non è quello atteso (${form.nome || "senza nome"})`);
    const action = new URL(form.action, ctx.page.url());
    action.search = "";
    action.hash = "";
    if (!ctx.helpers.armSearch(action.toString(), nome)) throw new BotStop("vietato", `${passo}: la rete non ammette ${nome}`);
  }
  // Ogni invio è una ricerca o un «Dettaglio»: sul vero almeno 60 s dall'ultimo (Tiziano, 31/12).
  await pausaRicerca(ctx.page, (l) => ctx.log(`${passo}: ${l}`));
  if (o.senzaPagina) {
    // Ricerca che aggiorna la tabella senza cambiare pagina (Portale dei pagamenti) [FINTO: sul vero
    // la ricerca è un GET, non si sa se con cambio di pagina].
    await ritmoUmano(ctx.page);
    await el.hover({ timeout: 5_000 }).catch(() => null);
    const nav = ctx.page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 8_000 }).catch(() => null);
    await el.click({ timeout: 15_000, noWaitAfter: true });
    const resp = await nav;
    await ctx.page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => null);
    await ctx.page.waitForTimeout(500);
    await controlla(ctx, resp, passo);
    await pausaDopoCaricamento(ctx.page);
    ctx.log(`${passo}: «${etichetta}» → ${percorso(ctx.page)}`);
    return resp;
  }
  const resp = await clickAndWait(ctx.page, el);
  await controlla(ctx, resp, passo);
  ctx.log(`${passo}: «${etichetta}» → ${percorso(ctx.page)}`);
  return resp;
}

/**
 * Clic su un elemento DENTRO una cella (riga `indice`, colonna `colonna`) che apre una finestra
 * nella stessa pagina: un `<a>` senza indirizzo (Verifica Pagamenti, i numeri degli abbinamenti
 * [VERO 24/12 pomeriggio]). Un link con un indirizzo vero non si clicca da qui.
 */
export async function clicCella(ctx: BotCtx, intestazioni: string[], indice: number, colonna: string, passo: string) {
  const ok = await ctx.page.evaluate(
    ({ want, indice, colonna }) => {
      const nh = (h: string) => h.replace(/\s+/g, "").toLowerCase();
      document.querySelectorAll("[data-reglo-cella]").forEach((e) => e.removeAttribute("data-reglo-cella"));
      const headsOf = (t: Element) => {
        const head = t.querySelector("thead tr") ?? Array.from(t.querySelectorAll("tr")).find((r) => r.querySelector("th"));
        return head ? Array.from(head.children).map((c) => nh((c as HTMLElement).innerText ?? c.textContent ?? "")) : [];
      };
      const t = Array.from(document.querySelectorAll("table"))
        .filter((x) => (x as HTMLElement).getClientRects().length > 0 && want.every((w) => headsOf(x).includes(nh(w))))
        .sort((a, b) => b.querySelectorAll("tbody tr").length - a.querySelectorAll("tbody tr").length)[0];
      if (!t) return "tabella non trovata";
      const col = headsOf(t).indexOf(nh(colonna));
      const rows = Array.from(t.querySelectorAll("tbody tr")).filter((r) => r.querySelector("td"));
      const cell = rows[indice]?.children[col];
      if (!cell) return `cella ${indice + 1}/${colonna} non c'è`;
      const a = cell.querySelector("a, button, [role=button]") as HTMLElement | null;
      if (!a) return "nella cella non c'è niente da aprire";
      const href = (a.getAttribute("href") ?? "").trim();
      if (href && href !== "#" && !/^javascript:void/i.test(href)) return "la cella porta a un'altra pagina: non si apre da qui";
      a.setAttribute("data-reglo-cella", "1");
      return "ok";
    },
    { want: intestazioni, indice, colonna },
  );
  if (ok !== "ok") throw new BotStop("escalation", `${passo}: ${ok}`);
  await ritmoUmano(ctx.page);
  await ctx.page.locator("[data-reglo-cella='1']").first().click({ timeout: 15_000 });
  await ctx.page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => null);
  await ctx.page.waitForTimeout(600);
  await controlla(ctx, null, passo);
  ctx.log(`${passo}: cella ${indice + 1}/${colonna} aperta`);
}

/** Chiude la finestra aperta (la X). Una finestra lasciata aperta copre il menu [VERO 24/12 12:06]. */
export async function chiudiFinestra(ctx: BotCtx, passo: string) {
  const x = ctx.page
    .locator("button.close:visible, button.btn-close:visible, [data-dismiss=modal]:visible, [data-bs-dismiss=modal]:visible, [aria-label*='hiud' i]:visible, [aria-label*='lose' i]:visible")
    .first();
  if (!(await x.count())) throw new BotStop("escalation", `${passo}: nessuna finestra da chiudere`);
  await ritmoUmano(ctx.page);
  await x.click({ timeout: 10_000 });
  await ctx.page.waitForTimeout(400);
}

type CampoTrovato = { ok: true; tipo: string; bloccato: boolean } | { ok: false; why: string };

/**
 * Segna il campo (input, select, textarea) la cui etichetta è `etichetta`: il testo `<label for>`,
 * oppure l'ultimo testo visibile che lo precede nella pagina (le pagine Struts mettono l'etichetta
 * nella cella prima del campo). Le voci delle tendine non contano come etichette.
 */
async function segnaCampo(page: Page, etichetta: string, n: number, casella = false): Promise<CampoTrovato> {
  return page.evaluate(
    ({ etichetta, n, casella }) => {
      const norm = (t: string | null | undefined) =>
        (t ?? "")
          .replace(/\s+/g, " ")
          .replace(/[:*]+\s*$/, "")
          .trim()
          .toLowerCase();
      document.querySelectorAll("[data-reglo-campo]").forEach((e) => e.removeAttribute("data-reglo-campo"));
      const want = norm(etichetta);
      let ultimo = "";
      const trovati: Element[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeType === Node.TEXT_NODE) {
          const p = node.parentElement;
          if (!p || p.closest("select, option, script, style, button")) continue;
          const t = norm(node.textContent);
          if (t) ultimo = t;
          continue;
        }
        const el = node as Element;
        const sel = casella ? "input[type=checkbox]" : "input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=radio]):not([type=checkbox]), select, textarea";
        if (!el.matches(sel)) continue;
        if (!(el as HTMLElement).getClientRects().length) continue;
        const id = el.getAttribute("id");
        const lab = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
        const testo = lab ? norm(lab.textContent) : ultimo;
        if (testo === want) trovati.push(el);
      }
      if (trovati.length < n) return { ok: false as const, why: trovati.length ? `trovato solo ${trovati.length} volte` : "non trovato" };
      const el = trovati[n - 1] as HTMLInputElement;
      el.setAttribute("data-reglo-campo", "1");
      return { ok: true as const, tipo: el.tagName === "SELECT" ? "select" : (el.type || "text"), bloccato: el.disabled || el.readOnly };
    },
    { etichetta, n, casella },
  );
}

/** Spunta una casella per etichetta (stessa regola delle etichette dei campi). Solo filtri di ricerca. */
export async function spunta(ctx: BotCtx, etichetta: string, passo: string, n = 1) {
  const c = await segnaCampo(ctx.page, etichetta, n, true);
  if (!c.ok) throw new BotStop("escalation", `${passo}: casella «${etichetta}» ${c.why}`);
  if (c.bloccato) throw new BotStop("escalation", `${passo}: casella «${etichetta}» bloccata`);
  await ritmoUmano(ctx.page);
  const casella = ctx.page.locator("[data-reglo-campo='1']").first();
  await casella.hover({ timeout: 5_000 }).catch(() => null);
  await casella.check({ timeout: 10_000 });
  ctx.log(`${passo}: «${etichetta}» spuntata`);
}

/** Scrive in un campo di testo per etichetta. Il valore non va mai nei log. */
export async function compila(ctx: BotCtx, etichetta: string, valore: string, passo: string, n = 1) {
  const c = await segnaCampo(ctx.page, etichetta, n);
  if (!c.ok) throw new BotStop("escalation", `${passo}: campo «${etichetta}» ${c.why}`);
  if (c.tipo === "select") throw new BotStop("escalation", `${passo}: «${etichetta}» è una tendina`);
  if (c.bloccato) throw new BotStop("escalation", `${passo}: campo «${etichetta}» bloccato`);
  await ritmoUmano(ctx.page);
  await scriviUmano(ctx.page, ctx.page.locator("[data-reglo-campo='1']").first(), valore);
  ctx.log(`${passo}: «${etichetta}» compilato`);
}

/**
 * Data in un campo per etichetta: gg/mm/aaaa nei campi di testo, aaaa-mm-gg nei `type=date`
 * (Portale dei pagamenti [VERO 24/12]). Campi a sola lettura con calendario: valore scritto via
 * script con l'evento `change` [FINTO].
 */
/** C'è un campo con questa etichetta nella pagina? (Nessun clic, nessun valore letto.) */
export async function campoPresente(ctx: BotCtx, etichetta: string, n = 1): Promise<boolean> {
  return (await segnaCampo(ctx.page, etichetta, n)).ok;
}

export async function scriviData(ctx: BotCtx, etichetta: string, gma: string, passo: string, n = 1) {
  const c = await segnaCampo(ctx.page, etichetta, n);
  if (!c.ok) throw new BotStop("escalation", `${passo}: campo data «${etichetta}» ${c.why}`);
  const [g, m, a] = gma.split("/");
  const valore = c.tipo === "date" ? `${a}-${m}-${g}` : gma;
  const loc = ctx.page.locator("[data-reglo-campo='1']").first();
  await ritmoUmano(ctx.page);
  if (c.bloccato) {
    await loc.evaluate((el, v) => {
      (el as HTMLInputElement).value = v;
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }, valore);
  } else if (c.tipo === "date") {
    // Campo `type=date` (Portale dei pagamenti): il date picker nativo non si digita a mano in modo
    // affidabile (pressSequentially non imposta il valore). Si usa `fill`, che lo compila correttamente.
    await loc.fill(valore);
  } else {
    await scriviUmano(ctx.page, loc, valore);
  }
  ctx.log(`${passo}: «${etichetta}» compilato`);
}

/** Sceglie una voce di una tendina per etichetta (testo esatto, senza maiuscole). */
export async function scegli(ctx: BotCtx, etichetta: string, voce: string, passo: string, n = 1) {
  const c = await segnaCampo(ctx.page, etichetta, n);
  if (!c.ok) throw new BotStop("escalation", `${passo}: tendina «${etichetta}» ${c.why}`);
  if (c.tipo !== "select") throw new BotStop("escalation", `${passo}: «${etichetta}» non è una tendina`);
  const loc = ctx.page.locator("[data-reglo-campo='1']").first();
  const valore = await loc.evaluate((s, voce) => {
    const o = Array.from((s as HTMLSelectElement).options).find((x) => x.text.replace(/\s+/g, " ").trim().toLowerCase() === voce.toLowerCase());
    return o ? o.value : null;
  }, voce);
  if (valore === null) throw new BotStop("escalation", `${passo}: nella tendina «${etichetta}» manca la voce «${voce}»`);
  await ritmoUmano(ctx.page);
  await loc.selectOption({ label: await loc.evaluate((s, v) => Array.from((s as HTMLSelectElement).options).find((x) => x.value === v)!.text, valore) });
  // Situazione Candidati: «Tipo Esame» compare dopo la scelta di «Stato Candidati» [VERO 24/12 20:37].
  await ctx.page.waitForTimeout(300);
  ctx.log(`${passo}: «${etichetta}» = ${voce}`);
}

/** Voci di una tendina (stati, lingue, turni). */
export async function vociTendina(ctx: BotCtx, etichetta: string, passo: string, n = 1): Promise<string[]> {
  const c = await segnaCampo(ctx.page, etichetta, n);
  if (!c.ok || c.tipo !== "select") throw new BotStop("escalation", `${passo}: tendina «${etichetta}» non trovata`);
  return ctx.page
    .locator("[data-reglo-campo='1']")
    .first()
    .evaluate((s) => Array.from((s as HTMLSelectElement).options).map((o) => o.text.replace(/\s+/g, " ").trim()));
}

/**
 * Campi in sola lettura della pagina (testata di una seduta, dettaglio di una pratica), come
 * etichetta → valore. Per le tendine il valore è la voce scelta. Dati personali: solo in memoria.
 */
export async function campiLetti(ctx: BotCtx): Promise<Record<string, string>> {
  return ctx.page.evaluate(() => {
    const norm = (t: string | null | undefined) =>
      (t ?? "")
        .replace(/\s+/g, " ")
        .replace(/[:*]+\s*$/, "")
        .trim();
    const out: Record<string, string> = {};
    let ultimo = "";
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === Node.TEXT_NODE) {
        const p = node.parentElement;
        if (!p || p.closest("select, option, script, style, button")) continue;
        const t = norm(node.textContent);
        if (t) ultimo = t;
        continue;
      }
      const el = node as HTMLInputElement | HTMLSelectElement;
      if (!el.matches("input[type=text], input:not([type]), input[type=date], select, textarea")) continue;
      if (!(el as HTMLElement).getClientRects().length || !ultimo) continue;
      const v = el.tagName === "SELECT" ? ((el as HTMLSelectElement).selectedOptions[0]?.text ?? "") : el.value;
      if (!(ultimo in out)) out[ultimo] = norm(v);
    }
    return out;
  });
}

/**
 * Dopo una ricerca su una pagina i cui risultati sul vero si sono visti SOLO vuoti: se compare una tabella
 * con righe, le colonne non sono mai state ricognite e il bot non le interpreta (decisione 9 del piano 015):
 * escalation all'agente, con la cattura mascherata. Le tabelle del modulo (etichetta + campo) non contano.
 */
export async function risultatiMaiVisti(ctx: BotCtx, passo: string, cosa: string): Promise<never> {
  const tabs = (await tabelle(ctx)).filter((t) => t.headers.filter(Boolean).length >= 2 && t.rows.length > 0);
  throw new BotStop("escalation", `${passo}: ${cosa}: ${tabs.length ? `risultati con colonne mai ricognite (${tabs[0].headers.filter(Boolean).join(", ")})` : "né «nessun dato» né una tabella riconoscibile"}`);
}

/** «Pagina N di M» (anche «Pagina0 di 0» degli IUV [VERO 24/12]) nel testo visibile della pagina. */
export async function paginazione(ctx: BotCtx): Promise<{ pagina: number; di: number } | null> {
  return ctx.page.evaluate(() => {
    const m = /Pagina\s*(\d+)\s*di\s*(\d+)/i.exec(document.body?.innerText ?? "");
    return m ? { pagina: Number(m[1]), di: Number(m[2]) } : null;
  });
}

/**
 * Tabella su più pagine: sul vero si sono visti «Pagina 1 di 2» (Verifica Pagamenti, 11 righe) e la
 * paginazione di I miei pagamenti (10 per pagina) [VERO 24/12], ma i BOTTONI di pagina non sono mai
 * stati provati. Il bot non li inventa: legge la pagina che ha davanti e lascia un avviso
 * «paginazione-da-ricognire» (escalation leggera, il flusso continua).
 */
export async function altrePagine(ctx: BotCtx, passo: string): Promise<{ pagina: number; di: number } | null> {
  const p = await paginazione(ctx);
  if (p && p.di > 1) {
    ctx.avviso?.({ codice: "paginazione-da-ricognire", passo, motivo: `pagina ${p.pagina} di ${p.di}: lette solo le righe di questa pagina (bottoni di pagina da ricognire sul vero)` });
    ctx.log(`${passo}: pagina ${p.pagina} di ${p.di}, le altre non lette`);
  }
  return p;
}

/**
 * Riga di conteggio sotto le tabelle del Portale (displaytag): [VERO 28/12] «20 elementi trovati.» (Sessioni
 * Approvate GUIDA), «3 elementi trovati, elenco completo.» (Prenotazione → Gestione), «Un solo elemento trovato.»
 * (Verbali). La forma su più pagine («…, visualizzati da 1 a 30») sul vero non si è MAI vista: si riconosce
 * solo per dire che le righe non sono tutte, mai per sfogliare.
 */
export function leggiConteggio(testo: string): { totale: number; da: number | null; a: number | null; completo: boolean } | null {
  const m = /(\d+|un solo)\s+element[io]\s+trovat[io]/i.exec(testo);
  if (!m) return null;
  const totale = /^un solo$/i.test(m[1]) ? 1 : Number(m[1]);
  const v = /visualizzat[io]\s+da\s+(\d+)\s+a\s+(\d+)/i.exec(testo);
  return { totale, da: v ? Number(v[1]) : null, a: v ? Number(v[2]) : null, completo: /elenco completo/i.test(testo) };
}

/**
 * Solo le frasi di conteggio e di pagina del Portale («20 elementi trovati.», «Pagina 1 di 2»), senza nient'altro
 * della pagina: vanno nel log di ogni lettura (Tiziano, 29/12) per chiudere i dubbi senza rifare accessi.
 */
export function frasiDiConteggio(testo: string): string[] {
  const out: string[] = [];
  const c = /(\d+|un solo)\s+element[io]\s+trovat[io][^.\n]{0,60}\.?/i.exec(testo);
  if (c) out.push(c[0].replace(/\s+/g, " ").trim());
  const p = /Pagina\s*\d+\s*di\s*\d+/i.exec(testo);
  if (p) out.push(p[0].replace(/\s+/g, " ").trim());
  return out;
}

/** Quante righe ha l'esito di una lettura: un elenco, oppure il primo elenco dentro l'oggetto. */
export function righeDellEsito(v: unknown): number | null {
  if (Array.isArray(v)) return v.length;
  if (v && typeof v === "object") for (const x of Object.values(v)) if (Array.isArray(x)) return x.length;
  return null;
}

/**
 * Le righe lette sono TUTTE quelle trovate dal Portale? [VERO 29/12 13:09] «30 sedute approvate»: numero tondo,
 * niente salvato per dire se c'era una seconda pagina. Regola (Tiziano, 29/12): mai dare per buone righe che
 * forse sono solo la prima pagina. Conteggio uguale alle righe = a posto; conteggio assente, diverso o
 * «visualizzati da … a …» = caso dubbio, escalation all'agente (i bottoni di pagina non si inventano).
 */
export async function controllaConteggio(ctx: BotCtx, passo: string, righeLette: number) {
  const c = leggiConteggio(await testoPagina(ctx.page));
  if (!c) throw new BotStop("escalation", `${passo}: ${righeLette} righe ma nessuna riga di conteggio («… elementi trovati»): non si sa se sono tutte`);
  if (c.da !== null || c.totale !== righeLette)
    throw new BotStop("escalation", `${passo}: il Portale dice ${c.totale} elementi${c.da !== null ? ` (visualizzati da ${c.da} a ${c.a})` : ""}, lette ${righeLette} righe: pagine successive mai ricognite`);
  ctx.log(`${passo}: ${c.totale} elementi trovati, tutti letti`);
}

/** Tutte le tabelle visibili della pagina, come testo (intestazioni + celle). */
export async function tabelle(ctx: BotCtx): Promise<PortaleTable[]> {
  return (await ctx.page.evaluate(TABLE_EXTRACTOR)) as PortaleTable[];
}

const normH = (h: string) => h.replace(/\s+/g, "").toLowerCase();

/**
 * La tabella che ha tutte le intestazioni chieste (spazi e maiuscole a parte). Le pagine del Portale
 * hanno spesso la stessa tabella due volte (intestazione fissa di DataTables senza righe + corpo):
 * vale quella con più righe.
 */
export function tabellaCon(tabs: PortaleTable[], intestazioni: string[]): PortaleTable | null {
  const want = intestazioni.map(normH);
  const ok = tabs.filter((t) => {
    const h = t.headers.map(normH);
    return want.every((w) => h.includes(w));
  });
  return ok.sort((a, b) => b.rows.length - a.rows.length)[0] ?? null;
}

/** Righe di una tabella come oggetti intestazione → cella (le colonne senza titolo si saltano). */
export function righe(t: PortaleTable): Record<string, string>[] {
  return t.rows
    .filter((r) => r.length >= t.headers.length - 1 && r.some((c) => c.trim()))
    .map((r) => {
      const o: Record<string, string> = {};
      t.headers.forEach((h, i) => {
        const k = h.replace(/\s+/g, " ").trim();
        if (k && !(k in o)) o[k] = (r[i] ?? "").trim();
      });
      return o;
    });
}

/**
 * Spunta la radio «Sel.» della riga `indice` (0 = prima riga con dati) della tabella con quelle
 * intestazioni. È un clic locale, nessun invio. [VERO 24/12 20:16] riga di Situazione Candidati
 * (TEORIA) → «Dettaglio» riuscito; [VERO 24/12 20:43] con GUIDA il Dettaglio è fallito: IN SOSPESO.
 */
export async function spuntaRiga(ctx: BotCtx, intestazioni: string[], indice: number, passo: string) {
  const ok = await ctx.page.evaluate(
    ({ want, indice }) => {
      const nh = (h: string) => h.replace(/\s+/g, "").toLowerCase();
      document.querySelectorAll("[data-reglo-riga]").forEach((e) => e.removeAttribute("data-reglo-riga"));
      const tabs = Array.from(document.querySelectorAll("table")).filter((t) => {
        const head = t.querySelector("thead tr") ?? Array.from(t.querySelectorAll("tr")).find((r) => r.querySelector("th"));
        const hs = head ? Array.from(head.children).map((c) => nh((c as HTMLElement).innerText ?? c.textContent ?? "")) : [];
        return want.every((w) => hs.includes(nh(w)));
      });
      const t = tabs.sort((a, b) => b.querySelectorAll("tbody tr").length - a.querySelectorAll("tbody tr").length)[0];
      if (!t) return "tabella non trovata";
      const rows = Array.from(t.querySelectorAll("tbody tr")).filter((r) => r.querySelector("td") && (r.textContent ?? "").trim());
      const r = rows[indice];
      if (!r) return `riga ${indice + 1} non c'è (${rows.length} righe)`;
      const radio = r.querySelector("input[type=radio], input[type=checkbox]") as HTMLInputElement | null;
      if (!radio || radio.disabled) return "la riga non ha una casella da spuntare";
      radio.setAttribute("data-reglo-riga", "1");
      return "ok";
    },
    { want: intestazioni, indice },
  );
  if (ok !== "ok") throw new BotStop("escalation", `${passo}: ${ok}`);
  await ritmoUmano(ctx.page);
  await ctx.page.locator("[data-reglo-riga='1']").first().check({ timeout: 10_000 });
  ctx.log(`${passo}: riga ${indice + 1} spuntata`);
}

/** Messaggi visibili del Portale (Struts, SweetAlert, campi in rosso). Testo ripulito dai dati personali. */
export async function messaggi(ctx: BotCtx): Promise<string[]> {
  const list = await ctx.page
    .$$eval(".errorMessage, .actionError, .actionMessage, .alert, .invalid-feedback, .swal2-html-container, [role=alert], .messaggio, .errore", (els) =>
      els
        .filter((e) => (e as HTMLElement).getClientRects().length > 0)
        .map((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim())
        .filter(Boolean),
    )
    .catch(() => [] as string[]);
  const body = await testoPagina(ctx.page);
  // [VERO 24/12] «Nessun elemento presente in archivio…» può stare in un semplice paragrafo.
  const vuoto = FRASE_NESSUN_RISULTATO_NEL_TESTO.exec(body)?.[0];
  // La frase intera, anche se il riquadro che la contiene ha altro testo: quel resto, se è un errore, ferma comunque.
  if (vuoto && !list.includes(vuoto)) list.push(vuoto);
  return [...new Set(list)].map((m) => maskPersonalText(m).slice(0, 240));
}

/**
 * Dopo una ricerca: «nessun dato» è una risposta valida; ogni altro messaggio d'errore del Portale
 * ferma il flusso (lo guarda una persona). Ridà true se la ricerca non ha trovato niente.
 */
export async function esitoRicerca(ctx: BotCtx, passo: string): Promise<{ vuota: boolean; messaggi: string[] }> {
  const m = await messaggi(ctx);
  const frase = m.map(nessunRisultato).find(Boolean) ?? null;
  const errori = m.filter((x) => !nessunRisultato(x) && !/campi non obbligatori/i.test(x));
  const errorePortale = await ctx.page.$(".errorMessage:visible, .actionError:visible, .swal2-icon-error:visible").catch(() => null);
  if (errori.length && errorePortale) {
    // Messaggi noti del Portale → il loro esito; ogni altro messaggio → escalation all'agente (decisione 9).
    const noto = errori.map(esitoDelMessaggio).find(Boolean) ?? null;
    throw new BotStop(noto ?? "escalation", `${passo}: messaggio del Portale: ${errori[0]}`);
  }
  if (frase) ctx.log(`${passo}: nessun risultato («${frase}»)`);
  return { vuota: frase !== null, messaggi: m };
}

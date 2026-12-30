/**
 * REG-882 — percorso FISSO di lettura sul Portale (approvato da Hiro il 23/12,
 * dopo il W0). Sostituisce l'esplorazione in ampiezza: si aprono solo queste
 * pagine, in quest'ordine, e ci si ferma al primo imprevisto.
 *
 *  1. login (un POST, 90 s) — dentro `runPortaleReader`
 *  2. «Accesso ai servizi» → «Richiesta patenti»: passaggio SSO + PIN; si
 *     guarda solo la pagina d'ingresso. «Non disponibile» = si salta.
 *  3. «Accesso ai servizi» → SUPE: passaggio SSO → menu
 *  4. sedute d'esame (GET)
 *  5. «Situazione Candidati» (GET) → UN POST «Ricerca» (date: prossimi 60 giorni)
 *  6. «Pren. Esame da Candidato» (GET) → UN POST «Ricerca candidato» (solo
 *     date). Se dopo la ricerca compare qualsiasi bottone, selezione o passo
 *     nuovo (prenota, conferma…) non si tocca e il percorso finisce lì.
 *  7. «Verbali aperti» e «Verbali svolti» del conseguimento (GET)
 *
 * Paletti (Hiro, 23/12): a ogni pagina l'URL d'arrivo deve essere esattamente
 * quello atteso, e il POST di ricerca deve andare esattamente all'azione e al
 * bottone attesi (il lettore lo verifica anche in rete, `armSearch`),
 * altrimenti stop. Nessun retry. Le tabelle lette restano in memoria: fuori
 * escono solo la struttura mascherata e il riepilogo di numeri.
 */
import type { Download, Frame, Locator, Page, Response } from "@playwright/test";

import { clickAndWait, detectFirewallBlock, exactText, PUBLIC_HOME_PATH, runPortaleReader, scriviUmano, SEARCH_SUBMIT, DETAIL_SUBMIT, TT2112_GENERA, TT2112_VISUALIZZA, type PortaleAfterLoginHelpers, type PortaleReaderDeps, type PortaleRunResult } from "@/lib/portale/reader";
import type { PortaleOpResult, PortaleSession } from "@/lib/portale/session";
import { collectRawFrameInBrowser, isSafeHeader, isSafeLabel, maskFrame, maskHref, shape, type MaskedFrame } from "@/lib/portale/structure";

import { portaleBlockInfo, type PortaleBlockInfo } from "./block-info";
import { addTables, emptyReading, summarizeReading, type CollectedReading, type ReadingSummary } from "./collect";
import { parseCandidateSituation, TABLE_EXTRACTOR, type PortaleTable } from "./parse";

export const PERCORSO_PATHS = {
  patentiHome: "/RichiestaPatenti/index.jsp",
  /** Arrivo con il servizio disponibile (Portale vero, 23/12 sera): il menu dell'app. */
  patentiMenu: "/RichiestaPatenti/menu/LoadMenu_execute.action",
  supeMenu: "/prenotazione/menu/LoadMenu_execute.action",
  /** Menu di SUPE raggiunto dal suo «HOME» (Portale vero 24/12 10:15). */
  supeMenuHome: "/prenotazione/menu/LoadMenu.action",
  sedute: "/prenotazione/disponibilitaSessioneEsameEP/Read_initDiniego.action",
  situazione: "/prenotazione/richiestaEmissioneDocumentoAbilitazioneEP/Read_initActionSituazioneCandidati.action",
  prenCandidato: "/prenotazione/prenotazioneCandidatoEP/Read_initAction.action",
  verbaliAperti: "/prenotazione/sessioneEsameAbilitazioneEP/Read_initActionVerbaliApertiConseguimento.action",
  verbaliSvolti: "/prenotazione/sessioneEsameAbilitazioneEP/Read_initActionVerbaliSvoltiConseguimento.action",
} as const;

type SearchSpec = { formId: string; submit: string; dateFrom: string; dateTo: string };
export const PERCORSO_SEARCHES: Record<"situazione" | "prenCandidato", SearchSpec> = {
  situazione: {
    formId: "RicercaSituazioneCandidati",
    submit: "action:ReadSituazioneCandidati_pagingSituazioneCandidati",
    dateFrom: "richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.dataFrom",
    dateTo: "richiestaEmissioneDocumentoAbilitazioneEPView.situazioneCandidatiBean.dataTo",
  },
  prenCandidato: {
    formId: "RicercaPrenotazioneCandidatoEP",
    submit: "action:Read_paging",
    dateFrom: "prenotazioneCandidatoEPView.prenotazioneCandidatoEPFrom.theDisponibilitaSessioneEsameEP.dataDisponibiltaEsaminatore",
    dateTo: "prenotazioneCandidatoEPView.prenotazioneCandidatoEPTo.theDisponibilitaSessioneEsameEP.dataDisponibiltaEsaminatore",
  },
};

const UNAVAILABLE = /momentaneamente (non )?disponibile|non (e|è) momentaneamente disponibile|servizio non disponibile/i;

export type PercorsoStep = { step: string; path: string; status: number | null; note?: string };
export type PercorsoResult = {
  run: Omit<PortaleRunResult, "links" | "screenshot">;
  /** completo | chiuso-al-6 | fermo */
  outcome: "completo" | "chiuso-al-6" | "fermo";
  stop: string | null;
  steps: PercorsoStep[];
  summary: ReadingSummary;
  /** Struttura mascherata delle pagine (niente valori). */
  structure: { step: string; url: string; frames: MaskedFrame[] }[];
  /** 403/429: codice, URL senza query, intestazioni non sensibili (chi blocca). */
  blocco: PortaleBlockInfo | null;
  /** La lettura in memoria, SOLO per `applyPortaleReading`: mai nei log né nelle risposte. */
  reading: CollectedReading;
};

class Stop extends Error {}

/** Codici fiscali, email, telefoni e date mascherati nel testo salvato. */
export function maskPersonalText(text: string) {
  return text
    .replace(/\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b/gi, "[CF]")
    .replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, "[EMAIL]")
    .replace(/(?:\+39\s?)?\b3\d{2}[\s.-]?\d{6,7}\b/g, "[TEL]")
    .replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, "[DATA]")
    .replace(/\b\d{3}\.\d{3}\.\d{3}\b/g, "[CODICE]")
    .replace(/\b[A-Z]{4} ?\d{6}\b/g, "[UTENZA]")
    .replace(/\b\d{11}\b/g, "[PIVA]");
}

/**
 * Maschera nella pagina (solo nel browser, nessuna richiesta) i dati prima di una cattura:
 * celle delle tabelle (lettere → x/X, cifre → 9) e il nome dopo «Benvenuto».
 */
/**
 * Nome dell'autoscuola imparato dal saluto «Benvenuto …» (24/12: in Richiesta patenti il nome sta da
 * solo nella barra in alto). Solo in memoria (`opts.memo` della ricognizione), mai in file o log.
 */
const NOMI_KEY = "__nomi-autoscuola";
/**
 * Nomi dell'autoscuola passati DA FUORI all'avvio (Portachiavi o variabile d'ambiente; Tiziano, 24/12):
 * coperti ovunque, nel DOM prima di ogni cattura e in ogni testo prima di scriverlo su file o nel log.
 * Le regole su «Benvenuto» e «Profilo» restano solo come rete in più.
 */
let NOMI_FISSI: string[] = [];
function setNomiFissi(nomi: string[] | undefined) {
  const out = new Set<string>();
  for (const n of nomi ?? []) {
    const t = n.replace(/\s+/g, " ").trim();
    if (t.length < 3) continue;
    out.add(t);
    for (const w of t.split(" ")) if (w.length >= 4 && !NOMI_GENERICI.test(w)) out.add(w);
  }
  NOMI_FISSI = [...out].sort((a, b) => b.length - a.length);
}
function maskNomi(s: string): string {
  if (!NOMI_FISSI.length || !s) return s;
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return s.replace(new RegExp(NOMI_FISSI.map(esc).join("|"), "gi"), "[AUTOSCUOLA]");
}
const NOMI_GENERICI = /^(autoscuola|autoscuole|agenzia|pratiche|scuola|guida|snc|sas|srl|s\.r\.l\.|di|e|&)$/i;
async function learnNomi(page: Page, memo?: Map<string, string>) {
  const saluto = await page
    .evaluate(() => {
      const t = Array.from(document.querySelectorAll("body *"))
        .map((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim())
        .filter((x) => /^Benvenuto\s+\S/.test(x) && x.length < 120 && !/portale/i.test(x));
      return t.sort((a, b) => a.length - b.length)[0] ?? "";
    })
    .catch(() => "");
  const nomi = new Set([...NOMI_FISSI, ...(memo?.get(NOMI_KEY) ?? "").split("\n").filter(Boolean)]);
  // Nelle app senza saluto (Richiesta patenti) il nome sta da solo subito prima di «Profilo», in alto.
  const primaDiProfilo = await page
    .evaluate(() => {
      // «Profilo» può essere una scritta, un bottone o un'immagine (alt/title/value): 24/12.
      const all = Array.from(document.querySelectorAll("body *"));
      const isProf = (e: Element) => {
        const v = [e.children.length === 0 ? e.textContent : "", e.getAttribute("alt"), e.getAttribute("title"), (e as HTMLInputElement).value]
          // String(): `value` di un <li> è un numero (24/12: l'errore fermava tutta la copertura).
          .map((x) => String(x ?? "").replace(/\s+/g, " ").trim());
        return v.some((x) => /^profilo$/i.test(x));
      };
      const pi = all.findIndex(isProf);
      let prevLeaf: Element | null = null;
      for (let j = pi - 1; j >= 0; j--) {
        const e = all[j];
        if (e.children.length === 0 && (e.textContent ?? "").trim() && !["SCRIPT", "STYLE"].includes(e.tagName)) {
          prevLeaf = e;
          break;
        }
      }
      return (prevLeaf?.textContent ?? "").replace(/\s+/g, " ").trim();
    })
    .catch(() => "");
  if (/^[\p{L}0-9 .'&-]{3,60}$/u.test(primaDiProfilo) && !/^(home|faq|accessibilit|logout|chi siamo|assistenza|eventi)/i.test(primaDiProfilo) && !/^benvenuto/i.test(primaDiProfilo)) {
    nomi.add(primaDiProfilo);
    for (const w of primaDiProfilo.split(" ")) if (w.length >= 4 && !NOMI_GENERICI.test(w)) nomi.add(w);
  }
  const resto = saluto.replace(/^Benvenuto\s+/, "").replace(/\b[A-Z]{4} ?\d{6}\b/g, " ").replace(/\s+/g, " ").trim();
  if (resto.length >= 3) {
    nomi.add(resto);
    for (const w of resto.split(" ")) if (w.length >= 4 && !NOMI_GENERICI.test(w)) nomi.add(w);
  }
  if (memo && nomi.size) memo.set(NOMI_KEY, [...nomi].join("\n"));
  return [...nomi].sort((a, b) => b.length - a.length);
}

/** Tendine che restano in chiaro (stati, tipi, uffici, scelte del modulo): mai dati di persona. */
const TENDINE_LIBERE = "^(stato|tipo|tipologia|uff|ufficio|lingua|supporto|turno|fascia|conseguimento|durata|tariffario|catalogo)";
/** Voce «vuota» di una tendina (nessuna scelta fatta). */
const TENDINA_VUOTA = "^(selez|seleziona|scegli|-+|tutti|tutte)";

let NIENTE_LOGIN = false;
/** TT2112 (via del 28/12): «Visualizza» al massimo 2 volte, «Genera pdf TT2112» una sola, per processo. */
let TT2112_VISUALIZZA_USATI = 0;
let TT2112_GENERA_USATO = false;
/**
 * Dettagli ammessi per nome SENZA riavviare il browser (la guardia di reader.ts non si ricarica): passano
 * da `armReadPost`, cioè un solo POST verso un percorso di lettura e mai di scrittura. Via di Hiro, 24/12
 * 19:10: «Dettaglio» di UN verbale QUIZ (Verbali Svolti - Cons.).
 */
const DETTAGLI_SENZA_RIAVVIO = /^action:Select_viewDetailVerbale$/;

async function maskPageData(page: Page, nomi: string[] = []) {
  await page
    .evaluate(({ nomi, libereSrc, vuotaSrc }: { nomi: string[]; libereSrc: string; vuotaSrc: string }) => {
      // Originali, per rimettere la pagina com'era subito dopo la cattura (24/12 11:04: una pagina
      // lasciata mascherata ha mandato al Portale il codice autoscuola mascherato nella ricerca dopo).
      const saved: Array<() => void> = [];
      (window as unknown as { __regloUnmask?: Array<() => void> }).__regloUnmask = saved;
      const setText = (n: Node, v: string) => {
        const o = n.textContent;
        saved.push(() => (n.textContent = o));
        n.textContent = v;
      };
      const setValue = (i: HTMLInputElement, v: string) => {
        const o = i.value;
        saved.push(() => (i.value = o));
        i.value = v;
      };
      const shape = (t: string) => t.replace(/[a-zà-ù]/g, "x").replace(/[A-ZÀ-Ù]/g, "X").replace(/[0-9]/g, "9");
      // Etichette dei campi lette PRIMA di toccare qualsiasi testo (24/12 sera: con le etichette già ridotte a
      // «Xxxx» le tendine di stato venivano coperte due volte e il ripristino rimetteva le voci mascherate, così
      // il Portale riceveva «XXXX» nei filtri e non trovava la riga scelta). Il primo testo foglia che precede
      // il campo, al massimo 8 elementi prima.
      const tutti = Array.from(document.querySelectorAll("body *"));
      const etichette = new Map<Element, string>();
      for (const el of Array.from(document.querySelectorAll("input, select"))) {
        const k = tutti.indexOf(el);
        let lab = "";
        for (let j = k - 1; j >= Math.max(0, k - 8) && !lab; j--)
          lab = tutti[j].children.length === 0 ? (tutti[j].textContent ?? "").replace(/\s+/g, " ").trim() : "";
        etichette.set(el, lab);
      }
      const etichettaDi = (el: Element) => etichette.get(el) ?? "";
      // Solo le tabelle di dati (con intestazioni o con righe di 3+ celle), non i menu impaginati in tabelle.
      const isData = (t: HTMLTableElement) => Boolean(t.querySelector("th")) || Array.from(t.rows).some((r) => r.cells.length >= 3);
      const dataTds = Array.from(document.querySelectorAll("table"))
        .filter((t) => isData(t as HTMLTableElement) && !t.querySelector("table"))
        .flatMap((t) => Array.from(t.querySelectorAll("td")));
      for (const td of dataTds) {
        const w = document.createTreeWalker(td, NodeFilter.SHOW_TEXT);
        // Le voci delle tendine no: le gestisce la regola delle tendine qui sotto (mai due maschere sullo stesso nodo).
        for (let n = w.nextNode(); n; n = w.nextNode()) if (!n.parentElement?.closest("select")) setText(n, shape(n.textContent ?? ""));
        for (const i of Array.from(td.querySelectorAll("input"))) setValue(i as HTMLInputElement, shape((i as HTMLInputElement).value));
      }
      // Tabelle di risultati (con intestazioni): righe NASCOSTE prima della cattura, al loro posto una riga
      // «N righe coperte». Restano solo intestazioni e conteggio (Tiziano, 24/12: niente righe di persone,
      // neanche mascherate, in testo e catture).
      for (const t of Array.from(document.querySelectorAll("table")) as HTMLTableElement[]) {
        if (!t.querySelector("th") || t.querySelector("table")) continue;
        const righe = Array.from(t.rows).filter((r) => r.querySelector("td") && !r.querySelector("th"));
        if (!righe.length) continue;
        for (const r of righe) {
          const o = r.style.display;
          saved.push(() => (r.style.display = o));
          r.style.display = "none";
        }
        const corpo = t.tBodies[0] ?? t;
        const segnaposto = document.createElement("tr");
        const cella = document.createElement("td");
        cella.colSpan = 50;
        cella.textContent = `[${righe.length} righe coperte]`;
        cella.style.cssText = "padding:8px;background:#e1e1e1;color:#000;font:12px sans-serif";
        segnaposto.appendChild(cella);
        corpo.appendChild(segnaposto);
        saved.push(() => segnaposto.remove());
      }
      // Nome utente dell'autoscuola (4 lettere + 6 cifre, anche con lo spazio: «Agenzia XXXX 999999»
      // nel Portale dei pagamenti, 24/12), in qualunque testo della pagina.
      {
        const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode())
          if (/\b[A-Z]{4} ?\d{6}\b/.test(n.textContent ?? "")) setText(n, (n.textContent ?? "").replace(/\b[A-Z]{4} ?\d{6}\b/g, "[UTENZA]"));
      }
      // Elemento da solo subito prima di «Profilo» (nome dell'autoscuola nelle app senza saluto): sempre
      // coperto, anche quando il nome non è ancora stato imparato (24/12, Richiesta patenti).
      {
        const all = Array.from(document.querySelectorAll("body *"));
        const isProf = (e: Element) => {
          const v = [e.children.length === 0 ? e.textContent : "", e.getAttribute("alt"), e.getAttribute("title"), (e as HTMLInputElement).value]
            // String(): `value` di un <li> è un numero (24/12: l'errore fermava tutta la copertura).
          .map((x) => String(x ?? "").replace(/\s+/g, " ").trim());
          return v.some((x) => /^profilo$/i.test(x));
        };
        const pi = all.findIndex(isProf);
        let prevLeaf: Element | null = null;
        for (let j = pi - 1; j >= 0; j--) {
          const e = all[j];
          if (e.children.length === 0 && (e.textContent ?? "").trim() && !["SCRIPT", "STYLE"].includes(e.tagName)) {
            prevLeaf = e;
            break;
          }
        }
        const prev = prevLeaf;
        const tx = (prev?.textContent ?? "").replace(/\s+/g, " ").trim();
        if (prev && /^[\p{L}0-9 .'&\[\]-]{3,60}$/u.test(tx) && !/^(home|faq|accessibilit|logout|chi siamo|assistenza|eventi)/i.test(tx)) setText(prev, "[AUTOSCUOLA]");
      }
      // Nome dell'autoscuola ovunque nella pagina (imparato dal saluto, passato da fuori).
      if (nomi.length) {
        const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const re = new RegExp(nomi.map(esc).join("|"), "gi");
        const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          re.lastIndex = 0;
          if (re.test(n.textContent ?? "")) setText(n, (n.textContent ?? "").replace(re, "[AUTOSCUOLA]"));
        }
        for (const i of Array.from(document.querySelectorAll("input"))) {
          re.lastIndex = 0;
          if (re.test((i as HTMLInputElement).value)) setValue(i as HTMLInputElement, "[AUTOSCUOLA]");
        }
      }
      // Valori anagrafici dopo la loro etichetta («Pagatore:», «Partita IVA:», … — carrello dei pagamenti, 24/12).
      {
        const etichetta = /^(pagatore|intestatario|titolare|partita iva|p\.? ?iva|codice fiscale|c\.? ?f\.?|denominazione|ragione sociale|nome|cognome|nominativo|indirizzo|residenza|e-?mail|pec|telefono|cellulare|data di nascita|luogo di nascita)\s*:?$/i;
        const leaves = Array.from(document.querySelectorAll("body *")).filter((e) => e.children.length === 0);
        leaves.forEach((e, i) => {
          if (!etichetta.test((e.textContent ?? "").trim())) return;
          const next = leaves.slice(i + 1, i + 4).find((x) => (x.textContent ?? "").trim());
          if (next && !etichetta.test((next.textContent ?? "").trim())) setText(next, shape(next.textContent ?? ""));
        });
        const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode())
          if (/\b\d{11}\b/.test(n.textContent ?? "")) setText(n, (n.textContent ?? "").replace(/\b\d{11}\b/g, "[PIVA]"));
      }
      // Codici identificativi dell'utenza fuori dalle tabelle (es. codice per il Call Center «999.999.999», 24/12).
      for (const e of Array.from(document.querySelectorAll("body *"))) {
        if (e.children.length === 0 && /^\s*\d{3}[.\s]\d{3}[.\s]\d{3}\s*$/.test(e.textContent ?? "")) setText(e, shape(e.textContent ?? ""));
      }
      // Campi già compilati e bloccati (codice «Autoscuola», ufficio): si mascherano i valori.
      for (const i of Array.from(document.querySelectorAll("input"))) {
        const el = i as HTMLInputElement;
        // «Stato …» (Stato Richiesta della pratica, 24/12): è uno stato, non un dato di persona. Resta in chiaro
        // solo se è fatto di lettere maiuscole e spazi (mai cifre o codici).
        if (/^stato\b/i.test(etichettaDi(el)) && /^[A-Z][A-Z .'/-]{1,60}$/.test(el.value.trim())) continue;
        // Anche i campi modificabili già compilati dal Portale (es. «Causale» = nome utente, pagamenti 24/12).
        // Coperti per intero, non solo la forma (Marca Operativa del candidato, 24/12).
        if (["text", "", "email", "tel", "search"].includes(el.type) && el.value) setValue(el, "[coperto]");
      }
      // Tendine con una voce scelta (sesso, comune di nascita, prescrizioni mediche… 24/12 18:12): la voce
      // scelta diventa «[coperto]», salvo le tendine di stato, tipo e ufficio.
      const libere = new RegExp(libereSrc, "i");
      const vuota = new RegExp(vuotaSrc, "i");
      for (const s of Array.from(document.querySelectorAll("select")) as HTMLSelectElement[]) {
        const o = s.selectedOptions[0];
        const t = (o?.textContent ?? "").trim();
        // Tutte le voci, non solo quella scelta: con due voci (Sesso) la scelta si dedurrebbe dall'altra.
        if (o && t && !vuota.test(t) && !libere.test(etichettaDi(s))) for (const v of Array.from(s.options)) setText(v, "[coperto]");
        else if (libere.test(etichettaDi(s))) {
          // Segno per il controllo prima del salvataggio, che vede le etichette già mascherate.
          s.setAttribute("data-reglo-libera", "1");
          saved.push(() => s.removeAttribute("data-reglo-libera"));
        }
      }
      // Immagini grandi dentro moduli e tabelle (firma, foto del candidato): nascoste. Icone e loghi piccoli no.
      for (const im of Array.from(document.querySelectorAll("form img, table img")) as HTMLImageElement[]) {
        const r = im.getBoundingClientRect();
        if (r.width < 60 || r.height < 25) continue;
        const v = im.style.visibility;
        saved.push(() => (im.style.visibility = v));
        im.style.visibility = "hidden";
      }
      // Saluto «Benvenuto <autoscuola> <utenza>»: il nome sta in un elemento figlio (Portale vero 24/12),
      // quindi si riscrive l'elemento più piccolo che contiene tutto il saluto.
      const greet = Array.from(document.querySelectorAll("body *")).filter((e) => {
        const t = (e.textContent ?? "").replace(/\s+/g, " ").trim();
        return /^Benvenuto\s*\S/.test(t) && t.length < 120 && !/portale/i.test(t);
      });
      const innermost = greet.filter((e) => !greet.some((o) => o !== e && e.contains(o)));
      for (const e of innermost) {
        const html = e.innerHTML;
        saved.push(() => (e.innerHTML = html));
        e.textContent = "Benvenuto [AUTOSCUOLA] [UTENZA]";
      }
    }, { nomi, libereSrc: TENDINE_LIBERE, vuotaSrc: TENDINA_VUOTA })
    .catch(() => null);
}

/** Rimette la pagina com'era prima di `maskPageData` (in ordine inverso). */
async function unmaskPageData(page: Page) {
  await page
    .evaluate(() => {
      const w = window as unknown as { __regloUnmask?: Array<() => void> };
      for (const f of (w.__regloUnmask ?? []).reverse()) f();
      delete w.__regloUnmask;
    })
    .catch(() => null);
}

/**
 * Struttura di una schermata per la ricognizione: titoli, campi (etichetta, tipo, obbligatorio, voci),
 * bottoni, link e messaggi. Testi passati da `maskPersonalText`; voci di tendine «di persone» mascherate.
 */
/**
 * Valori distinti delle sole colonne «di stato» (Stato, Ambito, Urgente, Cumulativa, Tipo…, Esito),
 * letti prima della maschera e messi da parte per `saveStructure`. Mai colonne di persone o codici.
 */
async function enumColumns(page: Page) {
  await page
    .evaluate(() => {
      const t = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
      const out: Record<string, string[]> = {};
      for (const tab of Array.from(document.querySelectorAll("table"))) {
        const heads = Array.from(tab.querySelectorAll("th")).map(t);
        heads.forEach((h, i) => {
          if (!/^(stato|ambito|urgente|cumulativa|tipo[a-z .]*|esito|tipo di incasso)$/i.test(h)) return;
          const vals = new Set(out[h] ?? []);
          for (const r of Array.from(tab.querySelectorAll("tbody tr"))) {
            const v = t(r.children[i] ?? null);
            if (v && v.length <= 30 && !/\d{4,}/.test(v)) vals.add(v);
          }
          out[h] = Array.from(vals).slice(0, 15);
        });
      }
      (window as unknown as { __regloEnum?: Record<string, string[]> }).__regloEnum = out;
    })
    .catch(() => null);
}

/** Bottoni di sola ricerca che la ricognizione può premere (via di Tiziano, 24/12). */
// «avanti»: solo il bottone di «Nuova Prenotazione» (`SelectSessione_viewPrenotazioneToInsert`, via di Tiziano 24/12 17:20), ammesso per nome in DETAIL_SUBMIT.
const READ_SUBMIT_LABELS = ["avvia ricerca", "ricerca", "ricerca candidato", "dettaglio", "avanti"];

/**
 * Nomi delle AZIONI dentro le righe delle tabelle (alt/title di icone e link, valore dei bottoni), letti
 * prima che la maschera nasconda le righe. Mai il testo delle celle (Tiziano, 24/12).
 */
async function azioniNelleRighe(page: Page): Promise<string[]> {
  const raw = await page
    .evaluate(() => {
      const out = new Set<string>();
      const clean = (x: string | null | undefined) => String(x ?? "").replace(/\s+/g, " ").trim();
      for (const td of Array.from(document.querySelectorAll("table td"))) {
        for (const e of Array.from(td.querySelectorAll("a, img, button, input[type=button], input[type=submit], input[type=image], input[type=radio], input[type=checkbox]"))) {
          const tipo = e.tagName === "INPUT" ? (e as HTMLInputElement).type : e.tagName.toLowerCase();
          const nome = tipo === "button" || tipo === "submit" ? clean((e as HTMLInputElement).value) : "";
          const v = clean(e.getAttribute("alt")) || clean(e.getAttribute("title")) || nome;
          if (tipo === "radio" || tipo === "checkbox") out.add(`(${tipo})`);
          else if (v) out.add(`${v} (${tipo})`);
        }
      }
      return [...out];
    })
    .catch(() => [] as string[]);
  return raw.map((x) => maskNomi(maskPersonalText(x))).slice(0, 40);
}

async function saveStructure(page: Page, dir: string, name: string, azioniRighe?: string[]) {
  try {
    const out = await readStructure(page, azioniRighe);
    const fs = await import("fs");
    const nodePath = await import("path");
    fs.writeFileSync(nodePath.join(dir, `${name}.json`), maskNomi(JSON.stringify(out, null, 2)));
  } catch {
    // la struttura è un di più: la cattura resta
  }
}

/** Struttura MASCHERATA della pagina (titoli, campi, bottoni, link, messaggi, intestazioni e numero di righe delle tabelle). */
async function readStructure(page: Page, azioniRighe?: string[]) {
  {
    const raw = await page.evaluate(() => {
      const vis = (e: Element) => (e as HTMLElement).getClientRects().length > 0;
      const t = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
      const all = Array.from(document.querySelectorAll("body *"));
      const labelOf = (c: Element) => {
        const id = c.getAttribute("id");
        const lab = id ? document.querySelector(`label[for="${id}"]`) : null;
        if (lab) return t(lab);
        const i = all.indexOf(c);
        for (let j = i - 1; j >= 0 && j > i - 40; j--) {
          const e = all[j];
          if (e.children.length === 0 && t(e) && !["OPTION", "SCRIPT", "STYLE"].includes(e.tagName)) return t(e);
        }
        return "";
      };
      return {
        titoli: Array.from(document.querySelectorAll("h1, h2, h3, h4, legend")).filter(vis).map(t).filter(Boolean),
        campi: Array.from(document.querySelectorAll("select, input:not([type=hidden]):not([type=submit]):not([type=button]), textarea"))
          .filter(vis)
          .map((c) => {
            const i = c as HTMLInputElement;
            const label = labelOf(c);
            return {
              etichetta: label,
              tipo: c.tagName === "SELECT" ? "tendina" : i.type || c.tagName.toLowerCase(),
              obbligatorio: i.required || /\*/.test(label),
              bloccato: i.readOnly || i.disabled,
              voci: c.tagName === "SELECT" ? Array.from((c as HTMLSelectElement).options).map((o) => o.text.trim()).slice(0, 40) : undefined,
              nome: i.name || undefined,
            };
          }),
        bottoni: Array.from(document.querySelectorAll("button, input[type=submit], input[type=button]"))
          .filter(vis)
          .map((b) => ({ testo: ((b as HTMLInputElement).value || t(b)).trim(), tipo: (b as HTMLInputElement).type, nome: (b as HTMLInputElement).name || undefined })),
        link: Array.from(document.querySelectorAll("a[href]")).filter(vis).map((a) => t(a) || a.querySelector("img")?.getAttribute("alt") || "").filter(Boolean).slice(0, 150),
        messaggi: Array.from(document.querySelectorAll(".errorMessage, .actionError, .actionMessage, .alert, [role='alert']")).filter(vis).map(t).filter(Boolean),
        tabelle: Array.from(document.querySelectorAll("table")).filter((x) => x.querySelector("th")).map((x) => ({ intestazioni: Array.from(x.querySelectorAll("th")).map(t), righe: x.querySelectorAll("tbody tr").length })),
        // Colonne «di stato» (valori ripresi PRIMA della maschera da `enumColumns`).
        valori: (window as unknown as { __regloEnum?: Record<string, string[]> }).__regloEnum ?? {},
      };
    });
    const m = (x: string) => maskPersonalText(x);
    // Le tendine «Stato …» elencano stati, non persone (Stato Candidati, 24/12): restano in chiaro.
    const persone = /^(?!stato\b)(?=.*(candidat|allievo|nominativ|cognome|nome|intestatari|codice fiscale))/i;
    const out = {
      url: new URL(page.url()).pathname,
      titoli: raw.titoli.map(m),
      campi: raw.campi.map((c) => ({ ...c, etichetta: m(c.etichetta), voci: c.voci?.map((v) => (persone.test(c.etichetta) ? shape(v) : m(v))) })),
      bottoni: raw.bottoni.map((b) => ({ ...b, testo: m(b.testo) })),
      link: raw.link.map(m),
      messaggi: raw.messaggi.map(m),
      tabelle: raw.tabelle.map((x) => ({ intestazioni: x.intestazioni.map(m), righe: x.righe })),
      valoriColonne: Object.fromEntries(Object.entries(raw.valori).map(([k, v]) => [m(k), v.map(m)])),
      ...(azioniRighe ? { azioniNelleRighe: azioniRighe } : {}),
    };
    return JSON.parse(maskNomi(JSON.stringify(out))) as typeof out;
  }
}

/**
 * Parole in MAIUSCOLO che il Portale usa per stati, tipi e voci (viste nelle ricognizioni del 24/12): restano
 * leggibili. Ogni altra parola tutta maiuscola nei MESSAGGI può essere un nome o un cognome (il Portale li
 * scrive in maiuscolo) e nell'escalation diventa «[NOME]».
 */
const VOCI_PORTALE = new Set(
  (
    "DA PRENOTARE PRENOTATI PRENOTATO ATTIVA ATTIVO SCADUTA SCADUTO APPROVATA APERTA APERTO CHIUSO CHIUSA BLOCCATA BLOCCATO ANNULLATA ANNULLATO " +
    "INSERITA RIFIUTATA RILASCIATA IRREVERSIBILE RIPETERE RIVEDERE PAGATA BRUCIATA CONSEGUIMENTO PATENTE CQC TEORIA GUIDA QUIZ ORALE SCRITTO " +
    "RICHIESTA ATTESA CERTIFICATO MEDICO PAGAMENTO CREDITO AG AU UP U.P. CON DI E NAZIONALE TRENTO BOLZANO SICILIA AOSTA FVG SI NO PAGOPA " +
    "PIN SSO LDAP HTTP ERRORE ATTENZIONE AVVISO SUPE CIA UMC CML ID IUV IVA " +
    // I segnaposto delle maschere («[CF]», «[DATA]»…): restano quelli, non diventano «[[NOME]]».
    "CF EMAIL TEL DATA CODICE UTENZA PIVA NOME AUTOSCUOLA"
  ).split(/\s+/),
);
export function mascheraMaiuscole(t: string): string {
  return t.replace(/\b[A-ZÀ-Ý][A-ZÀ-Ý'.]{1,}\b/g, (w) => (VOCI_PORTALE.has(w) || /^[A-Z]{1,3}\d/.test(w) ? w : "[NOME]"));
}

/** Testo mascherato: dati personali e nomi dell'autoscuola passati da fuori. */
export function mascheraTesto(t: string, nomiDaMascherare?: string[]) {
  if (nomiDaMascherare) setNomiFissi(nomiDaMascherare);
  return maskNomi(maskPersonalText(t));
}

export type StrutturaMascherata = Awaited<ReturnType<typeof readStructure>>;

/**
 * Cattura MASCHERATA in memoria per l'escalation del bot all'agente (piano 016): la struttura della
 * pagina e una schermata presa con la pagina coperta (righe delle tabelle, campi compilati, nomi,
 * foto e firma), poi la pagina torna com'era. Niente su disco. Se dopo la maschera uno dei nomi è
 * ancora visibile, la schermata non si prende (`png: null`), come nella ricognizione.
 */
export async function catturaMascherata(page: Page, nomiDaMascherare: string[] = []): Promise<{ struttura: StrutturaMascherata | null; png: Buffer | null; motivoSenzaPng: string | null }> {
  setNomiFissi(nomiDaMascherare);
  let azioni: string[] = [];
  try {
    azioni = await azioniNelleRighe(page);
  } catch {
    azioni = [];
  }
  const struttura = await readStructure(page, azioni).catch(() => null);
  try {
    await maskPageData(page, nomiDaMascherare);
    // In più per l'escalation: i messaggi del Portale (dove compare il nome del candidato) coperti con la
    // stessa regola del testo, e rimessi com'erano con il resto (`__regloUnmask`).
    await page
      .evaluate((voci: string[]) => {
        const set = new Set(voci);
        const w = window as unknown as { __regloUnmask?: Array<() => void> };
        w.__regloUnmask = w.__regloUnmask ?? [];
        const sel = ".errorMessage, .actionError, .actionMessage, .alert, .invalid-feedback, .swal2-html-container, [role=alert], .messaggio, .errore";
        for (const el of Array.from(document.querySelectorAll(sel))) {
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const o = n.textContent ?? "";
            const v = o
              .replace(/\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b/gi, "[CF]")
              .replace(/\b[A-ZÀ-Ý][A-ZÀ-Ý'.]{1,}\b/g, (x) => (set.has(x) || /^[A-Z]{1,3}\d/.test(x) ? x : "[NOME]"));
            if (v !== o) {
              const node = n;
              w.__regloUnmask.push(() => (node.textContent = o));
              n.textContent = v;
            }
          }
        }
      }, [...VOCI_PORTALE])
      .catch(() => null);
    if (await nomeAncoraVisibile(page)) return { struttura, png: null, motivoSenzaPng: "un nome è ancora visibile dopo la maschera" };
    const png = await page.screenshot({ fullPage: true, timeout: 15_000 });
    return { struttura, png, motivoSenzaPng: null };
  } catch {
    return { struttura, png: null, motivoSenzaPng: "schermata non riuscita" };
  } finally {
    await unmaskPageData(page);
  }
}

/**
 * GARANZIA (Tiziano, 24/12, obbligatoria): prima di salvare qualunque cosa si rilegge la pagina già
 * coperta. Se uno dei nomi passati da fuori è ancora visibile (testo, campi, titolo, alt/title), non si
 * salva niente.
 */
async function nomeAncoraVisibile(page: Page): Promise<boolean> {
  // Anche tendine di persona con una voce scelta e immagini grandi (firma, foto) ancora visibili: niente
  // salvataggio (24/12 18:12, dettaglio della pratica).
  const datiInChiaro = await page
    .evaluate(
      ({ libereSrc, vuotaSrc }) => {
        const libere = new RegExp(libereSrc, "i");
        const vuota = new RegExp(vuotaSrc, "i");
        const tutti = Array.from(document.querySelectorAll("body *"));
        const etichettaDi = (el: Element) => {
          const k = tutti.indexOf(el);
          for (let j = k - 1; j >= Math.max(0, k - 8); j--) {
            const t = tutti[j].children.length === 0 ? (tutti[j].textContent ?? "").replace(/\s+/g, " ").trim() : "";
            if (t) return t;
          }
          return "";
        };
        for (const s of Array.from(document.querySelectorAll("select")) as HTMLSelectElement[]) {
          const t = (s.selectedOptions[0]?.textContent ?? "").trim();
          if (s.getClientRects().length && t && !vuota.test(t) && t !== "[coperto]" && !s.hasAttribute("data-reglo-libera") && !libere.test(etichettaDi(s))) return true;
        }
        for (const i of Array.from(document.querySelectorAll("form img, table img")) as HTMLImageElement[]) {
          const r = i.getBoundingClientRect();
          if (r.width >= 60 && r.height >= 25 && getComputedStyle(i).visibility !== "hidden") return true;
        }
        return false;
      },
      { libereSrc: TENDINE_LIBERE, vuotaSrc: TENDINA_VUOTA },
    )
    .catch(() => true);
  if (datiInChiaro) return true;
  if (!NOMI_FISSI.length) return false;
  const testo = await page
    .evaluate(() => {
      const parti = [document.title, document.body?.innerText ?? ""];
      for (const i of Array.from(document.querySelectorAll("input, textarea"))) parti.push((i as HTMLInputElement).value ?? "");
      for (const e of Array.from(document.querySelectorAll("[alt], [title]"))) parti.push(`${e.getAttribute("alt") ?? ""} ${e.getAttribute("title") ?? ""}`);
      return parti.join("\n");
    })
    .catch(() => null);
  if (testo === null) return true; // non si riesce a rileggere: si tratta come visibile
  return maskNomi(testo) !== testo;
}

async function captureError(page: Page, dir: string, log: (l: string) => void, name = "errore"): Promise<boolean> {
  if (await nomeAncoraVisibile(page)) {
    log(`CATTURA ${name} NON salvata: nome dell'autoscuola ancora visibile dopo la copertura`);
    return false;
  }
  try {
    const fs = await import("fs");
    const nodePath = await import("path");
    fs.mkdirSync(dir, { recursive: true });
    const png = nodePath.join(dir, `${name}.png`);
    await page.screenshot({ path: png, fullPage: true });
    const text = await page.evaluate(() => document.body?.innerText ?? "").catch(() => "");
    const u = new URL(page.url());
    fs.writeFileSync(nodePath.join(dir, `${name}.txt`), maskNomi(`URL: ${u.origin}${u.pathname}\nTitolo: ${await page.title().catch(() => "")}\n\n${maskPersonalText(text)}\n`));
    log(`CATTURA ${name} salvata in ${dir}`);
  } catch {
    log("CATTURA errore non riuscita");
  }
  return true;
}

const ddmmyyyy = (d: Date) =>
  new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);

type PercorsoOpts = {
  /** Pausa fra le pagine (predefinita 3-6 s; 0 nei test). */
  pause?: () => Promise<void>;
  /** Pausa dopo il caricamento di una pagina nuova (default 4–8 s; nei test, se c'è `pause`, si usa quella). */
  pauseAfterLoad?: () => Promise<void>;
  today?: Date;
  log?: (line: string) => void;
  /**
   * Campi data in sola lettura (calendario jQuery): `"dom"` scrive la data nel
   * campo come farebbe il calendario. Predefinito: stop con il motivo.
   */
  readonlyDates?: "dom";
  /** `ricerca-situazione`: filtri da scegliere (etichetta del campo → voce), niente date. */
  filtriSituazione?: Record<string, string>;
  /** `ricerca-situazione`: una ricerca per ogni Tipo Esame, nell'ordine. */
  tipiEsame?: string[];
  /** `ricerca-situazione`: apre «DETTAGLIO» della prima seduta trovata. */
  dettaglio?: boolean;
  /**
   * Solo giri a mano (script): a un errore, screenshot e testo completo della
   * pagina in questa cartella, con i dati personali mascherati. Mai nel worker.
   */
  errorCaptureDir?: string;
  /** Chiamato quando l'operazione parte davvero (dopo l'attesa in coda). */
  onStart?: () => void;
  /** «situazione»: ingresso (patenti + SUPE) → Situazione candidati con UNA ricerca; niente sedute, pren. candidato, verbali. */
  /** `arrivo-situazione` (24/12): dal menu fino alla pagina «Situazione Candidati» e stop, nessuna ricerca. */
  only?: "situazione" | "sedute-situazione" | "arrivo-situazione" | "ricerca-situazione" | "ricognizione";
  /** `ricognizione` (piano 015, fase 0): voci da cliccare in ordine, per etichetta, dall'area riservata. */
  clic?: string[];
  /** `ricognizione`: cartella delle catture e delle strutture (mascherate), una per schermata. */
  ricognizioneDir?: string;
  /**
   * Ricognizione: valori tenuti SOLO in memoria tra un giro e l'altro (es. la marca operativa del
   * «candidato A», 24/12). Mai scritti in file, log o catture.
   */
  memo?: Map<string, string>;
  /** Nomi dell'autoscuola da coprire ovunque (passati da fuori, solo in memoria). */
  nomiDaMascherare?: string[];
  /**
   * Sessione persistente: la pagina «Accesso ai servizi» già nota (quella del
   * controllo leggero). Serve quando la pagina aperta non è la home dopo il
   * login e quindi la voce non c'è.
   */
  servicesUrl?: () => string | null;
  /** Origine del Portale quando la pagina è ancora vuota (browser appena aperto su una sessione riusata). */
  origin?: string;
};

/**
 * Il percorso come OPERAZIONE (pagina + helpers già dopo il login): la usa sia
 * il giro singolo con il suo login (`runPercorsoLettura`) sia la sessione
 * persistente (`runPercorsoSuSessione`, «stessa sessione», niente login nuovo
 * se è viva).
 */
function makePercorso(opts: PercorsoOpts) {
  const today = opts.today ?? new Date();
  const log = opts.log ?? (() => undefined);
  // Pause tra i clic (proposta di Tiziano approvata il 24/12): casuali, di qualche secondo, più lunghe
  // dopo il caricamento di una pagina. Valgono INSIEME alla regola del ritmo (piano 015), non al posto suo.
  const wait = (min: number, max: number) => () => new Promise<void>((r) => setTimeout(r, min + Math.floor(Math.random() * (max - min))));
  const pause = opts.pause ?? wait(2000, 6000);
  const pauseAfterLoad = opts.pauseAfterLoad ?? opts.pause ?? wait(4000, 8000);
  const reading = emptyReading(today.toISOString());
  const steps: PercorsoStep[] = [];
  const structure: PercorsoResult["structure"] = [];
  let outcome: PercorsoResult["outcome"] = "fermo";
  let stop: string | null = null;
  let blocco: PortaleBlockInfo | null = null;

  /** Se il Portale ha bloccato (403/429), si annota chi ha risposto. */
  const noteBlock = async (resp: Response | null | undefined) => {
    const st = resp?.status() ?? null;
    if (!resp || (st !== 403 && st !== 429) || blocco) return;
    const headers = await resp.allHeaders().catch(() => resp.headers());
    const body = await resp.text().catch(() => "");
    blocco = portaleBlockInfo(st, resp.url(), headers, body.slice(0, 20_000));
  };

  const framesOf = (page: Page): Frame[] => page.frames();

  const snapshot = async (page: Page, step: string) => {
    const frames: MaskedFrame[] = [];
    for (const fr of framesOf(page)) {
      const raw = await fr.evaluate(collectRawFrameInBrowser).catch(() => null);
      if (raw) frames.push(maskFrame(raw));
      const tables = (await fr.evaluate(TABLE_EXTRACTOR).catch(() => [])) as PortaleTable[];
      addTables(reading, tables);
    }
    structure.push({ step, url: maskHref(page.url()), frames });
  };

  const here = (page: Page) => {
    const u = new URL(page.url());
    return { origin: u.origin, path: u.pathname };
  };

  /** Arrivo: origine del Portale e percorso esatto, niente firewall. */
  const expectAt = async (page: Page, origin: string, path: string | readonly string[], status: number | null, step: string) => {
    const fw = await detectFirewallBlock(page, status);
    if (fw) throw new Stop(`${step}: ${fw}`);
    const h = here(page);
    const ok = typeof path === "string" ? [path] : path;
    if (h.origin !== origin || !ok.includes(h.path)) throw new Stop(`${step}: pagina inattesa (${maskHref(page.url())}), attesa ${ok.join(" o ")}`);
  };

  /**
   * Un link verso esattamente `origin` + `path` deve esserci nella pagina; si
   * segue QUEL link (GET, con la sua query: il menu SUPE ne aggiunge una, W0
   * 23/12). L'arrivo si controlla poi su origine e percorso esatti.
   */
  const openLink = async (page: Page, origin: string, path: string, step: string) => {
    // Si CLICCA la voce del menu che porta lì (con la sua query), mai l'indirizzo aperto a mano.
    let target: { frame: Frame; index: number } | null = null;
    for (const fr of framesOf(page)) {
      const index = await fr
        .$$eval(
          "a[href]",
          (els, want) =>
            els.findIndex((a) => {
              try {
                const u = new URL((a as HTMLAnchorElement).href);
                return u.origin === want.origin && u.pathname === want.path;
              } catch {
                return false;
              }
            }),
          { origin, path },
        )
        .catch(() => -1);
      if (index >= 0) {
        target = { frame: fr, index };
        break;
      }
    }
    if (!target) throw new Stop(`${step}: voce verso ${path} non trovata`);
    await pause();
    const resp = await clickAndWait(page, target.frame.locator("a[href]").nth(target.index));
    const status = resp?.status() ?? null;
    await noteBlock(resp);
    await expectAt(page, origin, path, status, step);
    steps.push({ step, path, status });
    log(`PASSO ${step} ${status} ${path}`);
    await snapshot(page, step);
  };

  /** Pulsanti, selezioni e form visibili: per capire se dopo la ricerca è comparso un passo nuovo. */
  const controls = async (page: Page) => {
    const out = new Set<string>();
    for (const fr of framesOf(page)) {
      const list = await fr
        .$$eval("input[type=submit], input[type=button], input[type=image], button, input[type=radio], input[type=checkbox], form", (els) =>
          els.map((e) => {
            const el = e as HTMLInputElement;
            const form = el.tagName === "FORM" ? `form:${(e as HTMLFormElement).getAttribute("action") ?? ""}` : "";
            return form || `${el.tagName}|${el.type ?? ""}|${el.name ?? ""}|${el.value ?? el.textContent ?? ""}`.slice(0, 200);
          }),
        )
        .catch(() => [] as string[]);
      for (const c of list) out.add(c);
    }
    return out;
  };

  /** UN POST di ricerca: form, azione e bottone esatti; date dei prossimi 60 giorni. */
  const search = async (page: Page, helpers: PortaleAfterLoginHelpers, origin: string, path: string, spec: SearchSpec, step: string, so: { defaults?: boolean; filtri?: Record<string, string> } = {}) => {
    let form = await page.$(`form#${spec.formId}`);
    if (!form && so.defaults) {
      // Form col bottone di lettura Struts (il nome del form può non essere quello del W0).
      for (const f of await page.$$("form")) if (await f.$("input[type=submit][name^='action:Read'], button[type=submit][name^='action:Read']")) form = f;
    }
    if (!form) {
      const ids = await page.$$eval("form", (fs) => fs.map((f) => `${f.id || "(senza id)"}→${new URL((f as HTMLFormElement).action, location.href).pathname}`)).catch(() => [] as string[]);
      throw new Stop(`${step}: form di ricerca ${spec.formId} non trovato (form: ${ids.join(", ")})`);
    }
    const info = await form.evaluate((f, submit) => {
      const el = f as HTMLFormElement;
      const subs = Array.from(el.querySelectorAll("input[type=submit], button[type=submit]")) as HTMLInputElement[];
      const btn = subs.find((b) => b.name === submit);
      // Bottone «RICERCA» se il nome atteso non c'è (solo nomi Struts di lettura, controllati dopo).
      const ricerca = subs.find((b) => /^\s*ricerca\s*$/i.test(b.value || b.textContent || ""));
      return {
        action: el.action,
        method: (el.getAttribute("method") ?? "get").toLowerCase(),
        hasSubmit: Boolean(btn),
        ricercaName: ricerca?.name ?? null,
        names: subs.map((b) => b.name).slice(0, 10),
      };
    }, spec.submit);
    let submitName = spec.submit;
    if (!info.hasSubmit && so.defaults && info.ricercaName && SEARCH_SUBMIT.test(info.ricercaName)) submitName = info.ricercaName;
    else if (!info.hasSubmit) throw new Stop(`${step}: bottone ${spec.submit} non trovato (bottoni: ${info.names.join(", ")})`);
    const appDir = path.slice(0, path.lastIndexOf("/") + 1);
    const action = new URL(info.action, page.url());
    if (action.origin !== origin || (so.defaults ? !action.pathname.startsWith(appDir) : action.pathname !== path) || action.search || info.method !== "post")
      throw new Stop(`${step}: il form di ricerca punta a ${maskHref(action.href)} (${info.method}), atteso POST ${path}`);
    const before = await controls(page);
    if (so.filtri) {
      // Scelte nelle tendine, come una persona: campo trovato dalla sua etichetta, voce dal suo testo.
      for (const [campo, voce] of Object.entries(so.filtri)) {
        const found = await form.evaluate((f, label) => {
          const norm = (t: string | null) => (t ?? "").replace(/\s+/g, " ").trim().toLowerCase();
          const all = Array.from(f.querySelectorAll("*"));
          const li = all.findIndex((e) => e.children.length === 0 && norm(e.textContent) === norm(label));
          if (li < 0) return false;
          const sel = all.slice(li + 1).find((e) => e.tagName === "SELECT") as HTMLSelectElement | undefined;
          if (!sel) return false;
          f.querySelectorAll("[data-reglo-f]").forEach((e) => e.removeAttribute("data-reglo-f"));
          sel.setAttribute("data-reglo-f", "1");
          return true;
        }, campo);
        if (!found) throw new Stop(`${step}: tendina «${campo}» non trovata`);
        const sel = page.locator("select[data-reglo-f='1']").first();
        const navP = page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 3_000 }).catch(() => null);
        await sel.selectOption({ label: voce }, { timeout: 5_000 }).catch((e: unknown) => {
          throw new Stop(`${step}: voce «${voce}» non scelta in «${campo}» (${e instanceof Error ? e.message.split("\n")[0] : "errore"})`);
        });
        if (await navP) throw new Stop(`${step}: la scelta di «${campo}» ha ricaricato la pagina: fermo`);
        log(`FILTRO ${campo} = ${voce}`);
      }
    } else if (!so.defaults) {
    const from = await form.$(`[name="${spec.dateFrom}"]`);
    const to = await form.$(`[name="${spec.dateTo}"]`);
    if (!from || !to) throw new Stop(`${step}: campi data non trovati`);
    // Stato dei campi data PRIMA di toccarli (Portale vero 23/12 sera: `fill` è rimasto 45 s in attesa
    // su «datepicker1»). Solo attributi, niente valori. Non compilabile = stop subito, con il motivo.
    const fieldState = (h: NonNullable<typeof from>) =>
      h.evaluate((e) => {
        const i = e as HTMLInputElement;
        const st = getComputedStyle(i);
        return {
          visible: i.getClientRects().length > 0 && st.visibility !== "hidden" && st.display !== "none",
          readOnly: i.readOnly,
          disabled: i.disabled,
          datepicker: i.classList.contains("hasDatepicker") || /datepicker/i.test(i.id),
          format: (i.getAttribute("placeholder") ?? "").replace(/[0-9]/g, "9").slice(0, 12),
        };
      });
    const states = [await fieldState(from), await fieldState(to)];
    log(`CAMPI DATA ${step}: ${JSON.stringify(states)}`);
    if (states.some((x) => !x.visible || x.disabled)) throw new Stop(`${step}: campi data non compilabili ${JSON.stringify(states)}`);
    const values = [ddmmyyyy(today), ddmmyyyy(new Date(today.getTime() + 60 * 86_400_000))];
    if (states.some((x) => x.readOnly)) {
      // Calendario in sola lettura: si scrive il valore nel campo SOLO se è stato chiesto esplicitamente.
      if (opts.readonlyDates !== "dom") throw new Stop(`${step}: campi data in sola lettura (calendario) ${JSON.stringify(states)}: serve il via per scriverli nel campo`);
      for (const [h, v] of [
        [from, values[0]],
        [to, values[1]],
      ] as const)
        await h.evaluate((e, val) => {
          const i = e as HTMLInputElement;
          i.value = val;
          i.dispatchEvent(new Event("input", { bubbles: true }));
          i.dispatchEvent(new Event("change", { bubbles: true }));
        }, v);
    } else {
      await from.fill(values[0], { timeout: 5_000 });
      await to.fill(values[1], { timeout: 5_000 });
    }
    }
    if (!helpers.armSearch(action.href, submitName)) throw new Stop(`${step}: ricerca non armata (${submitName})`);
    await pause();
    const navP = page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => null);
    await form.$(`input[type=submit][name="${submitName}"], button[type=submit][name="${submitName}"]`).then((b) => b!.click({ noWaitAfter: true }));
    const nav = await navP;
    if (!nav) throw new Stop(`${step}: nessuna risposta alla ricerca (POST bloccato o Portale fermo)`);
    await page.waitForLoadState("load").catch(() => null);
    await page.waitForTimeout(1200);
    await noteBlock(nav);
    if (so.defaults) {
      if (!new URL(page.url()).pathname.startsWith(appDir) || nav.status() >= 400) throw new Stop(`${step}: risposta ${nav.status()} su ${new URL(page.url()).pathname}`);
    } else await expectAt(page, origin, path, nav.status(), step);
    const err = await page
      .$$eval(".errorMessage, .actionError, .alert-danger, [role='alert']", (els) => els.map((e) => (e.textContent ?? "").trim()).filter(Boolean).join(" · "))
      .catch(() => "");
    steps.push({ step, path, status: nav.status(), note: err ? `messaggio del Portale: ${shape(err).slice(0, 80)}` : undefined });
    log(`PASSO ${step} ${nav.status()} POST ${path}${err ? " (messaggio del Portale)" : ""}`);
    await snapshot(page, step);
    const after = await controls(page);
    return [...after].filter((c) => !before.has(c));
  };

  const masked = (h: string) => (isSafeLabel(h) || isSafeHeader(h) ? h : shape(h));

  /** Marca il controllo (select o input) che segue l'etichetta `label`; restituisce il suo tipo. */
  const markField = (page: Page, label: string) =>
    page
      .evaluate((lab) => {
        const norm = (t: string | null) => (t ?? "").replace(/\s+/g, " ").replace(/\(\*\)|:/g, "").trim().toLowerCase();
        const all = Array.from(document.querySelectorAll("body *"));
        document.querySelectorAll("[data-reglo-f]").forEach((e) => e.removeAttribute("data-reglo-f"));
        for (let i = 0; i < all.length; i++) {
          if (all[i].children.length !== 0 || norm(all[i].textContent) !== norm(lab)) continue;
          const c = all.slice(i + 1).find((e) => e.tagName === "SELECT" || (e.tagName === "INPUT" && ["text", ""].includes((e as HTMLInputElement).type)));
          if (!c || !(c as HTMLElement).getClientRects().length) continue;
          c.setAttribute("data-reglo-f", "1");
          const inp = c as HTMLInputElement;
          return { tag: c.tagName, readOnly: Boolean(inp.readOnly || inp.disabled) };
        }
        return null;
      }, label)
      .catch(() => null);

  /** Imposta un campo (tendina: voce per testo; testo: valore, anche se il calendario lo blocca). */
  const setField = async (page: Page, label: string, value: string, step: string) => {
    const f = await markField(page, label);
    if (!f) throw new Stop(`${step}: campo «${label}» non trovato`);
    const loc = page.locator("[data-reglo-f='1']").first();
    const navP = page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 3_000 }).catch(() => null);
    if (f.tag === "SELECT") {
      await loc.selectOption({ label: value }, { timeout: 5_000 }).catch((e: unknown) => {
        throw new Stop(`${step}: voce «${value}» non scelta in «${label}» (${e instanceof Error ? e.message.split("\n")[0] : "errore"})`);
      });
    } else if (f.readOnly) {
      await loc.evaluate((e, v) => {
        const i = e as HTMLInputElement;
        i.value = v;
        i.dispatchEvent(new Event("input", { bubbles: true }));
        i.dispatchEvent(new Event("change", { bubbles: true }));
      }, value);
    } else {
      await loc.fill(value, { timeout: 5_000 });
    }
    if (await navP) throw new Stop(`${step}: la scelta di «${label}» ha ricaricato la pagina: fermo`);
    log(`CAMPO ${label} = ${/data/i.test(label) ? value.replace(/\d/g, "9") : value}`);
  };

  /** Prima voce vera di una tendina (non «Selezionare»). */
  const firstOption = async (page: Page, label: string) => {
    if (!(await markField(page, label))) return null;
    return page
      .locator("[data-reglo-f='1']")
      .first()
      .evaluate((e) => {
        const o = Array.from((e as HTMLSelectElement).options ?? []).find((x) => x.value && !/selezionare/i.test(x.text));
        return o ? o.text.trim() : null;
      })
      .catch(() => null);
  };

  /**
   * «DETTAGLIO» di UNA seduta (24/12, ok di Tiziano): scelta della prima riga (radio «Sel.») e clic
   * sul bottone, solo se è un'azione di lettura (`DETAIL_SUBMIT`). Mai «Esporta».
   */
  const openDettaglio = async (page: Page, helpers: PortaleAfterLoginHelpers, origin: string, step: string) => {
    const radio = page.locator("table input[type=radio]:visible").first();
    if (!(await radio.count())) throw new Stop(`${step}: nessuna riga da scegliere`);
    await radio.check({ timeout: 5_000 });
    const info = await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll("input[type=submit], button, input[type=button]")).find((e) =>
        /^\s*dettaglio\s*$/i.test((e as HTMLInputElement).value || e.textContent || ""),
      ) as HTMLInputElement | undefined;
      if (!b) return null;
      b.setAttribute("data-reglo-det", "1");
      const f = b.form;
      return { name: b.name || "", type: b.type, action: f ? f.action : "", method: f ? (f.getAttribute("method") ?? "get").toLowerCase() : "", onclick: Boolean(b.getAttribute("onclick")) };
    });
    if (!info) throw new Stop(`${step}: bottone «DETTAGLIO» non trovato`);
    if (info.type !== "submit" || !DETAIL_SUBMIT.test(info.name))
      throw new Stop(`${step}: «DETTAGLIO» non è un'azione di lettura riconosciuta (nome ${info.name || "(vuoto)"}, tipo ${info.type}${info.onclick ? ", onclick" : ""}): fermo`);
    const action = new URL(info.action, page.url());
    if (action.origin !== origin || action.search || info.method !== "post") throw new Stop(`${step}: il form punta a ${action.pathname} (${info.method}): fermo`);
    if (!helpers.armSearch(action.href, info.name)) throw new Stop(`${step}: dettaglio non armato (${info.name})`);
    await pause();
    const navP = page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => null);
    await page.locator("[data-reglo-det='1']").first().click({ noWaitAfter: true });
    const nav = await navP;
    if (!nav) throw new Stop(`${step}: nessuna risposta al dettaglio`);
    await page.waitForLoadState("load").catch(() => null);
    await page.waitForTimeout(1200);
    await noteBlock(nav);
    const fw = await detectFirewallBlock(page, nav.status());
    if (fw) throw new Stop(`${step}: ${fw}`);
    if (nav.status() >= 400) throw new Stop(`${step}: risposta ${nav.status()}`);
    const err = await page
      .$$eval(".errorMessage, .actionError, .alert-danger, [role='alert']", (els) => els.map((e) => (e.textContent ?? "").trim()).filter(Boolean).join(" · "))
      .catch(() => "");
    if (err) throw new Stop(`${step}: messaggio del Portale: ${shape(err).slice(0, 120)}`);
    steps.push({ step, path: new URL(page.url()).pathname, status: nav.status() });
    log(`PASSO ${step} ${nav.status()} POST ${action.pathname} (${info.name})`);
  };

  /** Limite di giorni tra le date letto nell'ultimo messaggio del Portale. */
  let maxGiorni: number | null = null;
  /** Campi che il Portale dice obbligatori nel messaggio della pagina. */
  const requiredMissing = async (page: Page) => {
    const text = await page.evaluate(() => document.body?.innerText ?? "").catch(() => "");
    const lim = /non pu(?:ò|o') superare (\d+) giorni/i.exec(text);
    if (lim) maxGiorni = Math.max(1, Number(lim[1]));
    const out: string[] = [];
    for (const m of text.matchAll(/Il campo (.+?) (?:è|e') obbligatorio/gi)) out.push(m[1].replace(/['"]/g, "").trim());
    for (const m of text.matchAll(/I campi (.+?) sono obbligatori/gi))
      for (const x of m[1].matchAll(/''([^']+)''|"([^"]+)"/g)) out.push((x[1] ?? x[2]).trim());
    return [...new Set(out)];
  };

  /**
   * UNA ricerca su Situazione Candidati coi campi dati; se il Portale risponde solo «campo
   * obbligatorio», si compila con un valore ragionevole e si rilancia (max 2 volte, ok di Tiziano 24/12).
   */
  const searchSituazione = async (page: Page, helpers: PortaleAfterLoginHelpers, origin: string, campi: Record<string, string>, step: string) => {
    const valori = { ...campi };
    maxGiorni = null;
    for (let giro = 0; giro <= 2; giro++) {
      for (const [k, v] of Object.entries(valori)) await setField(page, k, v, step);
      await search(page, helpers, origin, PERCORSO_PATHS.situazione, PERCORSO_SEARCHES.situazione, giro ? `${step} (rilancio ${giro})` : step, { defaults: true });
      const mancanti = await requiredMissing(page);
      if (!mancanti.length) return;
      if (giro === 2) throw new Stop(`${step}: dopo 2 rilanci il Portale chiede ancora ${mancanti.join(", ")}`);
      for (const m of mancanti) {
        if (/data.*\(da\)/i.test(m)) valori[m] = ddmmyyyy(today);
        // «(a)»: +60 giorni, o entro il limite che il Portale ha scritto nel messaggio (GUIDA: 7).
        else if (/data.*\(a\)/i.test(m)) valori[m] = ddmmyyyy(new Date(today.getTime() + (maxGiorni ?? 60) * 86_400_000));
        else {
          const o = await firstOption(page, m);
          if (!o) throw new Stop(`${step}: campo obbligatorio «${m}» senza un valore ragionevole: fermo`);
          valori[m] = o;
        }
      }
      log(`OBBLIGATORI ${step}: ${mancanti.join(", ")} → compilati, rilancio`);
    }
  };

  /** Paginazione: solo lettura del DOM, nessun clic, solo numeri e parole del pager (cifre mascherate). */
  const measurePager = (page: Page) =>
    page.evaluate(() => {
          const tables = Array.from(document.querySelectorAll("table"));
          const rows = Math.max(0, ...tables.map((t) => t.querySelectorAll("tbody tr").length));
          const ctl = Array.from(document.querySelectorAll("a, button, input[type=button], input[type=submit], span, div, td"))
            .filter((e) => e.children.length === 0)
            .map((e) => ((e as HTMLInputElement).value || e.textContent || "").replace(/\s+/g, " ").trim())
            .filter((t) => t.length < 60);
          const words = ctl.filter((t) => /^(pagina|pag\.|successiv|precedent|prima|ultima|next|prev|»|«|›|‹|>>|<<)/i.test(t) || /\bdi \d+\b|risultat|record|elementi/i.test(t));
          const totals = words.map((t) => /(?:di|su)\s+(\d+)/i.exec(t)?.[1]).filter(Boolean).map(Number);
          const hidden = tables.reduce((n, t) => n + Array.from(t.querySelectorAll("tbody tr")).filter((r) => (r as HTMLElement).offsetParent === null).length, 0);
          return { rows, hiddenRows: hidden, pagerWords: words.map((w) => w.replace(/\d+/g, "9")).slice(0, 10), totals };
        });

  /** Tabelle della pagina: intestazioni (mascherate se non sono etichette), numero di righe, se il lettore le riconosce. */
  const measureTables = async (page: Page) => {
    const tables = ((await page.evaluate(TABLE_EXTRACTOR).catch(() => [])) ?? []) as PortaleTable[];
    return tables
      .filter((t) => t.headers.length)
      .map((t) => ({
        headers: t.headers.map(masked),
        rows: t.rows.length,
        candidati: parseCandidateSituation(t).length,
      }));
  };

  const op = async (firstPage: Page, helpers: PortaleAfterLoginHelpers): Promise<void> => {
    opts.onStart?.();
    // La scheda in uso: la prima, poi quella di SUPE (aperta qui e chiusa alla fine).
    // Ricognizione col browser unico (24/12): si riprende dalla scheda dove si era fermato il giro prima.
    const ultima = opts.only === "ricognizione" ? firstPage.context().pages().filter((x) => !x.isClosed()).pop() : undefined;
    let page = ultima ?? firstPage;
    let active = page;
    let supeTab: Page | null = null;
      const aClic = opts.only === "arrivo-situazione" || opts.only === "ricerca-situazione" || opts.only === "ricognizione";
      // Browser appena aperto: la pagina è vuota («about:blank»), l'origine viene dalla sessione.
      const origin = page.url().startsWith("http") ? new URL(page.url()).origin : opts.origin;
      if (!origin) throw new Error("Origine del Portale sconosciuta: fermo prima di qualsiasi richiesta.");
      // Ogni pagina del giro, anche nelle schede nuove: un 403/429 si annota (chi ha risposto).
      const onResponse = (r: Response) => {
        if (r.request().isNavigationRequest() && (r.status() === 403 || r.status() === 429)) void noteBlock(r);
      };
      page.context().on("response", onResponse);
      try {
        const p0Home = async (p: Page) => {
          const r = await p.goto(`${origin}${PUBLIC_HOME_PATH}`, { waitUntil: "domcontentloaded" });
          await p.waitForLoadState("load").catch(() => null);
          await noteBlock(r);
          const fw = await detectFirewallBlock(p, r?.status() ?? null);
          if (fw) throw new Stop(`1 home: ${fw}`);
          log("PASSO 1: home del Portale (inizio)");
        };
        const hasServizi = async (p: Page) => (await p.locator("a[href]:visible").filter({ hasText: exactText("Accesso ai servizi") }).count()) > 0;
        /** Bottone «HOME» dell'area riservata (in alto, nella home pubblica da loggati). */
        // Il bottone «HOME» del Portale vero è un'IMMAGINE (24/12 10:19): lo si riconosce dalla scritta,
        // dall'immagine (alt/title/file) o dalla posizione subito prima di «PROFILO». Si marca e si clicca.
        const markHome = (p: Page) =>
          p
            .evaluate(() => {
              const vis = (e: Element) => {
                const r = (e as HTMLElement).getBoundingClientRect();
                return r.width > 0 && r.height > 0;
              };
              const as = [...document.querySelectorAll("a[href]")].filter(vis);
              const sig = (a: Element) => {
                const img = a.querySelector("img");
                return [a.textContent ?? "", a.getAttribute("title") ?? "", img?.getAttribute("alt") ?? "", img?.getAttribute("title") ?? "", (img?.getAttribute("src") ?? "").split("/").pop() ?? ""]
                  .join(" ")
                  .toLowerCase();
              };
              const pick = (a: Element, how: string) => {
                a.setAttribute("data-reglo-home", "1");
                return how;
              };
              const byText = as.find((a) => /^\s*home\s*$/i.test(a.textContent ?? ""));
              if (byText) return pick(byText, "scritta");
              const byImg = as.find((a) => a.querySelector("img") && /(^|[^a-z])home/.test(sig(a)));
              if (byImg) return pick(byImg, "immagine");
              const i = as.findIndex((a) => /profilo/.test(sig(a)));
              if (i > 0) return pick(as[i - 1], "accanto a PROFILO");
              // Diagnosi senza dati: i soli nomi dei file immagine dei link visibili.
              return `nessuno; immagini dei link: ${as.map((a) => (a.querySelector("img")?.getAttribute("src") ?? "").split("/").pop()).filter(Boolean).slice(0, 15).join(", ")}`;
            })
            .catch(() => "nessuno");
        const homeButton = (p: Page) => p.locator("a[data-reglo-home='1']").first();
        /** Dalla home pubblica all'area riservata col bottone HOME, se il menu dei servizi non c'è già. */
        const toAreaRiservata = async (p: Page, step: string) => {
          if (await hasServizi(p)) return;
          // «HOME» solo nella home pubblica del Portale, mai dentro un'app (24/12).
          if (new URL(p.url()).pathname !== PUBLIC_HOME_PATH) throw new Stop(`${step}: «Accesso ai servizi» non c'è e non siamo nella home pubblica (${new URL(p.url()).pathname})`);
          const how = await markHome(p);
          log(`PASSO ${step}: bottone HOME riconosciuto da: ${how}`);
          const btn = homeButton(p);
          if (!(await btn.count())) throw new Stop(`${step}: né «Accesso ai servizi» né il bottone «HOME» nella pagina (${how})`);
          await pause();
          const resp = await clickAndWait(p, btn);
          await noteBlock(resp);
          const fw = await detectFirewallBlock(p, resp?.status() ?? null);
          if (fw) throw new Stop(`${step} HOME: ${fw}`);
          log(`PASSO ${step}: bottone HOME → ${new URL(p.url()).pathname}`);
          // HOME che porta a «/» (pagina bianca, niente menu) = sessione chiusa (24/12 mattina e 18:27).
          if (!(await hasServizi(p)) && new URL(p.url()).pathname === "/")
            throw new Stop(NIENTE_LOGIN ? `${step}: sessione non più attiva dopo «HOME» (nessun login automatico)` : `${step}: sessione scaduta (HOME → /)`);
          if (!(await hasServizi(p))) throw new Stop(`${step}: dopo «HOME» la voce «Accesso ai servizi» non c'è`);
        };
        /**
         * Clic su una voce che può aprire una scheda sua (target=_blank): si aggancia la scheda nuova
         * (waitForEvent("page")); altrimenti si resta nella stessa.
         */
        const clickMaybeNewTab = async (p: Page, voce: Locator) => {
          const newPageP = p.context().waitForEvent("page", { timeout: 10_000 }).catch(() => null);
          const navP = p.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 10_000 }).catch(() => null);
          await voce.click({ timeout: 15_000, noWaitAfter: true });
          const [np, nav] = await Promise.all([newPageP, navP]);
          const target = np ?? p;
          await target.waitForLoadState("domcontentloaded").catch(() => null);
          // Il passaggio SSO si invia da solo: si aspetta che la scheda si fermi.
          await target.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => null);
          await target.waitForTimeout(1_000);
          return { page: target, resp: np ? null : nav, nuova: Boolean(np) };
        };
        // Dopo il login il Portale può aprire la home pubblica (Tiziano, 24/12): si torna all'area
        // riservata col bottone HOME, a clic. Nessun indirizzo digitato.
        // Browser appena aperto su una sessione riusata: si parte dalla home del Portale (l'unico indirizzo ammesso, all'inizio).
        if (!page.url().startsWith(origin) && aClic) {
          await p0Home(page);
        }
        const giaInSupe = new URL(page.url()).pathname === PERCORSO_PATHS.supeMenu || new URL(page.url()).pathname === PERCORSO_PATHS.supeMenuHome;
        // Giri vecchi (non a clic): se la sessione è rimasta altrove (controllo, un'app), si riparte dalla home.
        if (!aClic && !(await hasServizi(page)) && new URL(page.url()).pathname !== PUBLIC_HOME_PATH) await p0Home(page);
        // Ricognizione: se la pagina è già una del Portale (non la home pubblica) si riparte da lì, senza HOME.
        const riprende = opts.only === "ricognizione" && page.url().startsWith(origin) && new URL(page.url()).pathname !== PUBLIC_HOME_PATH && new URL(page.url()).pathname !== "/";
        if (riprende) log(`PASSO 1: si riprende da ${new URL(page.url()).pathname}`);
        if (!riprende && (aClic ? !giaInSupe : true) && !(await hasServizi(page))) await toAreaRiservata(page, "1");

        /** Clic su una voce visibile col testo esatto; nessuna voce = stop (mai l'indirizzo a mano). */
        const clickVoce = async (p: Page, text: string, step: string) => {
          const voce = p.locator("a[href]:visible").filter({ hasText: exactText(text) }).first();
          if (!(await voce.count())) throw new Stop(`${step}: voce «${text}» non trovata`);
          const href = await voce.evaluate((a) => (a as HTMLAnchorElement).href).catch(() => "");
          if (!href || new URL(href).origin !== origin) throw new Stop(`${step}: voce «${text}» fuori dal Portale`);
          const resp = await clickAndWait(p, voce);
          await noteBlock(resp);
          const fw = await detectFirewallBlock(p, resp?.status() ?? null);
          if (fw) throw new Stop(`${step}: ${fw}`);
          return resp;
        };

        /** Menu → «Accesso ai servizi» → voce dell'app, CLICCANDO, come una persona. */
        const enterApp = async (p: Page, entry: string, landing: string | readonly string[], step: string) => {
          const entra = async () => {
            await toAreaRiservata(p, `${step} servizi`);
            await pause();
            await clickVoce(p, "Accesso ai servizi", `${step} servizi`);
            await pause();
            helpers.allowDispatch(1);
            try {
              await clickVoce(p, entry, step);
              await p.waitForTimeout(500);
            } finally {
              helpers.allowDispatch(0);
            }
          };
          await entra();
          if (await p.$("input[name='loginView.pin']")) {
            const pin = await helpers.submitPin(p);
            log(`PIN ${step} ${pin.outcome}`);
            if (!pin.ok) throw new Stop(`${step}: PIN ${pin.outcome}`);
            // Portale vero (Tiziano, 24/12): dopo il PIN si torna alla home; si rientra dal menu, una volta.
            if (new URL(p.url()).pathname === PUBLIC_HOME_PATH) {
              log(`DOPO PIN ${step}: home, si rientra da «Accesso ai servizi»`);
              await entra();
              if (await p.$("input[name='loginView.pin']")) throw new Stop(`${step}: il Portale chiede di nuovo il PIN`);
            }
          }
          if (new URL(p.url()).pathname === PUBLIC_HOME_PATH) throw new Stop(`${step}: app scadute (l'ingresso rimanda alla home pubblica)`);
          await expectAt(p, origin, landing, null, step);
        };

        // RICOGNIZIONE (piano 015, fase 0): solo clic su voci per etichetta, una cattura e una struttura
        // mascherate per schermata. Mai bottoni dai nomi di scrittura; la rete blocca comunque i POST.
        if (opts.only === "ricognizione") {
          const dir = opts.ricognizioneDir ?? opts.errorCaptureDir;
          if (!dir) throw new Stop("ricognizione: manca la cartella delle catture");
          // Browser unico: più giri nella stessa cartella, la numerazione continua (niente sovrascritture).
          const fsMod = await import("fs");
          fsMod.mkdirSync(dir, { recursive: true });
          let n = fsMod.readdirSync(dir).filter((f) => /^\d{2}-.*\.png$/.test(f)).length;
          let ricercheFatte = 0;
          const scatta = async (p: Page, voce: string) => {
            const name = `${String(n++).padStart(2, "0")}-${voce.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "pagina"}`;
            await enumColumns(p);
            const azioni = await azioniNelleRighe(p);
            await maskPageData(p, await learnNomi(p, opts.memo));
            const salvata = await captureError(p, dir, log, name);
            if (!salvata) {
              await unmaskPageData(p);
              throw new Stop(`cattura ${name}: nome dell'autoscuola ancora visibile dopo la copertura, niente salvato`);
            }
            await saveStructure(p, dir, name, azioni);
            await unmaskPageData(p);
          };
          // DIAGNOSI «seleziona-riga» (24/12 sera): impronte dei campi del modulo (nome → hash, mai il valore),
          // per vedere se ciò che parte al «Dettaglio» è uguale a ciò che c'era prima della maschera.
          const impronta = (p: Page) =>
            p.evaluate(() => {
              const f = (document.querySelector("[data-reglo-sel='1']") as HTMLInputElement | null)?.form ?? document.forms[0];
              if (!f) return {} as Record<string, string>;
              const h = (t: string) => {
                let x = 5381;
                for (let i = 0; i < t.length; i++) x = ((x * 33) ^ t.charCodeAt(i)) >>> 0;
                return x.toString(36);
              };
              const out: Record<string, string> = {};
              const seen: Record<string, number> = {};
              for (const [k, v] of new FormData(f).entries()) {
                const n = (seen[k] = (seen[k] ?? 0) + 1);
                out[n > 1 ? `${k}#${n}` : k] = h(String(v));
              }
              return out;
            });
          const confronta = (a: Record<string, string>, b: Record<string, string>) => {
            const nomi = Array.from(new Set([...Object.keys(a), ...Object.keys(b)]));
            const diversi = nomi.filter((k) => a[k] !== b[k]).map((k) => (k in a ? (k in b ? k : `${k}(sparito)`) : `${k}(nuovo)`));
            return diversi.length ? `DIVERSI ${diversi.length}/${nomi.length}: ${diversi.join(", ")}` : `UGUALI (${nomi.length} campi)`;
          };
          let primaDellaMaschera: Record<string, string> | null = null;
          const richiesteDiag: string[] = [];
          const suRichiesta = (r: import("@playwright/test").Request) => {
            richiesteDiag.push(`${r.method()} ${new URL(r.url()).pathname.split("/").slice(-2).join("/")} ${r.resourceType()} ${Date.now() % 100000}`);
          };
          await scatta(page, "partenza");
          // Prova a mano del 28/12: conteggio delle richieste e delle pagine/tab per il confronto col bot
          // (richieste extra, polling, frame). Contatore di giro, letto sulla ricerca prima di un eventuale 403.
          const t0giro = Date.now();
          const richiesteGiro = { tot: 0, tipi: {} as Record<string, number> };
          const contaReq = (r: import("@playwright/test").Request) => {
            richiesteGiro.tot++;
            const t = r.resourceType();
            richiesteGiro.tipi[t] = (richiesteGiro.tipi[t] ?? 0) + 1;
          };
          firstPage.context().on("request", contaReq);
          for (const voce of opts.clic ?? []) {
            const step = `R${n} «${voce}»`;
            // «area-riservata»: dall'app al menu dei servizi senza ripartire dalla home (HOME solo nella home pubblica).
            if (voce === "area-riservata") {
              await pause();
              await toAreaRiservata(page, step);
              log(`PASSO ${step} → ${new URL(page.url()).pathname}`);
              await scatta(page, "area-riservata");
              continue;
            }
            // «visualizza-tt2112» (via di Hiro/Tiziano, 28/12): UN SOLO clic su «Visualizza» di Prenotazione →
            // Gestione, con la riga già scelta. Si annota cosa apre (pagina, scheda, PDF, download). Un PDF si
            // misura solo in memoria (byte, pagine) e non tocca mai il disco; una pagina si cattura mascherata.
            if (voce === "visualizza-tt2112") {
              if (TT2112_VISUALIZZA_USATI >= 2) throw new Stop(`${step}: «Visualizza» del TT2112 già usato due volte: basta`);
              if (!new URL(page.url()).pathname.includes("/prenotazionePatente/")) throw new Stop(`${step}: non sono in Prenotazione → Gestione`);
              const b = page.locator('input[type=submit][value="Visualizza" i], button[type=submit]:text-is("Visualizza")').first();
              if (!(await b.count())) throw new Stop(`${step}: bottone «Visualizza» non trovato`);
              const nome = (await b.getAttribute("name")) ?? "";
              const azione = await b.evaluate((e) => (e as HTMLInputElement).form?.getAttribute("action") ?? "");
              if (!TT2112_VISUALIZZA.test(nome)) throw new Stop(`${step}: «Visualizza» ha un altro nome (${nome || "nessuno"}): non si clicca`);
              if (!helpers.armTt2112?.(azione || page.url(), nome)) throw new Stop(`${step}: «Visualizza» non armato`);
              TT2112_VISUALIZZA_USATI++;
              const ctxB = page.context();
              const note: string[] = [];
              const pdfInfo = (buf: Buffer) => {
                const t = buf.toString("latin1");
                const pagine = (t.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
                return `${buf.length} byte, inizia con %PDF: ${t.startsWith("%PDF") ? "sì" : "no"}, pagine ${pagine || "non contate"}`;
              };
              const suRisposta = async (r: Response) => {
                const ct = r.headers()["content-type"] ?? "";
                const cd = r.headers()["content-disposition"] ?? "";
                if (!r.request().isNavigationRequest() && !/pdf|octet/i.test(ct)) return;
                let extra = "";
                if (/pdf/i.test(ct)) extra = ` · PDF in memoria: ${await r.body().then(pdfInfo).catch(() => "corpo non leggibile")}`;
                note.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname} · ${ct.split(";")[0] || "senza tipo"}${cd ? ` · disposition ${cd.split(";")[0]}` : ""}${extra}`);
              };
              const suDownload = async (d: Download) => {
                const ext = (d.suggestedFilename().split(".").pop() ?? "").toLowerCase();
                try {
                  const st = await d.createReadStream();
                  const parti: Buffer[] = [];
                  for await (const c of st) parti.push(c as Buffer);
                  note.push(`download .${ext} · ${pdfInfo(Buffer.concat(parti))}`);
                } catch {
                  note.push(`download .${ext} · non letto`);
                }
                await d.delete().catch(() => null);
              };
              const suPagina = (np: Page) => np.on("download", suDownload);
              ctxB.on("response", suRisposta);
              ctxB.on("page", suPagina);
              page.on("download", suDownload);
              await pause();
              let opened: Awaited<ReturnType<typeof clickMaybeNewTab>> | null = null;
              try {
                opened = await clickMaybeNewTab(page, b);
              } catch (e) {
                note.push(`clic: ${e instanceof Error ? e.message.split("\n")[0].slice(0, 120) : "errore"}`);
              }
              await page.waitForTimeout(5_000);
              ctxB.off("response", suRisposta);
              ctxB.off("page", suPagina);
              page.off("download", suDownload);
              const dove = opened ? `${opened.nuova ? "scheda nuova " : ""}${new URL(opened.page.url()).pathname}` : "nessuna navigazione";
              log(`PASSO ${step} TT2112 → ${dove}`);
              for (const x of note) log(`TT2112 ${x}`);
              steps.push({ step, path: opened ? new URL(opened.page.url()).pathname : "", status: opened?.resp?.status() ?? null });
              if (opened) {
                const fw = await detectFirewallBlock(opened.page, opened.resp?.status() ?? null);
                if (fw) throw new Stop(`${step}: ${fw}`);
                // Una pagina HTML si cattura mascherata; il PDF no (resta solo il conto qui sopra).
                const ctHtml = await opened.page.evaluate(() => document.contentType).catch(() => "");
                if (/html/i.test(ctHtml)) {
                  page = opened.page;
                  active = opened.page;
                  await scatta(page, "tt2112-visualizza");
                } else log(`TT2112 contenuto ${ctHtml || "non HTML"}: nessuna cattura`);
              }
              continue;
            }
            // «genera-tt2112» (via di Tiziano, 28/12): UN SOLO clic su «Genera pdf TT2112» nel dettaglio aperto da
            // «Visualizza». Il PDF si salva SOLO nella cartella della ricognizione (600), mai nel log; nessun retry.
            if (voce === "genera-tt2112") {
              if (TT2112_GENERA_USATO) throw new Stop(`${step}: «Genera pdf TT2112» già usato: una volta sola`);
              const b = page.locator('input[type=submit][value="Genera pdf TT2112" i]').first();
              if (!(await b.count())) throw new Stop(`${step}: bottone «Genera pdf TT2112» non trovato`);
              const nome = (await b.getAttribute("name")) ?? "";
              const azione = await b.evaluate((e) => (e as HTMLInputElement).form?.getAttribute("action") ?? "");
              if (!TT2112_GENERA.test(nome)) throw new Stop(`${step}: il bottone ha un altro nome (${nome || "nessuno"}): non si clicca`);
              if (!helpers.armTt2112?.(azione || page.url(), nome)) throw new Stop(`${step}: «Genera pdf TT2112» non armato`);
              TT2112_GENERA_USATO = true;
              const fsP = await import("fs");
              const pathP = await import("path");
              const ctxB = page.context();
              const note: string[] = [];
              let salvato = false;
              const salva = (buf: Buffer, da: string) => {
                if (salvato || !buf.toString("latin1", 0, 5).startsWith("%PDF")) return;
                const f = pathP.join(dir, "tt2112.pdf");
                fsP.writeFileSync(f, buf, { mode: 0o600 });
                salvato = true;
                const pagine = (buf.toString("latin1").match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
                note.push(`PDF salvato (${da}): ${buf.length} byte, pagine ${pagine || "non contate"}`);
              };
              const suRisposta = async (r: Response) => {
                const ct = r.headers()["content-type"] ?? "";
                const cd = r.headers()["content-disposition"] ?? "";
                if (!r.request().isNavigationRequest() && !/pdf|octet/i.test(ct)) return;
                note.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname} · ${ct.split(";")[0] || "senza tipo"}${cd ? ` · disposition ${cd.split(";")[0]}` : ""}`);
                if (/pdf|octet/i.test(ct)) await r.body().then((b) => salva(b, "risposta")).catch(() => null);
              };
              const suDownload = async (d: Download) => {
                try {
                  const st = await d.createReadStream();
                  const parti: Buffer[] = [];
                  for await (const c of st) parti.push(c as Buffer);
                  salva(Buffer.concat(parti), `download .${(d.suggestedFilename().split(".").pop() ?? "").toLowerCase()}`);
                } catch {
                  note.push("download non letto");
                }
                await d.delete().catch(() => null);
              };
              const suPagina = (np: Page) => np.on("download", suDownload);
              ctxB.on("response", suRisposta);
              ctxB.on("page", suPagina);
              page.on("download", suDownload);
              await pause();
              let opened: Awaited<ReturnType<typeof clickMaybeNewTab>> | null = null;
              try {
                opened = await clickMaybeNewTab(page, b);
              } catch (e) {
                note.push(`clic: ${e instanceof Error ? e.message.split("\n")[0].slice(0, 120) : "errore"}`);
              }
              await page.waitForTimeout(8_000);
              ctxB.off("response", suRisposta);
              ctxB.off("page", suPagina);
              page.off("download", suDownload);
              log(`PASSO ${step} → ${opened ? `${opened.nuova ? "scheda nuova " : ""}${new URL(opened.page.url()).pathname}` : "nessuna navigazione"}; PDF ${salvato ? "salvato" : "NON arrivato"}`);
              for (const x of note) log(`TT2112 ${x}`);
              steps.push({ step, path: opened ? new URL(opened.page.url()).pathname : "", status: opened?.resp?.status() ?? null });
              if (opened) {
                const fw = await detectFirewallBlock(opened.page, opened.resp?.status() ?? null);
                if (fw) throw new Stop(`${step}: ${fw}`);
                const ct = await opened.page.evaluate(() => document.contentType).catch(() => "");
                if (/html/i.test(ct)) {
                  page = opened.page;
                  active = opened.page;
                  await scatta(page, "tt2112-dopo-genera");
                }
              }
              continue;
            }
            // «seleziona-riga»: spunta la casella «Sel.» di una riga a CASO (solo un clic locale, nessun invio).
            if (voce === "seleziona-riga") {
              await pause();
              const ok = await page.evaluate(() => {
                document.querySelectorAll("[data-reglo-sel]").forEach((e) => e.removeAttribute("data-reglo-sel"));
                const boxes = Array.from(document.querySelectorAll("table tbody td input[type=radio], table tbody td input[type=checkbox]")).filter(
                  (e) => (e as HTMLElement).getClientRects().length > 0 && !(e as HTMLInputElement).disabled,
                );
                if (!boxes.length) return 0;
                boxes[Math.floor(Math.random() * boxes.length)].setAttribute("data-reglo-sel", "1");
                return boxes.length;
              });
              if (!ok) throw new Stop(`${step}: nessuna riga selezionabile`);
              richiesteDiag.length = 0;
              page.on("request", suRichiesta);
              const t0 = Date.now();
              await page.locator("[data-reglo-sel='1']").first().check({ timeout: 10_000 });
              log(`PASSO ${step}: una riga a caso su ${ok}`);
              // Cattura dopo la selezione: si vede cosa compare (bottoni, pannelli) senza altri clic (24/12).
              await page.waitForTimeout(1_500);
              const info = await page.evaluate(() => {
                const r = document.querySelector("[data-reglo-sel='1']") as HTMLInputElement;
                const tutte = Array.from(document.querySelectorAll(`input[name="${r.name}"]`)) as HTMLInputElement[];
                const tr = r.closest("tr");
                const forma = (t: string) => t.replace(/[a-z]/gi, "x").replace(/[0-9]/g, "9");
                const pag = document.querySelector(".dataTables_paginate .current, .paginate_button.current, .pagelinks strong");
                const jq = (window as unknown as { jQuery?: { active?: number } }).jQuery;
                return {
                  posizione: `${tutte.indexOf(r) + 1}/${tutte.length}`,
                  rigaNelTbody: tr ? `${Array.from(tr.parentElement?.children ?? []).indexOf(tr) + 1}` : "?",
                  nomeRadio: r.name,
                  formaValore: forma(r.value),
                  spuntata: r.checked,
                  spuntateNelGruppo: tutte.filter((x) => x.checked).length,
                  onclick: (r.getAttribute("onclick") ?? "").match(/^\s*([\w.$]+)\s*\(/)?.[1] ?? (r.getAttribute("onclick") ? "altro" : "nessuno"),
                  stessoForm: tutte.every((x) => x.form === r.form),
                  formAzione: (r.form?.getAttribute("action") ?? "").split("/").pop()?.split("?")[0] ?? "",
                  paginaTabella: pag?.textContent?.trim() ?? "-",
                  readyState: document.readyState,
                  ajaxAttivi: jq?.active ?? "no-jquery",
                };
              });
              log(`DIAG ${step} riga: ${JSON.stringify(info)}`);
              primaDellaMaschera = await impronta(page);
              const tm = Date.now();
              await scatta(page, "riga-selezionata");
              let dopo = await impronta(page);
              // [VERO 28/12 11:58] Verbali Svolti: la maschera rimette le righe col loro HTML e la radio PERDE la
              // spunta (selectRowId «sparito», «Selezionare un elemento dall'elenco.» al Dettaglio). Si rispunta la
              // stessa riga (l'attributo data-reglo-sel resta nell'HTML): un clic locale, nessun invio.
              if (JSON.stringify(dopo) !== JSON.stringify(primaDellaMaschera)) {
                const ri = page.locator("[data-reglo-sel='1']").first();
                if (await ri.count()) {
                  await ri.check({ timeout: 10_000 });
                  dopo = await impronta(page);
                  log(`DIAG ${step} riga rispuntata dopo la maschera: ${confronta(primaDellaMaschera, dopo)}`);
                }
              }
              const readyDopo = await page.evaluate(() => `${document.readyState} ajax=${(window as unknown as { jQuery?: { active?: number } }).jQuery?.active ?? "-"}`);
              log(`DIAG ${step} modulo dopo maschera+ripristino: ${confronta(primaDellaMaschera, dopo)}; maschera a +${tm - t0} ms, durata ${Date.now() - tm} ms; ${readyDopo}`);
              log(`DIAG ${step} richieste dopo il clic sulla riga: ${richiesteDiag.length ? richiesteDiag.join(" | ") : "nessuna"}`);
              continue;
            }
            // «memo:<colonna>»: valore della colonna in una riga a CASO, tenuto solo in memoria (mai in log o file).
            // «memo:<col1>+<col2>»: più colonne della STESSA riga (Esercitazioni di Guida vuole Cognome e
            // Marca Operativa dello stesso candidato, 24/12 19:22).
            const mm = /^memo:(.+)$/i.exec(voce);
            if (mm) {
              if (!opts.memo) throw new Stop(`${step}: memoria non disponibile`);
              const cols = mm[1].split("+").map((c) => c.trim()).filter(Boolean);
              const v = await page.evaluate((cols) => {
                const t = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
                for (const tab of Array.from(document.querySelectorAll("table"))) {
                  const heads = Array.from(tab.querySelectorAll("th")).map(t).map((h) => h.toLowerCase());
                  const idx = cols.map((c) => heads.indexOf(c.toLowerCase()));
                  if (idx.some((i) => i < 0)) continue;
                  const rows = Array.from(tab.querySelectorAll("tbody tr"))
                    .map((r) => idx.map((i) => t(r.children[i] ?? null)))
                    .filter((vals) => vals.every(Boolean));
                  if (rows.length) return { v: rows[Math.floor(Math.random() * rows.length)], n: rows.length };
                }
                return null;
              }, cols);
              if (!v) throw new Stop(`${step}: colonna non trovata o vuota`);
              cols.forEach((c, k) => opts.memo!.set(c.toLowerCase(), v.v[k]));
              log(`PASSO ${step}: candidato A scelto a caso tra ${v.n} (valori solo in memoria)`);
              continue;
            }
            // «incolla:<etichetta>»: scrive nel campo il valore tenuto in memoria con lo stesso nome.
            // «incolla:<campo>=<nome in memoria>» quando il campo ha un'altra etichetta (Ricerca richieste:
            // «Marca Operativa/Protocollo Richiesta», 24/12).
            const im = /^incolla:(.+?)(?:=(.+))?$/i.exec(voce);
            if (im) {
              const v = opts.memo?.get((im[2] ?? im[1]).trim().toLowerCase());
              if (!v) throw new Stop(`${step}: nessun valore in memoria`);
              await pause();
              const ok = await page.evaluate((lab) => {
                const norm = (x: string | null) => (x ?? "").replace(/\s+/g, " ").trim().toLowerCase();
                document.querySelectorAll("[data-reglo-d]").forEach((e) => e.removeAttribute("data-reglo-d"));
                const all = Array.from(document.querySelectorAll("body *"));
                const i = all.findIndex((e) => e.children.length === 0 && norm(e.textContent) === norm(lab) && (e as HTMLElement).getClientRects().length > 0);
                const inp = i >= 0 ? all.slice(i + 1, i + 15).find((e) => e.matches("input[type=text]")) : null;
                if (!inp) return false;
                inp.setAttribute("data-reglo-d", "1");
                return true;
              }, im[1].trim());
              if (!ok) throw new Stop(`${step}: campo non trovato`);
              await page.locator("[data-reglo-d='1']").first().fill(v);
              log(`PASSO ${step}: valore del candidato A scritto (non mostrato)`);
              continue;
            }
            // «scrivi:<etichetta>=<valore>»: scrive un valore LETTERALE in un campo di testo (prova a mano del
            // 28/12: Marca Operativa cercata «a mano come una persona»). Il valore non va mai nel log.
            const wm = /^scrivi:(.+?)=(.*)$/i.exec(voce);
            if (wm) {
              await pause();
              const ok = await page.evaluate((lab) => {
                const norm = (x: string | null) => (x ?? "").replace(/\s+/g, " ").trim().toLowerCase();
                document.querySelectorAll("[data-reglo-d]").forEach((e) => e.removeAttribute("data-reglo-d"));
                const all = Array.from(document.querySelectorAll("body *"));
                const i = all.findIndex((e) => e.children.length === 0 && norm(e.textContent) === norm(lab) && (e as HTMLElement).getClientRects().length > 0);
                const inp = i >= 0 ? all.slice(i + 1, i + 15).find((e) => e.matches("input[type=text], input:not([type])")) : null;
                if (!inp) return false;
                inp.setAttribute("data-reglo-d", "1");
                return true;
              }, wm[1].trim());
              if (!ok) throw new Stop(`${step}: campo «${wm[1].trim()}» non trovato`);
              await scriviUmano(page, page.locator("[data-reglo-d='1']").first(), wm[2]);
              log(`PASSO ${step}: valore scritto (non mostrato)`);
              continue;
            }
            // «spunta:<etichetta>»: spunta una casella-filtro per etichetta (prova a mano del 28/12:
            // «Estensione Ricerca Unita' Contabile Non 98»). Solo clic locale, nessun invio.
            const km = /^spunta:(.+)$/i.exec(voce);
            if (km) {
              await pause();
              const ok = await page.evaluate((lab) => {
                const norm = (x: string | null | undefined) => (x ?? "").replace(/\s+/g, " ").trim().toLowerCase();
                document.querySelectorAll("[data-reglo-k]").forEach((e) => e.removeAttribute("data-reglo-k"));
                const want = norm(lab);
                const boxes = Array.from(document.querySelectorAll("input[type=checkbox]")).filter(
                  (e) => (e as HTMLElement).getClientRects().length > 0 && !(e as HTMLInputElement).disabled,
                ) as HTMLInputElement[];
                // L'etichetta della casella può stare: in un <label for>, in un <label> che l'avvolge, nella
                // stessa cella/riga, o nel testo subito prima/dopo (sul vero il testo è DOPO l'input).
                const etichette = (box: HTMLInputElement) => {
                  const out: string[] = [];
                  const id = box.getAttribute("id");
                  if (id) {
                    const l = document.querySelector(`label[for="${CSS.escape(id)}"]`);
                    if (l) out.push(norm(l.textContent));
                  }
                  const wrap = box.closest("label");
                  if (wrap) out.push(norm(wrap.textContent));
                  const sib = (n: ChildNode | null) => (n && (n.nodeType === Node.TEXT_NODE ? norm(n.textContent) : norm((n as HTMLElement).textContent))) || "";
                  out.push(sib(box.nextSibling), sib(box.previousSibling));
                  const cell = box.closest("td, th, li, p, div, span");
                  if (cell) out.push(norm(cell.textContent));
                  return out.filter(Boolean);
                };
                const box = boxes.find((b) => etichette(b).some((t) => t === want || t.includes(want)));
                if (!box) return false;
                box.setAttribute("data-reglo-k", "1");
                return true;
              }, km[1].trim());
              if (!ok) throw new Stop(`${step}: casella «${km[1].trim()}» non trovata`);
              await page.locator("[data-reglo-k='1']").first().check({ timeout: 10_000 });
              log(`PASSO ${step}: casella spuntata`);
              continue;
            }
            // «indirizzo:<etichetta>»: legge href/onclick del link SENZA cliccarlo. Nel log solo il percorso e i
            // NOMI dei parametri, mai i valori (possono essere codici del candidato). Tiziano, 24/12.
            const am = /^indirizzo:(.+)$/i.exec(voce);
            if (am) {
              const info = await page.evaluate((lab) => {
                const norm = (x: string | null | undefined) => String(x ?? "").replace(/\s+/g, " ").trim().toLowerCase();
                const els = Array.from(document.querySelectorAll("a, button, input[type=button], input[type=image], img"));
                const e = els.find((x) => [x.getAttribute("alt"), x.getAttribute("title"), (x as HTMLInputElement).value, x.textContent].map(norm).includes(norm(lab)));
                if (!e) return null;
                const a = (e.closest("a") ?? e) as HTMLElement;
                return { tag: a.tagName.toLowerCase(), href: a.getAttribute("href") ?? "", onclick: a.getAttribute("onclick") ?? "", target: a.getAttribute("target") ?? "" };
              }, am[1].trim());
              if (!info) throw new Stop(`${step} «${voce}»: non trovata`);
              const descr = (h: string) => {
                if (!h) return "(nessuno)";
                if (/^javascript:/i.test(h)) return `javascript: ${h.slice(11).replace(/'[^']*'|"[^"]*"/g, "'…'").replace(/\d+/g, "9").slice(0, 160)}`;
                try {
                  const u = new URL(h, page.url());
                  const nomi = [...new Set([...u.searchParams.keys()])];
                  return `${u.origin === new URL(page.url()).origin ? "" : u.origin}${u.pathname}${nomi.length ? ` ?parametri: ${nomi.join(", ")}` : ""}`;
                } catch {
                  return "(non leggibile)";
                }
              };
              const oc = info.onclick ? info.onclick.replace(/'[^']*'|"[^"]*"/g, "'…'").replace(/\d+/g, "9").slice(0, 160) : "(nessuno)";
              log(`PASSO ${step} «${voce}»: NON cliccato. <${info.tag}> href=${descr(info.href)} · onclick=${oc}${info.target ? ` · target=${info.target}` : ""}`);
              continue;
            }
            // «scegli:<etichetta>=<voce>» o «=#N»: sceglie una voce nella tendina dopo l'etichetta (filtri di ricerca).
            const sm = /^scegli:(.+)=(.+)$/i.exec(voce);
            if (sm) {
              await pause();
              const r = await page.evaluate(
                ({ lab, val }) => {
                  const norm = (x: string | null) => (x ?? "").replace(/\s+/g, " ").trim().toLowerCase();
                  const all = Array.from(document.querySelectorAll("body *"));
                  const i = all.findIndex((e) => e.children.length === 0 && norm(e.textContent) === norm(lab) && (e as HTMLElement).getClientRects().length > 0);
                  const sel = i >= 0 ? (all.slice(i + 1, i + 15).find((e) => e.tagName === "SELECT") as HTMLSelectElement | undefined) : undefined;
                  if (!sel) return { ok: false, why: "tendina non trovata" };
                  const opts = Array.from(sel.options);
                  const n = /^#(\d+)$/.exec(val);
                  const o = n ? opts[Number(n[1]) - 1] : opts.find((x) => norm(x.text) === norm(val));
                  if (!o) return { ok: false, why: "voce non trovata" };
                  sel.value = o.value;
                  sel.dispatchEvent(new Event("change", { bubbles: true }));
                  return { ok: true, why: o.text.trim() };
                },
                { lab: sm[1].trim(), val: sm[2].trim() },
              );
              if (!r.ok) throw new Stop(`${step} «${voce}»: ${r.why}`);
              log(`PASSO ${step} «${voce}» scelta: ${maskPersonalText(r.why)}`);
              continue;
            }
            // «data:<etichetta>=<giorni da oggi>»: compila un campo data (solo type=date), senza clic.
            const dm = /^data:(.+)=(-?\d+)$/i.exec(voce);
            if (dm) {
              await pause();
              const d = new Date(Date.now() + Number(dm[2]) * 86_400_000);
              const iso = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(d);
              const ok = await page.evaluate(
                ({ lab }) => {
                  const norm = (t: string | null) => (t ?? "").replace(/\s+/g, " ").trim().toLowerCase();
                  document.querySelectorAll("[data-reglo-d]").forEach((e) => e.removeAttribute("data-reglo-d"));
                  const all = Array.from(document.querySelectorAll("body *"));
                  const i = all.findIndex((e) => e.children.length === 0 && norm(e.textContent) === norm(lab) && (e as HTMLElement).getClientRects().length > 0);
                  if (i < 0) return false;
                  const inp = all.slice(i + 1, i + 15).find((e) => e.matches("input[type=date], input[type=text]"));
                  if (!inp) return false;
                  inp.setAttribute("data-reglo-d", (inp as HTMLInputElement).type === "date" ? "1" : "2");
                  return true;
                },
                { lab: dm[1].trim() },
              );
              if (!ok) throw new Stop(`${step}: campo data non trovato`);
              const [y, mo, dd] = iso.split("-");
              const isDate = (await page.locator("[data-reglo-d='1']").count()) > 0;
              await page.locator("[data-reglo-d]").first().fill(isDate ? iso : `${dd}/${mo}/${y}`);
              log(`PASSO ${step} compilato`);
              continue;
            }
            // Voci speciali: «X» chiude la finestra aperta; «link-in-tabella» = primo link dentro una cella;
            // «ricerca:Avvia Ricerca» = l'UNICO bottone di ricerca ammesso (via di Tiziano, 24/12), una volta.
            const ricerca = /^ricerca:/i.test(voce);
            const nth = /#(\d)$/.exec(voce);
            const etichetta = (ricerca ? voce.replace(/^ricerca:/i, "").trim() : voce).replace(/#\d$/, "").trim();
            if (ricerca && !READ_SUBMIT_LABELS.includes(etichetta.toLowerCase())) throw new Stop(`${step}: ricerca non ammessa`);
            // Prova a mano del 28/12: due «Ricerca» nello stesso giro (senza casella, poi con «Non 98»). Tetto a 2.
            if (ricerca && ricercheFatte++ >= 2) throw new Stop(`${step}: massimo due ricerche per giro`);
            if (ricerca) {
              // Ricerche e dettagli Struts: solo nomi da lettura (Read…_paging o un dettaglio ammesso).
              const nome = await page.locator(`input[type=submit][value="${etichetta}" i], button[type=submit]`).first().getAttribute("name").catch(() => null);
              if (nome && !SEARCH_SUBMIT.test(nome) && !DETAIL_SUBMIT.test(nome) && !DETTAGLI_SENZA_RIAVVIO.test(nome) && /^action:/.test(nome)) throw new Stop(`${step}: bottone ${nome} non è una lettura ammessa`);
              if (primaDellaMaschera && /dettaglio/i.test(etichetta)) {
                const ora = await impronta(page);
                const spunta = await page.evaluate(() => {
                  const r = document.querySelector("[data-reglo-sel='1']") as HTMLInputElement | null;
                  return r ? `spuntata=${r.checked} nelGruppo=${(Array.from(document.querySelectorAll(`input[name="${r.name}"]`)) as HTMLInputElement[]).filter((x) => x.checked).length}` : "riga non più nella pagina";
                });
                log(`DIAG ${step} modulo al clic vs prima della maschera: ${confronta(primaDellaMaschera, ora)}; ${spunta}`);
                log(`DIAG ${step} richieste tra la riga e il clic: ${richiesteDiag.length ? richiesteDiag.join(" | ") : "nessuna"}`);
                const atteso = ora;
                page.once("request", (r) => {
                  if (r.method() !== "POST") return log(`DIAG ${step} prima richiesta al clic: ${r.method()}`);
                  const corpo = new URLSearchParams(r.postData() ?? "");
                  const h = (t: string) => {
                    let x = 5381;
                    for (let i = 0; i < t.length; i++) x = ((x * 33) ^ t.charCodeAt(i)) >>> 0;
                    return x.toString(36);
                  };
                  const inviato: Record<string, string> = {};
                  const seen: Record<string, number> = {};
                  for (const [k, v] of corpo.entries()) {
                    if (k.startsWith("action:")) continue;
                    const n = (seen[k] = (seen[k] ?? 0) + 1);
                    inviato[n > 1 ? `${k}#${n}` : k] = h(v);
                  }
                  log(`DIAG ${step} POST inviato vs modulo al clic: ${confronta(atteso, inviato)}; vs prima della maschera: ${confronta(primaDellaMaschera!, inviato)}`);
                });
              }
            }
            const found = await page.evaluate(
              ({ voce, ricerca, quale, wordsSrc, hrefSrc }) => {
                const words = new RegExp(wordsSrc, "i");
                const badHref = new RegExp(hrefSrc, "i");
                const norm = (t: string | null) => (t ?? "").replace(/\s+/g, " ").trim().toLowerCase();
                const vis = (e: Element) => (e as HTMLElement).getClientRects().length > 0;
                document.querySelectorAll("[data-reglo-r]").forEach((e) => e.removeAttribute("data-reglo-r"));
                const els = Array.from(document.querySelectorAll("a, button, input[type=button], input[type=submit], [role=button]")).filter(vis);
                // Il primo tra valore, testo, alt dell'immagine e title che NON sia vuoto dopo aver tolto gli spazi
                // (24/12: «Dettaglio Prenotazione» è un link con solo spazi e un'immagine).
                const label = (e: Element) =>
                  norm(
                    [(e as HTMLInputElement).value, e.textContent, e.querySelector("img")?.getAttribute("alt"), e.getAttribute("title")]
                      .map((x) => String(x ?? "").replace(/\s+/g, " ").trim())
                      .find(Boolean) ?? "",
                  );
                if (voce === "X") {
                  const closers = Array.from(
                    document.querySelectorAll("button.close, button.btn-close, [data-dismiss=modal], [data-bs-dismiss=modal], [aria-label*=hiud i], [aria-label*=lose i]"),
                  ).filter(vis);
                  const x = closers[0] ?? els.find((e) => /^[×✕x]$/i.test(label(e)));
                  if (!x) return { ok: false, why: "nessuna finestra da chiudere" };
                  x.setAttribute("data-reglo-r", "1");
                  return { ok: true, why: "chiudi" };
                }
                if (voce === "link-in-tabella") {
                  const cells = Array.from(document.querySelectorAll("table tbody td *")).filter(vis);
                  const a = (cells.find((e) => e.matches("a, button, [role=button], [role=link]")) ??
                    cells.find((e) => e.children.length === 0 && getComputedStyle(e).cursor === "pointer")) as HTMLAnchorElement | undefined;
                  if (!a) return { ok: false, why: "nessun link nella tabella" };
                  const h = a.getAttribute("href") ?? "";
                  if (/^javascript:/i.test(h) || badHref.test(h) || (a as unknown as HTMLInputElement).type === "submit" || words.test(norm(a.textContent)))
                    return { ok: false, why: "elemento della tabella che può scrivere: non si clicca" };
                  a.setAttribute("data-reglo-r", "1");
                  return { ok: true, why: "link" };
                }
                let hits = els.filter((e) => label(e) === norm(voce));
                if (!hits.length) {
                  // Tessere col titolo e una descrizione: testo esatto in un elemento interno, poi il cliccabile che lo contiene.
                  const leaves = Array.from(document.querySelectorAll("body *")).filter((e) => e.children.length === 0 && norm(e.textContent) === norm(voce) && vis(e));
                  hits = leaves.map((e) => e.closest("a, button, [role=button]")).filter((e): e is Element => Boolean(e));
                  if (!hits.length) {
                    // Tessere fatte di div cliccabili (Portale dei pagamenti): il primo antenato con la manina.
                    hits = leaves
                      .map((e) => {
                        for (let c: Element | null = e, k = 0; c && k < 5; c = c.parentElement, k++) if (getComputedStyle(c).cursor === "pointer") return c;
                        return null;
                      })
                      .filter((e): e is Element => Boolean(e));
                  }
                }
                if (hits.length < quale) return { ok: false, why: hits.length ? `trovata solo ${hits.length} volte` : "non trovata" };
                const e = hits[quale - 1];
                const isLink = e.tagName === "A";
                const href = isLink ? (e as HTMLAnchorElement).getAttribute("href") ?? "" : "";
                if (!isLink && words.test(label(e))) return { ok: false, why: "bottone di scrittura: non si clicca" };
                if (isLink && (/^javascript:/i.test(href) || badHref.test(href))) return { ok: false, why: `link che può scrivere (${href.split("?")[0].split("/").pop()}): non si clicca` };
                if (!isLink && !ricerca && (e as HTMLInputElement).type === "submit") return { ok: false, why: "bottone che invia un modulo: non si clicca in ricognizione" };
                // Link fatto solo di un'immagine (logo «Il portale dell'Automobilista»): si clicca l'immagine,
                // il link vuoto non riceve il clic (24/12, timeout di 15 s).
                const img = isLink && !(e.textContent ?? "").trim() ? e.querySelector("img") : null;
                (img ?? e).setAttribute("data-reglo-r", "1");
                const sub = e as HTMLInputElement;
                return { ok: true, why: isLink ? "link" : e.tagName.toLowerCase(), nome: sub.name || "", azione: sub.form?.getAttribute("action") ?? "" };
              },
              {
                voce: etichetta,
                ricerca,
                quale: nth ? Number(nth[1]) : 1,
                wordsSrc: "\\b(conferm\\w*|invia|inoltr\\w*|paga|pagare|genera\\w*|salva|elimin\\w*|cancell\\w*|annull\\w*|stampa|prenota|aggiungi)\\b",
                hrefSrc: "(execute|conferm|salva|invia|inoltr|genera|elimin|cancell|delete|save|annulla(?!ti))",
              },
            );
            if (!found.ok) throw new Stop(`${step}: ${found.why}`);
            await pause();
            const pathPrima = new URL(page.url()).pathname;
            helpers.allowDispatch(1);
            if (ricerca) {
              const f = found as { nome?: string; azione?: string };
              if (f.nome && (SEARCH_SUBMIT.test(f.nome) || DETAIL_SUBMIT.test(f.nome))) {
                // Modulo Struts (SUPE): POST di ricerca armato per nome, come in Situazione Candidati.
                if (!helpers.armSearch(f.azione || page.url(), f.nome)) throw new Stop(`${step}: ricerca non armata (${f.nome})`);
              } else {
                if (!helpers.armReadPost) throw new Stop(`${step}: ricerca non armabile`);
                helpers.armReadPost();
              }
            }
            // Prova a mano del 28/12: per il confronto col bot si annota la richiesta di ricerca (metodo,
            // percorso, NOMI dei campi, intestazioni scelte). Mai valori, mai Cookie/Authorization.
            const diagReq = ricerca
              ? page.waitForRequest((r) => r.method() === "POST" && r.isNavigationRequest(), { timeout: 20_000 }).catch(() => null)
              : null;
            let opened: Awaited<ReturnType<typeof clickMaybeNewTab>>;
            try {
              opened = await clickMaybeNewTab(page, page.locator("[data-reglo-r='1']").first());
              if (ricerca) await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => null);
              else await page.waitForTimeout(800);
            } finally {
              helpers.allowDispatch(0);
            }
            if (opened.nuova) {
              if (supeTab) await supeTab.close().catch(() => null);
              supeTab = opened.page;
            }
            page = opened.page;
            active = opened.page;
            await noteBlock(opened.resp);
            if (diagReq) {
              const rq = await diagReq;
              if (rq) {
                const mostra = ["user-agent", "sec-ch-ua", "sec-ch-ua-mobile", "sec-ch-ua-platform", "accept", "accept-language", "accept-encoding", "content-type", "referer", "origin", "sec-fetch-site", "sec-fetch-mode", "sec-fetch-dest", "sec-fetch-user", "upgrade-insecure-requests", "x-requested-with", "cache-control"];
                const h = await rq.allHeaders().catch(() => rq.headers());
                const corpo = new URLSearchParams(rq.postData() ?? "");
                const campi: string[] = [];
                const seen: Record<string, number> = {};
                for (const [k] of corpo.entries()) {
                  const n = (seen[k] = (seen[k] ?? 0) + 1);
                  campi.push(n > 1 ? `${k}#${n}` : k);
                }
                log(`DIAG ${step} invio: POST ${new URL(rq.url()).pathname} · stato ${opened.resp?.status() ?? "?"}`);
                log(`DIAG ${step} campi (solo nomi, ${campi.length}): ${campi.join(", ") || "(nessuno)"}`);
                for (const k of mostra) if (k in h) log(`DIAG ${step} intestazione ${k}: ${String(h[k]).slice(0, 200)}`);
              }
              const pagineAperte = page.context().pages().filter((p) => !p.isClosed()).length;
              log(`DIAG ${step} contesto: ${pagineAperte} pagine/tab, ${richiesteGiro.tot} richieste dall'inizio del giro (${Object.entries(richiesteGiro.tipi).map(([k, v]) => `${k}:${v}`).join(", ") || "-"}), ${Math.round((Date.now() - t0giro) / 1000)} s dall'inizio del giro`);
            }
            const fw = await detectFirewallBlock(page, opened.resp?.status() ?? null);
            if (fw) throw new Stop(`${step}: ${fw}`);
            // Sessione scaduta mentre il browser era fermo: il Portale riporta al login o alla pagina iniziale.
            if ((await page.$("input[type=password]:not([name='loginView.pin']):visible")) || new URL(page.url()).pathname === "/") throw new Stop(NIENTE_LOGIN ? `${step}: sessione non più attiva (nessun login automatico)` : `${step}: sessione scaduta`);
            // Pagina SSO: il modulo del PIN può comparire dopo il caricamento (Richiesta patenti, 24/12).
            if (/\/SSO\//.test(new URL(page.url()).pathname)) await page.waitForSelector("input[name='loginView.pin']", { timeout: 6_000 }).catch(() => null);
            if (await page.$("input[name='loginView.pin']")) {
              const pin = await helpers.submitPin(page);
              log(`PIN ${step} ${pin.outcome}`);
              if (!pin.ok) throw new Stop(`${step}: PIN ${pin.outcome}`);
            }
            const err = await page
              .$$eval(".errorMessage, .actionError, .alert-danger, [role='alert'], .swal2-popup .swal2-title, .swal2-popup .swal2-html-container, .invalid-feedback", (els) => els.filter((e) => (e as HTMLElement).getClientRects().length > 0).map((e) => (e.textContent ?? "").trim()).filter(Boolean).join(" · "))
              .catch(() => "");
            log(`PASSO ${step} → ${opened.nuova ? "scheda nuova " : ""}${new URL(page.url()).pathname}${err ? " (messaggio del Portale)" : ""}`);
            steps.push({ step, path: new URL(page.url()).pathname, status: opened.resp?.status() ?? null });
            // Pagina nuova (indirizzo cambiato o scheda nuova): pausa più lunga prima del passo seguente.
            if (opened.nuova || new URL(page.url()).pathname !== pathPrima) await pauseAfterLoad();
            await scatta(page, voce);
            // Esiti NORMALI del Portale (Tiziano, 28/12): «Nessun elemento presente in archivio» e «unità
            // contabile … deve essere 98» non sono errori. Si annotano e il giro continua (per fare la
            // seconda ricerca con la casella); ogni altro messaggio ferma il giro.
            const esitoNormale = /nessun elemento presente in archivio|non (è|e') presente nessun dato in archivio|unita'? contabile della marca operativa ricercata deve essere 98/i;
            if (err && esitoNormale.test(err)) log(`PASSO ${step} esito NORMALE del Portale: ${maskPersonalText(err).slice(0, 160)}`);
            else if (err) throw new Stop(`${step}: messaggio del Portale: ${maskPersonalText(err).slice(0, 160)}`);
          }
          outcome = "completo";
          return;
        }

        // Giro del 24/12 (a clic): già nel menu di SUPE → «Situazione Candidati» a sinistra; altrimenti
        // area riservata → «Accesso ai servizi» → «Sistema Unico Prenotazione Esame» (PIN se lo chiede).
        // Richiesta patenti si salta: senza «HOME» nelle app e senza indirizzi digitati non se ne esce.
        if (aClic) {
          if (!giaInSupe) await enterApp(page, "Sistema Unico Prenotazione Esame", [PERCORSO_PATHS.supeMenu, PERCORSO_PATHS.supeMenuHome], "3 SUPE");
          steps.push({ step: "3 SUPE menu", path: new URL(page.url()).pathname, status: null, note: giaInSupe ? "già nel menu di SUPE" : undefined });
          log(`PASSO 3 SUPE menu${giaInSupe ? " (già lì)" : ""}`);
          await openLink(page, origin, PERCORSO_PATHS.situazione, "5 situazione candidati");
          const q = new URL(page.url()).searchParams.get("pageStatus");
          const tables = await measureTables(page);
          const labels = await page
            .$$eval("label, th, legend, h1, h2, h3", (els) => els.map((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim()).filter(Boolean))
            .catch(() => [] as string[]);
          const intestazioni = [...new Set(labels)].slice(0, 60).map(masked);
          log(`ARRIVO Situazione Candidati: pageStatus=${q ?? "(assente)"}`);
          if (opts.only === "arrivo-situazione" && opts.errorCaptureDir) await captureError(page, opts.errorCaptureDir, log, "situazione");
          steps.push({ step: "5 intestazioni", path: PERCORSO_PATHS.situazione, status: null, note: JSON.stringify({ pageStatus: q, intestazioni, tabelle: tables }) });
          if (opts.only === "ricerca-situazione") {
            // Ricerche del 24/12 (ok di Tiziano): una per Tipo Esame, date da oggi a +60 giorni.
            const base: Record<string, string> = {
              ...(opts.filtriSituazione ?? {}),
              "Data Sess. (da)": ddmmyyyy(today),
              // GUIDA: il Portale accetta al massimo 7 giorni (24/12 11:04).
              "Data Sess. (a)": ddmmyyyy(new Date(today.getTime() + (opts.dettaglio ? 7 : 60) * 86_400_000)),
            };
            let righe = 0;
            for (const tipo of opts.tipiEsame ?? [null]) {
              // Con il dettaglio: si cerca il tipo dopo solo se quello prima non ha righe.
              if (opts.dettaglio && righe > 0) break;
              const nome = tipo ? `5 ricerca ${tipo}` : "5 ricerca";
              await searchSituazione(page, helpers, origin, tipo ? { ...base, "Tipo Esame": tipo } : base, nome);
              const tabelle = await measureTables(page);
              const pager = await measurePager(page).catch(() => null);
              log(`RICERCA ${tipo ?? ""} fatta: ${tabelle.length} tabelle con intestazioni`);
              steps.push({ step: `${nome} tabella`, path: PERCORSO_PATHS.situazione, status: null, note: JSON.stringify({ tabelle, pager }) });
              if (opts.errorCaptureDir) {
                await maskPageData(page);
                await captureError(page, opts.errorCaptureDir, log, tipo ? `ricerca-${tipo.toLowerCase()}` : "ricerca");
                await unmaskPageData(page);
              }
              righe = Math.max(0, ...tabelle.map((t) => t.rows));
            }
            if (opts.dettaglio) {
              if (!righe) throw new Stop("6 dettaglio: nessuna seduta nei risultati, niente da aprire");
              await openDettaglio(page, helpers, origin, "6 dettaglio");
              const tabelle = await measureTables(page);
              const pager = await measurePager(page).catch(() => null);
              log(`DETTAGLIO aperto: ${tabelle.length} tabelle con intestazioni`);
              steps.push({ step: "6 dettaglio tabella", path: new URL(page.url()).pathname, status: null, note: JSON.stringify({ tabelle, pager }) });
              if (opts.errorCaptureDir) {
                await maskPageData(page);
                await captureError(page, opts.errorCaptureDir, log, "dettaglio");
                await unmaskPageData(page);
              }
            }
          }
          outcome = "completo";
          return;
        }
        const solo = opts.only === "situazione";
        // «sedute-situazione» (giro delle 9:30): sedute + Situazione candidati, poi stop (niente pren. candidato, verbali).
        const fermaDopo5 = Boolean(opts.only);
        // 2. Richiesta patenti (col PIN). Due arrivi possibili: `index.jsp` («non disponibile») o il menu dell'app.
        await enterApp(page, "Richiesta patenti", [PERCORSO_PATHS.patentiHome, PERCORSO_PATHS.patentiMenu], "2 Richiesta patenti");
        const down = UNAVAILABLE.test(await page.evaluate(() => document.body?.innerText ?? "").catch(() => ""));
        steps.push({ step: "2 Richiesta patenti", path: new URL(page.url()).pathname, status: null, note: down ? "non disponibile: saltata" : undefined });
        log(`PASSO 2 Richiesta patenti${down ? " (non disponibile: saltata)" : ""}`);
        await snapshot(page, "2 Richiesta patenti");
        if (down) {
          // La pagina vera «Richiesta patenti non disponibile» non è documentata nelle ricognizioni: non si sa
          // se abbia «HOME» o la voce di SUPE (la sola pagina «non disponibile» vista, quella di SUPE del 25/12,
          // non ha nessun link del Portale). Niente link inventati: SUPE si salta e il giro chiude qui.
          // Da ricognire sul vero: i link di questa pagina (Tiziano, 25/12).
          steps.push({ step: "3 SUPE", path: new URL(page.url()).pathname, status: null, note: "saltata: Richiesta patenti non disponibile («HOME» da ricognire)" });
          log("PASSO 3 SUPE saltata (Richiesta patenti non disponibile, «HOME» da ricognire)");
          outcome = "completo";
          return;
        }

        // 3. SUPE come Tiziano, senza indirizzi a mano: dal menu di Richiesta patenti
        //    (a) «Sistema Unico Prenotazione Esame» se c'è (scheda sua agganciata), altrimenti
        //    (b) «HOME» → home pubblica → «HOME» dell'area riservata → «Accesso ai servizi» → SUPE.
        const SUPE_VOCE = "Sistema Unico Prenotazione Esame";
        const supeVoce = page.locator("a[href]:visible").filter({ hasText: exactText(SUPE_VOCE) }).first();
        const viaSupe = (await supeVoce.count()) > 0;
        if (!viaSupe) await markHome(page);
        const voce3 = viaSupe ? supeVoce : homeButton(page);
        if (!viaSupe && !(await voce3.count())) throw new Stop("3: nel menu di Richiesta patenti né «Sistema Unico Prenotazione Esame» né «HOME»");
        await pause();
        if (viaSupe) helpers.allowDispatch(1);
        let opened: Awaited<ReturnType<typeof clickMaybeNewTab>>;
        try {
          opened = await clickMaybeNewTab(page, voce3);
        } finally {
          helpers.allowDispatch(0);
        }
        if (opened.nuova) supeTab = opened.page;
        page = opened.page;
        active = opened.page;
        log(`PASSO 3: ${viaSupe ? "«Sistema Unico Prenotazione Esame»" : "«HOME»"} dal menu di Richiesta patenti → ${opened.nuova ? "scheda nuova" : "stessa scheda"} ${new URL(page.url()).pathname}`);
        await noteBlock(opened.resp);
        {
          const fw = await detectFirewallBlock(page, opened.resp?.status() ?? null);
          if (fw) throw new Stop(`3 SUPE: ${fw}`);
        }
        if (viaSupe && (await page.$("input[name='loginView.pin']"))) {
          const pin = await helpers.submitPin(page);
          log(`PIN 3 SUPE ${pin.outcome}`);
          if (!pin.ok) throw new Stop(`3 SUPE: PIN ${pin.outcome}`);
        }
        if (new URL(page.url()).pathname !== PERCORSO_PATHS.supeMenu) {
          // Si è finiti su una home: area riservata → «Accesso ai servizi» → SUPE.
          await enterApp(page, SUPE_VOCE, PERCORSO_PATHS.supeMenu, "3 SUPE");
        }
        await expectAt(page, origin, PERCORSO_PATHS.supeMenu, null, "3 SUPE");
        steps.push({ step: "3 SUPE menu", path: PERCORSO_PATHS.supeMenu, status: null });
        log("PASSO 3 SUPE menu");
        await snapshot(page, "3 SUPE menu");

        // 4. Sedute d'esame.
        if (!solo) {
        await openLink(page, origin, PERCORSO_PATHS.sedute, "4 sedute");
        // Paginazione delle sedute: solo lettura del DOM, nessun clic, solo numeri e parole del pager.
        const pager = await measurePager(page);
        log(`PAGINAZIONE sedute: righe=${pager.rows} nascoste=${pager.hiddenRows} totali=${JSON.stringify(pager.totals)} parole=${JSON.stringify(pager.pagerWords)}`);
        steps.push({ step: "4 paginazione", path: PERCORSO_PATHS.sedute, status: null, note: JSON.stringify(pager) });
        }

        // 5. Situazione candidati + ricerca.
        await openLink(page, origin, PERCORSO_PATHS.situazione, "5 situazione candidati");
        const new5 = await search(page, helpers, origin, PERCORSO_PATHS.situazione, PERCORSO_SEARCHES.situazione, "5 ricerca situazione");
        if (new5.length) log(`NOTA 5: dopo la ricerca ${new5.length} controlli nuovi, non toccati`);
        const pager5 = await measurePager(page);
        const tables5 = await measureTables(page);
        log(`PAGINAZIONE situazione: righe=${pager5.rows} nascoste=${pager5.hiddenRows} totali=${JSON.stringify(pager5.totals)} parole=${JSON.stringify(pager5.pagerWords)}`);
        steps.push({ step: "5 esito", path: PERCORSO_PATHS.situazione, status: null, note: JSON.stringify({ pager: pager5, tables: tables5 }) });
        if (fermaDopo5) {
          outcome = "completo";
          return;
        }

        // 6. Pren. esame da candidato + ricerca; passo nuovo = chiudo qui.
        await openLink(page, origin, PERCORSO_PATHS.prenCandidato, "6 pren. esame da candidato");
        const new6 = await search(page, helpers, origin, PERCORSO_PATHS.prenCandidato, PERCORSO_SEARCHES.prenCandidato, "6 ricerca candidato");
        if (new6.length) {
          outcome = "chiuso-al-6";
          stop = `6: dopo la ricerca sono comparsi ${new6.length} controlli nuovi (selezione/bottoni): non toccati, percorso chiuso qui`;
          log(`STOP ${stop}`);
          return;
        }

        // 7. Verbali.
        await openLink(page, origin, PERCORSO_PATHS.verbaliAperti, "7 verbali aperti");
        await openLink(page, origin, PERCORSO_PATHS.verbaliSvolti, "7 verbali svolti");
        outcome = "completo";
      } catch (e) {
        // Anche la cattura d'errore passa dalla maschera (24/12 11:44: stop su una pagina con dati).
        if (opts.errorCaptureDir) {
          await maskPageData(active, await learnNomi(active, opts.memo));
          await captureError(active, opts.errorCaptureDir, log);
          // Poi la pagina vera torna com'era: col browser unico il giro dopo riparte da qui, e righe
          // nascoste lasciavano «seleziona-riga» senza righe (24/12 16:50).
          await unmaskPageData(active);
        }
        if (e instanceof Stop) {
          stop = e.message;
          log(`STOP ${stop}`);
          if (/403|429|firewall/i.test(stop)) throw e;
          return;
        }
        throw e;
      } finally {
        page.context().off("response", onResponse);
        // Ricognizione col browser unico: le schede restano aperte per il giro dopo.
        if (opts.only !== "ricognizione") await supeTab?.close().catch(() => null);
      }
  };

  const finish = (run: PercorsoResult["run"]): PercorsoResult => {
    if (!stop && outcome === "fermo") stop = run.message ?? run.outcome;
    return { run, outcome, stop, steps, summary: summarizeReading(reading, masked, today), structure, blocco, reading };
  };
  return { op, finish };
}

/** Giro singolo: un login suo, il percorso, chiusura. */
export async function runPercorsoLettura(
  opts: PercorsoOpts & {
    companyId: string;
    origin?: string;
    deps?: PortaleReaderDeps;
    pinProvider: () => string | null;
    profileDir?: string;
    authWaitMs?: number;
  },
): Promise<PercorsoResult> {
  const p = makePercorso(opts);
  const run = await runPortaleReader({
    companyId: opts.companyId,
    mode: "login",
    origin: opts.origin,
    deps: opts.deps,
    screenshots: false,
    profileDir: opts.profileDir,
    authWaitMs: opts.authWaitMs,
    pinProvider: opts.pinProvider,
    maxPinSubmits: 2,
    afterLogin: p.op,
  });
  const { links: _l, screenshot: _s, ...rest } = run;
  void _l;
  void _s;
  return p.finish(rest);
}

/**
 * Il percorso sulla SESSIONE PERSISTENTE dell'autoscuola: controllo leggero,
 * login solo se è scaduta (regole di `PortaleSession`), poi le stesse pagine.
 * La sessione va creata con `maxPinSubmits: 2` (Richiesta patenti + SUPE).
 */
export async function runPercorsoSuSessione(
  session: PortaleSession,
  opts: PercorsoOpts & { noLogin?: boolean } = {},
): Promise<PercorsoResult & { login: PortaleOpResult<void>["login"] }> {
  setNomiFissi(opts.nomiDaMascherare);
  const baseLog = opts.log;
  const p = makePercorso({ ...opts, log: baseLog ? (l: string) => baseLog(maskNomi(l)) : baseLog, servicesUrl: () => session.servicesPage, origin: session.origin });
  // File-segnale ~/.reglo-portale/niente-login (Hiro, 24/12 18:23): nessun login automatico, neanche a
  // sessione scaduta. Il giro si ferma e lo dice, senza la parola che fa ripartire il login nel browser unico.
  const nienteLogin = (await import("fs")).existsSync((await import("path")).join((await import("os")).homedir(), ".reglo-portale", "niente-login"));
  NIENTE_LOGIN = nienteLogin;
  const r = await session.run(opts.only ? `percorso-${opts.only}` : "percorso", p.op, { noLogin: opts.noLogin || nienteLogin, noProbe: opts.only === "arrivo-situazione" || opts.only === "ricerca-situazione" || opts.only === "ricognizione" });
  const net = session.traffic;
  const res = p.finish({
    mode: "login",
    ok: r.ok,
    outcome: r.ok ? (r.login === "riusata" ? "sessione-riusata" : "login-ok") : (r.loginOutcome ?? "fermo"),
    message: r.error ?? null,
    allowedPosts: net.allowedPosts,
    blockedRequests: net.blockedRequests,
    finalUrl: null,
    title: null,
  });
  return { ...res, login: r.login };
}
/** Solo per le prove locali della copertura (nessun uso nel prodotto). */
export const __perTest = { maskPageData, unmaskPageData, setNomiFissi, learnNomi, nomeAncoraVisibile, azioniNelleRighe };

/**
 * Testo della pagina per l'escalation (piano 018, Hiro 30/12): quello che si legge a schermo, MASCHERATO,
 * da salvare su file per capire una pagina mai vista senza riaprirla sul Portale.
 * - Celle delle tabelle di risultati (tabella con intestazioni, riga con almeno due celle): solo la forma
 *   (lettere → x, cifre → 9). Le intestazioni e le righe di una sola cella (i messaggi) restano.
 * - Valori dei campi, tendine, script e stili: fuori (si prende solo il testo dei nodi visibili).
 * - Su tutto il resto: `maskPersonalText`, i nomi dell'autoscuola passati da fuori e le parole in
 *   maiuscolo fuori dal vocabolario del Portale («[NOME]»).
 */
export async function testoPaginaMascherato(page: Page, nomiDaMascherare: string[] = [], max = 12_000): Promise<string> {
  const grezzo = await page.evaluate(() => {
    const BLOCCHI = new Set(["DIV", "P", "TR", "LI", "UL", "OL", "H1", "H2", "H3", "H4", "H5", "H6", "TABLE", "THEAD", "TBODY", "FORM", "SECTION", "HEADER", "FOOTER", "MAIN", "NAV", "FIELDSET", "LEGEND", "BR", "LABEL"]);
    const VIA = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "SELECT", "OPTION", "TEXTAREA", "SVG", "TEMPLATE", "IFRAME"]);
    // Tutto in minuscolo: la forma non deve sembrare un nome in maiuscolo (che diventerebbe «[NOME]»).
    const forma = (s: string) => s.replace(/[a-zà-ÿA-ZÀ-Ý]/g, "x").replace(/\d/g, "9");
    const daCoprire = (td: Element) => {
      const tr = td.closest("tr");
      const tab = td.closest("table");
      if (!tr || !tab || td.tagName !== "TD") return false;
      return tab.querySelector("th") !== null && tr.querySelectorAll(":scope > td").length >= 2;
    };
    const out: string[] = [];
    const visita = (n: Node, coperto: boolean) => {
      if (n.nodeType === Node.TEXT_NODE) {
        const t = (n.textContent ?? "").replace(/\s+/g, " ");
        if (t.trim()) out.push(coperto ? forma(t) : t);
        return;
      }
      if (n.nodeType !== Node.ELEMENT_NODE) return;
      const el = n as HTMLElement;
      if (VIA.has(el.tagName) || el.getClientRects().length === 0) return;
      const copri = coperto || (el.tagName === "TD" && daCoprire(el));
      if (BLOCCHI.has(el.tagName)) out.push("\n");
      for (const c of Array.from(el.childNodes)) visita(c, copri);
      if (el.tagName === "TD" || el.tagName === "TH") out.push(" | ");
      if (BLOCCHI.has(el.tagName)) out.push("\n");
      else out.push(" ");
    };
    if (document.body) visita(document.body, false);
    return out.join("");
  });
  const righe = grezzo
    .split("\n")
    .map((r) => r.replace(/[ \t]+/g, " ").replace(/(\s*\|\s*)+$/, "").trim())
    .filter(Boolean)
    .map((r) => mascheraMaiuscole(mascheraTesto(r, nomiDaMascherare)));
  return righe.join("\n").slice(0, max);
}

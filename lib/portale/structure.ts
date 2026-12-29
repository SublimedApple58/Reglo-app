/**
 * REG-882 W0 — struttura delle pagine del Portale SENZA dati personali.
 *
 * Il robot legge la pagina in memoria e da qui escono solo: etichette (testo
 * con minuscole e senza cifre, o intestazioni di tabella), nomi dei campi dei
 * form, numero di righe e la «forma» dei valori (lettere → A/a, cifre → 9:
 * «RSSMRA80A01L219X» → «AAAAAA99A99A999A»). Serve a tarare il lettore senza
 * salvare persone, codici fiscali o pratiche (regola di Tiziano, 22/12).
 */

export type RawField = { tag: string; type: string; name: string; id: string; label: string; options?: string[] };
export type RawForm = { id: string; name: string | null; action: string; method: string; fields: RawField[] };
export type RawTable = { headers: string[]; rows: string[][]; caption: string };
export type RawFrame = {
  url: string;
  title: string;
  headings: string[];
  labels: string[];
  links: { text: string; href: string }[];
  forms: RawForm[];
  tables: RawTable[];
  textLines: string[];
  iframes: string[];
};

export type MaskedTable = {
  caption: string;
  headers: string[];
  rowCount: number;
  /** Per colonna: fino a 3 forme diverse dei valori. */
  columnShapes: string[][];
};

export type MaskedFrame = {
  url: string;
  title: string;
  headings: string[];
  labels: string[];
  links: { text: string; href: string }[];
  forms: { id: string; name: string | null; action: string; method: string; fields: (Omit<RawField, "options"> & { options?: string[]; optionCount?: number })[] }[];
  tables: MaskedTable[];
  /** Righe di testo: etichetta tenuta, valore in forma. */
  text: string[];
  iframes: string[];
};

const PERSONAL_SELECT = /istrutt|allievo|candidat|nominativ|cognom|\bnome|codfisc|codicefiscale|cf\b|anagraf/i;

/** Forma di un valore: lettere → A/a, cifre → 9, il resto uguale. Massimo 60 caratteri. */
export function shape(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .replace(/[A-ZÀ-Ý]/g, "A")
    .replace(/[a-zß-ÿ]/g, "a")
    .replace(/[0-9]/g, "9");
}

/**
 * Etichetta «sicura»: ha minuscole, nessuna cifra, è corta e non ha due parole
 * di fila con l'iniziale maiuscola seguite da minuscole che sembrino un nome
 * («Mario Rossi»). Le voci di menu del Portale («Richiesta patenti») passano.
 */
export function isSafeLabel(text: string, max = 80): boolean {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t || t.length > max) return false;
  if (/[0-9@]/.test(t)) return false;
  if (!/[a-zà-ÿ]/.test(t)) return false;
  if (/\b[A-ZÀ-Ý][a-zà-ÿ]+\s+[A-ZÀ-Ý][a-zà-ÿ]+\s+[A-ZÀ-Ý][a-zà-ÿ]+\b/.test(t)) return false;
  return true;
}

/** Intestazione di tabella o etichetta con i due punti in maiuscolo («COGNOME:», «MARCA OPERATIVA»). */
export function isSafeHeader(text: string): boolean {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t || t.length > 40) return false;
  if (/[0-9@]/.test(t)) return false;
  return true;
}

/** Testo d'interfaccia tenuto così com'è, altrimenti in forma. */
export function maskText(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  return isSafeLabel(t) ? t : shape(t);
}

/** «Etichetta: valore» → etichetta tenuta (se sicura) + valore in forma. */
export function maskLine(line: string): string {
  const t = line.replace(/\s+/g, " ").trim();
  if (!t) return "";
  const i = t.indexOf(":");
  if (i > 0 && i < 50) {
    const label = t.slice(0, i).trim();
    const value = t.slice(i + 1).trim();
    const keptLabel = isSafeLabel(label) || isSafeHeader(label) ? label : shape(label);
    return value ? `${keptLabel}: ⟨${shape(value)}⟩` : `${keptLabel}:`;
  }
  return isSafeLabel(t, 120) ? t : `⟨${shape(t)}⟩`;
}

/** Percorso di un link senza query e con le sequenze di 5+ cifre mascherate. */
export function maskHref(href: string): string {
  const noQuery = href.split("?")[0].split("#")[0];
  return noQuery.replace(/[0-9]{5,}/g, (m) => "9".repeat(m.length));
}

function maskOption(selectName: string, option: string): string {
  if (PERSONAL_SELECT.test(selectName)) return shape(option);
  const t = option.replace(/\s+/g, " ").trim();
  if (isSafeLabel(t) || (isSafeHeader(t) && t.length <= 30)) return t;
  return shape(t);
}

export function maskTable(t: RawTable): MaskedTable {
  const cols = Math.max(t.headers.length, ...t.rows.map((r) => r.length), 0);
  const columnShapes: string[][] = [];
  for (let c = 0; c < cols; c++) {
    const seen: string[] = [];
    for (const r of t.rows) {
      const v = r[c];
      if (v === undefined) continue;
      const s = v.trim() === "" ? "∅" : shape(v);
      if (!seen.includes(s)) seen.push(s);
      if (seen.length >= 3) break;
    }
    columnShapes.push(seen);
  }
  return {
    caption: t.caption ? maskText(t.caption) : "",
    headers: t.headers.map((h) => (isSafeLabel(h) || isSafeHeader(h) ? h.replace(/\s+/g, " ").trim() : shape(h))),
    rowCount: t.rows.length,
    columnShapes,
  };
}

export function maskFrame(f: RawFrame): MaskedFrame {
  return {
    url: maskHref(f.url),
    title: maskText(f.title),
    headings: f.headings.map(maskText).filter(Boolean),
    labels: f.labels.map((l) => (isSafeLabel(l) || isSafeHeader(l) ? l.replace(/\s+/g, " ").trim() : shape(l))).filter(Boolean),
    links: f.links.map((l) => ({ text: maskText(l.text), href: maskHref(l.href) })),
    forms: f.forms.map((form) => ({
      id: form.id,
      name: form.name,
      action: maskHref(form.action),
      method: form.method,
      fields: form.fields.map((fl) => {
        const { options, ...rest } = fl;
        const label = fl.label ? maskText(fl.label) : "";
        if (!options) return { ...rest, label };
        return { ...rest, label, optionCount: options.length, options: options.slice(0, 15).map((o) => maskOption(fl.name || fl.id, o)) };
      }),
    })),
    tables: f.tables.map(maskTable),
    text: f.textLines.map(maskLine).filter(Boolean),
    iframes: f.iframes.map(maskHref),
  };
}

/**
 * Da eseguire NEL browser (page.evaluate / frame.evaluate): raccoglie la
 * struttura grezza. Non legge mai i valori dei campi dei form.
 */
export function collectRawFrameInBrowser(): RawFrame {
  const vis = (e: Element) => (e as HTMLElement).getClientRects().length > 0;
  const txt = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
  const tables = [...document.querySelectorAll("table")].filter(vis).slice(0, 30).map((t) => {
    const ths = [...t.querySelectorAll("thead th, tr:first-child th")].map(txt);
    const bodyRows = [...t.querySelectorAll("tr")].filter((tr) => tr.querySelector("td"));
    return {
      caption: txt(t.querySelector("caption")),
      headers: ths,
      rows: bodyRows.slice(0, 200).map((tr) => [...tr.querySelectorAll("td")].map(txt)),
    };
  });
  return {
    url: location.href,
    title: document.title,
    headings: [...document.querySelectorAll("h1,h2,h3,h4,h5,legend")].filter(vis).map(txt).filter(Boolean),
    labels: [...document.querySelectorAll("label, th, dt, .label, [class*='etichetta']")].filter(vis).map(txt).filter(Boolean).slice(0, 300),
    links: [...document.querySelectorAll("a[href]")]
      .filter(vis)
      .map((a) => ({ text: txt(a), href: (a as HTMLAnchorElement).href }))
      .filter((l) => l.text)
      .slice(0, 200),
    forms: [...document.querySelectorAll("form")].map((f) => ({
      id: f.id,
      name: f.getAttribute("name"),
      action: f.action ?? "",
      method: (f.getAttribute("method") ?? "get").toLowerCase(),
      fields: [...f.querySelectorAll("input,select,textarea,button")]
        .map((i) => {
          const el = i as HTMLInputElement;
          const isBtn = el.type === "submit" || el.type === "button" || el.tagName === "BUTTON";
          return {
            tag: el.tagName,
            type: el.type,
            name: el.name,
            id: el.id,
            label: (el.labels?.[0] ? txt(el.labels[0]) : isBtn ? (el.value || txt(el)) : "").slice(0, 80),
            options: el.tagName === "SELECT" ? [...(i as HTMLSelectElement).options].map((o) => (o.textContent ?? "").trim()) : undefined,
          };
        }),
    })),
    tables,
    textLines: (document.body?.innerText ?? "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 400),
    iframes: [...document.querySelectorAll("iframe")].map((f) => (f as HTMLIFrameElement).src),
  };
}

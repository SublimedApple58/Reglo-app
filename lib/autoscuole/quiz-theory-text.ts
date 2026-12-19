/**
 * REG-978 — testo delle fonti di legge delle lezioni di teoria.
 *
 * Funzioni pure, condivise tra la pipeline locale (scripts/quiz-theory/*) e
 * il gate automatico: estrazione del testo di un articolo da una pagina
 * Normattiva, hash dello snapshot e confronto normalizzato delle citazioni.
 */
import { createHash } from 'crypto';

/** Dicitura obbligatoria per i testi presi da Normattiva (note legali del portale). */
export const NORMATTIVA_NOTICE = 'Testo non ufficiale, fonte Normattiva (www.normattiva.it). Riproduzione gratuita.';

/** Dicitura per gli atti presi dal sito del MIT (direttive, circolari): fa fede la Gazzetta Ufficiale. */
export const MIT_NOTICE =
  'Testo dal sito del Ministero delle infrastrutture e dei trasporti (www.mit.gov.it); non ufficiale, fa fede la Gazzetta Ufficiale.';

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  agrave: 'à', aacute: 'á', egrave: 'è', eacute: 'é', igrave: 'ì', iacute: 'í',
  ograve: 'ò', oacute: 'ó', ugrave: 'ù', uacute: 'ú',
  Agrave: 'À', Egrave: 'È', Eacute: 'É', Igrave: 'Ì', Ograve: 'Ò', Ugrave: 'Ù',
  laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”',
  ndash: '–', mdash: '—', deg: '°', euro: '€', middot: '·', hellip: '…',
};

export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-zA-Z]+);/g, (m, name) => ENTITIES[name] ?? m);
}

export type NormattivaArticle = {
  /** «Art. 141» */
  number: string;
  /** Rubrica, es. «Velocità» (vuota se l'atto non la mette nell'intestazione). */
  heading: string;
  /** Testo dell'articolo, un comma per riga, senza i segni (( )) delle modifiche. */
  text: string;
  /** «vigente al» scelto dal portale (gg/mm/aaaa → aaaa-mm-gg). */
  vigenteAl: string | null;
  /** «Testo in vigore dal» dell'articolo, se c'è. */
  inVigoreDal: string | null;
};

function itDateToIso(d: string | undefined | null): string | null {
  const m = d?.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

function htmlToText(fragment: string): string {
  return decodeEntities(
    fragment
      // Le modifiche (( … )) stanno in div in linea: non vanno a capo.
      .replace(/<div class="ins-akn"[^>]*>([\s\S]*?)<\/div>/gi, '$1')
      .replace(/<(br|\/div|\/p|\/li)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/\(\(|\)\)/g, '')
    .split('\n')
    .map((l) => l.replace(/[ \t ]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * Toglie dal testo dell'articolo le note redazionali di Normattiva: il blocco
 * «AGGIORNAMENTO (n)» dopo la riga di trattini e i rimandi «(19) (29)» in fondo
 * ai commi. Il testo normativo resta com'è.
 */
export function cleanArticleText(text: string): string {
  return text
    // Normattiva a volte serve il simbolo dei gradi come U+008C («45\u008c»).
    .replace(/\u008c/g, '°')
    .split(/\n-{5,}\n/)[0]
    .split('\n')
    .map((l) => l.replace(/(\s*\(\(?\d{1,3}\)?\))+\s*$/, '').trim())
    .filter((l) => l && !/^(\(\(?\d{1,3}\)?\)\s*)+$/.test(l))
    .join('\n');
}

/**
 * Regolamento: la rubrica è il testo tra parentesi in testa all'articolo, a
 * volte su due righe («(Segnali di attraversamento tranviario,\n…)»).
 */
export function splitLeadingHeading(text: string): { heading: string; text: string } {
  const m = text.match(/^\(([^()]{1,300})\)\n/);
  if (!m) return { heading: '', text };
  return { heading: m[1].replace(/\s*\n\s*/g, ' ').trim(), text: text.slice(m[0].length) };
}

/**
 * Estrae l'articolo mostrato da una pagina «uri-res/N2Ls?urn:…~artN» di
 * Normattiva. Regge le due impaginazioni viste: commi in `art-comma-div-akn`
 * (Codice della Strada) e testo unico in `art-just-text-akn` (Regolamento).
 */
export function extractNormattivaArticle(page: string): NormattivaArticle {
  if (!/<h2 class="article-num-akn"/.test(page) && /class="attachment-just-text"/.test(page)) {
    return extractNormattivaAnnex(page);
  }
  const start = page.search(/<h2 class="article-num-akn"/);
  if (start < 0) throw new Error('Articolo non trovato nella pagina (manca article-num-akn)');
  const rest = page.slice(start);
  const end = rest.search(/<div class="d-flex justify-content-between/);
  const body = end > 0 ? rest.slice(0, end) : rest.slice(0, 200_000);

  const number = htmlToText(body.match(/<h2 class="article-num-akn"[^>]*>([\s\S]*?)<\/h2>/)?.[1] ?? '');
  const headingHtml = body.match(/<div class="article-heading-akn">([\s\S]*?)<\/div>/)?.[1];
  const afterHeader = body
    .replace(/<h2 class="article-num-akn"[^>]*>[\s\S]*?<\/h2>/, '')
    .replace(/<div class="article-heading-akn">[\s\S]*?<\/div>/, '');
  let text = htmlToText(afterHeader);
  let heading = headingHtml ? htmlToText(headingHtml) : '';
  if (!heading) ({ heading, text } = splitLeadingHeading(text));
  text = cleanArticleText(text);
  if (!text) throw new Error(`Testo vuoto per ${number}`);

  const vigenteAl = itDateToIso(page.match(/id="date1"[^>]*value="([^"]+)"/)?.[1]);
  const inVigoreDal = itDateToIso(
    page.match(/Testo in vigore dal:<\/span>\s*<span[^>]*>([^<]+)</)?.[1],
  );
  return { number, heading, text, vigenteAl, inVigoreDal };
}

/** Allegato (es. D.Lgs. 59/2011 all. II): testo in `attachment-just-text`, note escluse. */
function extractNormattivaAnnex(page: string): NormattivaArticle {
  const start = page.search(/<span class="attachment-just-text">/);
  const rest = page.slice(start);
  const end = rest.search(/<div class="art_aggiornamento-akn">|<div class="d-flex justify-content-between/);
  const lines = htmlToText(end > 0 ? rest.slice(0, end) : rest).split('\n');
  const number = lines.shift() ?? '';
  const text = cleanArticleText(lines.join('\n'));
  if (!text) throw new Error(`Testo vuoto per ${number}`);
  return {
    number,
    heading: '',
    text,
    vigenteAl: itDateToIso(page.match(/id="date1"[^>]*value="([^"]+)"/)?.[1]),
    inVigoreDal: null,
  };
}

/**
 * Pagina di un atto sul sito del MIT (Drupal, `node/NNNN`): titolo, testo del
 * campo «body» (senza l'etichetta «testo») e data di emissione.
 */
export function extractMitAct(page: string): { title: string; text: string; issuedAt: string | null } {
  const title = htmlToText(page.match(/<h1 class="page-title">([\s\S]*?)<\/h1>/)?.[1] ?? '');
  // Il campo «body» c'è anche nei blocchi di menu: si cerca solo dentro l'articolo dell'atto.
  const article = page.search(/<article class="node\b/);
  if (article < 0) throw new Error('Atto non trovato nella pagina MIT (manca <article class="node">)');
  const offset = page.slice(article).search(/<div class="[^"]*\bfield--name-body\b[^"]*"[^>]*>/);
  const bodyStart = offset < 0 ? -1 : article + offset;
  if (bodyStart < 0) throw new Error('Testo non trovato nella pagina MIT (manca field--name-body)');
  const rest = page.slice(bodyStart).replace(/^[^>]*>/, '');
  const end = rest.search(/<div class="field field--name-field-/);
  const text = htmlToText(end > 0 ? rest.slice(0, end) : rest)
    .replace(/^testo\n/i, '')
    .trim();
  if (!text) throw new Error('Testo vuoto nella pagina MIT');
  const issued = page.match(/field--name-field-data-emissione[\s\S]*?field__item">(\d{2})-(\d{2})-(\d{4})</);
  return { title, text, issuedAt: issued ? `${issued[3]}-${issued[2]}-${issued[1]}` : null };
}

export function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * Normalizzazione per confrontare una citazione con lo snapshot: minuscole,
 * apostrofi e virgolette unificati, accenti tolti, spazi compressi. Non toglie
 * la punteggiatura: la citazione deve restare letterale.
 */
export function normalizeForQuote(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’‘`´]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();
}

/** La citazione compare letteralmente (a meno di spazi, accenti e apostrofi) nello snapshot? */
export function quoteFoundIn(quote: string, snapshot: string): boolean {
  // Piano 008: una citazione può avere più pezzi separati da « … » o «[…]»
  // (es. il soggetto e, più avanti, il verbo che regge la regola). Ogni pezzo
  // deve comparire, nell'ordine, e il primo essere lungo almeno 12 caratteri.
  const text = normalizeForQuote(snapshot);
  const pieces = quote
    .split(/\s*\[…\]\s*|\s+(?:…|\.\.\.)\s+/)
    .map((p) => normalizeForQuote(p).replace(/^[\s.,;:…"]+|[\s.,;:…"]+$/g, ''))
    .filter(Boolean);
  if (!pieces.length || pieces[0].length < 12 || pieces.some((p) => p.length < 4)) return false;
  let from = 0;
  for (const p of pieces) {
    const at = text.indexOf(p, from);
    if (at < 0) return false;
    from = at + p.length;
  }
  return true;
}

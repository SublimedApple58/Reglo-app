/**
 * REG-978 — scarica da Normattiva il testo vigente degli articoli del catalogo
 * (content/quiz-theory/sources.catalog.json) e lo salva come snapshot in
 * content/quiz-theory/sources/<slug>.json, con URL, «vigente al», hash e la
 * dicitura «testo non ufficiale, fonte Normattiva». Gli atti MIT (direttive,
 * circolari) si leggono dalla pagina dell'atto su www.mit.gov.it (`url`).
 *
 * Regole d'uso (note legali Normattiva, lette il 17/12/2026): riproduzione
 * consentita citando la fonte e il carattere non autentico e gratuito.
 * Si scaricano solo gli articoli del catalogo, uno alla volta, con una pausa
 * tra una richiesta e l'altra; niente pagine di ricerca (robots.txt).
 *
 * Uso:
 *   npx tsx scripts/quiz-theory/fetch-sources.ts            # solo quelli mancanti
 *   npx tsx scripts/quiz-theory/fetch-sources.ts --refresh  # riscarica tutto
 *   npx tsx scripts/quiz-theory/fetch-sources.ts --only reg-art-85
 *   npx tsx scripts/quiz-theory/fetch-sources.ts --reclean  # ripulisce gli snapshot salvati senza riscaricare
 *   DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/quiz-theory/fetch-sources.ts --db  # poi carica in QuizTheorySource
 *   npx tsx scripts/quiz-theory/fetch-sources.ts --add cds-art-149 CDS "D.Lgs. 285/1992 art. 149" "urn:nir:…~art149" 14
 *                                            # aggiunge al catalogo e scarica quella sola fonte
 *
 * Più processi insieme (più sessioni): un lucchetto su file tiene le richieste
 * a una ogni PAUSE_MS anche tra processi diversi, e serializza le modifiche al catalogo.
 */
import 'dotenv/config';
import { existsSync } from 'fs';
import { mkdir, readFile, readdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { MIT_NOTICE, NORMATTIVA_NOTICE, cleanArticleText, extractMitAct, extractNormattivaArticle, sha256, splitLeadingHeading } from '../../lib/autoscuole/quiz-theory-text';

const ROOT = join(__dirname, '../../content/quiz-theory');
const SOURCES_DIR = join(ROOT, 'sources');
const PAUSE_MS = 6000;
const USER_AGENT = 'Mozilla/5.0 (compatible; lettura-articoli; poche richieste)';

export type CatalogEntry = {
  slug: string;
  kind: 'CDS' | 'REGOLAMENTO' | 'DLGS_59_2011' | 'MIT_CIRCOLARE' | 'FIGURA';
  /** es. "D.Lgs. 285/1992 art. 141" (unico) */
  ref: string;
  /** Normattiva: URN dell'articolo. */
  urn?: string;
  /** In alternativa (atti MIT): pagina dell'atto su www.mit.gov.it. */
  url?: string;
  /** Per un allegato: percorso `/atto/caricaArticolo?…` (serve la sessione dell'atto). */
  annexPath?: string;
  /** Argomenti in cui serve, solo per ordinare il lavoro. */
  chapters: number[];
};

export type SourceSnapshot = {
  slug: string;
  kind: CatalogEntry['kind'];
  ref: string;
  title: string;
  url: string;
  vigenteAl: string | null;
  inVigoreDal: string | null;
  fetchedAt: string;
  notice: string;
  textHash: string;
  text: string;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const LOCK_DIR = join(ROOT, '.fetch.lock');
const LAST_FILE = join(ROOT, '.fetch.last');

/** Lucchetto tra processi (mkdir è atomico): una richiesta alla volta, almeno PAUSE_MS tra due. */
async function withFetchLock<T>(fn: () => Promise<T>): Promise<T> {
  const { mkdir: mk, rm, stat } = await import('fs/promises');
  for (;;) {
    try {
      await mk(LOCK_DIR);
      break;
    } catch {
      // Lucchetto vecchio (processo morto): oltre 2 minuti si toglie.
      const st = await stat(LOCK_DIR).catch(() => null);
      if (st && Date.now() - st.mtimeMs > 120_000) await rm(LOCK_DIR, { recursive: true, force: true });
      await sleep(500 + Math.random() * 1000);
    }
  }
  try {
    const last = existsSync(LAST_FILE) ? Number(await readFile(LAST_FILE, 'utf-8')) : 0;
    const wait = last + PAUSE_MS - Date.now();
    if (wait > 0) await sleep(wait);
    try {
      return await fn();
    } finally {
      await writeFile(LAST_FILE, String(Date.now()));
    }
  } finally {
    await rm(LOCK_DIR, { recursive: true, force: true });
  }
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function fetchMit(entry: CatalogEntry & { url: string }): Promise<SourceSnapshot> {
  const res = await fetch(entry.url, { headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'it' } });
  if (!res.ok) throw new Error(`${entry.slug}: HTTP ${res.status}`);
  const a = extractMitAct(await res.text());
  return {
    slug: entry.slug,
    kind: entry.kind,
    ref: entry.ref,
    title: a.title ? `${entry.ref} — ${a.title}` : entry.ref,
    url: entry.url,
    // Atto non consolidato: vale com'è stato emesso, letto alla data del download.
    vigenteAl: new Date().toISOString().slice(0, 10),
    inVigoreDal: a.issuedAt,
    fetchedAt: new Date().toISOString(),
    notice: MIT_NOTICE,
    textHash: sha256(a.text),
    text: a.text,
  };
}

async function fetchOne(entry: CatalogEntry): Promise<SourceSnapshot> {
  if (entry.url) return fetchMit(entry as CatalogEntry & { url: string });
  if (!entry.urn) throw new Error(`${entry.slug}: né urn né url`);
  const actUrl = `https://www.normattiva.it/uri-res/N2Ls?${entry.urn}`;
  const headers: Record<string, string> = { 'User-Agent': USER_AGENT, 'Accept-Language': 'it' };
  let url = actUrl;
  if (entry.annexPath) {
    // Gli allegati si leggono solo dentro la sessione aperta dalla pagina dell'atto.
    const act = await fetch(actUrl, { headers });
    const cookies = act.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    await act.arrayBuffer();
    await sleep(PAUSE_MS);
    url = `https://www.normattiva.it${entry.annexPath}`;
    Object.assign(headers, { Cookie: cookies, Referer: actUrl });
  }
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${entry.slug}: HTTP ${res.status}`);
  const page = await res.text();
  const a = extractNormattivaArticle(page);
  return {
    slug: entry.slug,
    kind: entry.kind,
    ref: entry.ref,
    title: a.heading ? `${entry.ref} — ${a.heading}` : entry.ref,
    url,
    // Gli allegati non mostrano il selettore «vigente al»: si scarica la versione
    // corrente, quindi vale la data del download.
    vigenteAl: a.vigenteAl ?? (entry.annexPath ? new Date().toISOString().slice(0, 10) : null),
    inVigoreDal: a.inVigoreDal,
    fetchedAt: new Date().toISOString(),
    notice: NORMATTIVA_NOTICE,
    textHash: sha256(a.text),
    text: a.text,
  };
}

async function loadToDb() {
  const { neon } = await import('@neondatabase/serverless');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL mancante (DOTENV_CONFIG_PATH?)');
  const sql = neon(url);
  const files = (await readdir(SOURCES_DIR)).filter((f) => f.endsWith('.json'));
  for (const f of files) {
    const s = JSON.parse(await readFile(join(SOURCES_DIR, f), 'utf-8')) as SourceSnapshot;
    await sql`
      INSERT INTO "QuizTheorySource" (kind, title, ref, url, "textSnapshot", "textHash", "vigenteAl", "fetchedAt", "updatedAt")
      VALUES (${s.kind}::"QuizTheorySourceKind", ${s.title}, ${s.ref}, ${s.url}, ${s.text}, ${s.textHash},
              ${s.vigenteAl}::date, ${s.fetchedAt}::timestamp, now())
      ON CONFLICT (ref) DO UPDATE SET
        title = EXCLUDED.title, url = EXCLUDED.url, "textSnapshot" = EXCLUDED."textSnapshot",
        "textHash" = EXCLUDED."textHash", "vigenteAl" = EXCLUDED."vigenteAl",
        "fetchedAt" = EXCLUDED."fetchedAt", "updatedAt" = now()
    `;
  }
  console.log(`QuizTheorySource: ${files.length} fonti caricate o aggiornate`);
}

/** Ripassa la pulizia sugli snapshot già salvati (senza riscaricare) e ricalcola l'hash. */
async function reclean() {
  const files = (await readdir(SOURCES_DIR)).filter((f) => f.endsWith('.json'));
  let changed = 0;
  for (const f of files) {
    const path = join(SOURCES_DIR, f);
    const s = JSON.parse(await readFile(path, 'utf-8')) as SourceSnapshot;
    let text = cleanArticleText(s.text);
    let title = s.title;
    // Rubrica tra parentesi in testa: solo negli articoli del Regolamento (gli allegati hanno note simili).
    if (title === s.ref && s.kind === 'REGOLAMENTO') {
      const split = splitLeadingHeading(text);
      if (split.heading) {
        text = split.text;
        title = `${s.ref} — ${split.heading}`;
      }
    }
    if (text === s.text && title === s.title) continue;
    changed++;
    await writeFile(path, `${JSON.stringify({ ...s, title, text, textHash: sha256(text) }, null, 2)}\n`);
  }
  console.log(`Snapshot ripuliti: ${changed} di ${files.length}`);
}

/** --add <slug> <kind> <ref> <urn|url> [capitoli separati da virgola] */
async function addToCatalog(): Promise<string> {
  const i = process.argv.indexOf('--add');
  const [slug, kind, ref, where, chapters] = process.argv.slice(i + 1, i + 6);
  if (!slug || !kind || !ref || !where) throw new Error('--add <slug> <kind> <ref> <urn|url> [capitoli]');
  const entry: CatalogEntry = {
    slug,
    kind: kind as CatalogEntry['kind'],
    ref,
    ...(where.startsWith('http') ? { url: where } : { urn: where }),
    chapters: (chapters ?? '').split(',').filter(Boolean).map(Number),
  };
  const path = join(ROOT, 'sources.catalog.json');
  await withFetchLock(async () => {
    const catalog = JSON.parse(await readFile(path, 'utf-8')) as CatalogEntry[];
    if (catalog.some((e) => e.slug === slug)) return;
    if (catalog.some((e) => e.ref === ref)) throw new Error(`ref già nel catalogo: ${ref}`);
    catalog.push(entry);
    await writeFile(path, `${JSON.stringify(catalog, null, 2)}\n`);
  });
  return slug;
}

async function main() {
  if (process.argv.includes('--db')) return loadToDb();
  if (process.argv.includes('--add')) process.argv.push('--only', await addToCatalog());
  if (process.argv.includes('--reclean')) return reclean();
  const catalog = JSON.parse(await readFile(join(ROOT, 'sources.catalog.json'), 'utf-8')) as CatalogEntry[];
  await mkdir(SOURCES_DIR, { recursive: true });
  const only = arg('--only');
  const refresh = process.argv.includes('--refresh');
  const todo = catalog.filter(
    (e) => (!only || e.slug === only) && (refresh || !existsSync(join(SOURCES_DIR, `${e.slug}.json`))),
  );
  console.log(`Da scaricare: ${todo.length} di ${catalog.length}`);
  for (const e of todo) {
    try {
      const snap = await withFetchLock(() => fetchOne(e));
      await writeFile(join(SOURCES_DIR, `${e.slug}.json`), `${JSON.stringify(snap, null, 2)}\n`);
      console.log(`ok  ${e.slug}  ${snap.title}  (${snap.text.length} car., vigente al ${snap.vigenteAl})`);
    } catch (err) {
      console.log(`ERR ${e.slug}: ${(err as Error).message}`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

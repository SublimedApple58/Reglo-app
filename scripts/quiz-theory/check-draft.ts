/**
 * REG-978 — controlli deterministici su una bozza di tema
 * (content/quiz-theory/drafts/<slug>.json). Primo pezzo del gate (fase 4).
 *
 *   1. Struttura: blocchi validi per lo schema Zod (`theoryBlocksSchema`).
 *   2. Citazioni: ogni blocco `rule` cita una fonte con snapshot salvato e la
 *      citazione compare davvero nel testo (confronto normalizzato).
 *   3. Niente testo dalle QuizHint: nessuna sequenza di 8 parole in comune con
 *      le spiegazioni di terzi collegate alle domande del tema.
 *   4. Se c'è il file del verificatore indipendente
 *      (content/quiz-theory/reports/<slug>.verifier.json), conta le risposte
 *      giuste sul 100% delle domande e le regole «sostenute» dalla citazione.
 *
 * Scrive il rapporto in content/quiz-theory/reports/<slug>.json.
 *
 * Uso: DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/quiz-theory/check-draft.ts --topic limiti-per-strada
 *      ... --render    stampa la lezione in testo semplice, senza fonti (input del verificatore)
 */
import 'dotenv/config';
import { existsSync } from 'fs';
import { mkdir, readFile, readdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { neon } from '@neondatabase/serverless';
import { theoryBlocksSchema } from '../../lib/autoscuole/quiz-theory-blocks';
import { decodeEntities, normalizeForQuote, quoteFoundIn } from '../../lib/autoscuole/quiz-theory-text';
import type { ChapterProposal } from './topics';

const ROOT = join(__dirname, '../../content/quiz-theory');
const PLACEHOLDER_UUID = '00000000-0000-4000-8000-000000000000';

type DraftBlock = Record<string, unknown> & { type: string };
type Draft = { topicSlug: string; chapterNumber: number; title: string; blocks: DraftBlock[] };
type VerifierFile = {
  model: string;
  answers: { id: number; answer: 'V' | 'F' | '?' }[];
  support?: { index: number; supported: boolean; note?: string }[];
};

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** Lezione in testo semplice come la vede l'allievo, senza citazioni né riferimenti. */
export function renderForReader(d: Draft): string {
  const lines = [`# ${d.title}`];
  for (const b of d.blocks) {
    if (b.type === 'heading') lines.push('', `## ${b.text}`);
    else if (b.type === 'text' || b.type === 'rule') lines.push(String(b.text));
    else if (b.type === 'quizTrap') lines.push(`Attenzione nei quiz: ${b.text}`);
    else if (b.type === 'bullets') lines.push(...(b.items as string[]).map((i) => `- ${i}`));
    else if (b.type === 'sign') lines.push(`[Segnale: ${b.name}]`);
    else if (b.type === 'image') lines.push(`[Immagine${b.caption ? `: ${b.caption}` : ''}]`);
  }
  return lines.join('\n');
}

function shingles(text: string, n = 8): Set<string> {
  const words = normalizeForQuote(text).replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i + n <= words.length; i++) out.add(words.slice(i, i + n).join(' '));
  return out;
}

async function main() {
  const slug = arg('--topic');
  if (!slug) throw new Error('--topic <slug> obbligatorio');
  const draft = JSON.parse(await readFile(join(ROOT, 'drafts', `${slug}.json`), 'utf-8')) as Draft;
  if (process.argv.includes('--render')) {
    process.stdout.write(`${renderForReader(draft)}\n`);
    return;
  }

  // 1. Struttura (le fonti nella bozza sono slug: per lo schema si mette un uuid segnaposto).
  const forSchema = draft.blocks.map((b) =>
    b.type === 'rule'
      ? { ...b, source: { ...(b.source as object), sourceId: PLACEHOLDER_UUID } }
      : b,
  );
  const parsed = theoryBlocksSchema.safeParse(forSchema);
  const structure = parsed.success ? [] : parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);

  // 2. Citazioni.
  const snapshots = new Map<string, { text: string; textHash: string; vigenteAl: string | null; url: string }>();
  for (const f of await readdir(join(ROOT, 'sources'))) {
    const s = JSON.parse(await readFile(join(ROOT, 'sources', f), 'utf-8'));
    snapshots.set(s.slug, s);
  }
  const quotes = draft.blocks
    .map((b, index) => ({ b, index }))
    .filter(({ b }) => b.type === 'rule')
    .map(({ b, index }) => {
      const src = b.source as { source: string; ref: string; quote: string };
      const snap = snapshots.get(src.source);
      return {
        index,
        source: src.source,
        ref: src.ref,
        textHash: snap?.textHash ?? null,
        found: snap ? quoteFoundIn(src.quote, snap.text) : false,
        problem: snap ? undefined : 'fonte senza snapshot',
      };
    });

  // 3. Somiglianza con le QuizHint del tema.
  const proposals: ChapterProposal[] = await Promise.all(
    (await readdir(join(ROOT, 'topics'))).map(async (f) => JSON.parse(await readFile(join(ROOT, 'topics', f), 'utf-8'))),
  );
  const topic = proposals.find((p) => p.chapterNumber === draft.chapterNumber)?.topics.find((t) => t.slug === slug);
  if (!topic) throw new Error(`Tema ${slug} non trovato nelle proposte`);
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL mancante (DOTENV_CONFIG_PATH?)');
  const sql = neon(url);
  const questions = (await sql`
    SELECT q."externalId" AS id, q."correctAnswer" AS answer, h."descriptionHtml" AS hint
    FROM "QuizQuestion" q JOIN "QuizChapter" c ON c.id = q."chapterId"
    LEFT JOIN "QuizHint" h ON h.id = q."hintId"
    WHERE c."chapterNumber" = ${draft.chapterNumber} AND q."argumentId" = ANY(${topic.codes})
  `) as { id: number; answer: boolean; hint: string | null }[];
  const hintShingles = new Set<string>();
  for (const h of new Set(questions.map((q) => q.hint).filter(Boolean) as string[])) {
    for (const s of shingles(decodeEntities(h.replace(/<[^>]+>/g, ' ')))) hintShingles.add(s);
  }
  const lessonText = renderForReader(draft);
  const copied = [...shingles(lessonText)].filter((s) => hintShingles.has(s));

  // 4. Verificatore indipendente (se ha già risposto).
  const verifierPath = join(ROOT, 'reports', `${slug}.verifier.json`);
  let coverage: { ok: number; total: number; misses: { id: number; expected: 'V' | 'F'; got: string }[] } | null = null;
  let support: { ok: number; total: number; notSupported: number[] } | null = null;
  let verifiedBy: string | null = null;
  if (existsSync(verifierPath)) {
    const v = JSON.parse(await readFile(verifierPath, 'utf-8')) as VerifierFile;
    verifiedBy = v.model;
    const got = new Map(v.answers.map((a) => [a.id, a.answer]));
    const misses = questions
      .map((q) => ({ id: q.id, expected: (q.answer ? 'V' : 'F') as 'V' | 'F', got: got.get(q.id) ?? 'nessuna risposta' }))
      .filter((m) => m.got !== m.expected);
    coverage = { ok: questions.length - misses.length, total: questions.length, misses };
    if (v.support) {
      const ruleIdx = quotes.map((q) => q.index);
      const sup = new Map(v.support.map((s) => [s.index, s.supported]));
      const notSupported = ruleIdx.filter((i) => sup.get(i) !== true);
      support = { ok: ruleIdx.length - notSupported.length, total: ruleIdx.length, notSupported };
    }
  }

  const quotesFound = quotes.filter((q) => q.found).length;
  const passed =
    structure.length === 0 &&
    quotesFound === quotes.length &&
    copied.length === 0 &&
    coverage !== null &&
    coverage.ok === coverage.total &&
    support !== null &&
    support.ok === support.total;

  const report = {
    topicSlug: slug,
    checkedAt: new Date().toISOString(),
    verifiedBy,
    passed,
    questions: coverage,
    quotes: { found: quotesFound, total: quotes.length, items: quotes },
    support,
    structure,
    hintOverlap: { sharedEightWordSequences: copied.length, examples: copied.slice(0, 5) },
  };
  await mkdir(join(ROOT, 'reports'), { recursive: true });
  await writeFile(join(ROOT, 'reports', `${slug}.json`), `${JSON.stringify(report, null, 2)}\n`);

  console.log(`Tema ${slug}: ${passed ? 'PASSA' : 'NON PASSA (resta bozza)'}`);
  console.log(`- domande: ${coverage ? `${coverage.ok}/${coverage.total}` : 'verificatore non ancora eseguito'}`);
  console.log(`- citazioni trovate nello snapshot: ${quotesFound}/${quotes.length}`);
  for (const q of quotes.filter((x) => !x.found)) console.log(`    non trovata: blocco ${q.index} (${q.source} ${q.ref}) ${q.problem ?? ''}`);
  console.log(`- citazioni che sostengono la regola: ${support ? `${support.ok}/${support.total}` : 'verificatore non ancora eseguito'}`);
  console.log(`- struttura: ${structure.length ? structure.join('; ') : 'ok'}`);
  console.log(`- sequenze di 8 parole in comune con le QuizHint: ${copied.length}`);
  if (coverage?.misses.length) console.log(`    errori: ${coverage.misses.map((m) => `${m.id} (atteso ${m.expected}, dato ${m.got})`).join(', ')}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

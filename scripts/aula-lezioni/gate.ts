/**
 * Piano 008 — gate della lezione in aula (content/aula-lezioni/chNN.json).
 *
 * Solo slide (decisione 6). Niente soglia di copertura delle domande
 * (decisione 9: la misura il testo di studio). Controlla:
 *   - forma, affermazioni collegate, codici del listato coperti (checkAulaLesson);
 *   - ogni citazione ritrovata nel testo di legge salvato (content/quiz-theory/sources);
 *   - figure presenti tra le GIF del banco, scene esistenti in lib/aula/scenes.ts;
 *   - verificatore indipendente (Claude Code headless con l'abbonamento, mai API
 *     a pagamento): ogni affermazione è sostenuta dalla sua citazione e ogni
 *     slide non dice più delle sue affermazioni.
 * Rapporto in content/aula-lezioni/reports/chNN.json. Niente DB: la lezione
 * arriva con il codice.
 *
 * Uso:
 *   npx tsx scripts/aula-lezioni/gate.ts --chapter 2 [--no-verifier] [--dry-run] [--model <id>]
 */
import { existsSync } from 'fs';
import { mkdir, readFile, readdir, writeFile } from 'fs/promises';
import { homedir } from 'os';
import { basename, join } from 'path';
import { aulaSupportItems, checkAulaLesson } from '../../lib/aula/lesson-content';
import { sceneFor } from '../../lib/aula/scenes';
import { blocksHash } from '../../lib/autoscuole/quiz-theory-gate';
import { quoteFoundIn } from '../../lib/autoscuole/quiz-theory-text';
import {
  type VerifierOptions,
  type VerifierUsage,
  assertClaudeSubscription,
  judgeSupport,
  verifierId,
} from '../../lib/autoscuole/quiz-theory-verifier';
import type { ChapterProposal } from '../quiz-theory/topics';

const ROOT = join(__dirname, '../../content/aula-lezioni');
const THEORY = join(__dirname, '../../content/quiz-theory');
const IMAGES_DIR = process.env.QUIZ_IMAGES_DIR ?? join(homedir(), 'Developer/reglo/reglo/data/quiz-raw/avalla/public/images');

const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const flag = (n: string) => process.argv.includes(n);
const readJson = async <T,>(p: string) => JSON.parse(await readFile(p, 'utf-8')) as T;

async function main() {
  const chapter = Number(arg('--chapter'));
  if (!chapter) throw new Error('--chapter <n>');
  const nn = String(chapter).padStart(2, '0');
  const raw = await readJson<unknown>(join(ROOT, `ch${nn}.json`));
  const proposal = await readJson<ChapterProposal>(join(THEORY, 'topics', `ch${nn}.json`));
  const chapterCodes = [...new Set(proposal.topics.flatMap((t) => t.codes))];

  const { lesson, errors, warnings } = checkAulaLesson(raw, {
    chapterCodes,
    sceneExists: (k) => sceneFor(k) !== null,
  });
  if (!lesson) {
    console.log(`Lezione in aula ch${nn}: NON PASSA — schema`);
    for (const e of errors) console.log(`  - ${e}`);
    process.exitCode = 1;
    return;
  }

  const sources = new Map<string, { text: string; textHash: string }>();
  for (const f of (await readdir(join(THEORY, 'sources'))).filter((x) => x.endsWith('.json'))) {
    const s = await readJson<{ slug: string; text: string; textHash: string }>(join(THEORY, 'sources', f));
    sources.set(s.slug, s);
  }
  const quotes = lesson.claims.map((c) => {
    const snap = sources.get(c.source);
    return { claim: c.id, source: c.source, ref: c.ref, quote: c.quote, textHash: snap?.textHash ?? null, found: snap ? quoteFoundIn(c.quote, snap.text) : false };
  });
  for (const q of quotes) if (!q.found) errors.push(`citazione non trovata: ${q.claim} (${q.source} ${q.ref})`);
  for (const s of lesson.slides) {
    for (const f of s.figures ?? []) {
      if (!existsSync(join(IMAGES_DIR, basename(f.r2Key)))) errors.push(`slide ${s.id}: figura ${f.r2Key} non trovata tra le GIF del banco`);
    }
  }

  let support: { ok: number; total: number; notSupported: { label: string; note: string }[] } | null = null;
  const usage: VerifierUsage = { calls: 0, inputTokens: 0, outputTokens: 0 };
  const model = arg('--model');
  const verifiedBy = verifierId({ provider: 'claude-code', model });
  if (!flag('--no-verifier')) {
    assertClaudeSubscription();
    const opts: VerifierOptions = {
      provider: 'claude-code',
      model,
      loadImage: async () => '',
      writeImagePng: () => undefined,
      log: (m: string) => console.log(m),
    };
    const items = aulaSupportItems(lesson);
    const verdicts = await judgeSupport(items.map(({ index, text, quote }) => ({ index, text, quote })), opts, usage);
    const byIndex = new Map(verdicts.map((v) => [v.index, v]));
    const notSupported = items
      .filter((i) => byIndex.get(i.index)?.supported !== true)
      .map((i) => ({ label: i.label, note: byIndex.get(i.index)?.note ?? 'nessun giudizio' }));
    support = { ok: items.length - notSupported.length, total: items.length, notSupported };
  } else errors.push('verificatore non eseguito');
  if (support && support.ok < support.total) errors.push(`affermazioni o slide non sostenute: ${support.total - support.ok}`);

  const report = {
    gate: 'aula-gate-v1',
    chapterNumber: chapter,
    checkedAt: new Date().toISOString(),
    contentHash: blocksHash(lesson),
    verifiedBy: support ? verifiedBy : null,
    passed: errors.length === 0,
    slides: lesson.slides.length,
    quotes: { found: quotes.filter((q) => q.found).length, total: quotes.length, items: quotes },
    support,
    warnings,
    failures: errors,
    verifierUsage: support ? usage : null,
  };
  console.log(
    `Lezione in aula ch${nn}: ${report.passed ? 'PASSA' : 'NON PASSA'} — ${lesson.slides.length} slide, ` +
      `${report.quotes.found}/${report.quotes.total} citazioni trovate, ` +
      `${support ? `${support.ok}/${support.total} sostenute` : 'sostegno non verificato'}`,
  );
  for (const e of errors) console.log(`  - ${e}`);
  for (const s of support?.notSupported ?? []) console.log(`    ${s.label}: ${s.note}`);
  for (const w of warnings) console.log(`    avviso: ${w}`);
  if (support && !flag('--dry-run')) {
    await mkdir(join(ROOT, 'reports'), { recursive: true });
    await writeFile(join(ROOT, 'reports', `ch${nn}.json`), `${JSON.stringify(report, null, 2)}\n`);
  }
  if (!report.passed) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

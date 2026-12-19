/**
 * REG-978 — gate automatico di un tema di teoria (fase 4). Sostituisce check-draft.ts.
 *
 * Legge la bozza (content/quiz-theory/drafts/<slug>.json), fa i controlli
 * deterministici (struttura, citazioni nello snapshot, testo dalle QuizHint),
 * chiama il verificatore indipendente (Claude Code headless con l'abbonamento,
 * multimodale, due contesti separati: domande e citazioni; OpenAI solo come
 * opzione spenta), scrive il rapporto in
 * content/quiz-theory/reports/<slug>.json (+ <slug>.verifier.json con le
 * risposte grezze) e salva una NUOVA versione in QuizTheoryVersion:
 * PUBLISHED (e QuizTheoryTopic.publishedVersionId) solo se passa tutto,
 * altrimenti DRAFT con il rapporto. Una versione già pubblicata resta visibile
 * finché un'altra non passa il gate; allora la vecchia diventa RETIRED.
 *
 * Uso:
 *   DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/quiz-theory/gate.ts --topic <slug>
 *     --chapter <n>     tutte le bozze dell'argomento, una dopo l'altra
 *     --no-verifier     solo controlli deterministici, niente API, DB né file di rapporto
 *     --dry-run         verificatore sì, ma niente scritture (né DB né file di rapporto)
 *     --force           rifà il giro anche se la stessa bozza ha già una versione
 *     --model <id>      modello del verificatore (default claude-opus-5-5)
 *     --verifier openai --allow-paid-api   vecchio verificatore OpenAI (API a pagamento): solo
 *                       con l'ok esplicito di Tiziano; senza i due flag non parte mai
 *     --render          stampa la lezione come la legge il verificatore ed esce
 *
 * Immagini: le GIF del banco in locale (QUIZ_IMAGES_DIR, default
 * ~/Developer/reglo/reglo/data/quiz-raw/avalla/public/images).
 * Le fonti devono essere già nel DB (fetch-sources.ts --db).
 */
import 'dotenv/config';
import { execFileSync } from 'child_process';
import { randomUUID } from 'crypto';
import { existsSync } from 'fs';
import { mkdir, readFile, readdir, writeFile } from 'fs/promises';
import { homedir } from 'os';
import { basename, join } from 'path';
import { neon } from '@neondatabase/serverless';
import { theoryBlocksSchema } from '../../lib/autoscuole/quiz-theory-blocks';
import {
  type GateQuestion,
  type SourceText,
  type TheoryDraft,
  checkQuotes,
  checkStructure,
  evaluateGate,
  blocksHash,
  hintOverlap,
  lessonParts,
  renderLessonText,
  summarizeReport,
  supportItems,
} from '../../lib/autoscuole/quiz-theory-gate';
import { decodeEntities } from '../../lib/autoscuole/quiz-theory-text';
import {
  type VerifierOptions,
  type VerifierProvider,
  type VerifierUsage,
  answerQuestions,
  assertClaudeSubscription,
  judgeSupport,
  verifierId,
} from '../../lib/autoscuole/quiz-theory-verifier';
import type { ChapterProposal } from './topics';

const ROOT = join(__dirname, '../../content/quiz-theory');
const IMAGES_DIR = process.env.QUIZ_IMAGES_DIR ?? join(homedir(), 'Developer/reglo/reglo/data/quiz-raw/avalla/public/images');

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(name);

async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, 'utf-8')) as T;
}

async function loadImage(r2Key: string): Promise<string> {
  const path = join(IMAGES_DIR, basename(r2Key));
  if (!existsSync(path)) throw new Error(`Immagine non trovata in locale: ${path} (QUIZ_IMAGES_DIR?)`);
  const ext = path.split('.').pop()?.toLowerCase();
  const mime = ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'image/gif';
  return `data:${mime};base64,${(await readFile(path)).toString('base64')}`;
}

/** claude-code: la GIF del banco convertita in PNG (Read la apre come immagine). */
function writeImagePng(r2Key: string, destPath: string): void {
  const path = join(IMAGES_DIR, basename(r2Key));
  if (!existsSync(path)) throw new Error(`Immagine non trovata in locale: ${path} (QUIZ_IMAGES_DIR?)`);
  execFileSync('sips', ['-s', 'format', 'png', path, '--out', destPath], { stdio: 'ignore' });
}

function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL mancante (DOTENV_CONFIG_PATH?)');
  return neon(url);
}

async function runTopic(slug: string, ctx: { proposals: ChapterProposal[]; sources: Map<string, SourceText & { ref: string }> }) {
  const draft = await readJson<TheoryDraft>(join(ROOT, 'drafts', `${slug}.json`));
  if (flag('--render')) {
    process.stdout.write(`${renderLessonText(draft)}\n`);
    return true;
  }
  const chapter = ctx.proposals.find((p) => p.chapterNumber === draft.chapterNumber);
  const order = chapter?.topics.findIndex((t) => t.slug === slug) ?? -1;
  const topic = chapter?.topics[order];
  if (!chapter || !topic) throw new Error(`Tema ${slug} non trovato in topics/ch${String(draft.chapterNumber).padStart(2, '0')}.json`);

  const sql = db();
  const rows = (await sql`
    SELECT q."externalId" AS id, q."argumentId" AS code, q."questionText" AS text, q."imageKey" AS image,
           q."correctAnswer" AS answer, h."descriptionHtml" AS hint, q."retiredAt" IS NOT NULL AS retired
    FROM "QuizQuestion" q JOIN "QuizChapter" c ON c.id = q."chapterId"
    LEFT JOIN "QuizHint" h ON h.id = q."hintId"
    WHERE c."chapterNumber" = ${draft.chapterNumber} AND q."argumentId" = ANY(${topic.codes})
    ORDER BY q."argumentId", q."externalId"
  `) as (GateQuestion & { image: string | null; hint: string | null; retired: boolean })[];
  // REG-979: le domande ritirate dal listato non si devono più coprire. Le loro
  // spiegazioni restano nel controllo anti-copia (più severo, non meno).
  const questions: GateQuestion[] = rows.filter((r) => !r.retired).map((r) => ({
    id: r.id,
    code: r.code,
    text: r.text,
    answer: r.answer,
    ...(r.image ? { image: r.image } : {}),
  }));
  const hints = [...new Set(rows.map((r) => r.hint).filter(Boolean) as string[])].map((h) =>
    decodeEntities(h.replace(/<[^>]+>/g, ' ')),
  );

  const structure = checkStructure(draft);
  const quotes = checkQuotes(draft, ctx.sources);
  // Fonti ammesse: le affermazioni ministeriali del tema e i testi di legge citati dalla bozza.
  const cited = new Set(quotes.map((q) => q.source));
  const allowed = [
    ...questions.map((q) => q.text),
    ...[...cited].map((s) => ctx.sources.get(s)?.text ?? ''),
  ];
  const copied = hintOverlap(renderLessonText(draft), hints, allowed);
  const hash = blocksHash(draft.blocks);
  const provider: VerifierProvider = arg('--verifier') === 'openai' ? 'openai' : 'claude-code';
  if (arg('--verifier') && !['openai', 'claude-code'].includes(arg('--verifier')!)) throw new Error('--verifier: openai | claude-code');
  const model = arg('--model');
  const verifiedBy = verifierId({ provider, model });

  const writeDb = !flag('--no-verifier') && !flag('--dry-run');
  if (writeDb && !flag('--force')) {
    const same = (await sql`
      SELECT v.version, v.status FROM "QuizTheoryVersion" v JOIN "QuizTheoryTopic" t ON t.id = v."topicId"
      JOIN "QuizChapter" c ON c.id = t."chapterId"
      WHERE c."chapterNumber" = ${draft.chapterNumber} AND t.slug = ${slug}
        AND v."checkReport"->>'blocksHash' = ${hash} AND v."verifiedBy" = ${verifiedBy}
      ORDER BY v.version DESC LIMIT 1
    `) as { version: number; status: string }[];
    if (same.length) {
      console.log(`Tema ${slug}: bozza invariata, già versione ${same[0].version} (${same[0].status}). --force per rifare il giro.`);
      return same[0].status === 'PUBLISHED';
    }
  }

  // Verificatore indipendente.
  let verifier: Parameters<typeof evaluateGate>[0]['verifier'] = null;
  const usage: VerifierUsage = { calls: 0, inputTokens: 0, outputTokens: 0 };
  if (!flag('--no-verifier')) {
    let apiKey: string | undefined;
    if (provider === 'openai') {
      // API a pagamento: spenta. Serve il doppio consenso esplicito.
      if (!flag('--allow-paid-api')) throw new Error('Verificatore OpenAI spento: serve --allow-paid-api (solo con l\'ok di Tiziano)');
      apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) throw new Error('OPENAI_API_KEY mancante negli .env: il verificatore non può partire');
    } else {
      assertClaudeSubscription();
    }
    const opts: VerifierOptions = { provider, apiKey, model, loadImage, writeImagePng, log: (m: string) => console.log(m) };
    console.log(`Tema ${slug}: verificatore ${verifiedBy} su ${questions.length} domande`);
    const answers = await answerQuestions(
      lessonParts(draft),
      questions.map((q) => ({ id: q.id, text: q.text, ...(q.image ? { image: q.image } : {}) })),
      opts,
      usage,
    );
    const support = await judgeSupport(supportItems(draft), opts, usage);
    verifier = { model: verifiedBy, answers, support };
  }
  // --dry-run: niente file né DB (stampa e basta).
  if (verifier && !flag('--dry-run')) {
    await mkdir(join(ROOT, 'reports'), { recursive: true });
    await writeFile(
      join(ROOT, 'reports', `${slug}.verifier.json`),
      `${JSON.stringify({ model: verifiedBy, checkedAt: new Date().toISOString(), usage, answers: verifier.answers, support: verifier.support }, null, 2)}\n`,
    );
  }

  const report = evaluateGate({ draft, checkedAt: new Date(), structure, quotes, copied, questions, verifier });
  const reportWithUsage = { ...report, verifierUsage: verifier ? usage : null };
  // Senza verificatore il rapporto si stampa e basta: non deve coprire quello dell'ultimo giro vero.
  if (verifier && !flag('--dry-run')) {
    await mkdir(join(ROOT, 'reports'), { recursive: true });
    await writeFile(join(ROOT, 'reports', `${slug}.json`), `${JSON.stringify(reportWithUsage, null, 2)}\n`);
  }

  console.log(`Tema ${slug}: ${summarizeReport(report)}`);
  for (const f of report.failures) console.log(`  - ${f}`);
  for (const q of report.quotes.items.filter((x) => !x.found)) console.log(`    citazione non trovata: blocco ${q.index ?? 'programma'} (${q.source} ${q.ref}) ${q.problem ?? ''}`);
  for (const m of report.questions?.misses ?? []) console.log(`    ${m.id} [${m.code}] atteso ${m.expected}, dato ${m.got}: ${m.reason}${m.evidence ? ` — «${m.evidence}»` : ''}`);
  for (const s of report.support?.notSupported ?? []) console.log(`    ${s.claim ? `affermazione ${s.claim}` : s.sign ? `spiegazione del segnale «${s.sign}»` : `regola ${s.index}`} non sostenuta: ${s.note}`);
  for (const w of report.warnings) console.log(`    avviso: ${w}`);
  for (const x of report.hintOverlap.examples.slice(0, 5)) console.log(`    in comune con le QuizHint: «${x}»`);
  if (verifier) console.log(`  verificatore: ${usage.calls} chiamate, ${usage.inputTokens} token in, ${usage.outputTokens} out${usage.listCostUsd !== undefined ? ` (stima a listino ${usage.listCostUsd} $, coperta dall'abbonamento)` : ''}`);

  if (!writeDb) return report.passed;

  // Versione nel DB: fonti da slug a uuid, blocchi validati con lo schema vero.
  const refBySlug = new Map([...ctx.sources.values()].map((s) => [s.slug, s.ref]));
  const dbSources = (await sql`SELECT id, ref FROM "QuizTheorySource"`) as { id: string; ref: string }[];
  const idByRef = new Map(dbSources.map((s) => [s.ref, s.id]));
  const sourceId = (slugRef: string) => {
    const id = idByRef.get(refBySlug.get(slugRef) ?? '');
    if (!id) throw new Error(`Fonte ${slugRef} non caricata nel DB (fetch-sources.ts --db)`);
    return id;
  };
  const blocks = theoryBlocksSchema.parse(
    draft.blocks.map((b) => {
      if (b.type !== 'rule') return b;
      const s = b.source as { source: string; ref: string; quote: string };
      return { ...b, source: { sourceId: sourceId(s.source), ref: s.ref, quote: s.quote } };
    }),
  );
  const sourceRefs = report.quotes.items.map((q) => ({
    sourceId: sourceId(q.source),
    ref: q.ref,
    quote: q.quote,
    textHash: q.textHash,
    kind: q.index === null ? 'program' : q.claim ? 'claim' : 'rule',
  }));

  const [chapterRow] = (await sql`SELECT id FROM "QuizChapter" WHERE "chapterNumber" = ${draft.chapterNumber}`) as { id: string }[];
  const [topicRow] = (await sql`
    INSERT INTO "QuizTheoryTopic" ("chapterId", kind, slug, title, "order", "updatedAt")
    VALUES (${chapterRow.id}, 'TOPIC', ${slug}, ${draft.title}, ${order + 1}, now())
    ON CONFLICT ("chapterId", slug) DO UPDATE SET title = EXCLUDED.title, "order" = EXCLUDED."order", "updatedAt" = now()
    RETURNING id
  `) as { id: string }[];
  const [{ next }] = (await sql`
    SELECT COALESCE(MAX(version), 0) + 1 AS next FROM "QuizTheoryVersion" WHERE "topicId" = ${topicRow.id}
  `) as { next: number }[];
  const versionId = randomUUID();
  const status = report.passed ? 'PUBLISHED' : 'DRAFT';
  await sql.transaction([
    sql`
      INSERT INTO "QuizTheoryVersion" (id, "topicId", version, blocks, "sourceRefs", "checkReport", "generatedBy", "verifiedBy", status, "publishedAt")
      VALUES (${versionId}, ${topicRow.id}, ${next}, ${JSON.stringify(blocks)}::jsonb, ${JSON.stringify(sourceRefs)}::jsonb,
              ${JSON.stringify(reportWithUsage)}::jsonb, ${draft.generatedBy ?? null}, ${verifiedBy},
              ${status}::"QuizTheoryVersionStatus", ${report.passed ? new Date().toISOString() : null}::timestamp)
    `,
    // Pubblicata = visibile: la versione che prende il suo posto ritira la precedente.
    ...(report.passed
      ? [
          sql`UPDATE "QuizTheoryVersion" SET status = 'RETIRED' WHERE "topicId" = ${topicRow.id} AND status = 'PUBLISHED' AND id <> ${versionId}`,
          sql`UPDATE "QuizTheoryTopic" SET "publishedVersionId" = ${versionId}, "updatedAt" = now() WHERE id = ${topicRow.id}`,
        ]
      : []),
    sql`
      UPDATE "QuizArgument" SET "topicId" = ${topicRow.id}, "updatedAt" = now()
      WHERE "chapterId" = ${chapterRow.id} AND code = ANY(${topic.codes})
    `,
  ]);
  console.log(`  → QuizTheoryVersion v${next} ${status}${report.passed ? ' (pubblicata)' : ' (resta bozza)'}`);
  return report.passed;
}

async function main() {
  const proposals = await Promise.all(
    (await readdir(join(ROOT, 'topics')))
      .filter((f) => /^ch\d+\.json$/.test(f))
      .map((f) => readJson<ChapterProposal>(join(ROOT, 'topics', f))),
  );
  const sources = new Map<string, SourceText & { ref: string }>();
  for (const f of (await readdir(join(ROOT, 'sources'))).filter((x) => x.endsWith('.json'))) {
    const s = await readJson<SourceText & { ref: string }>(join(ROOT, 'sources', f));
    sources.set(s.slug, s);
  }

  const one = arg('--topic');
  const chapter = arg('--chapter');
  let slugs: string[];
  if (one) slugs = [one];
  else if (chapter) {
    const drafts = new Set((await readdir(join(ROOT, 'drafts'))).map((f) => f.replace(/\.json$/, '')));
    slugs = (proposals.find((p) => p.chapterNumber === Number(chapter))?.topics ?? [])
      .map((t) => t.slug)
      .filter((s) => drafts.has(s));
  } else throw new Error('--topic <slug> oppure --chapter <n>');

  let failed = 0;
  for (const s of slugs) if (!(await runTopic(s, { proposals, sources }))) failed++;
  if (slugs.length > 1) console.log(`\n${slugs.length - failed}/${slugs.length} temi passano il gate`);
  if (failed && !flag('--render')) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

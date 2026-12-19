/**
 * Piano 008, fase 3 — pubblica le lezioni di studio dai file del repo su un
 * altro database (staging, prod), senza rifare il gate.
 *
 * Il gate (`gate.ts`) gira sul DB dev e scrive il rapporto in
 * content/quiz-theory/reports/<slug>.json. Questo script prende la bozza e il
 * suo rapporto e pubblica SOLO se:
 *   - il rapporto è passato (gate-v2) ed è della stessa bozza (`blocksHash`);
 *   - ogni affermazione (`claims`) della bozza è nel rapporto, trovata, con la
 *     stessa citazione;
 *   - ogni fonte citata esiste nel DB di arrivo con lo stesso testo (`textHash`).
 * Altrimenti si ferma senza scrivere niente.
 *
 * Idempotente: se la versione pubblicata del tema ha già gli stessi blocchi e
 * le stesse fonti, il tema si salta. Le versioni sono immutabili: la vecchia
 * diventa RETIRED e resta nel DB (tornare indietro = ripubblicarla).
 * Prima di scrivere salva un backup JSON delle righe toccate.
 *
 * Uso:
 *   DOTENV_CONFIG_PATH=.env.staging npx tsx scripts/quiz-theory/publish-from-files.ts --chapters 2,11,14
 *     (senza --apply: prova a secco, dice cosa farebbe e non scrive)
 *   ... --apply [--backup-dir <dir>]
 *   ... --topic <slug>         un tema solo
 */
import 'dotenv/config';
import { randomUUID } from 'crypto';
import { existsSync } from 'fs';
import { mkdir, readFile, readdir, writeFile } from 'fs/promises';
import { homedir } from 'os';
import { join } from 'path';
import { neon } from '@neondatabase/serverless';
import { theoryBlocksSchema } from '../../lib/autoscuole/quiz-theory-blocks';
import { GATE_VERSION, blocksHash, type TheoryDraft } from '../../lib/autoscuole/quiz-theory-gate';
import type { ChapterProposal } from './topics';

const ROOT = join(__dirname, '../../content/quiz-theory');

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const flag = (name: string) => process.argv.includes(name);
const readJson = async <T,>(p: string) => JSON.parse(await readFile(p, 'utf-8')) as T;

type ReportQuote = {
  index: number | null;
  source: string;
  ref: string;
  quote: string;
  textHash: string;
  found: boolean;
  claim?: string;
};
type Report = {
  gate: string;
  topicSlug: string;
  blocksHash: string;
  verifiedBy: string | null;
  passed: boolean;
  quotes: { items: ReportQuote[] };
};
type SourceFile = { slug: string; ref: string; textHash: string };

/** Stesso JSON a parità di contenuto, a prescindere dall'ordine delle chiavi (jsonb le riordina). */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v as object)
      .sort()
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL mancante (DOTENV_CONFIG_PATH?)');
  const sql = neon(url);
  const apply = flag('--apply');
  const host = new URL(url.replace(/^postgres(ql)?:/, 'http:')).hostname;
  console.log(`DB: ${host}${apply ? '' : '  (prova a secco: niente scritture, --apply per pubblicare)'}`);

  const chapters = (arg('--chapters') ?? '').split(',').map(Number).filter(Boolean);
  const only = arg('--topic');
  if (!chapters.length && !only) throw new Error('--chapters 2,11,14 oppure --topic <slug>');

  const proposals = await Promise.all(
    (await readdir(join(ROOT, 'topics')))
      .filter((f) => /^ch\d+\.json$/.test(f))
      .map((f) => readJson<ChapterProposal>(join(ROOT, 'topics', f))),
  );
  const sourceFiles = new Map<string, SourceFile>();
  for (const f of (await readdir(join(ROOT, 'sources'))).filter((x) => x.endsWith('.json'))) {
    const s = await readJson<SourceFile>(join(ROOT, 'sources', f));
    sourceFiles.set(s.slug, s);
  }
  const dbSources = (await sql`SELECT id, ref, "textHash" FROM "QuizTheorySource"`) as { id: string; ref: string; textHash: string }[];
  const dbByRef = new Map(dbSources.map((s) => [s.ref, s]));

  // Temi da pubblicare: le bozze studio-v2 degli argomenti chiesti.
  type Job = { slug: string; chapter: ChapterProposal; order: number; codes: string[] };
  const jobs: Job[] = [];
  for (const p of proposals) {
    p.topics.forEach((t, i) => {
      const wanted = only ? t.slug === only : chapters.includes(p.chapterNumber);
      if (wanted && existsSync(join(ROOT, 'drafts', `${t.slug}.json`))) jobs.push({ slug: t.slug, chapter: p, order: i, codes: t.codes });
    });
  }
  if (!jobs.length) throw new Error('Nessuna bozza trovata');

  // 1. Controlli su tutti i temi prima di scrivere qualsiasi cosa.
  type Ready = Job & { draft: TheoryDraft; report: Report; blocks: unknown; sourceRefs: unknown[] };
  const ready: Ready[] = [];
  const problems: string[] = [];
  for (const j of jobs) {
    const draft = await readJson<TheoryDraft>(join(ROOT, 'drafts', `${j.slug}.json`));
    if (draft.format !== 'studio-v2') {
      console.log(`  ${j.slug}: non è studio-v2, si salta`);
      continue;
    }
    const reportPath = join(ROOT, 'reports', `${j.slug}.json`);
    if (!existsSync(reportPath)) {
      problems.push(`${j.slug}: manca il rapporto del gate`);
      continue;
    }
    const report = await readJson<Report>(reportPath);
    const errs: string[] = [];
    if (report.gate !== GATE_VERSION) errs.push(`rapporto ${report.gate}, serve ${GATE_VERSION}`);
    if (!report.passed) errs.push('il rapporto non è passato');
    if (report.blocksHash !== blocksHash(draft.blocks)) errs.push('la bozza è cambiata dopo il gate (blocksHash diverso)');
    for (const c of draft.claims ?? []) {
      const q = report.quotes.items.find((x) => x.claim === c.id);
      if (!q || !q.found || q.quote !== c.quote || q.source !== c.source) errs.push(`affermazione ${c.id} non verificata nel rapporto`);
    }
    const missing = report.quotes.items.filter((q) => !q.found);
    if (missing.length) errs.push(`${missing.length} citazioni non trovate nel rapporto`);

    const sourceId = (slug: string, textHash?: string) => {
      const file = sourceFiles.get(slug);
      const row = file ? dbByRef.get(file.ref) : undefined;
      if (!file || !row) {
        errs.push(`fonte ${slug} assente nel DB di arrivo`);
        return 'x';
      }
      if (textHash && row.textHash !== textHash) errs.push(`fonte ${slug}: testo diverso nel DB di arrivo (textHash)`);
      return row.id;
    };
    const blocks = draft.blocks.map((b) => {
      if (b.type !== 'rule') return b;
      const s = b.source as { source: string; ref: string; quote: string };
      return { ...b, source: { sourceId: sourceId(s.source), ref: s.ref, quote: s.quote } };
    });
    const sourceRefs = report.quotes.items.map((q) => ({
      sourceId: sourceId(q.source, q.textHash),
      ref: q.ref,
      quote: q.quote,
      textHash: q.textHash,
      kind: q.index === null ? 'program' : q.claim ? 'claim' : 'rule',
    }));
    const parsed = theoryBlocksSchema.safeParse(blocks);
    if (!parsed.success) errs.push(`blocchi non validi: ${parsed.error.issues[0]?.message}`);
    if (errs.length) problems.push(...[...new Set(errs)].map((e) => `${j.slug}: ${e}`));
    else ready.push({ ...j, draft, report, blocks: parsed.data, sourceRefs });
  }
  if (problems.length) {
    console.error(`\nNon si pubblica niente:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    process.exitCode = 1;
    return;
  }

  // 2. Cosa cambia.
  const chapterRows = (await sql`SELECT id, "chapterNumber" FROM "QuizChapter" WHERE "chapterNumber" = ANY(${[...new Set(ready.map((r) => r.chapter.chapterNumber))]})`) as { id: string; chapterNumber: number }[];
  const chapterId = new Map(chapterRows.map((c) => [c.chapterNumber, c.id]));
  const current = (await sql`
    SELECT t.id, t.slug, t."chapterId", t.title, t."order", t."publishedVersionId", v.blocks, v."sourceRefs", v.version
    FROM "QuizTheoryTopic" t LEFT JOIN "QuizTheoryVersion" v ON v.id = t."publishedVersionId"
    WHERE t."chapterId" = ANY(${[...chapterId.values()]})
  `) as { id: string; slug: string; chapterId: string; title: string; order: number; publishedVersionId: string | null; blocks: unknown; sourceRefs: unknown; version: number | null }[];
  // Temi uguali nei blocchi ma col titolo cambiato: si aggiorna solo il titolo, niente versione nuova.
  const titleOnly: { id: string; title: string }[] = [];
  const todo = ready.filter((r) => {
    const cur = current.find((c) => c.slug === r.slug && c.chapterId === chapterId.get(r.chapter.chapterNumber));
    const same = cur && stable(cur.blocks) === stable(r.blocks) && stable(cur.sourceRefs) === stable(r.sourceRefs);
    const retitle = same && cur!.title !== r.draft.title;
    if (retitle) titleOnly.push({ id: cur!.id, title: r.draft.title });
    console.log(`  ${r.slug}: ${same ? `già pubblicato (v${cur!.version}), si salta${retitle ? ` — solo il titolo diventa «${r.draft.title}»` : ''}` : cur?.publishedVersionId ? `nuova versione al posto della v${cur.version}` : 'prima versione'}`);
    return !same;
  });
  const fileSlugs = new Set(ready.map((r) => r.slug));
  for (const c of current) {
    const inChapter = ready.some((r) => chapterId.get(r.chapter.chapterNumber) === c.chapterId);
    if (inChapter && !fileSlugs.has(c.slug) && !proposals.some((p) => p.intro?.slug === c.slug)) {
      console.log(`  avviso: il tema ${c.slug} è nel DB ma non nei file (resta com'è)`);
    }
  }
  console.log(`\n${todo.length} temi da pubblicare, ${ready.length - todo.length} già a posto, ${titleOnly.length} col solo titolo da aggiornare`);
  if (!apply) return;
  for (const t of titleOnly) {
    await sql`UPDATE "QuizTheoryTopic" SET title = ${t.title}, "updatedAt" = now() WHERE id = ${t.id}`;
    console.log(`  → titolo aggiornato: ${t.title}`);
  }
  if (!todo.length) return;

  // 3. Backup delle righe toccate, fuori da /tmp.
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13);
  const dir = arg('--backup-dir') ?? join(homedir(), 'Developer/reglo/.claude-backups', `piano008-publish-${host.split('.')[0]}-${stamp}`);
  await mkdir(dir, { recursive: true });
  const ids = [...chapterId.values()];
  const backup = {
    topics: await sql`SELECT * FROM "QuizTheoryTopic" WHERE "chapterId" = ANY(${ids})`,
    versions: await sql`SELECT v.* FROM "QuizTheoryVersion" v JOIN "QuizTheoryTopic" t ON t.id = v."topicId" WHERE t."chapterId" = ANY(${ids})`,
    arguments: await sql`SELECT * FROM "QuizArgument" WHERE "chapterId" = ANY(${ids})`,
  };
  await writeFile(join(dir, 'backup.json'), `${JSON.stringify(backup, null, 2)}\n`);
  console.log(`Backup: ${join(dir, 'backup.json')} (${backup.topics.length} temi, ${backup.versions.length} versioni, ${backup.arguments.length} codici)`);

  // 4. Scrittura, un tema per transazione.
  for (const r of todo) {
    const chId = chapterId.get(r.chapter.chapterNumber)!;
    const [topicRow] = (await sql`
      INSERT INTO "QuizTheoryTopic" ("chapterId", kind, slug, title, "order", "updatedAt")
      VALUES (${chId}, 'TOPIC', ${r.slug}, ${r.draft.title}, ${r.order + 1}, now())
      ON CONFLICT ("chapterId", slug) DO UPDATE SET title = EXCLUDED.title, "order" = EXCLUDED."order", "updatedAt" = now()
      RETURNING id
    `) as { id: string }[];
    const [{ next }] = (await sql`SELECT COALESCE(MAX(version), 0) + 1 AS next FROM "QuizTheoryVersion" WHERE "topicId" = ${topicRow.id}`) as { next: number }[];
    const versionId = randomUUID();
    await sql.transaction([
      sql`
        INSERT INTO "QuizTheoryVersion" (id, "topicId", version, blocks, "sourceRefs", "checkReport", "generatedBy", "verifiedBy", status, "publishedAt")
        VALUES (${versionId}, ${topicRow.id}, ${next}, ${JSON.stringify(r.blocks)}::jsonb, ${JSON.stringify(r.sourceRefs)}::jsonb,
                ${JSON.stringify(r.report)}::jsonb, ${r.draft.generatedBy ?? null}, ${r.report.verifiedBy},
                'PUBLISHED'::"QuizTheoryVersionStatus", ${new Date().toISOString()}::timestamp)
      `,
      sql`UPDATE "QuizTheoryVersion" SET status = 'RETIRED' WHERE "topicId" = ${topicRow.id} AND status = 'PUBLISHED' AND id <> ${versionId}`,
      sql`UPDATE "QuizTheoryTopic" SET "publishedVersionId" = ${versionId}, "updatedAt" = now() WHERE id = ${topicRow.id}`,
      sql`UPDATE "QuizArgument" SET "topicId" = ${topicRow.id}, "updatedAt" = now() WHERE "chapterId" = ${chId} AND code = ANY(${r.codes})`,
    ]);
    console.log(`  → ${r.slug}: v${next} PUBLISHED`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

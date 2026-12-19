/**
 * Piano 008 — materiale per scrivere un tema (o un argomento intero): domande
 * ministeriali in vigore dei suoi codici e testi di legge salvati. Niente
 * spiegazioni di terzi (QuizHint): non si leggono mai.
 *
 * Uso:
 *   DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/quiz-theory/pack.ts --topic <slug>
 *   DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/quiz-theory/pack.ts --chapter <n> [--no-sources]
 */
import 'dotenv/config';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { neon } from '@neondatabase/serverless';
import type { ChapterProposal } from './topics';

const ROOT = join(__dirname, '../../content/quiz-theory');
const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

async function main() {
  const one = arg('--topic');
  const chapterArg = arg('--chapter');
  const files = await import('fs/promises').then((f) => f.readdir(join(ROOT, 'topics')));
  const proposals: ChapterProposal[] = await Promise.all(
    files.filter((f) => /^ch\d+\.json$/.test(f)).map(async (f) => JSON.parse(await readFile(join(ROOT, 'topics', f), 'utf-8'))),
  );
  const chapter = one
    ? proposals.find((p) => p.topics.some((t) => t.slug === one))
    : proposals.find((p) => p.chapterNumber === Number(chapterArg));
  if (!chapter) throw new Error('--topic <slug> oppure --chapter <n>');
  const topics = one ? chapter.topics.filter((t) => t.slug === one) : chapter.topics;
  const sql = neon(process.env.DATABASE_URL!);

  for (const t of topics) {
    const rows = (await sql`
      SELECT q."externalId" AS id, q."argumentId" AS code, q."questionText" AS text, q."imageKey" AS image, q."correctAnswer" AS answer
      FROM "QuizQuestion" q JOIN "QuizChapter" c ON c.id = q."chapterId"
      WHERE c."chapterNumber" = ${chapter.chapterNumber} AND q."argumentId" = ANY(${t.codes}) AND q."retiredAt" IS NULL
      ORDER BY q."argumentId", q."externalId"
    `) as { id: number; code: string; text: string; image: string | null; answer: boolean }[];
    console.log(`\n# TEMA ${t.slug} — ${t.title} (codici ${t.codes.join(', ')}; ${rows.length} domande)`);
    console.log(`fonti del tema: ${t.sources.join(', ')}`);
    for (const r of rows) console.log(`${r.id} [${r.code}] ${r.answer ? 'V' : 'F'} ${r.text.trim()}${r.image ? ` (figura ${r.image})` : ''}`);
  }
  if (process.argv.includes('--no-sources')) return;
  const slugs = [...new Set(topics.flatMap((t) => t.sources))];
  for (const s of slugs) {
    const src = JSON.parse(await readFile(join(ROOT, 'sources', `${s}.json`), 'utf-8')) as { ref: string; title: string; text: string };
    console.log(`\n# FONTE ${s} — ${src.title}\n${src.text}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

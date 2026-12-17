/**
 * REG-978 — importa i codici ministeriali (QuizQuestion.argumentId) in
 * QuizArgument, uno per coppia (codice, capitolo), con un nome provvisorio
 * solo interno preso dal dataset ed0ardo (licenza MIT), abbinato per testo
 * normalizzato della domanda (voto di maggioranza).
 *
 * Idempotente: rilanciato aggiorna solo sourceName, non tocca topicId.
 *
 * Uso:
 *   DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/quiz-arguments-import.ts [--dry-run] [--raw-dir <data/quiz-raw>]
 * Il worktree non ha data/: passare --raw-dir ~/Developer/reglo/reglo/data/quiz-raw
 */
import 'dotenv/config';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { neon } from '@neondatabase/serverless';

type Ed0ardo = Record<string, Record<string, { q: string; a: boolean; img?: string }[]>>;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const DRY_RUN = process.argv.includes('--dry-run');
const RAW_DIR = arg('--raw-dir') ?? join(__dirname, '../data/quiz-raw');

export function normalizeQuestion(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL mancante (DOTENV_CONFIG_PATH?)');
  const sql = neon(url);

  const ed0ardo = JSON.parse(
    await readFile(join(RAW_DIR, 'ed0ardo/quizPatenteB2023.json'), 'utf-8'),
  ) as Ed0ardo;
  const nameByText = new Map<string, string>();
  for (const [chapterSlug, topics] of Object.entries(ed0ardo)) {
    for (const [topicSlug, questions] of Object.entries(topics)) {
      for (const q of questions) nameByText.set(normalizeQuestion(q.q), `${chapterSlug} › ${topicSlug}`);
    }
  }

  const rows = (await sql`
    SELECT q."argumentId" AS code, q."chapterId" AS "chapterId", c."chapterNumber" AS "chapterNumber", q."questionText" AS text
    FROM "QuizQuestion" q JOIN "QuizChapter" c ON c.id = q."chapterId"
    -- Solo il banco ministeriale (capitoli 1-25): le domande demo di Aula
    -- (capitolo 999, codice "demo") non sono codici ministeriali.
    WHERE c."chapterNumber" BETWEEN 1 AND 25
  `) as { code: string; chapterId: string; chapterNumber: number; text: string }[];

  const groups = new Map<string, { code: string; chapterId: string; chapterNumber: number; votes: Map<string, number>; total: number }>();
  for (const r of rows) {
    const key = `${r.code}|${r.chapterId}`;
    let g = groups.get(key);
    if (!g) {
      g = { code: r.code, chapterId: r.chapterId, chapterNumber: r.chapterNumber, votes: new Map(), total: 0 };
      groups.set(key, g);
    }
    g.total++;
    const name = nameByText.get(normalizeQuestion(r.text));
    if (name) g.votes.set(name, (g.votes.get(name) ?? 0) + 1);
  }

  const records = [...groups.values()]
    .sort((a, b) => a.code.localeCompare(b.code) || a.chapterNumber - b.chapterNumber)
    .map((g) => {
      const best = [...g.votes.entries()].sort((a, b) => b[1] - a[1])[0];
      return { code: g.code, chapterId: g.chapterId, chapterNumber: g.chapterNumber, total: g.total, sourceName: best?.[0] ?? null };
    });

  const codes = new Set(records.map((r) => r.code));
  const named = records.filter((r) => r.sourceName).length;
  console.log(`Domande: ${rows.length} · codici: ${codes.size} · coppie codice/capitolo: ${records.length} · con nome provvisorio: ${named}`);
  for (const r of records.filter((x) => !x.sourceName)) {
    console.log(`  senza nome: ${r.code} (cap. ${r.chapterNumber}, ${r.total} domande)`);
  }

  if (DRY_RUN) {
    console.log('--dry-run: niente scritto.');
    return;
  }

  await sql`
    INSERT INTO "QuizArgument" ("code", "chapterId", "sourceName", "updatedAt")
    SELECT t.code, t."chapterId"::uuid, t."sourceName", now()
    FROM unnest(${records.map((r) => r.code)}::text[], ${records.map((r) => r.chapterId)}::text[], ${records.map((r) => r.sourceName)}::text[])
      AS t(code, "chapterId", "sourceName")
    ON CONFLICT ("code", "chapterId") DO UPDATE SET "sourceName" = EXCLUDED."sourceName", "updatedAt" = now()
  `;
  const [{ count }] = (await sql`SELECT count(*)::int AS count FROM "QuizArgument"`) as { count: number }[];
  console.log(`QuizArgument: ${count} righe.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

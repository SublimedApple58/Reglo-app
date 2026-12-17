/**
 * REG-978 — temi proposti per argomento (content/quiz-theory/topics/chNN.json).
 *
 *   check [--chapters 2,11,14]   ogni codice del capitolo in esattamente un tema,
 *                                nessun tema senza domande; stampa la tabella dei temi
 *   questions --topic <slug> [--no-answers] [--out file.json]
 *                                domande del tema (per la bozza e per il verificatore:
 *                                con --no-answers niente soluzioni)
 *
 * Uso: DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/quiz-theory/topics.ts check
 */
import 'dotenv/config';
import { readFile, readdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { neon } from '@neondatabase/serverless';

const TOPICS_DIR = join(__dirname, '../../content/quiz-theory/topics');

export type TopicProposal = {
  slug: string;
  title: string;
  codes: string[];
  sources: string[];
  figures?: string[];
};
export type ChapterProposal = {
  chapterNumber: number;
  intro: { slug: string; title: string };
  topics: TopicProposal[];
};

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function loadProposals(): Promise<ChapterProposal[]> {
  const files = (await readdir(TOPICS_DIR)).filter((f) => /^ch\d+\.json$/.test(f)).sort();
  return Promise.all(files.map(async (f) => JSON.parse(await readFile(join(TOPICS_DIR, f), 'utf-8'))));
}

function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL mancante (DOTENV_CONFIG_PATH?)');
  return neon(url);
}

async function check() {
  const sql = db();
  const only = arg('--chapters')?.split(',').map(Number);
  const proposals = (await loadProposals()).filter((p) => !only || only.includes(p.chapterNumber));
  let errors = 0;
  for (const p of proposals) {
    const rows = (await sql`
      SELECT a.code, a."sourceName", count(q.id)::int AS n
      FROM "QuizArgument" a
      JOIN "QuizChapter" c ON c.id = a."chapterId"
      LEFT JOIN "QuizQuestion" q ON q."argumentId" = a.code AND q."chapterId" = a."chapterId"
        AND q."retiredAt" IS NULL -- REG-979: le ritirate dal listato non contano
      WHERE c."chapterNumber" = ${p.chapterNumber}
      GROUP BY a.code, a."sourceName"
    `) as { code: string; sourceName: string | null; n: number }[];
    const counts = new Map(rows.map((r) => [r.code, r.n]));
    const seen = new Map<string, string>();
    const problems: string[] = [];
    for (const t of p.topics) {
      for (const c of t.codes) {
        if (!counts.has(c)) problems.push(`${t.slug}: codice ${c} non è dell'argomento ${p.chapterNumber}`);
        if (seen.has(c)) problems.push(`codice ${c} in due temi: ${seen.get(c)} e ${t.slug}`);
        seen.set(c, t.slug);
      }
      const n = t.codes.reduce((s, c) => s + (counts.get(c) ?? 0), 0);
      if (n === 0) problems.push(`${t.slug}: tema senza domande`);
    }
    for (const c of counts.keys()) if (!seen.has(c)) problems.push(`codice ${c} senza tema`);

    const total = [...counts.values()].reduce((s, n) => s + n, 0);
    console.log(`\n## Argomento ${p.chapterNumber} — ${p.intro.title}: ${p.topics.length} temi, ${counts.size} codici, ${total} domande`);
    console.log('| # | Tema | Codici | Domande | Fonti |');
    console.log('|---|---|---|---|---|');
    p.topics.forEach((t, i) => {
      const n = t.codes.reduce((s, c) => s + (counts.get(c) ?? 0), 0);
      console.log(`| ${i + 1} | ${t.title} | ${t.codes.length} | ${n} | ${t.sources.join(', ') || '—'} |`);
    });
    if (problems.length) {
      errors += problems.length;
      console.log(problems.map((x) => `ERRORE ${x}`).join('\n'));
    } else console.log('Struttura ok: ogni codice in esattamente un tema, nessun tema vuoto.');
  }
  if (errors) process.exit(1);
}

async function questions() {
  const slug = arg('--topic');
  if (!slug) throw new Error('--topic <slug> obbligatorio');
  const proposals = await loadProposals();
  const found = proposals.flatMap((p) => p.topics.map((t) => ({ p, t }))).find((x) => x.t.slug === slug);
  if (!found) throw new Error(`Tema ${slug} non trovato`);
  const withAnswers = !process.argv.includes('--no-answers');
  const sql = db();
  const rows = (await sql`
    SELECT q."externalId" AS id, q."argumentId" AS code, q."questionText" AS text, q."imageKey" AS image, q."correctAnswer" AS answer
    FROM "QuizQuestion" q JOIN "QuizChapter" c ON c.id = q."chapterId"
    WHERE c."chapterNumber" = ${found.p.chapterNumber} AND q."argumentId" = ANY(${found.t.codes})
      AND q."retiredAt" IS NULL -- REG-979
    ORDER BY q."argumentId", q."externalId"
  `) as { id: number; code: string; text: string; image: string | null; answer: boolean }[];
  const out = rows.map((r) => ({
    id: r.id,
    code: r.code,
    text: r.text,
    ...(r.image ? { image: r.image } : {}),
    ...(withAnswers ? { answer: r.answer } : {}),
  }));
  const json = `${JSON.stringify(out, null, 2)}\n`;
  const file = arg('--out');
  if (file) {
    await writeFile(file, json);
    console.log(`${out.length} domande → ${file}`);
  } else process.stdout.write(json);
}

const cmd = process.argv[2];
(cmd === 'check' ? check() : cmd === 'questions' ? questions() : Promise.reject(new Error('comando: check | questions'))).catch(
  (e) => {
    console.error(e);
    process.exit(1);
  },
);

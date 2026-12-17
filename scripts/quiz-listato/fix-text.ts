/**
 * REG-979 — Riporta alla grafia ufficiale del listato i testi del capitolo 23
 * che l'import aveva rovinato (apostrofi persi: «Lansia», «lattenzione»…).
 * Cambia SOLO `questionText`: stessa domanda, stessa risposta, stesso id.
 *
 *   DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/quiz-listato/fix-text.ts [--apply]
 *
 * Riapplicabile: dopo la correzione il testo è uguale al listato e non viene più scelto.
 * Le altre due differenze di grafia restano come sono (decisione di Tiziano, 17/12):
 * 97114 «a seconda» (refuso del listato: «a seconde») e 96003 («D, EeS» è un
 * difetto dell'estrazione dal PDF).
 */
import "dotenv/config";
import { neon } from "@neondatabase/serverless";
import { readFileSync } from "node:fs";
import path from "node:path";
import { compareBank, LISTATO } from "./compare";
import type { ListatoItem } from "./parse";

const CHAPTER = 23;

async function main() {
  const apply = process.argv.includes("--apply");
  const { items } = JSON.parse(readFileSync(path.join(process.cwd(), LISTATO), "utf8")) as { items: ListatoItem[] };
  const sql = neon(process.env.DATABASE_URL!);
  const db = (await sql`
    SELECT q.id, q."externalId", q."argumentId", c."chapterNumber" AS chapter,
           q."questionText" AS text, q."correctAnswer" AS answer, q."imageKey", q."retiredAt"
    FROM "QuizQuestion" q JOIN "QuizChapter" c ON c.id = q."chapterId"
    WHERE c."chapterNumber" BETWEEN 1 AND 25`) as Parameters<typeof compareBank>[0];
  const fixes = compareBank(db, items).matched.filter(
    (m) => m.spelling && m.q.chapter === CHAPTER && m.q.answer === m.it.answer,
  );
  for (const f of fixes) console.log(`${f.q.externalId}: «${f.q.text.trim()}» → «${f.it.text}»`);
  console.log(`Testi da correggere: ${fixes.length}`);
  if (!apply || fixes.length === 0) return;
  const done = await sql.transaction(
    fixes.map((f) => sql`UPDATE "QuizQuestion" SET "questionText" = ${f.it.text} WHERE id = ${f.q.id}::uuid RETURNING id`),
  );
  console.log(`Corretti: ${done.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

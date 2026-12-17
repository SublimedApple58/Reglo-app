/**
 * REG-979 — Toglie le domande ritirate (`retiredAt`) da tutte le schede salvate:
 * standard (setId null) e giri rigenerati dalle autoscuole (REG-975).
 *
 *   DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/quiz-listato/fix-schede.ts [--apply]
 *
 * Tocca solo le schede che contengono una ritirata, così chi ha già fatto le
 * altre ritrova le stesse domande:
 * - scheda di capitolo: la ritirata si toglie (la scheda scende a 29, 28…);
 * - scheda d'esame: resta di 30, la ritirata è sostituita da una domanda attiva
 *   dello stesso capitolo che non è già nella scheda (scelta fissa, dal seme
 *   della scheda: rilanciare lo script dà lo stesso risultato).
 * Le sessioni già fatte hanno le loro `questionIds`: lo storico non cambia.
 */
import "dotenv/config";
import { neon } from "@neondatabase/serverless";

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h >>> 0;
}

async function main() {
  const apply = process.argv.includes("--apply");
  const sql = neon(process.env.DATABASE_URL!);
  const questions = (await sql`
    SELECT id, "chapterId", "externalId", "retiredAt" IS NOT NULL AS retired
    FROM "QuizQuestion" ORDER BY "externalId"`) as {
    id: string;
    chapterId: string;
    externalId: number;
    retired: boolean;
  }[];
  const byId = new Map(questions.map((q) => [q.id, q]));
  const activeByChapter = new Map<string, string[]>();
  for (const q of questions) {
    if (q.retired) continue;
    activeByChapter.set(q.chapterId, [...(activeByChapter.get(q.chapterId) ?? []), q.id]);
  }
  const retiredIds = questions.filter((q) => q.retired).map((q) => q.id);
  if (retiredIds.length === 0) {
    console.log("Nessuna domanda ritirata: niente da fare.");
    return;
  }

  const schede = (await sql`
    SELECT id, type, "setId", "schedaNumber", "questionIds"
    FROM "QuizScheda" WHERE "questionIds" && ${retiredIds}::uuid[]`) as {
    id: string;
    type: "CHAPTER" | "EXAM";
    setId: string | null;
    schedaNumber: number;
    questionIds: string[];
  }[];

  const updates: { id: string; ids: string[] }[] = [];
  const summary = { CHAPTER: { standard: 0, giri: 0, tolte: 0 }, EXAM: { standard: 0, giri: 0, sostituite: 0 } };
  for (const sc of schede) {
    const scope = sc.setId ? "giri" : "standard";
    let ids: string[];
    if (sc.type === "CHAPTER") {
      ids = sc.questionIds.filter((id) => !byId.get(id)?.retired);
      summary.CHAPTER[scope]++;
      summary.CHAPTER.tolte += sc.questionIds.length - ids.length;
    } else {
      const inScheda = new Set(sc.questionIds);
      ids = sc.questionIds.map((id, pos) => {
        const q = byId.get(id);
        if (!q?.retired) return id;
        const pool = (activeByChapter.get(q.chapterId) ?? []).filter((c) => !inScheda.has(c));
        if (pool.length === 0) throw new Error(`Nessuna domanda attiva per sostituire ${q.externalId}`);
        const pick = pool[hashString(`${sc.id}:${pos}`) % pool.length];
        inScheda.add(pick);
        summary.EXAM.sostituite++;
        return pick;
      });
      summary.EXAM[scope]++;
    }
    updates.push({ id: sc.id, ids });
  }
  console.log(`Schede con domande ritirate: ${schede.length}`, JSON.stringify(summary));
  if (!apply) return;
  const done = await sql.transaction(
    updates.map(
      (u) => sql`UPDATE "QuizScheda" SET "questionIds" = ${u.ids}::uuid[], "totalQuestions" = ${u.ids.length}
                 WHERE id = ${u.id}::uuid`,
    ),
  );
  console.log(`Schede aggiornate: ${done.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

/**
 * REG-979 — Confronta il banco `QuizQuestion` con il listato ministeriale salvato
 * da `parse.ts` (unica fonte) e, con `--apply`, ritira le domande che il listato
 * non contiene più (`retiredAt`, mai cancellazioni).
 *
 *   DOTENV_CONFIG_PATH=.env.dev npx tsx scripts/quiz-listato/compare.ts [--apply]
 *
 * Abbinamento: stesso testo normalizzato + stessa risposta, contando le copie
 * (lo stesso testo compare con figure diverse). Se il listato ha meno copie di
 * noi, resta la riga la cui figura appartiene al quesito ministeriale giusto:
 * il quesito di ogni (codice argomento, figura) si ricava dalle affermazioni che
 * hanno un testo unico nel listato. Le differenze di sola grafia (apostrofi,
 * refusi di una lettera) contano come la stessa domanda.
 */
import "dotenv/config";
import { neon } from "@neondatabase/serverless";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ListatoItem } from "./parse";

export const LISTATO = "content/quiz-listato/listato-ab-2026-09-21.json";
const REPORT = "content/quiz-listato/confronto-ab-2026-09-21.json";
export const RETIRED_REASON = "listato-ab-2026-09-21";

type DbRow = {
  id: string;
  externalId: number;
  argumentId: string;
  chapter: number;
  text: string;
  answer: boolean;
  imageKey: string | null;
  retiredAt: string | null;
};

export function normText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[’`´¿]/g, "'")
    .trim()
    .replace(/\(\d+\)\s*$/, "")
    .replace(/[^a-z0-9']+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
/** Chiave d'abbinamento: niente spazi né apostrofi (l'import ha perso gli apostrofi, il PDF a volte gli spazi). */
export const matchKey = (s: string) => normText(s).replace(/[' ]/g, "");

function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return 1 - prev[n] / Math.max(m, n);
}

export function compareBank(db: DbRow[], listato: ListatoItem[]) {
  const figKey = (q: DbRow) => `${q.argumentId}|${q.imageKey ?? ""}`;
  const byKey = new Map<string, ListatoItem[]>();
  for (const it of listato) {
    const k = matchKey(it.text);
    byKey.set(k, [...(byKey.get(k) ?? []), it]);
  }
  // quesito ministeriale di ogni (codice, figura), dai testi unici
  const votes = new Map<string, Map<number, number>>();
  for (const q of db) {
    const its = byKey.get(matchKey(q.text));
    if (its?.length !== 1) continue;
    const v = votes.get(figKey(q)) ?? new Map<number, number>();
    v.set(its[0].quesito, (v.get(its[0].quesito) ?? 0) + 1);
    votes.set(figKey(q), v);
  }
  const quesitoOf = new Map<string, number>();
  for (const [k, v] of votes) quesitoOf.set(k, [...v.entries()].sort((a, b) => b[1] - a[1])[0][0]);

  const used = new Set<number>();
  const matched: { q: DbRow; it: ListatoItem; spelling: boolean }[] = [];
  const answerChanged: { q: DbRow; it: ListatoItem }[] = [];
  let pending: DbRow[] = [];

  const take = (cands: ListatoItem[]) => cands.find((it) => !used.has(it.n));
  // 1) stesso testo, stessa risposta, quesito della figura  2) stesso testo e risposta altrove
  for (const pass of [1, 2]) {
    const next: DbRow[] = [];
    for (const q of pass === 1 ? db : pending) {
      const its = (byKey.get(matchKey(q.text)) ?? []).filter(
        (it) => it.answer === q.answer && (pass === 2 || it.quesito === quesitoOf.get(figKey(q))),
      );
      const it = take(its);
      if (it) {
        used.add(it.n);
        matched.push({ q, it, spelling: normText(q.text) !== normText(it.text) });
      } else next.push(q);
    }
    pending = next;
  }
  // 3) stesso testo, risposta diversa (solo se nessuna copia con la risposta giusta resta libera)
  const rest: DbRow[] = [];
  for (const q of pending) {
    const it = take((byKey.get(matchKey(q.text)) ?? []).filter((x) => x.answer !== q.answer));
    if (it) {
      used.add(it.n);
      answerChanged.push({ q, it });
    } else rest.push(q);
  }
  // 4) refusi: stessa risposta, testo quasi uguale tra le affermazioni rimaste libere
  const retired: DbRow[] = [];
  for (const q of rest) {
    const free = listato.filter((it) => !used.has(it.n) && it.answer === q.answer);
    const best = free
      .map((it) => ({ it, s: similarity(matchKey(q.text), matchKey(it.text)) }))
      .sort((a, b) => b.s - a.s)[0];
    if (best && best.s >= 0.97) {
      used.add(best.it.n);
      matched.push({ q, it: best.it, spelling: true });
    } else retired.push(q);
  }
  const added = listato.filter((it) => !used.has(it.n));
  return { matched, answerChanged, retired, added };
}

async function main() {
  const apply = process.argv.includes("--apply");
  const { meta, items } = JSON.parse(readFileSync(path.join(process.cwd(), LISTATO), "utf8")) as {
    meta: Record<string, string>;
    items: ListatoItem[];
  };
  const sql = neon(process.env.DATABASE_URL!);
  const db = (await sql`
    SELECT q.id, q."externalId", q."argumentId", c."chapterNumber" AS chapter,
           q."questionText" AS text, q."correctAnswer" AS answer, q."imageKey", q."retiredAt"
    FROM "QuizQuestion" q JOIN "QuizChapter" c ON c.id = q."chapterId"
    WHERE c."chapterNumber" BETWEEN 1 AND 25 -- solo il banco ministeriale (fuori: demo Aula, cap. 999)
    ORDER BY q."externalId"`) as DbRow[];

  const r = compareBank(db, items);
  const spelling = r.matched.filter((m) => m.spelling);
  const byChapter: Record<number, number> = {};
  for (const q of r.retired) byChapter[q.chapter] = (byChapter[q.chapter] ?? 0) + 1;
  const strip = (q: DbRow) => ({
    externalId: q.externalId,
    argumentId: q.argumentId,
    chapter: q.chapter,
    answer: q.answer,
    imageKey: q.imageKey,
    text: q.text.trim(),
  });
  const report = {
    listato: meta,
    comparedAt: new Date().toISOString(),
    counts: {
      bank: db.length,
      listato: items.length,
      same: r.matched.length - spelling.length,
      spellingOnly: spelling.length,
      answerChanged: r.answerChanged.length,
      retired: r.retired.length,
      added: r.added.length,
    },
    retiredByChapter: byChapter,
    retired: r.retired.map(strip),
    answerChanged: r.answerChanged.map(({ q, it }) => ({ ...strip(q), listato: it })),
    spellingOnly: spelling.map(({ q, it }) => ({ externalId: q.externalId, ours: q.text.trim(), listato: it.text, n: it.n })),
    added: r.added,
  };
  writeFileSync(path.join(process.cwd(), REPORT), JSON.stringify(report, null, 1) + "\n");
  console.log(JSON.stringify(report.counts), "\nritirate per capitolo", JSON.stringify(byChapter));

  if (!apply) return;
  if (r.answerChanged.length || r.added.length) {
    throw new Error("Risposte cambiate o domande nuove: da decidere prima di ritirare.");
  }
  const ids = r.retired.map((q) => q.id);
  const done = await sql.transaction([
    sql`UPDATE "QuizQuestion" SET "retiredAt" = now(), "retiredReason" = ${RETIRED_REASON}
        WHERE id = ANY(${ids}::uuid[]) AND "retiredAt" IS NULL RETURNING id`,
    // tutto ciò che questo listato aveva ritirato e non è più in elenco torna in uso
    sql`UPDATE "QuizQuestion" SET "retiredAt" = NULL, "retiredReason" = NULL
        WHERE "retiredReason" = ${RETIRED_REASON} AND NOT (id = ANY(${ids}::uuid[])) RETURNING id`,
  ]);
  console.log(`ritirate ora: ${done[0].length} · rimesse in uso: ${done[1].length}`);
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

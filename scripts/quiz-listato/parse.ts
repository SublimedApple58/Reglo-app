/**
 * REG-979 — Estrae il listato ministeriale «Conseguimento A-B» dal PDF ufficiale
 * del Portale dell'Automobilista e lo salva come JSON versionato.
 *
 *   npx tsx scripts/quiz-listato/parse.ts <file.pdf>
 *
 * Serve `pdftotext` (poppler). Il PDF (25 MB) non si versiona: sta in
 * `data/quiz-listato/` della copia principale. Fonte, date e hash sono in META.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const META = {
  title: "Listato quiz patente — Conseguimento A-B (italiano)",
  page: "https://www.ilportaledellautomobilista.it/web/portale-automobilista/listati-quiz-patenti",
  url: "https://www.ilportaledellautomobilista.it/documents/56611/57319/210926_Conseguimento+A-B+italiano.pdf/07091bb8-a16b-4fa1-b921-4fd21fa5b650",
  fileName: "210926_Conseguimento A-B italiano.pdf",
  lastModified: "2026-09-21T14:20:34Z",
  pdfCreated: "2026-09-17",
  downloadedAt: "2026-12-17",
  sha256: "fc52aaabda2256eaa711b30a85505316c9f563a9d632d210fa8e0c9aa84bf239",
};

export type ListatoItem = {
  /** Numero domanda ministeriale */
  n: number;
  /** Numero del quesito (gruppo di affermazioni sulla stessa figura/tema) */
  quesito: number;
  argomento: string;
  text: string;
  answer: boolean;
};

export function parseListatoText(raw: string): ListatoItem[] {
  type Draft = { n: number; quesito: number; argomento: string; text: string };
  const drafts: Draft[] = [];
  let cur: Draft | null = null;
  let quesito = 0;
  let argomento = "";
  for (const line of raw.split("\n")) {
    const head = line.match(/^\s*Quesito n°\s*(\d+)\s*-\s*(.+?)\s*$/);
    if (head) {
      quesito = Number(head[1]);
      argomento = head[2];
      cur = null;
      continue;
    }
    const row = line.match(/^[\s\f]{0,3}(\d{4,6})\s+(\S.*?)\s*$/);
    if (row && quesito) {
      cur = { n: Number(row[1]), quesito, argomento, text: row[2] };
      drafts.push(cur);
    } else if (cur && /^\s{8,}\S/.test(line) && !/Ministero delle Infrastrutture/.test(line)) {
      cur.text += " " + line.trim();
    }
  }
  return drafts.map((d) => {
    let t = d.text.replace(/\s+/g, " ").trim();
    const m = t.match(/\s*\b(VERO|FALSO)\b\s*$/) ?? t.match(/\s(VERO|FALSO)\b(?=\s)/);
    if (!m || m.index === undefined) throw new Error(`Risposta mancante per la domanda ${d.n}`);
    t = (t.slice(0, m.index) + t.slice(m.index + m[0].length)).replace(/\s+/g, " ").trim();
    return { n: d.n, quesito: d.quesito, argomento: d.argomento, text: t, answer: m[1] === "VERO" };
  });
}

if (require.main === module) {
  const pdf = process.argv[2];
  if (!pdf) throw new Error("Uso: parse.ts <file.pdf>");
  const hash = createHash("sha256").update(readFileSync(pdf)).digest("hex");
  if (hash !== META.sha256) throw new Error(`Hash diverso dal listato atteso: ${hash}`);
  const raw = execFileSync("pdftotext", ["-layout", pdf, "-"], { maxBuffer: 64 * 1024 * 1024 }).toString("utf8");
  const items = parseListatoText(raw);
  const nums = new Set(items.map((i) => i.n));
  if (nums.size !== items.length) throw new Error("Numeri domanda duplicati");
  const out = path.join(process.cwd(), "content/quiz-listato/listato-ab-2026-09-21.json");
  writeFileSync(out, JSON.stringify({ meta: META, count: items.length, items }, null, 0) + "\n");
  console.log(`${items.length} affermazioni, ${new Set(items.map((i) => i.quesito)).size} quesiti → ${out}`);
}

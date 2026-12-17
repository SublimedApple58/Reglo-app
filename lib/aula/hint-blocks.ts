// REG-982 fase 4 — spiegazione leggibile anche quando è lunga. Il testo della
// banca arriva come paragrafi (hintParagraphs); le righe che iniziano con un
// trattino sono voci di elenco: le raccogliamo in un elenco vero.

export type HintBlock = { kind: "p"; text: string } | { kind: "list"; items: string[] };

const ITEM = /^[-–•]\s+([^]+)$/;

export function hintBlocks(paragraphs: string[]): HintBlock[] {
  const out: HintBlock[] = [];
  for (const p of paragraphs) {
    const m = p.match(ITEM);
    if (!m) {
      out.push({ kind: "p", text: p });
      continue;
    }
    const last = out[out.length - 1];
    if (last?.kind === "list") last.items.push(m[1]);
    else out.push({ kind: "list", items: [m[1]] });
  }
  return out;
}

import { collectTheoryImageKeys, type TheoryBlocks } from "@/lib/autoscuole/quiz-theory-blocks";
import { collectSourceIds } from "@/lib/autoscuole/quiz-theory-resolve";

/** REG-978 fase 9 — regole pure della copia dell'autoscuola (Impostazioni › Lezioni di teoria). */

/** Testi vuoti e voci d'elenco vuote si tolgono al salvataggio: non si rifiuta niente che l'editor lascia scrivere. */
export function cleanEditedBlocks(blocks: unknown[]): unknown[] {
  return blocks.flatMap((b) => {
    if (!b || typeof b !== "object") return [];
    const block = b as Record<string, unknown>;
    const trim = (v: unknown) => (typeof v === "string" ? v.trim() : v);
    switch (block.type) {
      case "heading":
      case "text":
      case "quizTrap":
      case "rule": {
        const text = trim(block.text);
        return typeof text === "string" && text ? [{ ...block, text }] : [];
      }
      case "bullets": {
        const items = Array.isArray(block.items)
          ? block.items.map(trim).filter((x): x is string => typeof x === "string" && x.length > 0)
          : [];
        return items.length ? [{ ...block, items }] : [];
      }
      case "image": {
        const caption = trim(block.caption);
        return [{ ...block, caption: caption ? caption : undefined }];
      }
      case "sign": {
        const name = trim(block.name);
        return [{ ...block, name: typeof name === "string" && name ? name : "Segnale" }];
      }
      default:
        return [block];
    }
  });
}

export const quizRefIds = (blocks: TheoryBlocks) =>
  blocks.flatMap((b) => (b.type === "quizRef" ? [b.questionId] : []));

/** Immagini, fonti e domande della copia devono venire dall'originale: niente chiavi R2, fonti o domande inventate. */
export function assertSameAssets(edited: TheoryBlocks, original: TheoryBlocks) {
  const questions = new Set(quizRefIds(original));
  for (const id of quizRefIds(edited)) {
    if (!questions.has(id)) throw new Error("Domanda non valida.");
  }
  const images = new Set(collectTheoryImageKeys(original));
  for (const key of collectTheoryImageKeys(edited)) {
    if (!images.has(key)) throw new Error("Immagine non valida.");
  }
  const sources = new Set(collectSourceIds(original));
  for (const id of collectSourceIds(edited)) {
    if (!sources.has(id)) throw new Error("Fonte non valida.");
  }
}

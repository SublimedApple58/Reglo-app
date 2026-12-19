/**
 * Piano 010 — le scene che possono fare da miniatura di un tema (per l'app):
 * per ogni tema dei file di contenuto, la scena di `topicCoverScene`. È un
 * insieme un po' più largo di quelle usate davvero (un tema con figura usa la
 * figura), così nessuna miniatura dell'app resta senza immagine.
 * Uso: npx tsx --conditions=react-server scripts/aula/cover-scene-keys.ts
 */
import fs from "node:fs";
import path from "node:path";
import { topicCoverScene } from "@/lib/aula/topic-covers";

const dir = path.join(process.cwd(), "content/quiz-theory/topics");
const keys = new Set<string>();
for (const f of fs.readdirSync(dir).filter((x) => /^ch\d+\.json$/.test(x)).sort()) {
  const ch = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as {
    chapterNumber: number;
    topics: { slug: string }[];
  };
  for (const t of ch.topics) {
    const k = topicCoverScene(ch.chapterNumber, t.slug);
    if (k) keys.add(k);
  }
}
process.stdout.write(JSON.stringify([...keys].sort(), null, 2) + "\n");

/** Lezioni v2 — forma dei temi trattati salvati sul blocco (`aulaTopics`). Senza import: si usa ovunque. */

export type CoveredTopic = { slug: string; title: string; slides: number };
export type CoveredChapter = {
  chapterId: string;
  number: number;
  title: string;
  /** Secondi passati sul capitolo in Aula (in primo piano). */
  secs: number;
  slides: number;
  /** Temi toccati, dal più presentato. Vuoto = solo il capitolo (aperto o quiz). */
  topics: CoveredTopic[];
};

/** Il valore salvato sul blocco, letto con prudenza (JSON scritto da noi, ma mai fidarsi). */
export function parseCovered(raw: unknown): CoveredChapter[] | null {
  if (!Array.isArray(raw)) return null;
  return raw
    .filter((c): c is CoveredChapter => !!c && typeof c === "object" && typeof (c as CoveredChapter).chapterId === "string")
    .map((c) => ({
      chapterId: c.chapterId,
      number: Number(c.number) || 0,
      title: String(c.title ?? ""),
      secs: Number(c.secs) || 0,
      slides: Number(c.slides) || 0,
      topics: Array.isArray(c.topics)
        ? c.topics.map((t) => ({ slug: String(t.slug), title: String(t.title), slides: Number(t.slides) || 0 }))
        : [],
    }));
}

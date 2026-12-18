import {
  theoryBlocksSchema,
  type TheoryBlocks,
} from "@/lib/autoscuole/quiz-theory-blocks";
import { MIT_NOTICE, NORMATTIVA_NOTICE } from "@/lib/autoscuole/quiz-theory-text";

/**
 * REG-978 fase 7 — logica pura delle lezioni di teoria (niente DB): quale
 * versione di un tema vede un'autoscuola, quali fonti cita, quali domande
 * sono «del tema». Il servizio (`quiz-theory-service.ts`) la usa per sala
 * quiz, app e (fase 10) Aula. Piano: plans/quiz/004-teoria-lezioni.md.
 */

export type PublishedVersionLite = {
  id: string;
  blocks: unknown;
  sourceRefs: unknown;
  publishedAt: Date | null;
};

export type CompanyCopyLite = {
  blocks: unknown;
  baseVersionId: string;
  updatedAt: Date;
  /** Piano 008: la versione base da cui è partita la copia (le sue fonti valgono anche per la copia). */
  baseVersion?: { sourceRefs: unknown } | null;
};

/** Una citazione mostrata nelle «Fonti» del tema: la frase della legge, parola per parola. */
export type TheoryQuote = { sourceId: string; ref: string; quote: string };

export type ResolvedTheory = {
  /** "company" = la copia personalizzata dell'autoscuola. */
  variant: "base" | "company";
  blocks: TheoryBlocks;
  /** Versione base pubblicata (null se il tema non è più pubblicato da Reglo). */
  publishedVersionId: string | null;
  /** Solo per la copia: l'originale Reglo è cambiato da quando è stata fatta (o «tenuta»). */
  baseChanged: boolean;
  /** Fonti citate (uuid di QuizTheorySource), senza doppioni, nell'ordine in cui compaiono. */
  sourceIds: string[];
  /** Citazioni delle regole e delle affermazioni (`claims`), senza doppioni. */
  quotes: TheoryQuote[];
  updatedAt: Date | null;
};

/**
 * Un solo punto di scelta: la copia dell'autoscuola se esiste (ed è valida),
 * altrimenti la versione base pubblicata. null = il tema non si vede.
 *
 * Una copia con blocchi non validi (non dovrebbe succedere: si salvano
 * validati) non fa mai cadere la pagina: si torna all'originale.
 */
export function resolveTopicContent(
  published: PublishedVersionLite | null,
  copy: CompanyCopyLite | null,
): ResolvedTheory | null {
  if (copy) {
    const parsed = theoryBlocksSchema.safeParse(copy.blocks);
    if (parsed.success) {
      return {
        variant: "company",
        blocks: parsed.data,
        publishedVersionId: published?.id ?? null,
        baseChanged: !!published && published.id !== copy.baseVersionId,
        sourceIds: collectSourceIds(parsed.data, copy.baseVersion?.sourceRefs),
        quotes: collectQuotes(parsed.data, copy.baseVersion?.sourceRefs),
        updatedAt: copy.updatedAt,
      };
    }
  }
  if (!published) return null;
  const parsed = theoryBlocksSchema.safeParse(published.blocks);
  if (!parsed.success) return null;
  return {
    variant: "base",
    blocks: parsed.data,
    publishedVersionId: published.id,
    baseChanged: false,
    sourceIds: collectSourceIds(parsed.data, published.sourceRefs),
    quotes: collectQuotes(parsed.data, published.sourceRefs),
    updatedAt: published.publishedAt,
  };
}

/**
 * Fonti di un tema: citazioni delle regole, figure dei segnali e i riferimenti
 * salvati in `sourceRefs` della versione base (programma d'esame e, dal piano
 * 008, le affermazioni `claims`). Per la copia di un'autoscuola si passano i
 * `sourceRefs` della versione base da cui è partita.
 */
export function collectSourceIds(blocks: TheoryBlocks, sourceRefs?: unknown): string[] {
  const ids: string[] = [];
  const add = (id: unknown) => {
    if (typeof id === "string" && id && !ids.includes(id)) ids.push(id);
  };
  for (const b of blocks) {
    if (b.type === "rule") add(b.source.sourceId);
    if (b.type === "sign") add(b.figure?.sourceId);
  }
  if (Array.isArray(sourceRefs)) {
    for (const r of sourceRefs) {
      if (r && typeof r === "object") add((r as { sourceId?: unknown }).sourceId);
    }
  }
  return ids;
}

/**
 * Citazioni da mostrare nelle «Fonti»: quelle dei blocchi `rule` e quelle di
 * `sourceRefs` con kind `rule` o `claim` (il programma d'esame no: è un
 * riferimento, non una regola). Niente doppioni (stessa fonte e stessa frase).
 */
export function collectQuotes(blocks: TheoryBlocks, sourceRefs?: unknown): TheoryQuote[] {
  const out: TheoryQuote[] = [];
  const add = (sourceId: unknown, ref: unknown, quote: unknown) => {
    if (typeof sourceId !== "string" || !sourceId || typeof quote !== "string" || !quote) return;
    if (out.some((q) => q.sourceId === sourceId && q.quote === quote)) return;
    out.push({ sourceId, ref: typeof ref === "string" ? ref : "", quote });
  };
  for (const b of blocks) if (b.type === "rule") add(b.source.sourceId, b.source.ref, b.source.quote);
  if (Array.isArray(sourceRefs)) {
    for (const r of sourceRefs) {
      if (!r || typeof r !== "object") continue;
      const x = r as { sourceId?: unknown; ref?: unknown; quote?: unknown; kind?: unknown };
      if (x.kind === "program") continue;
      add(x.sourceId, x.ref, x.quote);
    }
  }
  return out;
}

/** Dicitura da mostrare accanto a una fonte. */
export function sourceNotice(kind: string): string | null {
  if (kind === "CDS" || kind === "REGOLAMENTO" || kind === "DLGS_59_2011") return NORMATTIVA_NOTICE;
  if (kind === "MIT_CIRCOLARE") return MIT_NOTICE;
  return null;
}

export type ArgumentPair = { code: string; chapterId: string };

/**
 * Filtro Prisma delle domande di un tema: i suoi codici ministeriali, ognuno
 * nel suo capitolo (lo stesso codice può stare in più capitoli). Mai le
 * domande ritirate dal listato (REG-979). null = tema senza codici.
 */
export function topicQuestionWhere(args: ArgumentPair[]) {
  if (args.length === 0) return null;
  const byChapter = new Map<string, string[]>();
  for (const a of args) {
    const codes = byChapter.get(a.chapterId) ?? [];
    if (!codes.includes(a.code)) codes.push(a.code);
    byChapter.set(a.chapterId, codes);
  }
  return {
    retiredAt: null,
    OR: Array.from(byChapter.entries()).map(([chapterId, codes]) => ({
      chapterId,
      argumentId: { in: codes },
    })),
  };
}

/** Chiave per contare le domande di un codice in un capitolo. */
export const argumentKey = (chapterId: string, code: string) => `${chapterId}|${code}`;

/** Domande (non ritirate) di un tema, dai conteggi per codice. */
export function countTopicQuestions(args: ArgumentPair[], counts: Map<string, number>): number {
  const seen = new Set<string>();
  let total = 0;
  for (const a of args) {
    const key = argumentKey(a.chapterId, a.code);
    if (seen.has(key)) continue;
    seen.add(key);
    total += counts.get(key) ?? 0;
  }
  return total;
}

/** Tema precedente e successivo nell'elenco (già ordinato) dei temi visibili. */
export function topicNeighbors<T extends { slug: string }>(list: T[], slug: string) {
  const i = list.findIndex((t) => t.slug === slug);
  if (i < 0) return { prev: null, next: null };
  return { prev: list[i - 1] ?? null, next: list[i + 1] ?? null };
}

/** Numero di argomento da un segmento di URL (1–99), altrimenti null. */
export function parseChapterNumber(raw: string | undefined): number | null {
  if (!raw || !/^\d{1,2}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 ? n : null;
}

/** Slug di un tema da un segmento di URL, altrimenti null. */
export function parseTopicSlug(raw: string | undefined): string | null {
  if (!raw) return null;
  const s = decodeURIComponent(raw);
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) && s.length <= 80 ? s : null;
}

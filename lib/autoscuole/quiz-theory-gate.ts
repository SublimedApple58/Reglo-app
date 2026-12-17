/**
 * REG-978 — gate automatico delle lezioni di teoria (fase 4).
 * Piano: plans/quiz/004-teoria-lezioni.md §2 punto 4.
 *
 * Funzioni pure: nessun accesso a DB, file o API. La pipeline
 * (scripts/quiz-theory/gate.ts) raccoglie gli ingressi, chiama il verificatore
 * indipendente (quiz-theory-verifier.ts) e passa tutto a `evaluateGate`, che
 * decide: PUBLISHED solo se passano TUTTI i controlli, altrimenti DRAFT con il
 * rapporto di cosa non va.
 *
 *   1. Struttura: blocchi validi (Zod); temi «da listato» senza blocchi `rule`.
 *   2. Citazioni: ogni `rule` (e ogni riferimento al programma d'esame) cita
 *      una fonte con snapshot salvato e la citazione compare nel testo.
 *   3. Niente testo dalle QuizHint: nessuna sequenza di 8 parole in comune.
 *   4. Copertura: il verificatore, leggendo SOLO la lezione, risponde giusto al
 *      100% delle domande del tema, indicando il passo della lezione che usa.
 *   5. Sostegno: per ogni `rule` il verificatore dice che la citazione la sostiene.
 */
import { createHash } from 'crypto';
import { theoryBlocksSchema } from './quiz-theory-blocks';
import { normalizeForQuote, quoteFoundIn } from './quiz-theory-text';

export const GATE_VERSION = 'gate-v1';
/** Sequenze di parole in comune con le QuizHint oltre le quali il testo è considerato copiato. */
export const HINT_SHINGLE_WORDS = 8;

/** Fonte nella bozza: slug del file in content/quiz-theory/sources (l'uuid si mette al caricamento). */
export type DraftSourceRef = { source: string; ref: string; quote: string };
export type DraftBlock = Record<string, unknown> & { type: string };

/**
 * Bozza di un tema (content/quiz-theory/drafts/<slug>.json).
 * `basis`: "law" = regole dal testo di legge (default); "listato" = tema senza
 * norma (buona condotta, tecnica): fonte = affermazioni ministeriali del tema +
 * punto del programma d'esame (`programRefs`), solo `text`/`bullets`, nessuna `rule`.
 */
export type TheoryDraft = {
  topicSlug: string;
  chapterNumber: number;
  title: string;
  generatedBy?: string;
  inputs?: string;
  basis?: 'law' | 'listato';
  programRefs?: DraftSourceRef[];
  blocks: DraftBlock[];
};

export type SourceText = { slug: string; text: string; textHash: string };

export type GateQuestion = { id: number; code: string; text: string; image?: string; answer: boolean };

export type VerifierAnswer = { id: number; answer: 'V' | 'F' | '?'; evidence: string };
export type VerifierSupport = { index: number; supported: boolean; note: string };

// ---------------------------------------------------------------------------
// Lezione come la vede l'allievo (input del verificatore)

/** Un pezzo della lezione: testo, oppure un'immagine (segnale o figura) con la sua didascalia. */
export type LessonPart = { kind: 'text'; text: string } | { kind: 'image'; r2Key: string; label: string };

/** Lezione in pezzi, nell'ordine dei blocchi, senza fonti né citazioni. */
export function lessonParts(d: Pick<TheoryDraft, 'title' | 'blocks'>): LessonPart[] {
  const parts: LessonPart[] = [{ kind: 'text', text: `# ${d.title}` }];
  const push = (text: string) => parts.push({ kind: 'text', text });
  for (const b of d.blocks) {
    if (b.type === 'heading') push(`## ${b.text}`);
    else if (b.type === 'text' || b.type === 'rule') push(String(b.text));
    else if (b.type === 'quizTrap') push(`Attenzione nei quiz: ${b.text}`);
    else if (b.type === 'bullets') push((b.items as string[]).map((i) => `- ${i}`).join('\n'));
    else if (b.type === 'sign') parts.push({ kind: 'image', r2Key: String(b.r2Key), label: `Segnale: ${b.name}` });
    else if (b.type === 'image')
      parts.push({ kind: 'image', r2Key: String(b.r2Key), label: b.caption ? `Immagine: ${b.caption}` : 'Immagine' });
  }
  return parts;
}

/** Lezione in testo semplice (le immagini diventano la loro didascalia tra parentesi quadre). */
export function renderLessonText(d: Pick<TheoryDraft, 'title' | 'blocks'>): string {
  return lessonParts(d)
    .map((p) => (p.kind === 'text' ? p.text : `[${p.label}]`))
    .join('\n');
}

// ---------------------------------------------------------------------------
// Controlli deterministici

const PLACEHOLDER_UUID = '00000000-0000-4000-8000-000000000000';

export function checkStructure(d: TheoryDraft): string[] {
  // Le fonti nella bozza sono slug: per lo schema si mette un uuid segnaposto.
  const forSchema = d.blocks.map((b) =>
    b.type === 'rule' ? { ...b, source: { ...(b.source as object), sourceId: PLACEHOLDER_UUID } } : b,
  );
  const parsed = theoryBlocksSchema.safeParse(forSchema);
  const issues = parsed.success ? [] : parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
  if (d.basis === 'listato') {
    d.blocks.forEach((b, i) => {
      if (b.type === 'rule') issues.push(`${i}: tema «da listato» con un blocco rule (ammessi solo text/bullets)`);
    });
    if (!d.programRefs?.length) issues.push('tema «da listato» senza il punto del programma d\'esame (programRefs)');
  }
  return issues;
}

export type QuoteCheck = {
  /** Indice del blocco `rule`, oppure null per un riferimento al programma d'esame. */
  index: number | null;
  source: string;
  ref: string;
  quote: string;
  textHash: string | null;
  found: boolean;
  problem?: string;
};

export function checkQuotes(d: TheoryDraft, sources: Map<string, SourceText>): QuoteCheck[] {
  const one = (index: number | null, src: DraftSourceRef): QuoteCheck => {
    const snap = sources.get(src?.source);
    if (!src?.source || !src.quote) {
      return { index, source: src?.source ?? '', ref: src?.ref ?? '', quote: src?.quote ?? '', textHash: null, found: false, problem: 'citazione mancante' };
    }
    return {
      index,
      source: src.source,
      ref: src.ref,
      quote: src.quote,
      textHash: snap?.textHash ?? null,
      found: snap ? quoteFoundIn(src.quote, snap.text) : false,
      ...(snap ? {} : { problem: 'fonte senza snapshot' }),
    };
  };
  return [
    ...d.blocks.flatMap((b, i) => (b.type === 'rule' ? [one(i, b.source as DraftSourceRef)] : [])),
    ...(d.programRefs ?? []).map((r) => one(null, r)),
  ];
}

function shingles(text: string, n = HINT_SHINGLE_WORDS): Set<string> {
  const words = normalizeForQuote(text).replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i + n <= words.length; i++) out.add(words.slice(i, i + n).join(' '));
  return out;
}

/**
 * Sequenze di 8 parole della lezione che compaiono anche nelle spiegazioni di
 * terzi (testo semplice). Non contano quelle che stanno anche in una fonte
 * ammessa (`allowedTexts`: affermazioni ministeriali del tema e snapshot di
 * legge citati), perché le QuizHint spesso ripetono proprio quelle parole.
 */
export function hintOverlap(lessonText: string, hintTexts: string[], allowedTexts: string[] = []): string[] {
  const hint = new Set<string>();
  for (const h of hintTexts) for (const s of shingles(h)) hint.add(s);
  const allowed = new Set<string>();
  for (const a of allowedTexts) for (const s of shingles(a)) allowed.add(s);
  return [...shingles(lessonText)].filter((s) => hint.has(s) && !allowed.has(s));
}

/**
 * Il passo indicato dal verificatore sta davvero nella lezione? Testo: deve
 * comparire (normalizzato). Immagine: basta la sua didascalia («Segnale: …»).
 * Serve a non contare risposte date «a memoria», senza appiglio nella lezione.
 */
export function evidenceInLesson(evidence: string, parts: LessonPart[]): boolean {
  const haystack = normalizeForQuote(parts.map((p) => (p.kind === 'text' ? p.text : `[${p.label}]`)).join('\n'));
  const clean = (s: string) => normalizeForQuote(s).replace(/^[\s.,;:…"\-[\]]+|[\s.,;:…"\-[\]]+$/g, '');
  const found = (pieces: string[]) => {
    const ok = pieces.map(clean).filter((x) => x.length >= 4);
    return ok.length > 0 && ok.every((x) => haystack.includes(x));
  };
  // Un passo solo, oppure più passi separati da «|» (o messi uno dopo l'altro, frase per frase).
  return found(evidence.split('|')) || found(evidence.split(/\||(?<=[.;:])\s+|\s*…\s*/));
}

// ---------------------------------------------------------------------------
// Valutazione

export type GateReport = {
  gate: string;
  topicSlug: string;
  checkedAt: string;
  blocksHash: string;
  verifiedBy: string | null;
  passed: boolean;
  questions: {
    ok: number;
    total: number;
    misses: { id: number; code: string; expected: 'V' | 'F'; got: string; evidence?: string; reason: string }[];
  } | null;
  quotes: { found: number; total: number; items: QuoteCheck[] };
  support: { ok: number; total: number; notSupported: { index: number; note: string }[] } | null;
  structure: string[];
  hintOverlap: { sharedEightWordSequences: number; examples: string[] };
  /** Perché non passa (vuoto se passa). */
  failures: string[];
};

export function blocksHash(blocks: unknown): string {
  return createHash('sha256').update(JSON.stringify(blocks), 'utf8').digest('hex');
}

export function evaluateGate(input: {
  draft: TheoryDraft;
  checkedAt: Date;
  structure: string[];
  quotes: QuoteCheck[];
  copied: string[];
  questions: GateQuestion[];
  /** null = verificatore non eseguito (il tema resta bozza). */
  verifier: { model: string; answers: VerifierAnswer[]; support: VerifierSupport[] } | null;
}): GateReport {
  const { draft, structure, quotes, copied, questions, verifier } = input;
  const parts = lessonParts(draft);
  const failures: string[] = [];

  let coverage: GateReport['questions'] = null;
  let support: GateReport['support'] = null;
  if (verifier) {
    const got = new Map(verifier.answers.map((a) => [a.id, a]));
    const misses: NonNullable<GateReport['questions']>['misses'] = [];
    for (const q of questions) {
      const expected = q.answer ? 'V' : 'F';
      const a = got.get(q.id);
      if (!a) misses.push({ id: q.id, code: q.code, expected, got: 'nessuna risposta', reason: 'senza risposta' });
      else if (a.answer === '?')
        misses.push({ id: q.id, code: q.code, expected, got: '?', evidence: a.evidence, reason: 'la lezione non basta' });
      else if (a.answer !== expected)
        misses.push({ id: q.id, code: q.code, expected, got: a.answer, evidence: a.evidence, reason: 'risposta sbagliata' });
      else if (!evidenceInLesson(a.evidence, parts))
        misses.push({ id: q.id, code: q.code, expected, got: a.answer, evidence: a.evidence, reason: 'passo citato non presente nella lezione' });
    }
    coverage = { ok: questions.length - misses.length, total: questions.length, misses };

    const ruleIdx = quotes.filter((q) => q.index !== null).map((q) => q.index as number);
    const sup = new Map(verifier.support.map((s) => [s.index, s]));
    const notSupported = ruleIdx
      .filter((i) => sup.get(i)?.supported !== true)
      .map((i) => ({ index: i, note: sup.get(i)?.note ?? 'nessun giudizio' }));
    support = { ok: ruleIdx.length - notSupported.length, total: ruleIdx.length, notSupported };
  } else failures.push('verificatore non eseguito');

  if (questions.length === 0) failures.push('tema senza domande');
  if (structure.length) failures.push(`struttura: ${structure.length} problemi`);
  const quotesFound = quotes.filter((q) => q.found).length;
  if (quotesFound < quotes.length) failures.push(`citazioni non trovate: ${quotes.length - quotesFound}`);
  if (copied.length) failures.push(`testo in comune con le QuizHint: ${copied.length} sequenze`);
  if (coverage && coverage.ok < coverage.total) failures.push(`domande: ${coverage.ok}/${coverage.total}`);
  if (support && support.ok < support.total) failures.push(`regole non sostenute: ${support.total - support.ok}`);

  return {
    gate: GATE_VERSION,
    topicSlug: draft.topicSlug,
    checkedAt: input.checkedAt.toISOString(),
    blocksHash: blocksHash(draft.blocks),
    verifiedBy: verifier?.model ?? null,
    passed: failures.length === 0,
    questions: coverage,
    quotes: { found: quotesFound, total: quotes.length, items: quotes },
    support,
    structure,
    hintOverlap: { sharedEightWordSequences: copied.length, examples: copied.slice(0, 20) },
    failures,
  };
}

/** Riga di sintesi del rapporto («41/41 domande, 8/8 citazioni trovate, 8/8 sostenute»). */
export function summarizeReport(r: GateReport): string {
  const q = r.questions ? `${r.questions.ok}/${r.questions.total} domande` : 'domande: non verificate';
  const s = r.support ? `${r.support.ok}/${r.support.total} sostenute` : 'sostegno: non verificato';
  return `${r.passed ? 'PASSA' : 'NON PASSA'} — ${q}, ${r.quotes.found}/${r.quotes.total} citazioni trovate, ${s}, struttura ${r.structure.length ? 'ko' : 'ok'}, ${r.hintOverlap.sharedEightWordSequences} sequenze dalle QuizHint`;
}

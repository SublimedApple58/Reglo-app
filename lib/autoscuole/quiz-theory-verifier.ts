/**
 * REG-978 — verificatore indipendente del gate delle lezioni di teoria.
 * Piano: plans/quiz/004-teoria-lezioni.md §2 punto 4.
 *
 * È un modello di un'altra famiglia rispetto allo scrittore (le bozze le scrive
 * Claude, il verificatore è OpenAI), multimodale, e lavora in DUE contesti
 * separati e senza strumenti:
 *
 *   1. answerQuestions: legge SOLO la lezione (testo + immagini dei segnali) e
 *      risponde V/F/? alle domande del tema (con le loro figure). Non vede le
 *      fonti, il prompt di scrittura né le soluzioni. Per ogni risposta copia il
 *      passo della lezione su cui si basa.
 *   2. judgeSupport: per ogni blocco `rule` vede solo la frase della regola e la
 *      citazione di legge, e dice se la citazione la sostiene. Non vede né la
 *      lezione né le domande. Due giudizi separati: basta un «no» per bocciare.
 *
 * Solo pipeline locale (scripts/quiz-theory/gate.ts): niente AI a runtime.
 */
import type { LessonPart, VerifierAnswer, VerifierSupport } from './quiz-theory-gate';

export const VERIFIER_PROMPT_VERSION = 'verifier-v3';
export const DEFAULT_VERIFIER_MODEL = 'gpt-5.5-2026-04-23';
const QUESTIONS_PER_CALL = 15;
const OPENAI_URL = 'https://api.openai.com/v1/responses';

type InputContent = { type: 'input_text'; text: string } | { type: 'input_image'; image_url: string; detail: 'high' };

export type VerifierOptions = {
  apiKey: string;
  model?: string;
  /** r2Key («quiz/images/001.gif») → data URL dell'immagine. */
  loadImage: (r2Key: string) => Promise<string>;
  log?: (msg: string) => void;
};

export type VerifierUsage = { calls: number; inputTokens: number; outputTokens: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function callStructured<T>(
  opts: VerifierOptions,
  usage: VerifierUsage,
  instructions: string,
  content: InputContent[],
  schemaName: string,
  schema: object,
): Promise<T> {
  const body = {
    model: opts.model ?? DEFAULT_VERIFIER_MODEL,
    instructions,
    input: [{ role: 'user', content }],
    reasoning: { effort: 'medium' },
    text: { format: { type: 'json_schema', name: schemaName, schema, strict: true } },
    store: false,
  };
  let lastError = '';
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(OPENAI_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opts.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(300_000),
    }).catch((e: Error) => ({ ok: false, status: 0, text: async () => e.message }) as unknown as Response);
    if (res.ok) {
      const json = (await res.json()) as {
        status?: string;
        output?: { type: string; content?: { type: string; text?: string }[] }[];
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      usage.calls++;
      usage.inputTokens += json.usage?.input_tokens ?? 0;
      usage.outputTokens += json.usage?.output_tokens ?? 0;
      const text = json.output
        ?.filter((o) => o.type === 'message')
        .flatMap((o) => o.content ?? [])
        .find((c) => c.type === 'output_text')?.text;
      if (!text) throw new Error(`Risposta del verificatore senza testo (status ${json.status})`);
      return JSON.parse(text) as T;
    }
    lastError = `HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`;
    if (res.status !== 0 && res.status !== 429 && res.status < 500) break;
    opts.log?.(`  verificatore: ${lastError} — riprovo (${attempt}/4)`);
    await sleep(5000 * attempt);
  }
  throw new Error(`Verificatore non raggiungibile: ${lastError}`);
}

// ---------------------------------------------------------------------------
// 1. Domande

const ANSWER_INSTRUCTIONS = `Sei un verificatore indipendente di materiale didattico per l'esame della patente B in Italia.
Ricevi una LEZIONE (testo e immagini di segnali o figure, ognuna con la sua didascalia) e alcune AFFERMAZIONI dell'esame, da giudicare vere (V) o false (F).

Regole:
- Giudica ogni affermazione SOLO in base a ciò che la lezione dice o mostra. Non usare quello che sai del Codice della strada: lo scopo è capire se la lezione da sola basta.
- Se la lezione non permette di decidere con sicurezza, rispondi "?". Meglio "?" che una risposta a memoria.
- Se un'affermazione parla del «segnale raffigurato» o di una figura, confronta la sua figura con le immagini della lezione.
- In "evidence" copia LETTERALMENTE dalla lezione la frase (o un pezzo di almeno 4 parole) su cui ti basi. Se ti basi su un'immagine della lezione, copia la sua didascalia esatta (es. "Segnale: Dosso"). Se ti servono più passi, separali con " | ". Con "?" scrivi cosa manca.
- Rispondi a tutte le affermazioni, una volta sola ciascuna, con il loro numero.`;

const ANSWER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['answers'],
  properties: {
    answers: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'answer', 'evidence'],
        properties: {
          id: { type: 'integer' },
          answer: { type: 'string', enum: ['V', 'F', '?'] },
          evidence: { type: 'string' },
        },
      },
    },
  },
};

export type VerifierQuestion = { id: number; text: string; image?: string };

async function lessonContent(parts: LessonPart[], opts: VerifierOptions): Promise<InputContent[]> {
  const out: InputContent[] = [{ type: 'input_text', text: '=== LEZIONE ===' }];
  for (const p of parts) {
    if (p.kind === 'text') out.push({ type: 'input_text', text: p.text });
    else {
      out.push({ type: 'input_text', text: `[${p.label}]` });
      out.push({ type: 'input_image', image_url: await opts.loadImage(p.r2Key), detail: 'high' });
    }
  }
  out.push({ type: 'input_text', text: '=== FINE LEZIONE ===' });
  return out;
}

export async function answerQuestions(
  parts: LessonPart[],
  questions: VerifierQuestion[],
  opts: VerifierOptions,
  usage: VerifierUsage,
): Promise<VerifierAnswer[]> {
  const lesson = await lessonContent(parts, opts);
  const answers: VerifierAnswer[] = [];
  for (let i = 0; i < questions.length; i += QUESTIONS_PER_CALL) {
    const batch = questions.slice(i, i + QUESTIONS_PER_CALL);
    // Ogni figura una volta sola per chiamata, con un'etichetta neutra.
    const figures = [...new Set(batch.map((q) => q.image).filter(Boolean) as string[])];
    const label = new Map(figures.map((f, n) => [f, `Figura ${String.fromCharCode(65 + n)}`]));
    const content: InputContent[] = [...lesson];
    if (figures.length) {
      content.push({ type: 'input_text', text: '=== FIGURE DELLE AFFERMAZIONI ===' });
      for (const f of figures) {
        content.push({ type: 'input_text', text: `${label.get(f)}:` });
        content.push({ type: 'input_image', image_url: await opts.loadImage(f), detail: 'high' });
      }
    }
    content.push({
      type: 'input_text',
      text: `=== AFFERMAZIONI ===\n${batch
        .map((q) => `${q.id}. ${q.text.trim()}${q.image ? ` (${label.get(q.image)})` : ''}`)
        .join('\n')}`,
    });
    opts.log?.(`  domande ${i + 1}–${i + batch.length} di ${questions.length}`);
    const res = await callStructured<{ answers: VerifierAnswer[] }>(
      opts,
      usage,
      ANSWER_INSTRUCTIONS,
      content,
      'risposte',
      ANSWER_SCHEMA,
    );
    const ids = new Set(batch.map((q) => q.id));
    answers.push(...res.answers.filter((a) => ids.has(a.id)));
  }
  return answers;
}

// ---------------------------------------------------------------------------
// 2. Citazioni

const SUPPORT_INSTRUCTIONS = `Sei un verificatore indipendente. Per ogni coppia ricevi una REGOLA (frase di una lezione per la patente) e una CITAZIONE (testo di legge o di un atto ufficiale).
Dì se la citazione SOSTIENE la regola: "supported" = true solo se TUTTO ciò che la regola afferma è detto dalla citazione.
- Una riformulazione con parole diverse ma stesso significato va bene; anche una semplificazione che omette dettagli, purché non cambi il senso.
- "supported" = false se la regola aggiunge qualcosa che la citazione non dice: parole come «solo», «sempre», «mai», condizioni, eccezioni, numeri o casi in più, oppure se ne cambia il significato.
- Non usare altre conoscenze: conta solo la citazione.
In "note" spiega in una frase cosa manca o cosa è aggiunto (vuoto se sostenuta).`;

const SUPPORT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['support'],
  properties: {
    support: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['index', 'supported', 'note'],
        properties: { index: { type: 'integer' }, supported: { type: 'boolean' }, note: { type: 'string' } },
      },
    },
  },
};

/** Giudizi indipendenti per ogni regola: è sostenuta solo se lo è in TUTTI (il giudizio non è del tutto stabile). */
export const SUPPORT_RUNS = 2;

export async function judgeSupport(
  rules: { index: number; text: string; quote: string }[],
  opts: VerifierOptions,
  usage: VerifierUsage,
): Promise<VerifierSupport[]> {
  if (!rules.length) return [];
  const text = rules
    .map((r) => `--- Coppia ${r.index}\nREGOLA: ${r.text}\nCITAZIONE: «${r.quote}»`)
    .join('\n\n');
  const runs: VerifierSupport[][] = [];
  for (let run = 1; run <= SUPPORT_RUNS; run++) {
    opts.log?.(`  citazioni: ${rules.length} regole (giudizio ${run}/${SUPPORT_RUNS})`);
    const res = await callStructured<{ support: VerifierSupport[] }>(
      opts,
      usage,
      SUPPORT_INSTRUCTIONS,
      [{ type: 'input_text', text }],
      'sostegno',
      SUPPORT_SCHEMA,
    );
    runs.push(res.support);
  }
  return rules.map((r) => {
    const verdicts = runs.map((run) => run.find((s) => s.index === r.index));
    const no = verdicts.filter((v) => v?.supported !== true);
    return {
      index: r.index,
      supported: no.length === 0,
      note: no.map((v) => v?.note || 'nessun giudizio').join(' / '),
    };
  });
}

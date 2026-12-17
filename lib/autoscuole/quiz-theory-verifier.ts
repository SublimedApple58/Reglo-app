/**
 * REG-978 — verificatore indipendente del gate delle lezioni di teoria.
 * Piano: plans/quiz/004-teoria-lezioni.md §2 punto 4.
 *
 * Lavora in DUE contesti separati e senza memoria:
 *
 *   1. answerQuestions: legge SOLO la lezione (testo + immagini dei segnali) e
 *      risponde V/F/? alle domande del tema (con le loro figure). Non vede le
 *      fonti, il prompt di scrittura né le soluzioni. Per ogni risposta copia il
 *      passo della lezione su cui si basa.
 *   2. judgeSupport: per ogni blocco `rule` vede solo la frase della regola e la
 *      citazione di legge, e dice se la citazione la sostiene. Non vede né la
 *      lezione né le domande. Due giudizi separati: basta un «no» per bocciare.
 *
 * Due motori (decisione di Tiziano, 17/12/2026):
 * - `claude-code` (predefinito): Claude Code headless (`claude -p`) con
 *   l'abbonamento, MAI chiavi API. Ogni chiamata è un processo nuovo con
 *   ambiente ripulito (nessuna chiave), cartella temporanea che contiene solo
 *   le figure (Read non esce da lì), solo lo strumento Read, nessuna
 *   impostazione/memoria/MCP/sessione salvata, prompt di sistema nostro.
 * - `openai`: la vecchia API a pagamento, spenta: parte solo se chi lancia il
 *   gate lo chiede due volte (`--verifier openai --allow-paid-api`).
 *
 * Solo pipeline locale (scripts/quiz-theory/gate.ts): niente AI a runtime.
 */
import { type ChildProcessWithoutNullStreams, spawn, execFileSync } from 'child_process';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { LessonPart, VerifierAnswer, VerifierSupport } from './quiz-theory-gate';

export const VERIFIER_PROMPT_VERSION = 'verifier-v3';
export const DEFAULT_VERIFIER_MODEL = 'gpt-5.5-2026-04-23';
export const DEFAULT_CLAUDE_MODEL = 'claude-opus-5-5';
const OPENAI_URL = 'https://api.openai.com/v1/responses';

type InputContent =
  | { type: 'input_text'; text: string }
  | { type: 'input_image'; image_url: string; detail: 'high'; r2Key: string };

export type VerifierProvider = 'claude-code' | 'openai';

export type VerifierOptions = {
  provider: VerifierProvider;
  /** Solo openai. */
  apiKey?: string;
  model?: string;
  /** openai: r2Key («quiz/images/001.gif») → data URL dell'immagine. */
  loadImage: (r2Key: string) => Promise<string>;
  /** claude-code: copia l'immagine (r2Key) come PNG nel file indicato. */
  writeImagePng: (r2Key: string, destPath: string) => void;
  log?: (msg: string) => void;
};

export type VerifierUsage = {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  /** claude-code: stima a prezzo di listino riportata dalla CLI (si paga con l'abbonamento). */
  listCostUsd?: number;
  models?: string[];
};

export function verifierId(opts: Pick<VerifierOptions, 'provider' | 'model'>): string {
  return opts.provider === 'openai'
    ? `openai:${opts.model ?? DEFAULT_VERIFIER_MODEL}/${VERIFIER_PROMPT_VERSION}`
    : `claude-code:${opts.model ?? DEFAULT_CLAUDE_MODEL}/${VERIFIER_PROMPT_VERSION}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Variabili che non devono MAI arrivare al processo del verificatore. */
const PAID_ENV = /(API_KEY|_TOKEN|SECRET|BASE_URL|^ANTHROPIC_|^OPENAI_|^CLAUDE_CODE_USE_|^AWS_|^GOOGLE_|^GEMINI_|^AZURE_|^VERTEX)/i;

/** Ambiente minimo per `claude -p`: niente chiavi né endpoint, auth = login claude.ai (portachiavi). */
export function cleanClaudeEnv(src: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: Record<string, string> = {};
  for (const k of ['HOME', 'PATH', 'USER', 'LOGNAME', 'LANG', 'TMPDIR', 'SHELL']) {
    const v = src[k];
    if (v && !PAID_ENV.test(k)) env[k] = v;
  }
  env.TERM = 'dumb';
  for (const k of Object.keys(env)) if (PAID_ENV.test(k)) delete env[k];
  return env as unknown as NodeJS.ProcessEnv;
}

/** Blocca il giro se la CLI non è sull'abbonamento claude.ai (niente API a pagamento). */
export function assertClaudeSubscription(): void {
  const raw = execFileSync('claude', ['auth', 'status'], { env: cleanClaudeEnv(), encoding: 'utf8' });
  const st = JSON.parse(raw) as { loggedIn?: boolean; authMethod?: string; apiProvider?: string };
  if (!st.loggedIn || st.authMethod !== 'claude.ai' || st.apiProvider !== 'firstParty') {
    throw new Error(`Claude Code non è sull'abbonamento claude.ai (authMethod=${st.authMethod}, provider=${st.apiProvider}): mi fermo.`);
  }
}

function runClaude(args: string[], input: string, cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child: ChildProcessWithoutNullStreams = spawn('claude', args, { cwd, env: cleanClaudeEnv() });
    let out = '';
    let err = '';
    const timer = setTimeout(() => child.kill('SIGTERM'), 20 * 60_000);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', reject);
    child.on('close', (code: number | null) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(new Error(`claude -p uscito con ${code}: ${(err || out).slice(0, 400)}`));
    });
    child.stdin.end(input);
  });
}

async function callClaude<T>(
  opts: VerifierOptions,
  usage: VerifierUsage,
  instructions: string,
  content: InputContent[],
  schema: object,
): Promise<T> {
  const dir = mkdtempSync(join(process.env.QUIZ_VERIFIER_TMP ?? tmpdir(), 'qt-verifier-'));
  try {
    // Immagini come file PNG con nomi neutri; nel testo solo il nome del file.
    let n = 0;
    const named = new Map<string, string>();
    const text = content
      .map((c) => {
        if (c.type === 'input_text') return c.text;
        let name = named.get(c.r2Key);
        if (!name) {
          name = `immagine-${String(++n).padStart(2, '0')}.png`;
          opts.writeImagePng(c.r2Key, join(dir, name));
          named.set(c.r2Key, name);
        }
        return `[immagine nel file ${join(dir, name)}]`;
      })
      .join('\n');
    const system =
      instructions +
      (n
        ? `\n- Le immagini sono file PNG indicati come [immagine nel file …]: aprile TUTTE con lo strumento Read prima di rispondere. Non hai e non usare altri file.`
        : '');
    const args = [
      '-p',
      '--model', opts.model ?? DEFAULT_CLAUDE_MODEL,
      '--setting-sources', '',
      '--tools', n ? 'Read' : '',
      '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
      '--disable-slash-commands',
      '--no-session-persistence',
      '--permission-mode', 'default',
      '--system-prompt', system,
      '--output-format', 'json',
      '--json-schema', JSON.stringify(schema),
    ];
    let lastError = '';
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const raw = await runClaude(args, text, dir);
        const json = JSON.parse(raw) as {
          is_error?: boolean;
          result?: string;
          structured_output?: T;
          total_cost_usd?: number;
          usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
          modelUsage?: Record<string, { provider?: string }>;
        };
        if (json.is_error || !json.structured_output) throw new Error(`risposta senza output strutturato: ${String(json.result).slice(0, 300)}`);
        for (const [m, u] of Object.entries(json.modelUsage ?? {})) {
          if (u.provider && u.provider !== 'firstParty') throw new Error(`provider inatteso ${u.provider}`);
          usage.models = [...new Set([...(usage.models ?? []), m])];
        }
        usage.calls++;
        usage.inputTokens +=
          (json.usage?.input_tokens ?? 0) + (json.usage?.cache_read_input_tokens ?? 0) + (json.usage?.cache_creation_input_tokens ?? 0);
        usage.outputTokens += json.usage?.output_tokens ?? 0;
        usage.listCostUsd = Math.round(((usage.listCostUsd ?? 0) + (json.total_cost_usd ?? 0)) * 10000) / 10000;
        return json.structured_output;
      } catch (e) {
        lastError = (e as Error).message;
        if (/provider inatteso/.test(lastError)) throw e;
        opts.log?.(`  verificatore: ${lastError} — riprovo (${attempt}/3)`);
        await sleep(10_000 * attempt);
      }
    }
    throw new Error(`Verificatore Claude Code non riuscito: ${lastError}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function callOpenAI<T>(
  opts: VerifierOptions,
  usage: VerifierUsage,
  instructions: string,
  content: InputContent[],
  schemaName: string,
  schema: object,
): Promise<T> {
  if (!opts.apiKey) throw new Error('Verificatore OpenAI senza chiave');
  const body = {
    model: opts.model ?? DEFAULT_VERIFIER_MODEL,
    instructions,
    input: [{ role: 'user', content: content.map((c) => (c.type === 'input_image' ? { type: c.type, image_url: c.image_url, detail: c.detail } : c)) }],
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

function callStructured<T>(
  opts: VerifierOptions,
  usage: VerifierUsage,
  instructions: string,
  content: InputContent[],
  schemaName: string,
  schema: object,
): Promise<T> {
  return opts.provider === 'openai'
    ? callOpenAI<T>(opts, usage, instructions, content, schemaName, schema)
    : callClaude<T>(opts, usage, instructions, content, schema);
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

async function imagePart(r2Key: string, opts: VerifierOptions): Promise<InputContent> {
  return {
    type: 'input_image',
    image_url: opts.provider === 'openai' ? await opts.loadImage(r2Key) : '',
    detail: 'high',
    r2Key,
  };
}

/** OpenAI: 15 affermazioni per chiamata; Claude Code: tutte in una sola istanza. */
const questionsPerCall = (opts: VerifierOptions) => (opts.provider === 'openai' ? 15 : Number.MAX_SAFE_INTEGER);

async function lessonContent(parts: LessonPart[], opts: VerifierOptions): Promise<InputContent[]> {
  const out: InputContent[] = [{ type: 'input_text', text: '=== LEZIONE ===' }];
  for (const p of parts) {
    if (p.kind === 'text') out.push({ type: 'input_text', text: p.text });
    else {
      out.push({ type: 'input_text', text: `[${p.label}]` });
      out.push(await imagePart(p.r2Key, opts));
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
  const per = questionsPerCall(opts);
  for (let i = 0; i < questions.length; i += per) {
    const batch = questions.slice(i, i + per);
    // Ogni figura una volta sola per chiamata, con un'etichetta neutra.
    const figures = [...new Set(batch.map((q) => q.image).filter(Boolean) as string[])];
    const label = new Map(figures.map((f, n) => [f, `Figura ${n + 1}`]));
    const content: InputContent[] = [...lesson];
    if (figures.length) {
      content.push({ type: 'input_text', text: '=== FIGURE DELLE AFFERMAZIONI ===' });
      for (const f of figures) {
        content.push({ type: 'input_text', text: `${label.get(f)}:` });
        content.push(await imagePart(f, opts));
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

// Client delle API della sala quiz (REG-975). Solo fetch verso /api/sala-quiz:
// i cookie (postazione, allievo) sono httpOnly e viaggiano da soli.

export type SalaStudent = {
  name: string;
  firstName: string;
  initials: string;
  theoryExamAt: string | null;
};

export type SalaState = {
  station: { name: string; companyName: string } | null;
  active?: boolean;
  student?: SalaStudent | null;
};

export type QuizMode =
  | "EXAM"
  | "PRACTICE"
  | "CHAPTER"
  | "REVIEW"
  | "SCHEDA"
  | "SCHEDA_ESAME"
  | "TOPIC";

/** Il tema di teoria di una domanda, per «Ripassa il tema» (REG-978). */
export type TheoryTopicLink = { chapterNumber: number; slug: string; title: string };

export type QuizQuestion = {
  id: string;
  questionText: string;
  imageUrl: string | null;
  chapterNumber: number;
  correctAnswer: boolean;
  hint: { title: string; descriptionHtml: string } | null;
  answered?: { studentAnswer: boolean; isCorrect: boolean } | null;
};

export type StartedQuiz = {
  sessionId: string;
  questions: QuizQuestion[];
  timeLimitSec: number | null;
  totalQuestions: number;
  schedaNumber?: number;
  chapterDescription?: string | null;
  resuming?: boolean;
  correctCount?: number;
  wrongCount?: number;
};

export type AnswerResult = {
  isCorrect: boolean;
  correctAnswer: boolean;
  hint: { title: string; descriptionHtml: string } | null;
  sessionStatus: "in_progress" | "completed" | "auto_failed";
  correctCount: number;
  wrongCount: number;
  theoryTopic?: TheoryTopicLink | null;
};

export type QuizResult = {
  id: string;
  mode: QuizMode;
  status: string;
  passed: boolean | null;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  durationSec: number | null;
  timeLimitSec: number | null;
  schedaNumber: number | null;
  chapterDescription: string | null;
  chaptersBreakdown: Array<{
    chapterNumber: number;
    description: string;
    correct: number;
    wrong: number;
    total: number;
  }>;
  topic?: { id: string; slug: string; title: string; chapterNumber: number } | null;
  wrongAnswers: Array<QuizQuestion & { studentAnswer?: boolean; theoryTopic?: TheoryTopicLink | null }>;
};

// ── Lezioni di teoria (REG-978) ───────────────────────────────────────────────

export type TheoryProgress = { attemptedCount: number; correctCount: number } | null;

export type TheoryTopicSummary = {
  id: string;
  slug: string;
  title: string;
  order: number;
  questionCount: number;
  customized: boolean;
  progress: TheoryProgress;
  coverUrl: string | null;
  /** Senza figura: chiave della scena di Aula disegnata ferma come miniatura. */
  coverScene?: string | null;
};

export type TheoryChapter = {
  chapter: { id: string; chapterNumber: number; description: string; totalQuestions: number };
  intro: TheoryPage | null;
  topics: TheoryTopicSummary[];
};

export type TheorySourceRef = { sourceId: string; ref: string; quote: string };

export type TheoryBlock =
  | { type: "heading"; text: string }
  | { type: "text"; text: string }
  | { type: "bullets"; items: string[] }
  | { type: "image"; r2Key: string; caption?: string; imageUrl: string | null }
  | {
      type: "sign";
      r2Key: string;
      name: string;
      /** Piano 008: una frase che spiega il segnale (si legge toccandolo). */
      explanation?: string;
      figure?: { sourceId: string; ref: string };
      imageUrl: string | null;
    }
  | { type: "rule"; text: string; source: TheorySourceRef }
  | { type: "quizTrap"; text: string }
  | {
      type: "quizRef";
      questionId: string;
      question: { id: string; questionText: string; imageUrl: string | null; correctAnswer: boolean } | null;
    };

export type TheorySource = {
  id: string;
  title: string;
  ref: string;
  url: string | null;
  vigenteAl: string | null;
  notice: string | null;
};

export type TheoryPage = {
  id: string;
  slug: string;
  title: string;
  variant: "base" | "company";
  baseChanged: boolean;
  updatedAt: string | null;
  blocks: TheoryBlock[];
  /** Piano 008: citazioni di regole e affermazioni, per le «Fonti» (assente sulle risposte vecchie). */
  quotes?: TheorySourceRef[];
  sources: TheorySource[];
};

export type TheoryTopicResponse = {
  chapter: { id: string; chapterNumber: number; description: string };
  topic: TheoryPage & {
    order: number;
    position: number;
    topicCount: number;
    questionCount: number;
    progress: TheoryProgress;
  };
  prev: { slug: string; title: string } | null;
  next: { slug: string; title: string } | null;
};

export type ChapterProgress = {
  id: string;
  chapterNumber: number;
  description: string;
  totalSchede: number;
  completedSchede: number;
  passedSchede: number;
  failedSchede: number;
  correctRate: number;
};

export type SchedaSummary = {
  id: string;
  schedaNumber: number;
  totalQuestions: number;
  status: "not_started" | "in_progress" | "passed" | "failed";
  errorCount: number | null;
  correctCount: number | null;
  completedAt: string | null;
  sessionId: string | null;
};

export type SchedeResponse = {
  chapter?: { id: string; chapterNumber: number; description: string };
  schede: SchedaSummary[];
  summary: {
    totalSchede: number;
    completedCount: number;
    passedCount: number;
    failedCount: number;
    correctRate: number;
  };
};

export type StudentStats = {
  totalSessions: number;
  examsPassed: number;
  examsFailed: number;
  readinessScore: number;
  chaptersProgress: Array<{
    id: string;
    chapterNumber: number;
    description: string;
    totalQuestions: number;
    attemptedCount: number;
    correctCount: number;
  }>;
  recentSessions: Array<{
    id: string;
    mode: QuizMode;
    completedAt: string | null;
    passed: boolean | null;
    correctCount: number;
    wrongCount: number;
    totalQuestions: number;
  }>;
  weakChapters: Array<{ chapterNumber: number; description: string; correctRate: number }>;
};

export class SalaApiError extends Error {
  constructor(
    message: string,
    public code: string | null,
    public status: number,
  ) {
    super(message);
  }
}

/** Quando la pagina crede di avere un allievo collegato lo dice al server: se
 *  la sessione è scaduta, il server risponde NOT_LINKED invece di passare in
 *  silenzio all'anonimo (le risposte finirebbero fuori dal profilo). */
let expectLinked = false;
export const setExpectLinked = (value: boolean) => {
  expectLinked = value;
};

async function request<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/sala-quiz/${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(expectLinked ? { "x-sala-allievo": "1" } : {}),
    },
    body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
    cache: "no-store",
    credentials: "same-origin",
  });
  let json: { success?: boolean; data?: T; message?: string; code?: string } = {};
  try {
    json = await res.json();
  } catch {
    /* risposta vuota */
  }
  if (!res.ok || !json.success) {
    throw new SalaApiError(
      json.message ?? "Qualcosa non ha funzionato. Riprova.",
      json.code ?? null,
      res.status,
    );
  }
  return json.data as T;
}

export const salaApi = {
  state: () => request<SalaState>("GET", "stato"),
  pair: (code: string, name: string) =>
    request<{ id: string; name: string; companyName: string }>("POST", "postazione/collega", {
      code,
      name,
    }),
  /** Codice quiz personale (6 caratteri): l'allievo entra subito. */
  link: (code: string) => request<{ student: SalaStudent }>("POST", "accesso", { code }),
  logout: () => request<{ ended: boolean }>("POST", "esci"),

  stats: () => request<StudentStats>("GET", "statistiche"),
  topics: () => request<ChapterProgress[]>("GET", "argomenti"),
  chapterSchede: (chapterId: string) =>
    request<SchedeResponse>("GET", `argomenti/${chapterId}/schede`),
  examSchede: () => request<SchedeResponse>("GET", "schede-esame"),

  start: (mode: "EXAM" | "PRACTICE" | "CHAPTER" | "REVIEW", chapterId?: string) =>
    request<StartedQuiz>("POST", "sessioni", { mode, chapterId }),
  startTopic: (topicId: string) => request<StartedQuiz>("POST", "sessioni", { mode: "TOPIC", topicId }),
  theoryChapter: (chapterNumber: number) =>
    request<TheoryChapter>("GET", `teoria/${chapterNumber}`),
  theoryTopic: (chapterNumber: number, slug: string) =>
    request<TheoryTopicResponse>("GET", `teoria/${chapterNumber}/temi/${encodeURIComponent(slug)}`),
  startScheda: (schedaId: string) => request<StartedQuiz>("POST", `schede/${schedaId}/avvia`),
  startExamScheda: (schedaId: string) =>
    request<StartedQuiz>("POST", `schede-esame/${schedaId}/avvia`),
  answer: (sessionId: string, questionId: string, answer: boolean) =>
    request<AnswerResult>("POST", `sessioni/${sessionId}/risposta`, { questionId, answer }),
  complete: (sessionId: string) => request<unknown>("POST", `sessioni/${sessionId}/chiudi`),
  abandon: (sessionId: string) => request<unknown>("POST", `sessioni/${sessionId}/abbandona`),
  result: (sessionId: string) => request<QuizResult>("GET", `sessioni/${sessionId}`),
};

/** Le spiegazioni ministeriali sono testo con qualche <br>: si rendono come
 *  testo (niente HTML iniettato), a paragrafi. Come nell'app (RenderHtml), i
 *  blocchi (<p>, <div>, <li>…) vanno a capo: togliendo i tag senza staccarli
 *  le frasi si attaccherebbero («margini.Va»). I tag in linea si tolgono. */
const CP1252: Record<string, string> = {
  "\u0085": "…",
  "\u0091": "‘",
  "\u0092": "’",
  "\u0093": "“",
  "\u0094": "”",
  "\u0095": "•",
  "\u0096": "–",
  "\u0097": "—",
};

export function hintParagraphs(html: string): string[] {
  const text = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(?:p|div|li|ul|ol|h[1-6]|blockquote|tr|table)\b[^>]*>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    // La banca del ministero ha qualche carattere Windows-1252 letto male
    // (U+0092 al posto dell'apostrofo, U+0093/94 virgolette, U+0085 puntini).
    .replace(/[\u0085\u0091-\u0097]/g, (c) => CP1252[c] ?? "");
  return text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

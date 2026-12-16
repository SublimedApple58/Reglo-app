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

export type QuizMode = "EXAM" | "PRACTICE" | "CHAPTER" | "REVIEW" | "SCHEDA" | "SCHEDA_ESAME";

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
  wrongAnswers: Array<QuizQuestion & { studentAnswer?: boolean }>;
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
    .replace(/&quot;/g, '"');
  return text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

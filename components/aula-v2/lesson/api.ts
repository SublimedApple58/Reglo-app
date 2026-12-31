import type { AgendaLessonProposal, AulaLessonHome, LessonSnapshot } from "@/lib/aula/lesson-session";
import type { LessonView } from "@/lib/aula/lesson-state";
import type { LessonSummary } from "@/lib/aula/lesson-summary";

/** Lezioni v2 — chiamate della console di Aula (`/api/aula/lesson/*`). Sempre GET/POST in parallelo, mai server action. */

export type { AgendaLessonProposal, AulaLessonHome, LessonSnapshot, LessonSummary, LessonView };

export type EndsAtInfo = {
  now: string;
  endsAt: string | null;
  endsAtRange: { min: string; max: string } | null;
  next: { kind: string; startsAt: string } | null;
};

export type InstructorNow = {
  id: string;
  name: string;
  color: string | null;
  isMe: boolean;
  freeUntil: string | null;
  busy: { kind: string; until: string } | null;
  endsAtRange: { min: string; max: string } | null;
};

export type InstructorsNow = { now: string; instructors: InstructorNow[] };

export class LessonApiError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    public readonly extra: Record<string, unknown>,
  ) {
    super(code);
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/aula/lesson${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new LessonApiError("NETWORK", 0, {});
  }
  const json = (await res.json().catch(() => null)) as
    | ({ success: true; data: T } | ({ success: false; code?: string } & Record<string, unknown>))
    | null;
  if (!res.ok || !json || json.success !== true) {
    const extra = (json ?? {}) as Record<string, unknown>;
    throw new LessonApiError(String(extra.code ?? "INTERNAL"), res.status, extra);
  }
  return json.data;
}

/** Avvio riuscito: codice, blocco e la lezione già pronta per la sala d'attesa (null se non si è potuta leggere). */
type Started = { code: string; blockId: string; lesson?: LessonSnapshot | null };

const q = (tabId: string) => `?tabId=${encodeURIComponent(tabId)}`;

export const lessonApi = {
  home: (tabId: string) => call<AulaLessonHome>("GET", `/home${q(tabId)}`),
  current: (tabId: string) => call<LessonSnapshot | null>("GET", `/current${q(tabId)}`),
  instructorsNow: () => call<InstructorsNow>("GET", "/instructors-now"),
  start: (blockId: string, requestId: string, tabId: string) =>
    call<Started>("POST", `/start${q(tabId)}`, { blockId, requestId }),
  startNow: (input: { instructorId?: string; endsAt: string; requestId: string }, tabId: string) =>
    call<Started>("POST", `/start-now${q(tabId)}`, input),
  heartbeat: (code: string, input: { tabId: string; foreground: boolean; secs: Record<string, number> }) =>
    call<LessonSnapshot>("POST", `/${code}/heartbeat`, input),
  view: (code: string, tabId: string, view: LessonView) => call<{ ok: true }>("PUT", `/${code}/view`, { tabId, view }),
  chapter: (code: string, tabId: string, chapterNumber: number, topicSlug: string | null = null) =>
    call<LessonSnapshot & { opened: { chapterId: string; number: number } }>("POST", `/${code}/chapter`, {
      tabId,
      chapterNumber,
      ...(topicSlug ? { topicSlug } : {}),
    }),
  takeConsole: (code: string, tabId: string) => call<LessonSnapshot>("POST", `/${code}/console`, { tabId }),
  end: (code: string) => call<LessonSummary>("POST", `/${code}/end`),
  summary: (code: string) => call<LessonSummary>("GET", `/${code}/summary`),
  endsAtRange: (code: string) => call<EndsAtInfo>("GET", `/${code}/ends-at`),
  patchEndsAt: (code: string, endsAt: string) => call<LessonSnapshot>("PATCH", `/${code}/ends-at`, { endsAt }),
};

export const newRequestId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

/** «18:30» nel fuso dell'autoscuola. */
export const romeTime = (iso: string | number | Date) =>
  new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });

/** «HH:MM» di Roma → istante, a partire da adesso (al massimo 24 h dopo). */
export function endsAtFrom(hhmm: string, now: Date): Date {
  const floor = new Date(Math.floor(now.getTime() / 60_000) * 60_000);
  const [h, m] = hhmm.split(":").map(Number);
  const [nh, nm] = romeTime(floor).split(":").map(Number);
  let diff = h * 60 + m - (nh * 60 + nm);
  if (diff < 0) diff += 24 * 60;
  return new Date(floor.getTime() + diff * 60_000);
}

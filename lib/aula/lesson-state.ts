import "server-only";

import { getRedis } from "@/lib/cache/redis";
import { LESSON_TIMING } from "@/lib/aula/lesson-timing";
import { touchJoinCode } from "@/lib/aula/live-state";

/**
 * Lezioni di teoria v2 — stato della lezione in Aula su Redis (spec 009 §7, R2). Tutto lo stato vive qui, mai solo
 * nella pagina: un refresh, una scheda chiusa o un'altra scheda ripartono da questo.
 *
 *   aula:lesson:{code}              → LessonState (JSON): cambia solo per argomento, fine, quiz e stato
 *   aula:lesson:{code}:rev          → contatore (INCR) a ogni cambio che l'allievo deve vedere
 *   aula:lesson:{code}:view         → LessonView (JSON) della console, al massimo una scrittura al secondo
 *   aula:lesson:{code}:beat         → ultimo battito della console (ms)
 *   aula:lesson:{code}:secsAt       → ultimo accredito dei secondi per capitolo (ms)
 *   aula:lesson:{code}:chapterSecs  → hash chapterId → secondi in primo piano
 *   aula:lesson:{code}:chapterFirst → hash chapterId → prima apertura (ms), per la parità a fine lezione
 *   aula:lesson:{code}:present      → hash userId → { name, at } dei collegati (check-in, Fase 3)
 *   aula:lesson:{code}:console      → tabId della scheda che guida la lezione (TTL 60 s, rinnovato dal battito)
 *   aula:lesson:{code}:closing      → "1" mentre la chiusura è in corso (una sola chiusura)
 *   aula:lesson:{code}:la           → hash userId → token push della Live Activity (iOS, Fase 3)
 *   aula:lesson:block:{blockId}     → code: la lezione aperta di quel blocco
 *   aula:lesson:req:{requestId}     → code (o "pending"): avvio idempotente per 60 s
 *   aula:teacher:{userId}           → code: una sola lezione aperta per docente
 *   aula:student:{userId}           → code: l'allievo è collegato a UNA lezione (§5.3)
 *
 * Il codice sta nello stesso spazio dei quiz (`aula:code:{code}` = "lesson", vedi `claimJoinCode`).
 */

export type LessonStatus = "RUNNING" | "ENDED";
export type LessonOrigin = "aula" | "agenda";
export type TopicSource = "chosen" | "live";

export type LessonViewKind = "home" | "waiting" | "chapter" | "present" | "quiz";
export type LessonView = {
  kind: LessonViewKind;
  chapterId?: string | null;
  presentationId?: string | null;
  slide?: number | null;
  /** Percorso di Aula dopo `/aula` (es. `/presenta/2?slide=7`): riaprendo Aula si torna lì. */
  path?: string | null;
};

export type LessonState = {
  code: string;
  blockId: string;
  companyId: string;
  /** Chi guida la lezione in Aula (titolare o istruttore). */
  teacherUserId: string;
  /** L'istruttore del blocco in agenda: serve ai conflitti dell'allungamento. */
  instructorId: string;
  /** Il suo nome, per l'allievo (theory-live, Live Activity). */
  instructorName?: string | null;
  origin: LessonOrigin;
  status: LessonStatus;
  topicChapterId: string | null;
  topicSource: TopicSource | null;
  /** Quando è stato aperto il capitolo dell'argomento (ms). */
  topicSince: number | null;
  /**
   * Il tema aperto dentro il capitolo dell'argomento (`QuizTheoryTopic.slug`), dal segnale `POST chapter` dell'Aula.
   * Facoltativo (stati nati prima del 30/12 non l'hanno); un cambio di capitolo lo azzera (`patchLessonState`).
   */
  topicThemeSlug?: string | null;
  startedAt: number;
  /** Ora d'inizio della lezione in agenda (ms): «Lezione delle 18:00», «18:00–19:30». */
  lessonStartsAt?: number;
  endsAt: number;
  plannedEndsAt: number;
  quizCode: string | null;
  /**
   * I quiz nati nella lezione (01/01/2027, facoltativo: gli stati di prima non l'hanno). `createdAt` = `startedAt`
   * delle `QuizSession` salvate alla chiusura: così il quiz finito tiene lo stesso `code` che aveva da aperto.
   * `saved`: i risultati sono nello storico (da lì in poi chi non ha risposto risulta «non fatto»).
   */
  quizLinks?: LessonQuizLink[];
  /** Gli argomenti trattati, in ordine (01/01/2027, facoltativo): `nextTopicHistory` a ogni scrittura. */
  topicHistory?: LessonTopicEntry[];
  endedAt: number | null;
  rev: number;
};

/**
 * Un argomento trattato nella lezione (01/01/2027): capitolo, tema e da quando. `LessonState.topicHistory` li tiene in
 * ordine, così `theory-live` manda tutto il percorso (`topics`) e non solo l'argomento di adesso.
 */
export type LessonTopicEntry = {
  chapterId: string;
  themeSlug: string | null;
  source: TopicSource;
  at: number;
};

/**
 * La cronologia dopo un cambio (pura): un argomento nuovo se cambia capitolo o tema; il tema che arriva sul capitolo
 * appena aperto (ancora senza tema) completa l'ultimo, senza aggiungerne uno; senza argomento non si aggiunge niente.
 * Gli stati nati prima non hanno cronologia: parte dall'argomento che avevano.
 */
export function nextTopicHistory(
  before: Pick<LessonState, "topicChapterId" | "topicThemeSlug" | "topicSource" | "topicSince" | "topicHistory"> | null,
  after: Pick<LessonState, "topicChapterId" | "topicThemeSlug" | "topicSource" | "topicSince">,
  now: number,
): LessonTopicEntry[] {
  const history: LessonTopicEntry[] = [...(before?.topicHistory ?? [])];
  if (!history.length && before?.topicChapterId) {
    history.push({
      chapterId: before.topicChapterId,
      themeSlug: before.topicThemeSlug ?? null,
      source: before.topicSource ?? "live",
      at: before.topicSince ?? now,
    });
  }
  if (!after.topicChapterId) return history;
  const theme = after.topicThemeSlug ?? null;
  const last = history[history.length - 1];
  if (last && last.chapterId === after.topicChapterId) {
    if (last.themeSlug === theme || theme === null) return history;
    if (last.themeSlug === null) {
      history[history.length - 1] = { ...last, themeSlug: theme };
      return history;
    }
  }
  history.push({
    chapterId: after.topicChapterId,
    themeSlug: theme,
    source: after.topicSource ?? "live",
    at: last && last.chapterId === after.topicChapterId ? now : (after.topicSince ?? now),
  });
  return history;
}

export type LessonQuizLink = {
  code: string;
  createdAt: number;
  questionCount: number;
  endedAt?: number;
  saved?: boolean;
};

export type PresentStudent = { userId: string; name: string; at: number };

const HOUR_MS = 60 * 60 * 1000;
const CONSOLE_TTL_SECONDS = 60;
const REQUEST_TTL_SECONDS = 60;
/** Dopo la chiusura lo stato resta 2 h: l'app che fa polling legge «finita», non «sconosciuta». */
const ENDED_TTL_SECONDS = 2 * 60 * 60;

const k = {
  state: (c: string) => `aula:lesson:${c}`,
  rev: (c: string) => `aula:lesson:${c}:rev`,
  view: (c: string) => `aula:lesson:${c}:view`,
  beat: (c: string) => `aula:lesson:${c}:beat`,
  secsAt: (c: string) => `aula:lesson:${c}:secsAt`,
  chapterSecs: (c: string) => `aula:lesson:${c}:chapterSecs`,
  chapterFirst: (c: string) => `aula:lesson:${c}:chapterFirst`,
  present: (c: string) => `aula:lesson:${c}:present`,
  activity: (c: string) => `aula:lesson:${c}:la`,
  /** Slide presentate: campo `percorso#slide` (es. `/presenta/2#7`), per «Lezione finita». */
  slides: (c: string) => `aula:lesson:${c}:slides`,
  console: (c: string) => `aula:lesson:${c}:console`,
  closing: (c: string) => `aula:lesson:${c}:closing`,
  block: (blockId: string) => `aula:lesson:block:${blockId}`,
  request: (requestId: string) => `aula:lesson:req:${requestId}`,
  teacher: (userId: string) => `aula:teacher:${userId}`,
  student: (userId: string) => `aula:student:${userId}`,
};

/** Chiavi della sessione che vivono quanto lo stato. */
const sessionKeys = (code: string) => [
  k.state(code),
  k.rev(code),
  k.view(code),
  k.beat(code),
  k.secsAt(code),
  k.chapterSecs(code),
  k.chapterFirst(code),
  k.present(code),
  k.activity(code),
  k.slides(code),
];

function redisOrThrow() {
  const redis = getRedis();
  if (!redis) throw new Error("REDIS_UNAVAILABLE");
  return redis;
}

/**
 * Vita delle chiavi: fino al tetto della chiusura forzata (fine prevista + 2 h + 30') più un'ora di margine.
 * La TTL non resta fissa a 6 h (R2): segue la fine vera.
 */
export function lessonTtlSeconds(state: Pick<LessonState, "plannedEndsAt" | "status">, now: number): number {
  if (state.status === "ENDED") return ENDED_TTL_SECONDS;
  const until = state.plannedEndsAt + LESSON_TIMING.maxOverrunMs + LESSON_TIMING.forcedCloseIdleMs + HOUR_MS;
  return Math.max(60, Math.ceil((until - now) / 1000));
}

const toNumber = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

// ── Avvio ────────────────────────────────────────────────────────────────────

/** Avvio idempotente: vero se la richiesta è nuova, altrimenti il codice già dato (o "pending"). */
export async function claimStartRequest(requestId: string): Promise<{ fresh: true } | { fresh: false; code: string | null }> {
  const redis = redisOrThrow();
  const ok = await redis.set(k.request(requestId), "pending", { nx: true, ex: REQUEST_TTL_SECONDS });
  if (ok === "OK") return { fresh: true };
  const v = await redis.get<string>(k.request(requestId));
  return { fresh: false, code: v && v !== "pending" ? String(v) : null };
}

export async function settleStartRequest(requestId: string, code: string | null): Promise<void> {
  const redis = redisOrThrow();
  if (code) await redis.set(k.request(requestId), code, { ex: REQUEST_TTL_SECONDS });
  else await redis.del(k.request(requestId));
}

/** La lezione aperta del docente, se c'è. */
export async function teacherLessonCode(userId: string): Promise<string | null> {
  const v = await redisOrThrow().get<string>(k.teacher(userId));
  return v ? String(v) : null;
}

/** La lezione aperta di un blocco, se c'è. */
export async function blockLessonCode(blockId: string): Promise<string | null> {
  const v = await redisOrThrow().get<string>(k.block(blockId));
  return v ? String(v) : null;
}

/**
 * Prende il posto di docente: `SET NX` su `aula:teacher:{userId}`. Se il docente ha già una lezione aperta
 * restituisce quel codice (`TEACHER_HAS_LESSON` porta il `code`, così Aula apre quella).
 */
export async function claimTeacher(userId: string, code: string, ttlSeconds: number): Promise<string | null> {
  const redis = redisOrThrow();
  const ok = await redis.set(k.teacher(userId), code, { nx: true, ex: ttlSeconds });
  if (ok === "OK") return null;
  const other = await redis.get<string>(k.teacher(userId));
  return other ? String(other) : null;
}

export async function releaseTeacher(userId: string, code: string): Promise<void> {
  const redis = redisOrThrow();
  const current = await redis.get<string>(k.teacher(userId));
  if (current && String(current) === code) await redis.del(k.teacher(userId));
}

/** Il blocco ha una sola lezione aperta: `SET NX`. Restituisce il codice che c'era già, se c'era. */
export async function claimBlock(blockId: string, code: string, ttlSeconds: number): Promise<string | null> {
  const redis = redisOrThrow();
  const ok = await redis.set(k.block(blockId), code, { nx: true, ex: ttlSeconds });
  if (ok === "OK") return null;
  const other = await redis.get<string>(k.block(blockId));
  return other ? String(other) : null;
}

export async function releaseBlock(blockId: string, code: string): Promise<void> {
  const redis = redisOrThrow();
  const current = await redis.get<string>(k.block(blockId));
  if (current && String(current) === code) await redis.del(k.block(blockId));
}

export async function createLessonState(input: Omit<LessonState, "status" | "rev" | "endedAt" | "quizCode">, now: number) {
  const redis = redisOrThrow();
  const rev = await redis.incr(k.rev(input.code));
  const base: LessonState = { ...input, status: "RUNNING", quizCode: null, endedAt: null, rev };
  const state: LessonState = { ...base, topicHistory: nextTopicHistory(null, base, now) };
  const ttl = lessonTtlSeconds(state, now);
  await Promise.all([
    redis.set(k.state(input.code), state, { ex: ttl }),
    redis.set(k.beat(input.code), now, { ex: ttl }),
    redis.set(k.secsAt(input.code), now, { ex: ttl }),
    redis.set(k.view(input.code), { kind: "waiting" } satisfies LessonView, { ex: ttl }),
    redis.expire(k.rev(input.code), ttl),
  ]);
  if (input.topicChapterId) await markChapterOpened(input.code, input.topicChapterId, now, ttl);
  return state;
}

// ── Lettura ──────────────────────────────────────────────────────────────────

export async function getLessonState(code: string): Promise<LessonState | null> {
  const s = await redisOrThrow().get<LessonState>(k.state(code));
  return s ?? null;
}

export async function readLessonExtras(code: string) {
  const redis = redisOrThrow();
  const [view, beat, secs, first, present, consoleTab] = await Promise.all([
    redis.get<LessonView>(k.view(code)),
    redis.get<number>(k.beat(code)),
    redis.hgetall<Record<string, unknown>>(k.chapterSecs(code)),
    redis.hgetall<Record<string, unknown>>(k.chapterFirst(code)),
    redis.hgetall<Record<string, unknown>>(k.present(code)),
    redis.get<string>(k.console(code)),
  ]);
  const num = (o: Record<string, unknown> | null) => {
    const out: Record<string, number> = {};
    for (const [id, v] of Object.entries(o ?? {})) {
      const n = toNumber(v);
      if (n !== null) out[id] = n;
    }
    return out;
  };
  const presentList: PresentStudent[] = Object.entries(present ?? {})
    .map(([userId, raw]) => {
      const v = (typeof raw === "string" ? safeJson(raw) : raw) as { name?: string; at?: number } | null;
      return { userId, name: v?.name ?? "", at: toNumber(v?.at) ?? 0 };
    })
    .sort((a, b) => a.at - b.at);
  return {
    view: view ?? ({ kind: "home" } as LessonView),
    lastBeatAt: toNumber(beat),
    chapterSecs: num(secs),
    chapterFirst: num(first),
    present: presentList,
    consoleTabId: consoleTab ? String(consoleTab) : null,
  };
}

const safeJson = (s: string) => {
  try {
    return JSON.parse(s) as unknown;
  } catch {
    return null;
  }
};

// ── Scritture della console ─────────────────────────────────────────────────

/**
 * Scrive un cambio che l'allievo deve vedere (argomento, fine, quiz, stato): sale `rev`.
 * Le scritture sono rare e vengono dalla sola console della lezione.
 */
export async function patchLessonState(
  code: string,
  patch: Partial<Omit<LessonState, "code" | "blockId" | "companyId" | "rev">>,
  now: number,
): Promise<LessonState> {
  const redis = redisOrThrow();
  const current = await getLessonState(code);
  if (!current) throw new Error("SESSION_NOT_FOUND");
  const rev = await redis.incr(k.rev(code));
  const next: LessonState = { ...current, ...patch, rev };
  // Il tema vive dentro il capitolo: cambiato il capitolo, il tema di prima non vale più.
  if (
    patch.topicChapterId !== undefined &&
    patch.topicChapterId !== current.topicChapterId &&
    patch.topicThemeSlug === undefined
  ) {
    next.topicThemeSlug = null;
  }
  next.topicHistory = nextTopicHistory(current, next, now);
  const ttl = lessonTtlSeconds(next, now);
  await redis.set(k.state(code), next, { ex: ttl });
  await refreshTtl(code, next, ttl);
  return next;
}

async function refreshTtl(code: string, state: LessonState, ttl: number) {
  const redis = redisOrThrow();
  await Promise.all([
    ...sessionKeys(code)
      .filter((key) => key !== k.state(code))
      .map((key) => redis.expire(key, ttl)),
    state.status === "RUNNING" ? redis.expire(k.block(state.blockId), ttl) : Promise.resolve(0),
    state.status === "RUNNING" ? redis.expire(k.teacher(state.teacherUserId), ttl) : Promise.resolve(0),
    touchJoinCode(code, ttl),
  ]);
}

/**
 * Permesso della console (stesso docente, più schede). Senza `force` lo prende solo se è libero o già suo;
 * con `force` («Continua qui») lo prende comunque. Restituisce la scheda che lo tiene.
 */
export async function claimConsole(code: string, tabId: string, force = false): Promise<string> {
  const redis = redisOrThrow();
  if (force) {
    await redis.set(k.console(code), tabId, { ex: CONSOLE_TTL_SECONDS });
    return tabId;
  }
  const ok = await redis.set(k.console(code), tabId, { nx: true, ex: CONSOLE_TTL_SECONDS });
  if (ok === "OK") return tabId;
  const owner = await redis.get<string>(k.console(code));
  const holder = owner ? String(owner) : tabId;
  if (holder === tabId) await redis.expire(k.console(code), CONSOLE_TTL_SECONDS);
  return holder;
}

export async function recordBeat(code: string, now: number, ttlSeconds: number): Promise<number | null> {
  const redis = redisOrThrow();
  const prev = toNumber(await redis.get<number>(k.beat(code)));
  await redis.set(k.beat(code), now, { ex: ttlSeconds });
  return prev;
}

/** Accredita i secondi per capitolo; `secsAt` segna l'ultimo accredito per il tetto del tempo reale. */
export async function addChapterSeconds(
  code: string,
  secs: Record<string, number>,
  now: number,
  ttlSeconds: number,
): Promise<void> {
  const redis = redisOrThrow();
  await redis.set(k.secsAt(code), now, { ex: ttlSeconds });
  for (const [chapterId, n] of Object.entries(secs)) {
    if (n > 0) await redis.hincrby(k.chapterSecs(code), chapterId, n);
  }
  if (Object.keys(secs).length) await redis.expire(k.chapterSecs(code), ttlSeconds);
}

export async function lastSecondsCreditAt(code: string): Promise<number | null> {
  return toNumber(await redisOrThrow().get<number>(k.secsAt(code)));
}

export async function markChapterOpened(code: string, chapterId: string, now: number, ttlSeconds: number): Promise<void> {
  const redis = redisOrThrow();
  await redis.hsetnx(k.chapterFirst(code), chapterId, now);
  await redis.expire(k.chapterFirst(code), ttlSeconds);
}

export async function writeView(code: string, view: LessonView, ttlSeconds: number): Promise<void> {
  const redis = redisOrThrow();
  await redis.set(k.view(code), view, { ex: ttlSeconds });
  const slide = slideKey(view);
  if (slide) {
    // La prima volta che si vede: l'ordine dei temi trattati segue il tempo.
    await redis.hsetnx(k.slides(code), slide, Date.now());
    await redis.expire(k.slides(code), ttlSeconds);
  }
}

/**
 * `/presenta/2?slide=7` → `/presenta/2#7`, `/presenta/2?tema=dosso&slide=2` → `/presenta/2?tema=dosso#2`;
 * la pagina di un tema (`/argomenti/2/temi/dosso`) → `/argomenti/2/temi/dosso#0`. Null per il resto.
 */
export function slideKey(view: LessonView): string | null {
  if (!view.path) return null;
  const [path, query] = view.path.split("?");
  const params = new URLSearchParams(query ?? "");
  if (view.kind === "chapter") {
    const m = path.match(/^\/argomenti\/\d+\/temi\/[^/]+$/);
    return m ? `${path}#0` : null;
  }
  if (view.kind !== "present") return null;
  const n = view.slide ?? Number(params.get("slide") ?? "1");
  if (!Number.isFinite(n) || n < 1) return null;
  const tema = params.get("tema");
  return `${path}${tema ? `?tema=${encodeURIComponent(tema)}` : ""}#${Math.floor(n)}`;
}

/** Slide presentate (e pagine dei temi aperte) nella lezione, con la prima volta che si sono viste. */
export async function readLessonSlides(code: string): Promise<{ path: string; slide: number; at: number }[]> {
  const raw = await redisOrThrow().hgetall<Record<string, unknown>>(k.slides(code));
  return Object.entries(raw ?? {})
    .map(([key, v]) => {
      const i = key.lastIndexOf("#");
      return { path: key.slice(0, i), slide: Number(key.slice(i + 1)), at: Number(v) || 0 };
    })
    .filter((x) => x.path && Number.isFinite(x.slide));
}

// ── Collegati (il check-in arriva nella Fase 3) ─────────────────────────────

/**
 * Collega un allievo alla lezione. Un allievo è collegato a UNA lezione: se era in un'altra, da lì si scollega
 * (la presenza della prima resta). Restituisce il codice della lezione lasciata, se c'era.
 */
export async function connectStudent(code: string, student: { userId: string; name: string }, now: number, ttlSeconds: number) {
  const redis = redisOrThrow();
  const previous = await redis.get<string>(k.student(student.userId));
  const prev = previous ? String(previous) : null;
  if (prev && prev !== code) await redis.hdel(k.present(prev), student.userId);
  const existing = await redis.hget<{ at?: number }>(k.present(code), student.userId);
  const at = toNumber(existing?.at) ?? now;
  await redis.hset(k.present(code), { [student.userId]: { name: student.name, at } });
  await redis.expire(k.present(code), ttlSeconds);
  await redis.set(k.student(student.userId), code, { ex: ttlSeconds });
  return prev && prev !== code ? prev : null;
}

/** «Esci dalla lezione»: si scollega, la presenza resta. */
export async function disconnectStudent(code: string, userId: string): Promise<void> {
  const redis = redisOrThrow();
  await redis.hdel(k.present(code), userId);
  const current = await redis.get<string>(k.student(userId));
  if (current && String(current) === code) await redis.del(k.student(userId));
}

/** Il token della Live Activity che l'app ha avviato per questa lezione (per la push di aggiornamento). */
export async function setActivityToken(code: string, userId: string, token: string, ttlSeconds: number) {
  const redis = redisOrThrow();
  await redis.hset(k.activity(code), { [userId]: token });
  await redis.expire(k.activity(code), ttlSeconds);
}

export async function removeActivityTokens(code: string, userIds: string[]) {
  if (userIds.length) await redisOrThrow().hdel(k.activity(code), ...userIds);
}

export async function listActivityTokens(code: string): Promise<Record<string, string>> {
  const raw = await redisOrThrow().hgetall<Record<string, unknown>>(k.activity(code));
  const out: Record<string, string> = {};
  for (const [userId, v] of Object.entries(raw ?? {})) if (v) out[userId] = String(v);
  return out;
}

export async function studentLessonCode(userId: string): Promise<string | null> {
  const v = await redisOrThrow().get<string>(k.student(userId));
  return v ? String(v) : null;
}

// ── Chiusura ─────────────────────────────────────────────────────────────────

/** Una sola chiusura alla volta (Termina e chiusura forzata insieme): vero per chi la fa. */
export async function claimClosing(code: string): Promise<boolean> {
  return (await redisOrThrow().set(k.closing(code), "1", { nx: true, ex: 60 })) === "OK";
}

export async function releaseClosing(code: string): Promise<void> {
  await redisOrThrow().del(k.closing(code));
}

/**
 * Stato ENDED: scollega tutti (gli indici `aula:student:*` che puntano qui), libera docente e blocco. Lo stato,
 * i secondi e i collegati restano 2 h per chi legge ancora (l'app riceve «finita» e l'indicatore sparisce).
 */
export async function markLessonEnded(code: string, now: number, patch: Partial<LessonState> = {}): Promise<LessonState> {
  const redis = redisOrThrow();
  const current = await getLessonState(code);
  if (!current) throw new Error("SESSION_NOT_FOUND");
  const present = await redis.hgetall<Record<string, unknown>>(k.present(code));
  for (const userId of Object.keys(present ?? {})) {
    const at = await redis.get<string>(k.student(userId));
    if (at && String(at) === code) await redis.del(k.student(userId));
  }
  const rev = await redis.incr(k.rev(code));
  const next: LessonState = { ...current, ...patch, status: "ENDED", endedAt: now, rev };
  await redis.set(k.state(code), next, { ex: ENDED_TTL_SECONDS });
  await Promise.all(
    sessionKeys(code)
      .filter((key) => key !== k.state(code))
      .map((key) => redis.expire(key, ENDED_TTL_SECONDS)),
  );
  await touchJoinCode(code, ENDED_TTL_SECONDS);
  await releaseBlock(current.blockId, code);
  await releaseTeacher(current.teacherUserId, code);
  await redis.del(k.console(code));
  return next;
}

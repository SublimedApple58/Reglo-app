import "server-only";

import { randomInt, randomUUID } from "crypto";
import { getRedis } from "@/lib/cache/redis";

/**
 * Reglo Aula — stato del quiz live su Redis (Upstash).
 *
 * Tutto effimero, 0 storico (scelta MVP): nessuna tabella Postgres per il live.
 * Le chiavi scadono via TTL a fine lezione. Vedi docs/features/reglo-aula.md.
 *
 *   aula:live:{code}            → AulaLiveState (JSON)
 *   aula:live:{code}:p          → hash participantId → { name, rejoinToken }
 *   aula:live:{code}:a:{qId}    → hash participantId → "1" | "0"
 *   aula:live:{code}:seen       → hash participantId → ultimo battito (ms)   REG-982
 *   aula:live:{code}:away       → hash participantId → "1" fuori pagina | "0"  REG-982
 *   aula:live:{code}:u          → hash userId → participantId (allievi dall'app, piano 010)
 *   aula:live:{code}:saved      → "1" risultati già salvati nello storico (piano 010)
 */

export type AulaLiveStatus =
  | "LOBBY"
  | "QUESTION_OPEN"
  | "QUESTION_REVEALED"
  | "IN_PROGRESS"
  | "REVIEWING"
  | "ENDED";

/**
 * Due modalità di quiz:
 * - LIVE: una domanda alla volta, a ritmo del docente, reveal per domanda (Kahoot).
 * - EXAM: tutte le domande insieme, lo studente risponde in autonomia; al
 *   "Termina quiz" si correggono in massa (classifica a schermo).
 */
export type AulaLiveMode = "LIVE" | "EXAM";

export type AulaLiveState = {
  code: string;
  /** Presentazione dell'autoscuola da cui parte il quiz; null per le lezioni di Reglo (REG-978). */
  lessonId: string | null;
  /** Autoscuola del docente (REG-978): per la manutenzione senza passare dalla lezione. */
  companyId?: string | null;
  /** Da dove vengono le domande, per la console («Incroci a tre strade»). */
  title?: string | null;
  /** Piano 010: tema e argomento da cui vengono le domande, per lo storico dell'allievo. */
  topicId?: string | null;
  chapterId?: string | null;
  /** Lezioni v2: la lezione teorica aperta in cui è nato il quiz (invito ai collegati, presenza, storico). */
  blockId?: string | null;
  teacherId: string;
  mode: AulaLiveMode;
  status: AulaLiveStatus;
  questionIds: string[];
  currentQuestionId: string | null;
  createdAt: number;
};

export type AulaParticipant = {
  participantId: string;
  name: string;
  rejoinToken: string;
  /** Piano 010: l'allievo entrato dall'app con il suo account. Assente per chi entra dal web col nome. */
  userId?: string;
  /** Quando è entrato (ms). Dal 31/12: assente per chi era entrato prima. */
  joinedAt?: number;
};

const TTL_SECONDS = 6 * 60 * 60; // 6h: copre l'intera lezione

const stateKey = (code: string) => `aula:live:${code}`;
const participantsKey = (code: string) => `aula:live:${code}:p`;
const answersKey = (code: string, questionId: string) =>
  `aula:live:${code}:a:${questionId}`;
const seenKey = (code: string) => `aula:live:${code}:seen`;
const awayKey = (code: string) => `aula:live:${code}:away`;
const usersKey = (code: string) => `aula:live:${code}:u`;
const savedKey = (code: string) => `aula:live:${code}:saved`;

/** Vero solo la prima volta: i risultati di una sessione si salvano una volta sola. */
export async function claimResultsSave(code: string): Promise<boolean> {
  const redis = redisOrThrow();
  return (await redis.set(savedKey(code), "1", { nx: true, ex: TTL_SECONDS })) === "OK";
}

function redisOrThrow() {
  const redis = getRedis();
  if (!redis) throw new Error("REDIS_UNAVAILABLE");
  return redis;
}

const JOIN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Codice join breve, leggibile (no caratteri ambigui): 6 caratteri su 32 simboli
 * (prima si usava una cifra esadecimale % 32, quindi uscivano solo 16 lettere).
 */
export function generateJoinCode(): string {
  let code = "";
  for (let i = 0; i < 6; i++) code += JOIN_ALPHABET[randomInt(JOIN_ALPHABET.length)];
  return code;
}

/** Lezioni v2: quiz e lezione condividono lo stesso spazio di codici (`/aula-live/<code>`). */
export type AulaCodeKind = "quiz" | "lesson";
const codeKey = (code: string) => `aula:code:${code}`;

/**
 * Riserva un codice nuovo con `SET NX`: due sessioni non possono mai avere lo stesso codice.
 * Salta anche i codici di quiz nati prima del registro (chiave `aula:live:{code}` già presente).
 */
export async function claimJoinCode(kind: AulaCodeKind, ttlSeconds = TTL_SECONDS): Promise<string> {
  const redis = redisOrThrow();
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = generateJoinCode();
    if (kind === "lesson" && (await redis.exists(stateKey(code)))) continue;
    const ok = await redis.set(codeKey(code), kind, { nx: true, ex: ttlSeconds });
    if (ok !== "OK") continue;
    return code;
  }
  throw new Error("AULA_CODE_EXHAUSTED");
}

/** Di che tipo è un codice: dal registro, poi (codici di prima del registro) dallo stato del quiz. */
export async function readCodeKind(code: string): Promise<AulaCodeKind | null> {
  const redis = redisOrThrow();
  const kind = await redis.get<string>(codeKey(code));
  if (kind === "quiz" || kind === "lesson") return kind;
  return (await redis.exists(stateKey(code))) ? "quiz" : null;
}

/** Allunga la vita del codice insieme alla sessione che lo usa. */
export async function touchJoinCode(code: string, ttlSeconds: number): Promise<void> {
  const redis = redisOrThrow();
  await redis.expire(codeKey(code), ttlSeconds);
}

export async function createSession(input: {
  code: string;
  lessonId: string | null;
  companyId?: string | null;
  title?: string | null;
  topicId?: string | null;
  chapterId?: string | null;
  blockId?: string | null;
  teacherId: string;
  mode: AulaLiveMode;
  questionIds: string[];
  now: number;
}): Promise<AulaLiveState> {
  const redis = redisOrThrow();
  const state: AulaLiveState = {
    code: input.code,
    lessonId: input.lessonId,
    companyId: input.companyId ?? null,
    title: input.title ?? null,
    topicId: input.topicId ?? null,
    chapterId: input.chapterId ?? null,
    blockId: input.blockId ?? null,
    teacherId: input.teacherId,
    mode: input.mode,
    status: "LOBBY",
    questionIds: input.questionIds,
    currentQuestionId: null,
    createdAt: input.now,
  };
  await redis.set(stateKey(input.code), state, { ex: TTL_SECONDS });
  return state;
}

export async function getSession(code: string): Promise<AulaLiveState | null> {
  const redis = redisOrThrow();
  return (await redis.get<AulaLiveState>(stateKey(code))) ?? null;
}

async function patchSession(
  code: string,
  patch: Partial<AulaLiveState>,
): Promise<AulaLiveState> {
  const redis = redisOrThrow();
  const current = await getSession(code);
  if (!current) throw new Error("SESSION_NOT_FOUND");
  const next = { ...current, ...patch };
  await redis.set(stateKey(code), next, { ex: TTL_SECONDS });
  return next;
}

export const setStatus = (code: string, status: AulaLiveStatus) =>
  patchSession(code, { status });

export const openQuestion = (code: string, questionId: string) =>
  patchSession(code, { status: "QUESTION_OPEN", currentQuestionId: questionId });

export const revealQuestion = (code: string) =>
  patchSession(code, { status: "QUESTION_REVEALED" });

export const endSession = (code: string) =>
  patchSession(code, { status: "ENDED", currentQuestionId: null });

/** EXAM: apre tutte le domande contemporaneamente (svolgimento autonomo). */
export const startExam = (code: string) =>
  patchSession(code, { status: "IN_PROGRESS" });

/** EXAM: correzione a schermo, una domanda alla volta (il docente la spiega). */
export const setReviewQuestion = (code: string, questionId: string) =>
  patchSession(code, { status: "REVIEWING", currentQuestionId: questionId });

// ── Partecipanti ────────────────────────────────────────────────────────────

export async function listParticipants(
  code: string,
): Promise<AulaParticipant[]> {
  const redis = redisOrThrow();
  const map =
    (await redis.hgetall<Record<string, AulaParticipant>>(
      participantsKey(code),
    )) ?? {};
  return Object.values(map);
}

/** Quanti sono entrati nel quiz (app e browser), senza leggere i nomi. */
export async function countParticipants(code: string): Promise<number> {
  return (await redisOrThrow().hlen(participantsKey(code))) ?? 0;
}

/**
 * Join di un partecipante. Nome univoco per sessione: se già preso (da un altro
 * device) viene rifiutato. Rientro: passando un `rejoinToken` valido si riprende
 * lo stesso `participantId` anche con nome uguale.
 */
export async function joinParticipant(input: {
  code: string;
  name: string;
  rejoinToken?: string;
}): Promise<AulaParticipant> {
  const redis = redisOrThrow();
  const participants = await listParticipants(input.code);

  if (input.rejoinToken) {
    const existing = participants.find(
      (p) => p.rejoinToken === input.rejoinToken,
    );
    if (existing) return existing;
  }

  const nameTaken = participants.some(
    (p) => p.name.trim().toLowerCase() === input.name.trim().toLowerCase(),
  );
  if (nameTaken) throw new Error("NAME_TAKEN");

  const participant: AulaParticipant = {
    participantId: randomUUID(),
    name: input.name.trim(),
    rejoinToken: randomUUID(),
    joinedAt: Date.now(),
  };
  await redis.hset(participantsKey(input.code), {
    [participant.participantId]: participant,
  });
  await redis.expire(participantsKey(input.code), TTL_SECONDS);
  return participant;
}

/**
 * Piano 010 — ingresso dall'app con l'account dell'allievo. Un utente = un
 * partecipante: se è già entrato (da un altro telefono, o dopo un riavvio
 * dell'app) si riprende lo stesso. Il nome lo dà il server: si prova il primo
 * di `names` libero nella sessione (es. «Mario R.», poi «Mario Rossi»); se sono
 * presi tutti, NAME_TAKEN.
 */
export async function joinParticipantAsUser(input: {
  code: string;
  userId: string;
  names: string[];
}): Promise<AulaParticipant> {
  const redis = redisOrThrow();
  const existing = await findParticipantByUser(input.code, input.userId);
  if (existing) return existing;

  const participants = await listParticipants(input.code);
  const taken = new Set(participants.map((p) => p.name.trim().toLowerCase()));
  const name = input.names.map((n) => n.trim()).find((n) => n && !taken.has(n.toLowerCase()));
  if (!name) throw new Error("NAME_TAKEN");

  const participant: AulaParticipant = {
    participantId: randomUUID(),
    name,
    rejoinToken: randomUUID(),
    userId: input.userId,
    joinedAt: Date.now(),
  };
  // Due richieste insieme dello stesso utente: vince la prima, l'altra riprende quella.
  const won = await redis.hsetnx(usersKey(input.code), input.userId, participant.participantId);
  if (!won) {
    const again = await findParticipantByUser(input.code, input.userId);
    if (again) return again;
    throw new Error("JOIN_CONFLICT");
  }
  await redis.hset(participantsKey(input.code), { [participant.participantId]: participant });
  await Promise.all([
    redis.expire(participantsKey(input.code), TTL_SECONDS),
    redis.expire(usersKey(input.code), TTL_SECONDS),
  ]);
  return participant;
}

/** Il partecipante dell'utente nella sessione, se è già entrato dall'app. */
export async function findParticipantByUser(
  code: string,
  userId: string,
): Promise<AulaParticipant | null> {
  const redis = redisOrThrow();
  const participantId = await redis.hget<string>(usersKey(code), userId);
  if (!participantId) return null;
  return (await redis.hget<AulaParticipant>(participantsKey(code), String(participantId))) ?? null;
}

// ── Risposte ──────────────────────────────────────────────────────────────

/** Registra (idempotente) la risposta di un partecipante alla domanda corrente. */
export async function recordAnswer(input: {
  code: string;
  questionId: string;
  participantId: string;
  answer: boolean;
}): Promise<void> {
  const redis = redisOrThrow();
  const key = answersKey(input.code, input.questionId);
  await redis.hset(key, { [input.participantId]: input.answer ? "1" : "0" });
  await redis.expire(key, TTL_SECONDS);
}

/**
 * Upstash deserializza da solo: "1" torna come numero 1 (e "true" come true).
 * Prima si confrontava solo con le stringhe e ogni «Vero» diventava «Falso»
 * (trovato in REG-978, 17/12/2026).
 */
export function parseStoredAnswer(val: unknown): boolean {
  return val === 1 || val === true || val === "1" || val === "true";
}

export async function getAnswers(
  code: string,
  questionId: string,
): Promise<Record<string, boolean>> {
  const redis = redisOrThrow();
  const map =
    (await redis.hgetall<Record<string, unknown>>(
      answersKey(code, questionId),
    )) ?? {};
  const out: Record<string, boolean> = {};
  for (const [participantId, val] of Object.entries(map)) {
    out[participantId] = parseStoredAnswer(val);
  }
  return out;
}

/** EXAM: tutte le risposte di tutte le domande, indicizzate per domanda. */
export async function getAllAnswers(
  code: string,
  questionIds: string[],
): Promise<Record<string, Record<string, boolean>>> {
  const entries = await Promise.all(
    questionIds.map(
      async (qId) => [qId, await getAnswers(code, qId)] as const,
    ),
  );
  return Object.fromEntries(entries);
}

// ── Presenza (REG-982) ──────────────────────────────────────────────────────

export type AulaPresence = {
  /** participantId → ultimo battito del telefono (ms). */
  seen: Record<string, number>;
  /** participantId → è uscito dalla pagina (segnalato dal telefono). */
  away: Record<string, boolean>;
};

/** Battito: ogni poll del telefono. Non tocca «fuori pagina». */
export async function touchParticipant(code: string, participantId: string, now: number) {
  const redis = redisOrThrow();
  await redis.hset(seenKey(code), { [participantId]: now });
  await redis.expire(seenKey(code), TTL_SECONDS);
}

/** Il telefono è uscito dalla pagina (away) o ci è tornato. Vale anche come battito. */
export async function setParticipantAway(
  code: string,
  participantId: string,
  away: boolean,
  now: number,
) {
  const redis = redisOrThrow();
  await Promise.all([
    redis.hset(awayKey(code), { [participantId]: away ? "1" : "0" }),
    redis.hset(seenKey(code), { [participantId]: now }),
  ]);
  await Promise.all([
    redis.expire(awayKey(code), TTL_SECONDS),
    redis.expire(seenKey(code), TTL_SECONDS),
  ]);
}

export async function getPresence(code: string): Promise<AulaPresence> {
  const redis = redisOrThrow();
  const [seenRaw, awayRaw] = await Promise.all([
    redis.hgetall<Record<string, unknown>>(seenKey(code)),
    redis.hgetall<Record<string, unknown>>(awayKey(code)),
  ]);
  const seen: Record<string, number> = {};
  for (const [id, v] of Object.entries(seenRaw ?? {})) {
    const n = typeof v === "number" ? v : Number(v);
    if (Number.isFinite(n)) seen[id] = n;
  }
  const away: Record<string, boolean> = {};
  for (const [id, v] of Object.entries(awayRaw ?? {})) away[id] = parseStoredAnswer(v);
  return { seen, away };
}

import type { AulaLiveMode, AulaLiveStatus } from "@/lib/aula/live-state";

/**
 * REG-982 — chi è dove nel quiz in classe. Funzioni pure (niente Redis), così
 * le regole si provano nei test unitari.
 *
 * Semaforo per allievo:
 * - "away" (rosso): è uscito dalla pagina o il telefono tace da più di
 *   STALE_MS. A quiz finito non conta più.
 * - "wait" (arancione): non ha ancora risposto alla domanda che conta
 *   (una alla volta: quella aperta; tutte insieme: la domanda minima).
 * - "ok" (verde): ha risposto, o è in attesa che il quiz parta.
 *
 * Chi ha risposto a tutte le domande non è mai «away» (01/01/2027): ha finito, anche se poi
 * esce dalla pagina e il telefono smette di battere. Vale in tutte e due le modalità
 * (in «una alla volta» solo dopo la risposta all'ultima domanda). La riga ha `done: true`.
 */

/** Oltre questo silenzio del telefono l'allievo è fuori (iOS a volte non manda il beacon). */
export const STALE_MS = 6000;

export type PresenceState = "ok" | "wait" | "away";

export type LivePresenceRow = {
  /** Il nome è univoco nella sessione: fa da chiave (l'id del partecipante non esce mai). */
  name: string;
  state: PresenceState;
  /** Tutte insieme: indice (da 0) della prima domanda senza risposta; null se ha finito. */
  at: number | null;
  /** Ha risposto a tutte le domande del quiz (tutte e due le modalità): «ha finito», mai rosso. */
  done: boolean;
};

export type PresenceInput = {
  mode: AulaLiveMode;
  status: AulaLiveStatus;
  questionIds: string[];
  currentQuestionId: string | null;
  participants: { participantId: string; name: string }[];
  /** questionId → participantId → risposta, per tutte le domande (serve a sapere chi ha finito). */
  answers: Record<string, Record<string, boolean>>;
  seen: Record<string, number>;
  away: Record<string, boolean>;
  now: number;
};

/** Il quiz è finito per gli allievi: il rosso non conta più. */
export function quizIsOver(status: AulaLiveStatus) {
  return status === "ENDED" || status === "REVIEWING";
}

export function isAway(
  participantId: string,
  input: Pick<PresenceInput, "seen" | "away" | "now" | "status" | "questionIds" | "answers">,
) {
  if (quizIsOver(input.status)) return false;
  // Ha finito: non è uscito, anche se il telefono tace o ha lasciato la pagina.
  if (hasFinished(participantId, input.questionIds, input.answers)) return false;
  if (input.away[participantId]) return true;
  const last = input.seen[participantId];
  // Nessun battito ancora (appena entrato): presente.
  return last !== undefined && input.now - last > STALE_MS;
}

const has = (map: Record<string, boolean> | undefined, id: string) =>
  !!map && Object.prototype.hasOwnProperty.call(map, id);

/** Prima domanda senza risposta (indice da 0), null se le ha fatte tutte. */
export function firstUnanswered(
  participantId: string,
  questionIds: string[],
  answers: PresenceInput["answers"],
): number | null {
  const i = questionIds.findIndex((q) => !has(answers[q], participantId));
  return i === -1 ? null : i;
}

/** Ha risposto a tutte le domande (un quiz senza domande non è «finito» da nessuno). */
export function hasFinished(
  participantId: string,
  questionIds: string[],
  answers: PresenceInput["answers"],
) {
  return questionIds.length > 0 && firstUnanswered(participantId, questionIds, answers) === null;
}

export function computePresence(input: PresenceInput): {
  participants: LivePresenceRow[];
  /** Tutte insieme, in svolgimento: la domanda più indietro fra i presenti; null se hanno finito tutti. */
  minQuestionIndex: number | null;
} {
  const examRunning = input.mode === "EXAM" && input.status === "IN_PROGRESS";
  const base = input.participants
    .map((p) => ({
      id: p.participantId,
      name: p.name,
      away: isAway(p.participantId, input),
      done: hasFinished(p.participantId, input.questionIds, input.answers),
      at: examRunning ? firstUnanswered(p.participantId, input.questionIds, input.answers) : null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "it"));

  let minQuestionIndex: number | null = null;
  if (examRunning) {
    for (const p of base) {
      if (p.away || p.at === null) continue;
      if (minQuestionIndex === null || p.at < minQuestionIndex) minQuestionIndex = p.at;
    }
  }

  const liveQuestion =
    input.mode === "LIVE" &&
    (input.status === "QUESTION_OPEN" || input.status === "QUESTION_REVEALED") &&
    input.currentQuestionId
      ? input.answers[input.currentQuestionId]
      : undefined;

  const participants = base.map((p): LivePresenceRow => {
    let state: PresenceState = "ok";
    if (p.away) state = "away";
    else if (examRunning) state = p.at !== null && p.at === minQuestionIndex ? "wait" : "ok";
    else if (input.mode === "LIVE" && input.currentQuestionId && (input.status === "QUESTION_OPEN" || input.status === "QUESTION_REVEALED"))
      state = has(liveQuestion, p.id) ? "ok" : "wait";
    return { name: p.name, state, at: p.at, done: p.done };
  });

  return { participants, minQuestionIndex };
}

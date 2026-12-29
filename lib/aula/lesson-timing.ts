/**
 * Lezioni di teoria v2 — regole di durata, tutte pure (spec 009 §7, «Fine prevista e durata» e «Casi limite»).
 * Nessun accesso a Redis o al DB: le usano `lesson-session.ts` e i test.
 *
 * Termini:
 * - `plannedEndsAt` = la fine prevista, cioè la parola del docente (scelta all'avvio o cambiata dal countdown);
 *   per le lezioni dall'agenda è la fine del blocco.
 * - `endsAt` = la fine del momento: la prevista, poi allungata di 15' alla volta dopo la fine, e a «Termina» la vera.
 * - `nextCommitmentAt` = l'inizio del prossimo impegno dell'istruttore dopo adesso (guida o blocco), se c'è.
 */

const MIN = 60_000;

export const LESSON_TIMING = {
  /** All'avvio la fine prevista sta tra adesso + 30' e il limite massimo. */
  minStartSpanMs: 30 * MIN,
  /** Tetto della fine prevista: adesso + 2 h (all'avvio e al cambio dal countdown). */
  maxSpanMs: 2 * 60 * MIN,
  /** Al cambio dal countdown la fine sta almeno 5' più in là di adesso. */
  minPatchLeadMs: 5 * MIN,
  /** Passo dell'allungamento dopo la fine prevista. */
  extendStepMs: 15 * MIN,
  /** Con la console viva si va al massimo fino alla fine prevista + 2 h (R2). */
  maxOverrunMs: 2 * 60 * MIN,
  /** Chiusura forzata: 30' dopo l'ultimo segno di vita della console (mai prima della fine). */
  forcedCloseIdleMs: 30 * MIN,
  /** A «Termina» una lezione avviata da Aula dura almeno 15'. */
  minDurationMs: 15 * MIN,
  /** La riga «Alle 19:30 hai una guida» compare 10' prima della fine. */
  conflictLeadMs: 10 * MIN,
  /** …per un impegno che inizia entro 30' dalla fine: quello che uno sforamento toccherebbe davvero. */
  conflictWindowMs: 30 * MIN,
} as const;

export const floorToMinute = (d: Date) => new Date(Math.floor(d.getTime() / MIN) * MIN);
export const ceilToMinute = (d: Date) => new Date(Math.ceil(d.getTime() / MIN) * MIN);

const minDate = (...ds: (Date | null | undefined)[]) => {
  const ok = ds.filter((d): d is Date => d instanceof Date);
  return new Date(Math.min(...ok.map((d) => d.getTime())));
};
const maxDate = (...ds: Date[]) => new Date(Math.max(...ds.map((d) => d.getTime())));

export type EndsAtRange = { min: Date; max: Date };

/**
 * Limiti della fine prevista all'avvio: da adesso + 30' al più vicino tra il prossimo impegno e adesso + 2 h.
 * `null` quando restano meno di 30' liberi (`TOO_LITTLE_TIME`).
 */
export function startEndsAtRange(now: Date, nextCommitmentAt: Date | null): EndsAtRange | null {
  const min = ceilToMinute(new Date(now.getTime() + LESSON_TIMING.minStartSpanMs));
  const max = floorToMinute(minDate(nextCommitmentAt, new Date(now.getTime() + LESSON_TIMING.maxSpanMs)));
  return max.getTime() >= min.getTime() ? { min, max } : null;
}

/** Limiti del cambio della fine a lezione in corso: da adesso + 5' al prossimo impegno, tetto adesso + 2 h. */
export function patchEndsAtRange(now: Date, nextCommitmentAt: Date | null): EndsAtRange | null {
  const min = ceilToMinute(new Date(now.getTime() + LESSON_TIMING.minPatchLeadMs));
  const max = floorToMinute(minDate(nextCommitmentAt, new Date(now.getTime() + LESSON_TIMING.maxSpanMs)));
  return max.getTime() >= min.getTime() ? { min, max } : null;
}

export type RangeCheck =
  | { ok: true; endsAt: Date }
  | { ok: false; reason: "TOO_EARLY" | "TOO_LATE" | "NO_ROOM" };

/** La fine chiesta, al minuto, dentro i limiti; altrimenti perché no. */
export function checkEndsAt(requested: Date, range: EndsAtRange | null): RangeCheck {
  if (!range) return { ok: false, reason: "NO_ROOM" };
  const endsAt = floorToMinute(requested);
  if (endsAt.getTime() < range.min.getTime()) return { ok: false, reason: "TOO_EARLY" };
  if (endsAt.getTime() > range.max.getTime()) return { ok: false, reason: "TOO_LATE" };
  return { ok: true, endsAt };
}

/**
 * Allungamento dopo la fine prevista, al battito della console: finché `endsAt` è passato si aggiungono 15' alla
 * volta (così si recupera anche un buco di rete), fermandosi all'inizio del prossimo impegno e al tetto di
 * fine prevista + 2 h. Prima della fine non cambia niente. Restituisce la nuova fine, o la stessa.
 */
export function extendedEndsAt(input: {
  now: Date;
  endsAt: Date;
  plannedEndsAt: Date;
  nextCommitmentAt: Date | null;
}): Date {
  const { now, plannedEndsAt, nextCommitmentAt } = input;
  if (now.getTime() < input.endsAt.getTime()) return input.endsAt;
  const cap = minDate(nextCommitmentAt, new Date(plannedEndsAt.getTime() + LESSON_TIMING.maxOverrunMs));
  let next = input.endsAt.getTime();
  while (next <= now.getTime() && next < cap.getTime()) next += LESSON_TIMING.extendStepMs;
  // L'impegno degli altri non si sposta mai: il blocco arriva al massimo al suo inizio.
  return new Date(Math.max(input.endsAt.getTime(), Math.min(next, cap.getTime())));
}

/**
 * Chiusura forzata alla lettura (D14): 30' dopo il più tardi tra la fine del momento e l'ultimo battito della
 * console, e comunque oltre il tetto della fine prevista + 2 h (+ i 30').
 */
export function shouldForceClose(input: {
  now: Date;
  endsAt: Date;
  plannedEndsAt: Date;
  lastBeatAt: Date | null;
}): boolean {
  const t = input.now.getTime();
  const lastSign = Math.max(input.endsAt.getTime(), input.lastBeatAt?.getTime() ?? 0);
  if (t > lastSign + LESSON_TIMING.forcedCloseIdleMs) return true;
  const hardCap = input.plannedEndsAt.getTime() + LESSON_TIMING.maxOverrunMs + LESSON_TIMING.forcedCloseIdleMs;
  return t > hardCap;
}

/**
 * La fine scritta sul blocco quando la lezione si chiude.
 * - **«Termina» su una lezione avviata da Aula**: l'ora vera, al minuto, almeno 15' dopo l'inizio.
 * - **«Termina» su una lezione dall'agenda**: il blocco non si accorcia mai sotto la fine prevista; si toglie solo
 *   l'allungamento non usato.
 * - **Chiusura forzata**: il più tardi tra la fine prevista e l'ultimo battito.
 * In tutti i casi mai oltre l'inizio del prossimo impegno, né oltre la fine già occupata in agenda.
 */
export function closingEndsAt(input: {
  kind: "terminate" | "forced";
  origin: "aula" | "agenda";
  now: Date;
  startedAt: Date;
  endsAt: Date;
  plannedEndsAt: Date;
  lastBeatAt: Date | null;
  nextCommitmentAt: Date | null;
}): Date {
  const { now, startedAt, endsAt, plannedEndsAt, nextCommitmentAt } = input;
  let target: Date;
  if (input.kind === "forced") {
    target = maxDate(plannedEndsAt, ceilToMinute(input.lastBeatAt ?? plannedEndsAt));
  } else if (input.origin === "aula") {
    target = maxDate(ceilToMinute(now), new Date(startedAt.getTime() + LESSON_TIMING.minDurationMs));
  } else {
    target = maxDate(plannedEndsAt, ceilToMinute(now));
  }
  // Non oltre ciò che il blocco occupava già (l'allungamento lo ha già controllato) né oltre il prossimo impegno.
  const limit = minDate(nextCommitmentAt, maxDate(endsAt, plannedEndsAt));
  const result = minDate(target, limit);
  // Mai prima dell'inizio: una lezione chiusa ha sempre una durata.
  return result.getTime() > startedAt.getTime() ? result : maxDate(ceilToMinute(now), startedAt);
}

/** Vero quando la riga d'avviso del conflitto va mostrata: un impegno entro 10' dalla fine (o già passata). */
export function conflictWarningDue(now: Date, endsAt: Date): boolean {
  return now.getTime() >= endsAt.getTime() - LESSON_TIMING.conflictLeadMs;
}

/**
 * Argomento finale della lezione: il capitolo con più secondi, a parità quello aperto per primo.
 * `firstOpenedAt` = capitolo → istante della prima apertura. `null` se nessun capitolo ha secondi.
 */
export function finalTopicChapter(
  chapterSecs: Record<string, number>,
  firstOpenedAt: Record<string, number>,
): string | null {
  let best: string | null = null;
  for (const [id, secs] of Object.entries(chapterSecs)) {
    if (!(secs > 0)) continue;
    if (best === null) {
      best = id;
      continue;
    }
    const bestSecs = chapterSecs[best];
    if (secs > bestSecs) best = id;
    else if (secs === bestSecs) {
      const a = firstOpenedAt[id] ?? Number.MAX_SAFE_INTEGER;
      const b = firstOpenedAt[best] ?? Number.MAX_SAFE_INTEGER;
      if (a < b) best = id;
    }
  }
  return best;
}

/**
 * Secondi da accreditare a un battito: quelli che la console dice di aver passato in primo piano, mai più del tempo
 * reale trascorso dall'ultimo accredito (un orologio sbagliato o un doppio invio non gonfiano i capitoli).
 */
export function creditableSeconds(
  claimed: Record<string, number>,
  elapsedMs: number,
): Record<string, number> {
  let budget = Math.max(0, Math.floor(elapsedMs / 1000));
  const out: Record<string, number> = {};
  for (const [id, raw] of Object.entries(claimed)) {
    const secs = Math.max(0, Math.floor(Number(raw) || 0));
    const take = Math.min(secs, budget);
    if (take > 0) out[id] = take;
    budget -= take;
    if (budget <= 0) break;
  }
  return out;
}

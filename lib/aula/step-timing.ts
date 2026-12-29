import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Tempi dei passi di una route di Aula (correzione del 29/12/2026: «Inizia lezione» lento). `mark("passo")` segna la
 * durata dall'ultimo segno; la route li manda nell'header `Server-Timing` (si leggono dal browser) e, per gli avvii,
 * in una riga di log. Fuori da `withStepTiming` non fa niente.
 */

type Store = { t0: number; last: number; marks: [string, number][] };
const als = new AsyncLocalStorage<Store>();

export function withStepTiming<T>(fn: () => Promise<T>): Promise<T> {
  const now = performance.now();
  return als.run({ t0: now, last: now, marks: [] }, fn);
}

export function mark(step: string) {
  const s = als.getStore();
  if (!s) return;
  const now = performance.now();
  s.marks.push([step, now - s.last]);
  s.last = now;
}

/** `auth;dur=12.3, tx;dur=40.1, total;dur=80.0` (vuoto fuori da `withStepTiming`). */
export function stepTimingHeader(): string {
  const s = als.getStore();
  if (!s) return "";
  const parts = s.marks.map(([k, d]) => `${k};dur=${d.toFixed(1)}`);
  parts.push(`total;dur=${(performance.now() - s.t0).toFixed(1)}`);
  return parts.join(", ");
}

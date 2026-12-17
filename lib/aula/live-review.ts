/**
 * REG-982 fase 5 — approfondimento a fine «tutte insieme»: per ogni domanda
 * quanti l'hanno presa giusta e chi ha sbagliato. Puro, testato in
 * tests/unit/aula/review-rows.test.ts.
 */
export type LiveReviewRow = {
  id: string;
  /** Numero della domanda nel quiz (da 1). */
  n: number;
  text: string;
  /** Giuste su tutti gli allievi, in percentuale. */
  pct: number;
  wrong: string[];
  wrongChoice: number;
};

/** REG-982 fase 5: le domande dalla più sbagliata (a pari merito, nell'ordine del quiz). */
export function reviewRows(
  ids: string[],
  byId: Map<string, { questionText: string; correctAnswer: boolean }>,
  allAnswers: Record<string, Record<string, boolean>>,
  participants: { participantId: string; name: string }[],
): LiveReviewRow[] {
  const n = participants.length;
  return ids
    .flatMap((id, i) => {
      const q = byId.get(id);
      if (!q) return [];
      const a = allAnswers[id] ?? {};
      const wrong: string[] = [];
      let wrongChoice = 0;
      for (const p of participants) {
        const has = Object.prototype.hasOwnProperty.call(a, p.participantId);
        if (has && a[p.participantId] === q.correctAnswer) continue;
        wrong.push(p.name);
        if (has) wrongChoice += 1;
      }
      wrong.sort((x, y) => x.localeCompare(y, "it"));
      const pct = n ? Math.round(((n - wrong.length) / n) * 100) : 0;
      return [{ id, n: i + 1, text: q.questionText, pct, wrong, wrongChoice }];
    })
    .sort((x, y) => x.pct - y.pct || x.n - y.n);
}

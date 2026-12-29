/**
 * Una lezione di teoria è passata (correzione di Tiziano, 29/12/2026: per una lezione passata si vedono solo i
 * «Presenti», mai i «Ci saranno»). Fa fede la fine reale: chiusa in Aula (`aulaEndedAt`), oppure la fine del blocco
 * passata e la lezione non più aperta in Aula (una lezione viva allunga la fine a passi di 15', quindi resta «in corso»).
 */
export function theoryLessonEnded(
  b: { endsAt: Date | string; aulaStartedAt?: Date | string | null; aulaEndedAt?: Date | string | null },
  now: Date = new Date(),
): boolean {
  if (b.aulaEndedAt) return new Date(b.aulaEndedAt).getTime() <= now.getTime();
  if (b.aulaStartedAt) return false;
  return new Date(b.endsAt).getTime() <= now.getTime();
}

/**
 * Le cancellazioni tardive da decidere nella campanella (Tiziano, 24/12/2026):
 * chiave, testi e push. File puro, usato anche dal client.
 * Le scrive `late-notifications.ts`.
 */
export const LATE_NOTIFICATION_KIND = "late_cancellation";

export type LateNoticeMeta = {
  absent: boolean;
  /** Minuti tra annullamento e guida (negativi = dopo l'inizio); `null` per le assenze. */
  notice: number | null;
  /** Coperta da un credito guida: si trattiene o si restituisce. */
  credit: boolean;
};

const part = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", ...o }).format(d);
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
/** «mar 15 dic, 15:00», ora italiana anche sul server. */
const guideAt = (d: Date) => `${part(d, { weekday: "short", day: "numeric", month: "short" })}, ${part(d, { hour: "2-digit", minute: "2-digit" })}`;

export function lateNoticeText(studentName: string | null, startsAt: Date | string | null, meta: LateNoticeMeta): { title: string; sub: string } {
  const name = studentName || "Un allievo";
  const n = meta.notice;
  const title = meta.absent
    ? `${name} assente, nessun preavviso`
    : n == null
      ? `Guida di ${name} annullata in ritardo`
      : n <= 0
        ? `Guida di ${name} annullata dopo l'inizio`
        : `Guida di ${name} annullata ${n >= 60 ? `${Math.floor(n / 60)} h` : `${n} min`} prima`;
  const guide = startsAt ? `${cap(guideAt(new Date(startsAt)))}. ` : "";
  return { title, sub: `${guide}${meta.credit ? "Trattieni il credito?" : "La segni da pagare?"}` };
}

/** Una push per volta: con più tardive insieme se ne manda una sola col numero. */
export function latePush(created: Array<{ studentName: string | null; startsAt: Date | null; meta: unknown }>): { title: string; body: string } | null {
  if (!created.length) return null;
  if (created.length > 1) return { title: "Cancellazioni tardive", body: `${created.length} nuove da decidere in Allievi.` };
  const { title, sub } = lateNoticeText(created[0].studentName, created[0].startsAt, created[0].meta as LateNoticeMeta);
  return { title, body: sub };
}

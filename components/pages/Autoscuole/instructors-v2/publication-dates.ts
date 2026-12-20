/**
 * Date della modalità «A pubblicazione»: settimane da lunedì (UTC, YYYY-MM-DD)
 * e le loro etichette («14–20 dic», «21 – 27 dicembre», «Lunedì 21»).
 */

import { DAY_NAME, MONTHS } from "./shared";

export const WEEK_COUNT = 8;

const SHORT = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

export const ymd = (d: Date) => d.toISOString().slice(0, 10);
export const fromYmd = (s: string) => new Date(s + "T00:00:00Z");
export const addDaysUTC = (d: Date, days: number) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + days));
export const mondayOf = (date: Date) => {
  const dow = date.getUTCDay();
  return addDaysUTC(date, -(dow === 0 ? 6 : dow - 1));
};

/** I 7 giorni (YYYY-MM-DD) della settimana che parte da `monday`. */
export const weekDates = (monday: string) => Array.from({ length: 7 }, (_, i) => ymd(addDaysUTC(fromYmd(monday), i)));

/** Colonna della barra: «14–20 dic», «28 dic–3 gen». */
export function weekTabLabel(monday: string) {
  const a = fromYmd(monday);
  const b = addDaysUTC(a, 6);
  return a.getUTCMonth() === b.getUTCMonth()
    ? `${a.getUTCDate()}–${b.getUTCDate()} ${SHORT[b.getUTCMonth()]}`
    : `${a.getUTCDate()} ${SHORT[a.getUTCMonth()]}–${b.getUTCDate()} ${SHORT[b.getUTCMonth()]}`;
}

/** Titolo dello stato: «21 – 27 dicembre», «28 dicembre – 3 gennaio». */
export function weekTitle(monday: string) {
  const a = fromYmd(monday);
  const b = addDaysUTC(a, 6);
  const m = (d: Date) => MONTHS[d.getUTCMonth()].toLowerCase();
  return a.getUTCMonth() === b.getUTCMonth()
    ? `${a.getUTCDate()} – ${b.getUTCDate()} ${m(b)}`
    : `${a.getUTCDate()} ${m(a)} – ${b.getUTCDate()} ${m(b)}`;
}

/** «Lunedì 21». */
export function dayLabel(date: string) {
  const d = fromYmd(date);
  return `${DAY_NAME[d.getUTCDay()]} ${d.getUTCDate()}`;
}

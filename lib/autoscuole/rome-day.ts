/**
 * Giorni e orari dell'autoscuola, sempre a Roma (REG-1003).
 *
 * I promemoria del mattino e del giorno prima cercavano le guide con
 * `T00:00:00+02:00`, cioè l'ora legale fissa: d'inverno la giornata andava
 * dalle 23:00 del giorno prima alle 22:59, e una guida alle 23:30 finiva nel
 * giorno sbagliato. Qui l'offset si calcola per la data vera, ora legale o no.
 */
const ROME = "Europe/Rome";

const parts = (instant: Date) => {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: ROME,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const get = (type: string) =>
    Number(fmt.formatToParts(instant).find((p) => p.type === type)?.value ?? 0);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Data («YYYY-MM-DD») e ora («HH:MM») di Roma in quell'istante. */
export function romeClock(now: Date): { date: string; time: string } {
  const p = parts(now);
  return { date: `${p.year}-${pad(p.month)}-${pad(p.day)}`, time: `${pad(p.hour)}:${pad(p.minute)}` };
}

/** «YYYY-MM-DD» spostata di `days` giorni di calendario. */
export function addRomeDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + days));
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/** Minuti di differenza tra Roma e UTC in quell'istante (60 d'inverno, 120 d'estate). */
const romeOffsetMinutes = (instant: Date) => {
  const p = parts(instant);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60000);
};

/** L'istante della mezzanotte di Roma di quella data. */
const romeMidnight = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  const utcMidnight = Date.UTC(y, m - 1, d);
  // L'ora legale cambia alle 2-3 di notte: alla mezzanotte vale ancora
  // l'offset del giorno prima, che è quello letto un'ora più in là in UTC.
  const offset = romeOffsetMinutes(new Date(utcMidnight));
  return new Date(utcMidnight - offset * 60000);
};

/** La giornata di Roma come intervallo `[start, end)`, da usare con `gte`/`lt`. */
export function romeDayRange(date: string): { start: Date; end: Date } {
  return { start: romeMidnight(date), end: romeMidnight(addRomeDays(date, 1)) };
}

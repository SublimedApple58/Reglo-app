// Formati della sala quiz (REG-975): date sempre sul fuso di Roma.

const romeDay = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);

/** «L'esame di teoria è tra 12 giorni, giovedì 28 gennaio.» */
export function examSentence(iso: string | null): string | null {
  if (!iso) return null;
  const exam = new Date(iso);
  const days = Math.round(
    (Date.parse(romeDay(exam)) - Date.parse(romeDay(new Date()))) / 86_400_000,
  );
  if (days < 0) return null;
  const when = new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(exam);
  if (days === 0) return "L'esame di teoria è oggi. In bocca al lupo.";
  if (days === 1) return `L'esame di teoria è domani, ${when}.`;
  return `L'esame di teoria è tra ${days} giorni, ${when}.`;
}

export const clock = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export const minutesText = (sec: number | null) => {
  if (sec === null) return "—";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m} min ${String(s).padStart(2, "0")} s` : `${s} s`;
};

/** 3471234567 → «347 123 4567» */
export function formatPhone(digits: string) {
  const d = digits.slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)} ${d.slice(3)}`;
  return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}

export const truthLabel = (v: boolean) => (v ? "Vero" : "Falso");

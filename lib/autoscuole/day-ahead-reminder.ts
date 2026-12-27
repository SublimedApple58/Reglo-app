/**
 * Promemoria all'allievo «il giorno prima» e «due giorni prima» (REG-1003).
 *
 * Testi e regole pure, senza DB: il ciclo che li manda sta in
 * `communications.ts` (che è "use server" e non può esportare funzioni sincrone).
 */
const ROME = "Europe/Rome";

export type DayAheadKind = "day_before_reminder_student" | "two_days_before_reminder_student";

export type DayAheadConfig = {
  kind: DayAheadKind;
  /** Quanti giorni dopo oggi cade la guida. */
  daysAhead: 1 | 2;
  enabledKey: "studentReminderDayBeforeEnabled" | "studentReminderTwoDaysBeforeEnabled";
  timeKey: "studentReminderDayBeforeTime" | "studentReminderTwoDaysBeforeTime";
};

export const DAY_AHEAD_REMINDERS: readonly DayAheadConfig[] = [
  {
    kind: "day_before_reminder_student",
    daysAhead: 1,
    enabledKey: "studentReminderDayBeforeEnabled",
    timeKey: "studentReminderDayBeforeTime",
  },
  {
    kind: "two_days_before_reminder_student",
    daysAhead: 2,
    enabledKey: "studentReminderTwoDaysBeforeEnabled",
    timeKey: "studentReminderTwoDaysBeforeTime",
  },
];

export const DEFAULT_DAY_AHEAD_TIME = "19:00";

/** «10:00», l'ora di Roma. */
export const romeTimeLabel = (value: Date) =>
  value.toLocaleTimeString("it-IT", { timeZone: ROME, hour: "2-digit", minute: "2-digit" });

/** «sabato 28 dicembre». */
export const romeLongDateLabel = (value: Date) =>
  value.toLocaleDateString("it-IT", { timeZone: ROME, weekday: "long", day: "numeric", month: "long" });

const EXAM_SUFFIX = "Orario e luogo di presentazione ti verranno comunicati dall'autoscuola.";

export type DayAheadTexts = { title: string; body: string; subject: string };

/**
 * Due giorni prima: «dopodomani» solo nel titolo; nel testo giorno e data,
 * perché una push letta il giorno dopo con scritto «dopodomani» inganna.
 */
export function dayAheadTexts(input: {
  daysAhead: 1 | 2;
  isExam: boolean;
  /** REG-1005: esame di teoria (testo «l'esame di teoria»). */
  theory?: boolean;
  startsAt: Date;
  durationMinutes: number;
}): DayAheadTexts {
  const time = romeTimeLabel(input.startsAt);
  const exam = input.theory ? "l'esame di teoria" : "l'esame di guida";
  if (input.daysAhead === 1) {
    return input.isExam
      ? {
          title: "Esame domani",
          body: `Promemoria: domani hai ${exam}. ${EXAM_SUFFIX}`,
          subject: "Domani hai l'esame — Reglo",
        }
      : {
          title: "Guida domani",
          body: `Promemoria: domani hai una guida alle ${time}. Durata ${input.durationMinutes} minuti.`,
          subject: "Domani hai la guida — Reglo",
        };
  }
  const date = romeLongDateLabel(input.startsAt);
  return input.isExam
    ? {
        title: "Esame dopodomani",
        body: `Promemoria: ${date} hai ${exam}. ${EXAM_SUFFIX}`,
        subject: "Tra due giorni hai l'esame — Reglo",
      }
    : {
        title: "Guida dopodomani",
        body: `Promemoria: ${date} hai una guida alle ${time}. Durata ${input.durationMinutes} minuti.`,
        subject: "Tra due giorni hai la guida — Reglo",
      };
}

/** Durata in minuti, almeno 30 (come i promemoria di sempre). */
export const reminderDurationMinutes = (startsAt: Date, endsAt: Date | null | undefined) =>
  Math.max(
    30,
    Math.round(((endsAt?.getTime() ?? startsAt.getTime() + 30 * 60 * 1000) - startsAt.getTime()) / 60000),
  );

/**
 * Contro i doppi invii: un canale già andato a buon fine per quella guida e
 * quel promemoria nelle ultime ore non riparte (un giro di Trigger ripetuto,
 * o l'ora cambiata dopo l'invio). La finestra resta sotto le 24 ore, così il
 * giorno dopo un'altra guida o la stessa spostata non resta bloccata.
 */
export const DAY_AHEAD_DEDUP_HOURS = 20;

export function channelsStillToSend<C extends string>(
  channels: readonly C[],
  appointmentId: string,
  alreadySent: ReadonlySet<string>,
): C[] {
  return channels.filter((channel) => !alreadySent.has(`${appointmentId}:${channel}`));
}

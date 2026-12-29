/**
 * REG-1007 — i codici stabili dei rifiuti quando l'allievo prende una guida
 * (prenotazione, posto liberato, Passaguida) e i motivi dei giorni spenti nel
 * calendario dell'app. All'app servono come rete di sicurezza: i blocchi li
 * mostra già al tocco di «Prenota una guida». I messaggi non cambiano.
 * Contratto: `plans/booking/004-reg-1007-blocchi-prenotazione.md`.
 */
export const BOOKING_REJECT_CODES = [
  "WEEKLY_LIMIT_REACHED",
  "LESSON_CREDITS_REQUIRED",
  "APP_BLOCKED",
  "BOOKING_SUSPENDED",
  "UNPAID_THRESHOLD",
  "PHASE_AWAITING",
  "PHASE_THEORY",
  "LICENSE_MISSING",
  "EXAM_PRIORITY_DAY",
  "BOOKING_CUTOFF",
  "BEFORE_OPEN_DATE",
  "SLOT_UNAVAILABLE",
  "OUTSIDE_LAST_MINUTE",
] as const;

export type BookingRejectCode = (typeof BOOKING_REJECT_CODES)[number];

/** Perché un giorno è spento in `date-availability.dayReasons`. */
export type DateAvailabilityDayReason =
  | "week_full"
  | "exam_priority"
  | "cutoff"
  | "before_open"
  | "holiday"
  | "no_slots";

/**
 * Allievi v2, scheda allievo (piano plans/ui/003-allievi-v2.md, fase 4) — tipi
 * del profilo e le parole della Panoramica (testi delle righe, card in
 * evidenza). Niente React qui. Le regole sono quelle della scheda di oggi
 * (`AutoscuoleStudentsPage`, «Riepilogo»).
 */

import type { ExamResultSummary, NextExamSummary } from "@/lib/autoscuole/student-exams";
import type { StudentLicensePathDto } from "@/lib/actions/autoscuole-license-paths.actions";
import { blockUntilInstantToDateLabel } from "@/lib/autoscuole/booking-block";
import { formatCreditDelta, formatCredits, type LessonCreditUnit } from "@/lib/autoscuole/lesson-credit-unit";
import { isLessonUnpaid } from "@/lib/autoscuole/lesson-unpaid";
import { LICENSE_CATEGORIES, type LicenseCategory } from "@/lib/autoscuole/license";
import { pathLabel } from "@/lib/autoscuole/license-paths";
import { lessonMinutes } from "@/lib/autoscuole/weekly-limit";
import type { StudentAvailabilityPayload } from "@/lib/autoscuole/student-availability-store";

import type { Student, StudentsBoot } from "./model";

/** Le patenti nell'ordine in cui si pensano (moto, auto, camion, bus, qualifiche). */
export const CATEGORY_ORDER: LicenseCategory[] = ["AM", "A1", "A2", "A", "B1", "B", "BE", "C1", "C1E", "C", "CE", "D1", "D1E", "D", "DE", "CQC", "CQCP", "ADR", "AMQ"].filter(
  (c): c is LicenseCategory => (LICENSE_CATEGORIES as readonly string[]).includes(c),
);

export type Phase = "AWAITING" | "TEORIA" | "PRATICA" | "PATENTATO";

export type ProfileLesson = {
  id: string;
  type: string;
  status: string;
  startsAt: string;
  endsAt?: string | null;
  durationKnown?: boolean;
  cancellationKind: string | null;
  manualPaymentStatus: string | null;
  creditApplied: boolean;
  lateCancellationAction: string | null;
  paymentRequired?: boolean;
  instructorName?: string | null;
};

export type Register = {
  student: {
    id: string;
    firstName: string;
    lastName: string;
    email: string | null;
    phone: string | null;
    loginPhone?: string | null;
    activatedAt?: string | null;
  };
  bookingBlocked?: boolean;
  bookingBlockReason?: "manual" | "unpaid_threshold" | null;
  bookingBlockUntil?: string | null;
  weeklyBookingLimitExempt?: boolean;
  /** Esente dal blocco automatico per pagamenti (titolare). */
  unpaidAutoBlockExempt?: boolean;
  examPriorityOverride?: boolean | null;
  examPriorityActive?: boolean;
  studentPhase?: Phase;
  examReady?: boolean;
  examReadyAt?: string | null;
  /** Chi l'ha segnato pronto (nome), se si sa. */
  examReadyByName?: string | null;
  licenseCategory?: string | null;
  transmission?: string | null;
  groupLessonsOptIn?: boolean;
  quizSeatGrantedAt?: string | null;
  theoryExamAt?: string | null;
  /** La pratica in corso, se c'è. */
  activeCase?: { id: string } | null;
  nextExam?: {
    appointmentId: string;
    startsAt: string;
    endsAt: string | null;
    place: string | null;
    examiners: string[];
    instructorName: string | null;
  } | null;
  /** REG-1005: prossimo esame per tipo, esiti col tentativo, foglio rosa della pratica. */
  nextTheoryExam?: NextExamSummary | null;
  nextDrivingExam?: NextExamSummary | null;
  examResults?: ExamResultSummary[];
  pinkSheet?: { issuedAt: string | null; expiresAt: string | null } | null;
  licensePaths?: StudentLicensePathDto[];
  summary: {
    completedLessons: number;
    requiredLessons: number;
    remaining: number;
    isCompleted: boolean;
    completedMinutes?: number;
    requiredMinutes?: number;
    remainingMinutes?: number;
  };
  extendedSummary?: { booked: number; completed: number; cancelled: number; upcoming: number; manualUnpaid: number };
  byLessonType: Array<{ type: string; count: number }>;
  lessons: ProfileLesson[];
};

export type Credits = {
  availableCredits: number;
  unit: LessonCreditUnit;
  availableCreditsLabel: string;
  ledger: Array<{
    id: string;
    appointment?: { startsAt: string; endsAt: string | null } | null;
    delta: number;
    unit: LessonCreditUnit;
    reason: string;
    actorName: string | null;
    createdAt: string;
  }>;
};

export type StudentProfile = {
  register: Register;
  credits: Credits | null;
  availability: StudentAvailabilityPayload | null;
  media: { photoUrl: string | null; signatureUrl: string | null } | null;
};

/* ── modo di pagamento (come la scheda di oggi) ─────────────────────────── */

export type PayMode = { auto: boolean; credits: boolean; creditsRequired: boolean; unit: LessonCreditUnit };

export const payModeOf = (boot: StudentsBoot | null): PayMode | null =>
  boot?.payment
    ? {
        auto: Boolean(boot.payment.autoPaymentsEnabled),
        credits: Boolean(boot.payment.lessonCreditFlowEnabled),
        creditsRequired: boot.payment.lessonCreditsRequired ?? true,
        unit: boot.payment.lessonCreditUnit ?? "lessons",
      }
    : null;

/** Pagamento in sede: le guide si segnano pagate a mano. */
export const isManual = (m: PayMode | null) =>
  m !== null && ((!m.auto && !m.credits) || (m.credits && !m.creditsRequired));

/** Crediti visibili: pagamenti automatici o flusso crediti. */
export const hasCredits = (m: PayMode | null) => Boolean(m && (m.auto || m.credits));

/* ── parole ─────────────────────────────────────────────────────────────── */

export const PHASE_LABEL: Record<Phase, string> = {
  AWAITING: "In attesa",
  TEORIA: "Teoria",
  PRATICA: "Pratica",
  PATENTATO: "Patentato",
};

const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const WEEKDAYS = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const ROME = "Europe/Rome";

const romeParts = (iso: string) => {
  const d = new Date(iso);
  const f = new Intl.DateTimeFormat("it-IT", { timeZone: ROME, day: "numeric", month: "numeric", weekday: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { day: Number(p.day), month: Number(p.month) - 1, year: Number(p.year), weekday: String(p.weekday), time: `${p.hour}:${p.minute}` };
};

/** «4 settembre» */
export const dayMonthLong = (iso: string) => {
  const p = romeParts(iso);
  return `${p.day} ${MONTHS[p.month]}`;
};

/** «Giovedì 8 gennaio» */
export const weekdayLong = (iso: string) => {
  const p = romeParts(iso);
  return `${p.weekday.charAt(0).toUpperCase()}${p.weekday.slice(1)} ${p.day} ${MONTHS[p.month]}`;
};

export const timeOf = (iso: string) => romeParts(iso).time;

/** Ore a mezz'ore: «2», «2,5». */
export const hoursNum = (minutes: number) => {
  const v = Math.round((minutes / 60) * 2) / 2;
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(".", ",");
};

/** «2/6» nella card, «2 di 6 ore» nelle tessere. Obbligo raggiunto: solo quante ne ha fatte. Senza obbligo in ore: le guide. */
export function hoursFigure(summary: Register["summary"] | Student["summary"]) {
  if (summary.requiredMinutes != null && summary.completedMinutes != null) {
    const done = hoursNum(summary.completedMinutes);
    const req = hoursNum(summary.requiredMinutes);
    const over = summary.requiredMinutes > 0 && summary.completedMinutes >= summary.requiredMinutes;
    const unit = done === "1" ? "ora" : "ore";
    return {
      done: over,
      short: over ? done : `${done}/${req}`,
      value: over ? `${done} ${unit}` : `${done} di ${req}`,
      label: "Ore di guida",
      long: over ? `${done} ${unit} di guida` : `${done} di ${req} ore`,
      ratio: summary.requiredMinutes > 0 ? Math.min(1, summary.completedMinutes / summary.requiredMinutes) : 0,
    };
  }
  const over = summary.requiredLessons > 0 && summary.completedLessons >= summary.requiredLessons;
  return {
    done: over,
    value: summary.requiredLessons > 0 && !over ? `${summary.completedLessons} di ${summary.requiredLessons}` : String(summary.completedLessons),
    short: summary.requiredLessons > 0 && !over ? `${summary.completedLessons}/${summary.requiredLessons}` : String(summary.completedLessons),
    label: "Guide fatte",
    long: summary.requiredLessons > 0 && !over ? `${summary.completedLessons} di ${summary.requiredLessons} guide` : `${summary.completedLessons} guide`,
    ratio: summary.requiredLessons > 0 ? Math.min(1, summary.completedLessons / summary.requiredLessons) : 0,
  };
}

/** «Patente B · manuale» */
export function licenseLine(p: { licenseCategory?: string | null; transmission?: string | null }) {
  if (!p.licenseCategory) return "Patente da scegliere";
  const l = pathLabel(p);
  const [cat, ...rest] = l.split(" · ");
  return rest.length ? `Patente ${cat} · ${rest.join(" · ").toLowerCase()}` : `Patente ${cat}`;
}

/* ── debito: la card in evidenza ────────────────────────────────────────── */

export function unpaidLessons(reg: Register, manual: boolean) {
  return reg.lessons
    .filter((l) => isLessonUnpaid(l, manual))
    .sort((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime());
}

const minutesOf = (l: ProfileLesson) =>
  l.endsAt && l.durationKnown !== false ? lessonMinutes(new Date(l.startsAt), new Date(l.endsAt)) : 60;

/** «2 guide da pagare» / «1 h 30 da pagare» (REG-840) e «29 e 28 settembre». */
export function unpaidCard(list: ProfileLesson[], unit: LessonCreditUnit) {
  const n = list.length;
  const title =
    unit === "minutes"
      ? `${formatMinutes(list.reduce((sum, l) => sum + minutesOf(l), 0))} da pagare`
      : n === 1
        ? "1 guida da pagare"
        : `${n} guide da pagare`;
  const days = list.slice(0, 3).map((l) => romeParts(l.startsAt));
  let when = "";
  if (days.length) {
    const sameMonth = days.every((d) => d.month === days[0]!.month);
    when = sameMonth
      ? `${joinIt(days.map((d) => String(d.day)))} ${MONTHS[days[0]!.month]}`
      : joinIt(days.map((d) => `${d.day} ${MONTHS[d.month]}`));
    if (n > 3) when += ` e altre ${n - 3}`;
  }
  return { title, when, cta: n === 1 ? "Segna come pagata" : "Segna come pagate" };
}

const joinIt = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`);

const formatMinutes = (m: number) => {
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h && r ? `${h} h ${r}` : h ? (h === 1 ? "1 ora" : `${h} ore`) : `${r} minuti`;
};

/* ── tessere ────────────────────────────────────────────────────────────── */

export function bookingsLine(reg: Register, instructorName: string | null) {
  if (reg.bookingBlocked) {
    const until = blockUntilInstantToDateLabel(reg.bookingBlockUntil ?? null);
    if (reg.bookingBlockReason === "unpaid_threshold") return "Bloccate per guide non pagate";
    return until ? `Bloccate fino al ${until}` : "Bloccate";
  }
  return `Dall'app · ${instructorName ? `con ${instructorName}` : "con tutti gli istruttori"}`;
}

export function creditsLine(c: Credits | null) {
  if (!c) return "";
  if (c.unit === "minutes") return c.availableCredits > 0 ? `${c.availableCreditsLabel} da usare` : "Nessun credito";
  const n = c.availableCredits;
  return n === 0 ? "Nessun credito" : n === 1 ? "1 guida da usare" : `${n} guide da usare`;
}

const DAY_SHORT: Record<string, string> = { "1": "lun", "2": "mar", "3": "mer", "4": "gio", "5": "ven", "6": "sab", "0": "dom" };
const DAY_ORDER = ["1", "2", "3", "4", "5", "6", "0"];

export function placesLine(st: Student | null, availability: StudentAvailabilityPayload | null, locations: { id: string; name: string }[]) {
  const ids = st?.locationIds ?? [];
  const primary = st?.defaultLocationName ?? (st?.defaultLocationId ? locations.find((l) => l.id === st.defaultLocationId)?.name : null);
  // senza un luogo scelto la riga dice solo i giorni: «Tutti i luoghi» non aggiunge niente
  const place = primary ? (ids.length > 1 ? `${primary} +${ids.length - 1}` : primary) : ids.length ? `${ids.length} luoghi` : null;
  const days = availability?.hasAvailability
    ? DAY_ORDER.filter((k) => (availability.ranges?.[k]?.length ?? 0) > 0).map((k) => DAY_SHORT[k])
    : [];
  const when = days.length ? days.join(", ") : null;
  if (place) return when ? `${place} · ${when}` : `${place} · senza giorni`;
  return when ? `Disponibile ${when}` : "Disponibilità da indicare";
}

/** Usa l'app: è entrato almeno una volta (registro) o la lista ha un suo ultimo accesso. */
export const usesApp = (reg: Register | null, neverAccessed: boolean) =>
  Boolean(reg?.student.activatedAt) || (!neverAccessed && !reg?.student.loginPhone);

export function contactsLine(reg: Register, neverAccessed: boolean) {
  const inApp = usesApp(reg, neverAccessed) ? "Usa l'app" : "Non usa ancora l'app";
  return reg.student.phone ? `${inApp} · ${reg.student.phone}` : `${inApp} · manca il telefono`;
}

export function documentsLine(media: StudentProfile["media"]) {
  if (!media) return "Firma e foto";
  if (media.signatureUrl && media.photoUrl) return "Firma e foto pronte per il Portale";
  if (media.signatureUrl) return "Firma pronta · manca la foto";
  if (media.photoUrl) return "Foto pronta · manca la firma";
  return "In attesa di firma e foto";
}

/* ── crediti: righe dello storico (REG-783, come la scheda di oggi) ─────── */

const CREDIT_REASON: Record<string, string> = {
  manual_grant: "Ricarica",
  manual_revoke: "Storno",
  booking_consume: "Guida prenotata",
  cancel_refund: "Guida annullata",
  swap_refund: "Guida ceduta in uno scambio",
  swap_consume: "Guida presa in uno scambio",
  duration_change: "Durata cambiata",
};

export function ledgerRows(ledger: Credits["ledger"]) {
  const rows: { id: string; label: string; sub: string; value: string; positive: boolean }[] = [];
  const when = (e: Credits["ledger"][number]) => `${dayMonthLong(e.createdAt)}${e.actorName ? ` · ${e.actorName}` : ""}`;
  for (let i = 0; i < ledger.length; i += 1) {
    const e = ledger[i]!;
    if (e.reason === "unit_conversion") {
      const next = ledger[i + 1];
      const pair = next?.reason === "unit_conversion" && new Date(next.createdAt).getTime() === new Date(e.createdAt).getTime() ? next : null;
      if (pair) i += 1;
      const from = [e, pair].find((x) => x && x.delta < 0) ?? null;
      const to = [e, pair].find((x) => x && x.delta > 0) ?? null;
      const fromUnit = from?.unit ?? (to?.unit === "minutes" ? "lessons" : "minutes");
      const toUnit: LessonCreditUnit = to?.unit ?? (fromUnit === "minutes" ? "lessons" : "minutes");
      rows.push({
        id: e.id,
        label: toUnit === "minutes" ? "Passaggio alle ore" : "Passaggio alle guide",
        sub: when(e),
        value: `${formatCredits(fromUnit, Math.abs(from?.delta ?? 0))} → ${formatCredits(toUnit, to?.delta ?? 0)}`,
        positive: true,
      });
      continue;
    }
    rows.push({
      id: e.id,
      label: CREDIT_REASON[e.reason] ?? e.reason,
      sub: when(e),
      value: formatCreditDelta(e.unit, e.delta),
      positive: e.delta >= 0,
    });
  }
  return rows;
}

export const WEEKDAY_NAMES = WEEKDAYS;

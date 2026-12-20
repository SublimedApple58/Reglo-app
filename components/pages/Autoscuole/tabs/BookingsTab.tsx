"use client";

import { BOOKABLE_LESSON_DURATIONS } from "@/lib/autoscuole/lesson-duration";
import { UnderlineTabs } from "@/components/ui/underline-tabs";
import { useSettingsSubTab } from "@/components/pages/Autoscuole/settings/settings-url";
import {
  WEEKLY_LIMIT_MINUTES_MAX,
  WEEKLY_LIMIT_MINUTES_MIN,
  formatDrivingMinutes,
  type WeeklyLimitUnit,
} from "@/lib/autoscuole/weekly-limit";
import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { DatePickerInput } from "@/components/ui/date-picker";
import { InlineToggle } from "@/components/ui/inline-toggle";
import { TimePickerInput } from "@/components/ui/time-picker";
import { useAtomValue } from "jotai";
import { SignupStartPhaseSection } from "@/components/pages/Autoscuole/settings/SignupStartPhaseSection";
import PaymentsSettingsPane from "@/components/pages/Autoscuole/PaymentsSettingsPane";
import { CountUnitSetting } from "@/components/pages/Autoscuole/settings/CountUnitSetting";
import {
  LICENSE_PATH_BUCKETS as LICENSE_PATH_BUCKET_KEYS,
  LICENSE_PATH_BUCKET_CATEGORIES,
  LICENSE_PATH_BUCKET_LABELS,
} from "@/lib/autoscuole/license";
import { ConsorzioPrezziPane } from "@/components/pages/Consorzio/ConsorzioPrezziPane";
import { companyAtom } from "@/atoms/company.store";
import { isConsortium } from "@/lib/services";
import { cn } from "@/lib/utils";
import {
  LAST_MINUTE_HOURS_MAX,
  LAST_MINUTE_HOURS_MIN,
  resolveStudentBookingMode,
  type StudentBookingExceptions,
  type StudentBookingExceptionsByPath,
} from "@/lib/autoscuole/student-booking-policy";
import type { LicensePathBucket } from "@/lib/autoscuole/license";
import {
  NATIONAL_HOLIDAYS,
  nationalHolidayDate,
} from "@/lib/autoscuole/national-holidays";
import { Btn, Choice } from "@/components/agenda-v3/kit";
import { IcoChevL, IcoChevR, RowLink, SectionHead } from "@/components/pages/Autoscuole/instructors-v2/shared";
import {
  FADE,
  PanelTitle,
  SettingRow,
  SettingsSidePanel,
  Stepper,
  TIME_FIELD,
  Tiles,
  useDebouncedCommit,
} from "@/components/pages/Autoscuole/settings-v2/atoms";

/** I quattro campi che compongono «Prenotazione degli allievi dall'app». */
export type StudentBookingSettingsValue = {
  appBookingActors: string;
  appBookingActorsByPath: { moto?: string; auto?: string; pro?: string };
  studentBookingExceptions: StudentBookingExceptions;
  studentBookingExceptionsByPath: StudentBookingExceptionsByPath;
};

export type BookingsTabProps = {
  // Generali (motore prenotazioni)
  availabilityWeeks: string;
  setAvailabilityWeeks: (v: string) => void;
  bookingMinStartDate: string;
  setBookingMinStartDate: (v: string) => void;
  appBookingActors: string;
  setAppBookingActors: (v: string) => void;
  // REG-426: per-license-path override map ({} = nessun override, vale il default).
  appBookingActorsByPath: { moto?: string; auto?: string; pro?: string };
  setAppBookingActorsByPath: (next: { moto?: string; auto?: string; pro?: string }) => void;
  // Prenotazione allievi «solo eccezioni» (default + per percorso). Le modifiche
  // passano tutte da `onStudentBookingChange` (un solo salvataggio).
  studentBookingExceptions: StudentBookingExceptions;
  studentBookingExceptionsByPath: StudentBookingExceptionsByPath;
  onStudentBookingChange: (next: StudentBookingSettingsValue) => void;
  instructorBookingMode: string;
  setInstructorBookingMode: (v: string) => void;
  bookingSlotDurations: number[];
  toggleBookingDuration: (d: number) => void;
  roundedHoursOnly: boolean;
  setRoundedHoursOnly: React.Dispatch<React.SetStateAction<boolean>>;
  nationalHolidaysEnabled: boolean;
  setNationalHolidaysEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  nationalHolidaysDisabled: string[];
  setNationalHolidaysDisabled: React.Dispatch<React.SetStateAction<string[]>>;
  // Limiti
  bookingCutoffEnabled: boolean;
  setBookingCutoffEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  bookingCutoffTime: string;
  setBookingCutoffTime: (v: string) => void;
  lessonBufferEnabled: boolean;
  setLessonBufferEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  lessonBufferMinutes: number;
  setLessonBufferMinutes: (v: number) => void;
  weeklyBookingLimitEnabled: boolean;
  setWeeklyBookingLimitEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  weeklyBookingLimit: number;
  setWeeklyBookingLimit: (v: number) => void;
  /** REG-840: «Le guide si contano» (unità unica, si cambia col dialogo di passaggio). */
  countUnit: WeeklyLimitUnit;
  onCountUnitSwitched: (v: WeeklyLimitUnit) => void;
  weeklyBookingLimitMinutes: number;
  setWeeklyBookingLimitMinutes: (v: number) => void;
  weeklyLimitCountsGroupLessons: boolean;
  setWeeklyLimitCountsGroupLessons: React.Dispatch<React.SetStateAction<boolean>>;
  autoBookingBlockEnabled: boolean;
  setAutoBookingBlockEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  autoBookingBlockThreshold: number;
  setAutoBookingBlockThreshold: (v: number) => void;
  autoBookingBlockThresholdMinutes: number;
  setAutoBookingBlockThresholdMinutes: (v: number) => void;
  examPriorityEnabled: boolean;
  setExamPriorityEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  examPriorityDaysBeforeExam: number;
  setExamPriorityDaysBeforeExam: (v: number) => void;
  examPriorityBlockNonExam: boolean;
  setExamPriorityBlockNonExam: React.Dispatch<React.SetStateAction<boolean>>;
  examPriorityPausedUntil: string | null;
  setExamPriorityPausedUntil: (v: string | null) => void;
  restrictedTimeRangeEnabled: boolean;
  setRestrictedTimeRangeEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  restrictedTimeRangeStart: string;
  setRestrictedTimeRangeStart: (v: string) => void;
  restrictedTimeRangeEnd: string;
  setRestrictedTimeRangeEnd: (v: string) => void;
  // Guide
  swapEnabled: boolean;
  setSwapEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  studentCancellationEnabled: boolean;
  setStudentCancellationEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  autoCheckinEnabled: boolean;
  setAutoCheckinEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  groupLessonsEnabled: boolean;
  setGroupLessonsEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  groupLessonsDiscoveryEnabled: boolean;
  setGroupLessonsDiscoveryEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  motoGroupExactCategoryOnly: boolean;
  setMotoGroupExactCategoryOnly: React.Dispatch<React.SetStateAction<boolean>>;
  // App allievi
  studentNotesEnabled: boolean;
  setStudentNotesEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  instructorPreferenceEnabled: boolean;
  setInstructorPreferenceEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  toast: { success: (opts: { description: string }) => void; error: (opts: { description: string }) => void };
};

type SubTab = "generali" | "limiti" | "guide" | "app" | "crediti" | "prezzi";

const SUB_TABS: Array<{ key: SubTab; label: string }> = [
  { key: "generali", label: "Generali" },
  { key: "limiti", label: "Limiti" },
  { key: "guide", label: "Guide" },
  { key: "app", label: "App allievi" },
  { key: "crediti", label: "Crediti e annullamenti" },
];

// Modalità consorzio: "Crediti e annullamenti" (crediti allievo) non esiste;
// al suo posto c'è "Prezzi" (tariffe orarie verso le autoscuole consorziate).
const CONSORTIUM_SUB_TABS: Array<{ key: SubTab; label: string }> = [
  { key: "generali", label: "Generali" },
  { key: "limiti", label: "Limiti" },
  { key: "guide", label: "Guide" },
  { key: "app", label: "App allievi" },
  { key: "prezzi", label: "Prezzi" },
];

const BOOKING_DURATION_OPTIONS: number[] = [...BOOKABLE_LESSON_DURATIONS];
// REG-426: license-path buckets for the per-path "chi prenota" override.
// Le didascalie arrivano da `lib/autoscuole/license.ts`: erano ricopiate a mano
// qui, e una patente nuova (REG-588) le avrebbe lasciate a mentire.
const LICENSE_PATH_BUCKETS = LICENSE_PATH_BUCKET_KEYS.map((key) => ({
  key,
  label: LICENSE_PATH_BUCKET_LABELS[key],
  cats: LICENSE_PATH_BUCKET_CATEGORIES[key],
}));
const INSTRUCTOR_BOOKING_MODE_TEXT: Record<string, string> = {
  manual_full: "Manuale totale",
  manual_engine: "Manuale con il motore degli annullamenti",
};

const AVAILABILITY_WEEKS_MAX = 12;

const guideText = (n: number) => (n === 1 ? "1 guida" : `${n} guide`);

/** Tooltip informativo (i) accanto al titolo. */
function InfoTooltip({ text }: { text: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <span
      className="relative ml-1.5 inline-flex translate-y-[2px] items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onClick={(e) => { e.stopPropagation(); setOpen((prev) => !prev); }}
    >
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className="shrink-0 cursor-pointer">
        <circle cx="7" cy="7" r="6" stroke="#b0b0b0" strokeWidth="1.2" />
        <path d="M7 6.2v3.3" stroke="#b0b0b0" strokeWidth="1.4" strokeLinecap="round" />
        <circle cx="7" cy="4.2" r="0.85" fill="#b0b0b0" />
      </svg>
      {open && (
        <span className="absolute bottom-[calc(100%+8px)] left-1/2 z-30 w-[240px] -translate-x-1/2 rounded-[8px] bg-[#222222] px-[11px] py-[9px] text-[12px] font-normal leading-[1.45] tracking-normal text-white shadow-[0_4px_14px_rgba(0,0,0,0.18)]">
          {text}
          <span className="absolute left-1/2 top-full -translate-x-1/2 border-[5px] border-transparent border-t-[#222222]" />
        </span>
      )}
    </span>
  );
}

/** Interruttore delle righe (stesso delle altre Impostazioni v2). */
const Switch = ({ checked, onToggle }: { checked: boolean; onToggle: () => void }) => (
  <InlineToggle checked={checked} onChange={onToggle} size="lg" />
);

/** Contatore − + che salva 600 ms dopo l'ultimo clic. */
function CommitStepper({
  value,
  onCommit,
  testId,
  ...rest
}: Omit<React.ComponentProps<typeof Stepper>, "onChange"> & { onCommit: (v: number) => void; testId?: string }) {
  const [draft, change] = useDebouncedCommit(value, onCommit);
  return (
    <span data-testid={testId} className="inline-flex">
      <Stepper value={draft} onChange={change} {...rest} />
    </span>
  );
}

/** Riga interna a una riga (dettagli che dipendono dall'interruttore sopra). */
function SubRow({ title, sub, right }: { title: string; sub?: React.ReactNode; right: React.ReactNode }) {
  return (
    <div className="mt-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-t border-[#ebebeb] pt-5">
      <div className="min-w-[200px] flex-1">
        <div className="text-[16px] leading-5 text-[#222222]">{title}</div>
        {sub ? <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">{sub}</div> : null}
      </div>
      {right}
    </div>
  );
}

/** Contatore a guide o a ore, secondo «Le guide si contano». */
function UnitStepper({
  unit,
  lessons,
  minutes,
  onLessons,
  onMinutes,
  minutesTestId,
  ariaLabel,
}: {
  unit: WeeklyLimitUnit;
  lessons: number;
  minutes: number;
  onLessons: (v: number) => void;
  onMinutes: (v: number) => void;
  minutesTestId: string;
  ariaLabel: string;
}) {
  return unit === "minutes" ? (
    <CommitStepper
      key="minutes"
      testId={minutesTestId}
      value={minutes}
      onCommit={onMinutes}
      min={WEEKLY_LIMIT_MINUTES_MIN}
      max={WEEKLY_LIMIT_MINUTES_MAX}
      step={30}
      label={formatDrivingMinutes}
      ariaLabel={ariaLabel}
    />
  ) : (
    <CommitStepper key="lessons" value={lessons} onCommit={onLessons} min={1} max={50} label={guideText} ariaLabel={ariaLabel} />
  );
}

/**
 * Pane unificato "Prenotazioni e allievi" (UI v2, piano 004 fase 8): righe
 * con interruttore, contatori − + e righe «Modifica» che aprono il pannello
 * laterale. Sotto-schede Generali / Limiti / Guide / App allievi / Crediti.
 */

type StudentBookingModeValue = "open" | "exceptions" | "closed";
type StudentBookingChoice = StudentBookingModeValue | "per_path";

const MODE_OPTIONS: Array<{ value: StudentBookingModeValue; label: string; sub: string }> = [
  { value: "open", label: "Attiva per gli allievi", sub: "Gli allievi prenotano quando vogliono." },
  { value: "exceptions", label: "Solo eccezioni", sub: "Gli allievi prenotano solo nei casi che scegli." },
  { value: "closed", label: "Disattivata", sub: "Le guide le fissano istruttori e segreteria." },
];
const PER_PATH_OPTION = {
  value: "per_path" as const,
  label: "Diversa per percorso",
  sub: "Una regola per auto, moto e patenti superiori.",
};
const MODE_SHORT: Record<StudentBookingModeValue, string> = {
  open: "attiva",
  exceptions: "solo eccezioni",
  closed: "disattivata",
};

const EXCEPTION_ROWS: Array<{
  key: "slotFill" | "groupSeats" | "lastMinute";
  title: string;
  description: string;
}> = [
  {
    key: "slotFill",
    title: "Slot liberato da un annullamento",
    description: "Gli altri allievi ricevono una notifica: il primo che conferma prende il posto.",
  },
  {
    key: "groupSeats",
    title: "Posti liberi nei gruppi",
    description: "Chi partecipa alle guide di gruppo può prendere un posto che si libera.",
  },
  {
    key: "lastMinute",
    title: "Ultimo minuto",
    description: "Gli allievi prenotano da soli i posti ancora vuoti nelle prossime ore.",
  },
];

const modeOf = (actors: string | undefined, ex: StudentBookingExceptions): StudentBookingModeValue =>
  resolveStudentBookingMode(
    (actors === "students" || actors === "both" || actors === "instructors" ? actors : "students"),
    ex,
  );

/** Passa a «Solo eccezioni» senza lasciare l'elenco vuoto (sarebbe «Disattiva»). */
export const toExceptions = (ex: StudentBookingExceptions): StudentBookingExceptions => ({
  ...ex,
  enabled: true,
  slotFill: ex.slotFill || (!ex.groupSeats && !ex.lastMinute),
});

/** Ore dell'ultimo minuto: contatore − + (1–168), salva al rilascio. */
function LastMinuteHours({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <CommitStepper
        value={value}
        onCommit={onCommit}
        min={LAST_MINUTE_HOURS_MIN}
        max={LAST_MINUTE_HOURS_MAX}
        label={(h) => (h === 1 ? "1 ora" : `${h} ore`)}
        ariaLabel="Ore dell'ultimo minuto"
        width={80}
      />
      <span className="text-[14px] text-[#6a6a6a]">prima della guida</span>
    </div>
  );
}

/** Elenco eccezioni. `compact` = dentro una riga percorso.
 * Usato anche dal gruppo autonomo (Gestione autonoma dell'istruttore). */
export function ExceptionsList({
  value,
  onChange,
  compact,
}: {
  value: StudentBookingExceptions;
  onChange: (next: StudentBookingExceptions) => void;
  compact?: boolean;
}) {
  return (
    <div className={cn(!compact && "mt-4 border-t border-[#ebebeb]")}>
      {EXCEPTION_ROWS.map((row) => {
        const checked = value[row.key];
        const toggle = () => {
          const next = { ...value, [row.key]: !checked };
          // Spegnere l'ultima eccezione equivale a «Disattiva».
          if (!next.slotFill && !next.groupSeats && !next.lastMinute) next.enabled = false;
          onChange(next);
        };
        return (
          <div key={row.key} className={cn("border-b border-[#ebebeb]", compact ? "py-3 pl-5" : "py-5")}>
            <div className="flex items-start justify-between gap-6">
              <div className="min-w-0">
                <div className="text-[16px] leading-5 text-[#222222]">{row.title}</div>
                {!compact ? (
                  <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">{row.description}</div>
                ) : null}
              </div>
              <InlineToggle checked={checked} onChange={toggle} size="lg" />
            </div>
            <AnimatePresence initial={false}>
              {row.key === "lastMinute" && checked ? (
                <motion.div
                  key="hours"
                  initial={{ height: 0, opacity: 0, overflow: "hidden" }}
                  animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
                  exit={{ height: 0, opacity: 0, overflow: "hidden" }}
                  transition={{ duration: 0.22, ease: [0.25, 0.1, 0.25, 1] }}
                >
                  <LastMinuteHours
                    value={value.lastMinuteHours}
                    onCommit={(hours) => onChange({ ...value, lastMinuteHours: hours })}
                  />
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

// ── «Prenotazione degli allievi dall'app»: logica (pura) sui quattro campi ──

function bookingState(value: StudentBookingSettingsValue) {
  const byPath = value.appBookingActorsByPath;
  const perPath = Boolean(byPath.moto || byPath.auto || byPath.pro);
  const defaultMode = modeOf(value.appBookingActors, value.studentBookingExceptions);
  const bucketActors = (key: LicensePathBucket) => byPath[key] ?? value.appBookingActors;
  const bucketExceptions = (key: LicensePathBucket) =>
    value.studentBookingExceptionsByPath[key] ?? value.studentBookingExceptions;
  const bucketMode = (key: LicensePathBucket) => modeOf(bucketActors(key), bucketExceptions(key));
  // «Anche gli istruttori» vale per tutto ciò che è «Attiva».
  const openActors = perPath
    ? LICENSE_PATH_BUCKETS.filter((b) => bucketMode(b.key) === "open").map((b) => bucketActors(b.key))
    : defaultMode === "open"
      ? [value.appBookingActors]
      : [];
  const instructorsToo = openActors.length > 0 && openActors.every((a) => a === "both");
  const openValue = instructorsToo || (openActors.length === 0 && value.appBookingActors !== "students")
    ? "both"
    : "students";
  const applyMode = (
    mode: StudentBookingModeValue,
    ex: StudentBookingExceptions,
  ): { actors: string; exceptions: StudentBookingExceptions } => {
    if (mode === "open") return { actors: openValue, exceptions: ex };
    if (mode === "exceptions") return { actors: "instructors", exceptions: toExceptions(ex) };
    return { actors: "instructors", exceptions: { ...ex, enabled: false } };
  };
  const setBucket = (
    key: LicensePathBucket,
    actors: string,
    exceptions: StudentBookingExceptions,
  ): StudentBookingSettingsValue => ({
    ...value,
    appBookingActorsByPath: { ...byPath, [key]: actors },
    studentBookingExceptionsByPath: { ...value.studentBookingExceptionsByPath, [key]: exceptions },
  });
  return { byPath, perPath, defaultMode, bucketActors, bucketExceptions, bucketMode, openActors, instructorsToo, applyMode, setBucket };
}

function chooseDefault(value: StudentBookingSettingsValue, v: StudentBookingChoice): StudentBookingSettingsValue {
  if (v === "per_path") {
    // Parte da tre percorsi uguali al valore attuale.
    const ex = value.studentBookingExceptions;
    return {
      ...value,
      appBookingActorsByPath: { moto: value.appBookingActors, auto: value.appBookingActors, pro: value.appBookingActors },
      studentBookingExceptionsByPath: { moto: ex, auto: ex, pro: ex },
    };
  }
  const next = bookingState(value).applyMode(v, value.studentBookingExceptions);
  return {
    appBookingActors: next.actors,
    studentBookingExceptions: next.exceptions,
    appBookingActorsByPath: {},
    studentBookingExceptionsByPath: {},
  };
}

function withInstructorsToo(value: StudentBookingSettingsValue, on: boolean): StudentBookingSettingsValue {
  const st = bookingState(value);
  const actors = on ? "both" : "students";
  if (!st.perPath) return { ...value, appBookingActors: actors };
  const nextByPath = { ...st.byPath };
  for (const b of LICENSE_PATH_BUCKETS) {
    if (st.bucketMode(b.key) === "open") nextByPath[b.key] = actors;
  }
  return { ...value, appBookingActorsByPath: nextByPath };
}

const exceptionsText = (ex: StudentBookingExceptions) =>
  [
    ex.slotFill && "slot liberati da un annullamento",
    ex.groupSeats && "posti liberi nei gruppi",
    ex.lastMinute && `ultimo minuto (${ex.lastMinuteHours === 1 ? "1 ora" : `${ex.lastMinuteHours} ore`})`,
  ]
    .filter(Boolean)
    .join(", ");

const bucketShort = (label: string) => {
  const s = label.replace(/^Percorso\s+/i, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

function bookingSummary(value: StudentBookingSettingsValue): string {
  const st = bookingState(value);
  if (st.perPath) {
    return `Diversa per percorso: ${LICENSE_PATH_BUCKETS.map((b) => `${bucketShort(b.label)} ${MODE_SHORT[st.bucketMode(b.key)]}`).join(" · ")}`;
  }
  if (st.defaultMode === "open") return "Attiva: gli allievi prenotano quando vogliono";
  if (st.defaultMode === "exceptions") return `Solo eccezioni: ${exceptionsText(value.studentBookingExceptions)}`;
  return "Disattivata: le guide le fissano istruttori e segreteria";
}

const formatDateLong = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
};

/** «1 gennaio», «5 aprile» (data yyyy-mm-dd). */
const holidayDayText = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("it-IT", { day: "numeric", month: "long" });
};

const DATE_FIELD =
  "h-12 w-full rounded-[var(--radius)] border border-[#b0b0b0] px-3.5 shadow-none hover:border-[#222222] hover:shadow-none";

export default function BookingsTab({
  availabilityWeeks,
  setAvailabilityWeeks,
  bookingMinStartDate,
  setBookingMinStartDate,
  appBookingActors,
  appBookingActorsByPath,
  studentBookingExceptions,
  studentBookingExceptionsByPath,
  onStudentBookingChange,
  instructorBookingMode,
  setInstructorBookingMode,
  bookingSlotDurations,
  toggleBookingDuration,
  roundedHoursOnly,
  setRoundedHoursOnly,
  nationalHolidaysEnabled,
  setNationalHolidaysEnabled,
  nationalHolidaysDisabled,
  setNationalHolidaysDisabled,
  bookingCutoffEnabled,
  setBookingCutoffEnabled,
  bookingCutoffTime,
  setBookingCutoffTime,
  lessonBufferEnabled,
  setLessonBufferEnabled,
  lessonBufferMinutes,
  setLessonBufferMinutes,
  weeklyBookingLimitEnabled,
  setWeeklyBookingLimitEnabled,
  weeklyBookingLimit,
  setWeeklyBookingLimit,
  countUnit,
  onCountUnitSwitched,
  weeklyBookingLimitMinutes,
  setWeeklyBookingLimitMinutes,
  weeklyLimitCountsGroupLessons,
  setWeeklyLimitCountsGroupLessons,
  autoBookingBlockEnabled,
  setAutoBookingBlockEnabled,
  autoBookingBlockThreshold,
  setAutoBookingBlockThreshold,
  autoBookingBlockThresholdMinutes,
  setAutoBookingBlockThresholdMinutes,
  examPriorityEnabled,
  setExamPriorityEnabled,
  examPriorityDaysBeforeExam,
  setExamPriorityDaysBeforeExam,
  examPriorityBlockNonExam,
  setExamPriorityBlockNonExam,
  examPriorityPausedUntil,
  setExamPriorityPausedUntil,
  restrictedTimeRangeEnabled,
  setRestrictedTimeRangeEnabled,
  restrictedTimeRangeStart,
  setRestrictedTimeRangeStart,
  restrictedTimeRangeEnd,
  setRestrictedTimeRangeEnd,
  swapEnabled,
  setSwapEnabled,
  studentCancellationEnabled,
  setStudentCancellationEnabled,
  autoCheckinEnabled,
  setAutoCheckinEnabled,
  studentNotesEnabled,
  setStudentNotesEnabled,
  groupLessonsEnabled,
  setGroupLessonsEnabled,
  groupLessonsDiscoveryEnabled,
  setGroupLessonsDiscoveryEnabled,
  motoGroupExactCategoryOnly,
  setMotoGroupExactCategoryOnly,
  instructorPreferenceEnabled,
  setInstructorPreferenceEnabled,
}: BookingsTabProps) {
  const company = useAtomValue(companyAtom);
  const consortium = isConsortium(company?.services ?? null);
  const subTabs = consortium ? CONSORTIUM_SUB_TABS : SUB_TABS;
  const [subTab, setSubTab] = useSettingsSubTab(
    subTabs.map((tab) => tab.key),
    "generali",
  );

  const isPaused = Boolean(
    examPriorityPausedUntil && new Date(examPriorityPausedUntil) > new Date(),
  );

  // ── Prenotazione degli allievi dall'app ──
  const booking: StudentBookingSettingsValue = {
    appBookingActors,
    appBookingActorsByPath: appBookingActorsByPath ?? {},
    studentBookingExceptions,
    studentBookingExceptionsByPath,
  };
  const bState = bookingState(booking);
  // La modalità istruttore serve se gli istruttori sono coinvolti in un
  // valore qualsiasi (default o uno dei percorsi).
  const instructorsInvolved = bState.perPath
    ? [bState.byPath.moto, bState.byPath.auto, bState.byPath.pro].some((v) => v === "instructors" || v === "both")
    : appBookingActors === "instructors" || appBookingActors === "both";

  const [actorsOpen, setActorsOpen] = React.useState(false);
  const [actorsView, setActorsView] = React.useState<"main" | LicensePathBucket>("main");
  const [dBooking, setDBooking] = React.useState<StudentBookingSettingsValue>(booking);
  const dState = bookingState(dBooking);
  const dChoice: StudentBookingChoice = dState.perPath ? "per_path" : dState.defaultMode;
  const openActors = () => {
    setDBooking(booking);
    setActorsView("main");
    setActorsOpen(true);
  };
  const saveActors = () => {
    if (JSON.stringify(dBooking) !== JSON.stringify(booking)) onStudentBookingChange(dBooking);
    setActorsOpen(false);
  };

  // ── Modalità degli istruttori ──
  const [modeOpen, setModeOpen] = React.useState(false);
  const [dMode, setDMode] = React.useState(instructorBookingMode);
  const saveMode = () => {
    if (dMode !== instructorBookingMode) setInstructorBookingMode(dMode);
    setModeOpen(false);
  };

  // ── Prenotazioni aperte dal ──
  const [startOpen, setStartOpen] = React.useState(false);
  const [dStartKind, setDStartKind] = React.useState<"always" | "date">("always");
  const [dStartDate, setDStartDate] = React.useState("");
  const openStart = () => {
    setDStartKind(bookingMinStartDate ? "date" : "always");
    setDStartDate(bookingMinStartDate);
    setStartOpen(true);
  };
  const saveStart = () => {
    const next = dStartKind === "always" ? "" : dStartDate;
    if (next !== bookingMinStartDate) setBookingMinStartDate(next);
    setStartOpen(false);
  };

  // ── Festività ──
  const [holidaysOpen, setHolidaysOpen] = React.useState(false);
  const [dHolEnabled, setDHolEnabled] = React.useState(nationalHolidaysEnabled);
  const [dHolDisabled, setDHolDisabled] = React.useState<string[]>(nationalHolidaysDisabled);
  const holidayYear = new Date().getFullYear();
  const closedHolidays = NATIONAL_HOLIDAYS.filter((h) => !nationalHolidaysDisabled.includes(h.id)).length;
  const openHolidays = () => {
    setDHolEnabled(nationalHolidaysEnabled);
    setDHolDisabled(nationalHolidaysDisabled);
    setHolidaysOpen(true);
  };
  const saveHolidays = () => {
    if (dHolEnabled !== nationalHolidaysEnabled) setNationalHolidaysEnabled(dHolEnabled);
    const sameList =
      dHolDisabled.length === nationalHolidaysDisabled.length &&
      dHolDisabled.every((id) => nationalHolidaysDisabled.includes(id));
    if (!sameList) setNationalHolidaysDisabled(dHolDisabled);
    setHolidaysOpen(false);
  };

  const weeks = Math.min(AVAILABILITY_WEEKS_MAX, Math.max(1, Number(availabilityWeeks) || 1));

  return (
    <div data-testid="bookings-pane">
      {/* ── Sotto-schede: sempre lo stesso componente, sempre montato ── */}
      <UnderlineTabs
        size="lg"
        className="mb-2 -mx-6 px-6 sm:mx-0 sm:px-0"
        items={subTabs}
        value={subTab}
        onChange={setSubTab}
        ariaLabel="Prenotazioni e allievi"
      />

      {/* ══ GENERALI ══ */}
      <div className={cn(FADE, subTab !== "generali" && "hidden")}>
        <section className="mt-2">
          <SectionHead title="Prenotazione" />
          {/* REG-840: l'unità unica, letta da crediti, limite settimanale e blocco. */}
          <CountUnitSetting unit={countUnit} onSwitched={onCountUnitSwitched} />
          <SettingRow
            title="Prenotazione degli allievi dall'app"
            sub={bookingSummary(booking)}
            right={<RowLink onClick={openActors}>Modifica</RowLink>}
          />
          {bState.openActors.length > 0 ? (
            <div className={FADE}>
              <SettingRow
                title="Anche gli istruttori prenotano dall'app"
                sub={
                  bState.perPath
                    ? "Vale per i percorsi con prenotazione attiva."
                    : "Fissano le guide degli allievi dal telefono."
                }
                right={
                  <Switch
                    checked={bState.instructorsToo}
                    onToggle={() => onStudentBookingChange(withInstructorsToo(booking, !bState.instructorsToo))}
                  />
                }
              />
            </div>
          ) : null}
          {instructorsInvolved ? (
            <div className={FADE}>
              <SettingRow
                title="Modalità degli istruttori"
                sub={INSTRUCTOR_BOOKING_MODE_TEXT[instructorBookingMode] ?? "Da scegliere"}
                right={
                  <RowLink
                    onClick={() => {
                      setDMode(instructorBookingMode);
                      setModeOpen(true);
                    }}
                  >
                    Modifica
                  </RowLink>
                }
              />
            </div>
          ) : null}
        </section>

        <section className="mt-12">
          <SectionHead title="Calendario" />
          <SettingRow
            title="Settimane prenotabili"
            sub="Quante settimane gli allievi vedono e prenotano in app."
            right={
              <CommitStepper
                value={weeks}
                onCommit={(v) => setAvailabilityWeeks(String(v))}
                min={1}
                max={AVAILABILITY_WEEKS_MAX}
                label={(v) => (v === 1 ? "1 settimana" : `${v} settimane`)}
                ariaLabel="Settimane prenotabili"
              />
            }
          />
          <SettingRow
            title="Prenotazioni aperte dal"
            sub={bookingMinStartDate ? `Dal ${formatDateLong(bookingMinStartDate)}` : "Sempre aperte"}
            right={<RowLink onClick={openStart}>Modifica</RowLink>}
          />
        </section>

        <section className="mt-12">
          <SectionHead title="Guide" />
          <div className="border-b border-[#ebebeb] py-6">
            <div className="text-[16px] leading-5 text-[#222222]">Durate che l&apos;allievo può scegliere</div>
            <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">Almeno una.</div>
            <Tiles
              items={BOOKING_DURATION_OPTIONS}
              selected={bookingSlotDurations}
              onToggle={toggleBookingDuration}
              cols={BOOKING_DURATION_OPTIONS.length}
              label={(m) => `${m} min`}
              className="max-sm:!grid-cols-3"
            />
          </div>
          <SettingRow
            title="Solo orari tondi"
            sub="Proponi solo orari pieni (16:00, 17:00)."
            right={<Switch checked={roundedHoursOnly} onToggle={() => setRoundedHoursOnly((prev) => !prev)} />}
          />
          <SettingRow
            title={nationalHolidaysEnabled ? `Festività · ${closedHolidays}` : "Festività"}
            sub={nationalHolidaysEnabled ? "Chiuse alle prenotazioni" : "Si prenota anche nei giorni festivi"}
            right={<RowLink onClick={openHolidays}>Modifica</RowLink>}
          />
        </section>
      </div>

      {/* ══ LIMITI ══ */}
      <div className={cn("mt-2", FADE, subTab !== "limiti" && "hidden")}>
        <SettingRow
          title="Stop alle prenotazioni last-minute"
          sub="Dopo quest'ora non si prenota più la guida del giorno dopo."
          right={<Switch checked={bookingCutoffEnabled} onToggle={() => setBookingCutoffEnabled((prev) => !prev)} />}
        >
          {bookingCutoffEnabled ? (
            <div className={cn("mt-4 flex flex-wrap items-center gap-3 text-[16px] text-[#222222]", FADE)}>
              <span>Chiude alle</span>
              <TimePickerInput
                value={bookingCutoffTime}
                onChange={setBookingCutoffTime}
                minTime="12:00"
                maxTime="22:00"
                minuteStep={30}
                placeholder="Orario"
                className={TIME_FIELD}
              />
              <span className="text-[14px] text-[#6a6a6a]">del giorno prima</span>
            </div>
          ) : null}
        </SettingRow>

        <SettingRow
          title="Pausa tra una guida e l'altra"
          sub="L'agenda dell'istruttore resta ferma dopo ogni guida."
          right={<Switch checked={lessonBufferEnabled} onToggle={() => setLessonBufferEnabled((prev) => !prev)} />}
        >
          {lessonBufferEnabled ? (
            <div className={cn("mt-4", FADE)}>
              <CommitStepper
                value={lessonBufferMinutes}
                onCommit={setLessonBufferMinutes}
                min={5}
                max={60}
                step={5}
                label={(v) => `${v} minuti`}
                ariaLabel="Minuti di pausa"
              />
            </div>
          ) : null}
        </SettingRow>

        <SettingRow
          title="Limite settimanale"
          sub="Quanto prenota un allievo in una settimana (lun–dom). Tu e gli istruttori potete superarlo confermando."
          right={
            <Switch checked={weeklyBookingLimitEnabled} onToggle={() => setWeeklyBookingLimitEnabled((prev) => !prev)} />
          }
        >
          {weeklyBookingLimitEnabled ? (
            <div className={cn("mt-4 flex flex-wrap items-center gap-3", FADE)}>
              {/* REG-782/840: a guide o a ore secondo «Le guide si contano»; i due valori restano salvati. */}
              <UnitStepper
                unit={countUnit}
                lessons={weeklyBookingLimit}
                minutes={weeklyBookingLimitMinutes}
                onLessons={setWeeklyBookingLimit}
                onMinutes={setWeeklyBookingLimitMinutes}
                minutesTestId="weekly-limit-hours"
                ariaLabel={countUnit === "minutes" ? "Ore di guida per allievo" : "Guide per allievo"}
              />
              <span className="text-[14px] text-[#6a6a6a]">per allievo</span>
            </div>
          ) : null}
        </SettingRow>

        {weeklyBookingLimitEnabled ? (
          <div className={FADE}>
            <SettingRow
              title={
                <>
                  Le guide di gruppo contano
                  <InfoTooltip
                    text={
                      countUnit === "minutes"
                        ? "Un posto in una guida di gruppo conta con la sua durata. Gli esami non contano mai."
                        : "Un posto in una guida di gruppo vale come una guida. Gli esami non contano mai."
                    }
                  />
                </>
              }
              right={
                <Switch
                  checked={weeklyLimitCountsGroupLessons}
                  onToggle={() => setWeeklyLimitCountsGroupLessons((prev) => !prev)}
                />
              }
            />
            <SettingRow
              title={
                <>
                  Precedenza a chi ha l&apos;esame vicino
                  <InfoTooltip text="Gli allievi con l'esame in arrivo possono prenotare più guide degli altri." />
                </>
              }
              right={<Switch checked={examPriorityEnabled} onToggle={() => setExamPriorityEnabled((prev) => !prev)} />}
            >
              {examPriorityEnabled ? (
                <div className={FADE}>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <CommitStepper
                      value={examPriorityDaysBeforeExam}
                      onCommit={setExamPriorityDaysBeforeExam}
                      min={1}
                      max={60}
                      label={(v) => (v === 1 ? "1 giorno" : `${v} giorni`)}
                      ariaLabel="Giorni prima dell'esame"
                    />
                    <span className="text-[14px] text-[#6a6a6a]">prima dell&apos;esame</span>
                  </div>
                  <SubRow
                    title="Riserva i posti a chi ha l'esame"
                    sub="Chi non ha l'esame prenota dopo che gli altri hanno scelto."
                    right={
                      <Switch
                        checked={examPriorityBlockNonExam}
                        onToggle={() => setExamPriorityBlockNonExam((prev) => !prev)}
                      />
                    }
                  />
                  {examPriorityBlockNonExam ? (
                    <div className={FADE}>
                      <SubRow
                        title="Sospendi la riserva per oggi"
                        sub={
                          isPaused
                            ? `In pausa fino a ${new Date(examPriorityPausedUntil!).toLocaleString("it-IT", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.`
                            : "Per gestire un'eccezione, fino a stasera."
                        }
                        right={
                          <Btn
                            variant={isPaused ? "primary" : "secondary"}
                            onClick={() => {
                              if (isPaused) {
                                setExamPriorityPausedUntil(null);
                              } else {
                                const until = new Date();
                                until.setHours(23, 59, 59, 999);
                                setExamPriorityPausedUntil(until.toISOString());
                              }
                            }}
                          >
                            {isPaused ? "Riattiva ora" : "Pausa fino a stasera"}
                          </Btn>
                        }
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}
            </SettingRow>
          </div>
        ) : null}

        <SettingRow
          title="Riempi le fasce più vuote"
          sub="Chi è libero in quella fascia prenota solo lì, finché non si riempie."
          right={
            <Switch
              checked={restrictedTimeRangeEnabled}
              onToggle={() => setRestrictedTimeRangeEnabled((prev) => !prev)}
            />
          }
        >
          {restrictedTimeRangeEnabled ? (
            <div className={cn("mt-4 flex flex-wrap items-center gap-3 text-[16px] text-[#222222]", FADE)}>
              <span>Dalle</span>
              <TimePickerInput
                value={restrictedTimeRangeStart}
                onChange={setRestrictedTimeRangeStart}
                minTime="06:00"
                maxTime="14:00"
                minuteStep={60}
                placeholder="Inizio"
                className={TIME_FIELD}
              />
              <span>alle</span>
              <TimePickerInput
                value={restrictedTimeRangeEnd}
                onChange={setRestrictedTimeRangeEnd}
                minTime="09:00"
                maxTime="16:00"
                minuteStep={60}
                placeholder="Fine"
                className={TIME_FIELD}
              />
            </div>
          ) : null}
        </SettingRow>

        <SettingRow
          title={
            <>
              Blocca chi ha troppo da pagare
              <InfoTooltip text="Usa lo stesso blocco del blocco manuale. L'allievo viene sbloccato in automatico quando torna sotto soglia. Se lo sblocchi tu a mano, non verrà ribloccato per lo stesso debito residuo." />
            </>
          }
          sub="Le prenotazioni si bloccano finché l'allievo non salda."
          right={
            <Switch checked={autoBookingBlockEnabled} onToggle={() => setAutoBookingBlockEnabled((prev) => !prev)} />
          }
        >
          {autoBookingBlockEnabled ? (
            <div className={cn("mt-4 flex flex-wrap items-center gap-3", FADE)}>
              <UnitStepper
                unit={countUnit}
                lessons={autoBookingBlockThreshold}
                minutes={autoBookingBlockThresholdMinutes}
                onLessons={setAutoBookingBlockThreshold}
                onMinutes={setAutoBookingBlockThresholdMinutes}
                minutesTestId="unpaid-block-hours"
                ariaLabel={countUnit === "minutes" ? "Ore da pagare" : "Guide da pagare"}
              />
              <span className="text-[14px] text-[#6a6a6a]">da pagare fanno scattare il blocco</span>
            </div>
          ) : null}
        </SettingRow>
      </div>

      {/* ══ GUIDE ══ */}
      <div className={cn("mt-2", FADE, subTab !== "guide" && "hidden")}>
        <SettingRow
          title="Scambi tra allievi"
          sub="Un allievo può proporre a un altro di prendere il suo posto."
          right={<Switch checked={swapEnabled} onToggle={() => setSwapEnabled((prev) => !prev)} />}
        />
        <SettingRow
          title="Annullamento dall'app"
          sub={
            studentCancellationEnabled
              ? "Gli allievi annullano da soli le loro guide."
              : "Spento: per annullare, gli allievi contattano l'autoscuola."
          }
          right={
            <Switch
              checked={studentCancellationEnabled}
              onToggle={() => setStudentCancellationEnabled((prev) => !prev)}
            />
          }
        />
        <SettingRow
          title="Presenza automatica"
          sub={
            autoCheckinEnabled
              ? "Accesa: le guide si segnano «Presente» da sole all'orario di inizio."
              : "Spenta: l'istruttore segna «Presente» a fine guida."
          }
          right={<Switch checked={autoCheckinEnabled} onToggle={() => setAutoCheckinEnabled((prev) => !prev)} />}
        />
        <SettingRow
          title={
            <>
              Guide di gruppo
              <InfoTooltip text={`Non scala crediti: ogni partecipante avrà una guida "da pagare" al prezzo di una guida normale.`} />
            </>
          }
          sub="Le programmi dall'agenda e inviti gli allievi abilitati."
          right={<Switch checked={groupLessonsEnabled} onToggle={() => setGroupLessonsEnabled((prev) => !prev)} />}
        />
        {groupLessonsEnabled ? (
          <div className={FADE}>
            <SettingRow
              title="Gruppi visibili agli allievi"
              sub={
                groupLessonsDiscoveryEnabled
                  ? "Gli allievi abilitati vedono i posti liberi e si iscrivono da soli."
                  : "Spenta: gli allievi vedono solo i gruppi in cui li inserisci tu."
              }
              right={
                <Switch
                  checked={groupLessonsDiscoveryEnabled}
                  onToggle={() => setGroupLessonsDiscoveryEnabled((prev) => !prev)}
                />
              }
            />
            <SettingRow
              title={
                <>
                  Gruppi moto: solo la categoria esatta
                  <InfoTooltip text="Vale solo per l'iscrizione autonoma dell'allievo dall'app. L'istruttore da app e il titolare da web possono iscrivere i ragazzi come sempre, senza questo vincolo." />
                </>
              }
              sub={
                motoGroupExactCategoryOnly
                  ? "Accesa: l'allievo si iscrive solo se è libera una moto della sua categoria."
                  : "Spenta: l'allievo si iscrive anche se resta solo una moto di categoria inferiore."
              }
              right={
                <Switch
                  checked={motoGroupExactCategoryOnly}
                  onToggle={() => setMotoGroupExactCategoryOnly((prev) => !prev)}
                />
              }
            />
          </div>
        ) : null}
      </div>

      {/* ══ APP ALLIEVI ══ */}
      <div className={cn("mt-2", FADE, subTab !== "app" && "hidden")}>
        <SettingRow
          title="Note e percorsi nell'app"
          sub="Dopo ogni guida l'allievo vede le note dell'istruttore e, con Reglo Road, il percorso."
          right={<Switch checked={studentNotesEnabled} onToggle={() => setStudentNotesEnabled((prev) => !prev)} />}
        />
        {/* "Notifica slot disponibili domani" sta in "Promemoria e notifiche" (2026-07-12). */}
        <SettingRow
          title="Scelta dell'istruttore"
          sub="L'allievo può scegliere con chi prenotare; se non sceglie vede tutti."
          right={
            <Switch
              checked={instructorPreferenceEnabled}
              onToggle={() => setInstructorPreferenceEnabled((prev) => !prev)}
            />
          }
        />
        <SignupStartPhaseSection />
      </div>

      {/* ══ CREDITI E ANNULLAMENTI ══ */}
      {!consortium && (
        <div className={cn("mt-2", FADE, subTab !== "crediti" && "hidden")}>
          <PaymentsSettingsPane countUnit={countUnit} onOpenCountUnit={() => setSubTab("generali")} />
        </div>
      )}

      {/* ══ PREZZI (solo consorzio) ══ */}
      {consortium && (
        <div className={cn("pt-6", FADE, subTab !== "prezzi" && "hidden")}>
          <ConsorzioPrezziPane />
        </div>
      )}

      {/* ══ PANNELLI LATERALI ══ */}
      <SettingsSidePanel
        open={actorsOpen}
        onClose={() => setActorsOpen(false)}
        contentKey={`actors-${actorsView}`}
        footer={
          <Btn variant="primary" size="lg" block onClick={saveActors}>
            Salva
          </Btn>
        }
      >
        {actorsView === "main" ? (
          <div>
            <PanelTitle title="Prenotazione dall'app" sub="Chi può prenotare le guide dall'app." />
            <div className="mt-4">
              <Choice<StudentBookingChoice>
                value={dChoice}
                onChange={(v) => setDBooking((prev) => chooseDefault(prev, v))}
                options={[...MODE_OPTIONS, PER_PATH_OPTION]}
              />
            </div>
            {dChoice === "exceptions" ? (
              <div className={FADE}>
                <ExceptionsList
                  value={dBooking.studentBookingExceptions}
                  onChange={(nextEx) => setDBooking((prev) => ({ ...prev, studentBookingExceptions: nextEx }))}
                />
              </div>
            ) : null}
            {dChoice === "per_path" ? (
              <div className={FADE}>
                <div className="mt-6 border-t border-[#ebebeb]">
                  {LICENSE_PATH_BUCKETS.map((b) => (
                    <button
                      key={b.key}
                      type="button"
                      onClick={() => setActorsView(b.key)}
                      className="flex w-full cursor-pointer items-center gap-4 border-b border-[#ebebeb] py-4 text-left transition-opacity active:opacity-60"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-[16px] leading-5 text-[#222222]">{b.label}</span>
                        <span className="mt-1 block text-[14px] leading-[18px] text-[#6a6a6a]">
                          {MODE_OPTIONS.find((o) => o.value === dState.bucketMode(b.key))?.label} · {b.cats}
                        </span>
                      </span>
                      <IcoChevR size={18} />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {dChoice === "exceptions" || dChoice === "per_path" ? (
              <p className="mt-4 text-[14px] leading-5 text-[#6a6a6a]">
                Gli scambi tra allievi non dipendono da qui: stanno nella scheda Guide.
              </p>
            ) : null}
          </div>
        ) : (
          (() => {
            const b = LICENSE_PATH_BUCKETS.find((x) => x.key === actorsView)!;
            const mode = dState.bucketMode(b.key);
            const ex = dState.bucketExceptions(b.key);
            return (
              <div>
                <button
                  type="button"
                  onClick={() => setActorsView("main")}
                  className="-ml-1 mt-1 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[8px] px-1 text-[14px] font-semibold text-[#222222] transition-colors hover:bg-[#f7f7f7]"
                >
                  <IcoChevL size={16} />
                  Tutti i percorsi
                </button>
                <PanelTitle title={b.label} sub={b.cats} />
                <div className="mt-4">
                  <Choice<StudentBookingModeValue>
                    value={mode}
                    onChange={(v) =>
                      setDBooking((prev) => {
                        const st = bookingState(prev);
                        const next = st.applyMode(v, st.bucketExceptions(b.key));
                        return st.setBucket(b.key, next.actors, next.exceptions);
                      })
                    }
                    options={MODE_OPTIONS}
                  />
                </div>
                {mode === "exceptions" ? (
                  <div className={FADE}>
                    <ExceptionsList
                      value={ex}
                      onChange={(nextEx) =>
                        setDBooking((prev) => {
                          const st = bookingState(prev);
                          return st.setBucket(b.key, nextEx.enabled ? "instructors" : st.bucketActors(b.key), nextEx);
                        })
                      }
                    />
                  </div>
                ) : null}
              </div>
            );
          })()
        )}
      </SettingsSidePanel>

      <SettingsSidePanel
        open={modeOpen}
        onClose={() => setModeOpen(false)}
        contentKey="instructor-mode"
        footer={
          <Btn variant="primary" size="lg" block onClick={saveMode}>
            Salva
          </Btn>
        }
      >
        <div>
          <PanelTitle title="Modalità degli istruttori" sub="Come gli istruttori fissano le guide." />
          <div className="mt-4">
            <Choice
              value={dMode}
              onChange={setDMode}
              options={(["manual_full", "manual_engine"] as const).map((k) => ({
                value: k,
                label: INSTRUCTOR_BOOKING_MODE_TEXT[k],
              }))}
            />
          </div>
        </div>
      </SettingsSidePanel>

      <SettingsSidePanel
        open={startOpen}
        onClose={() => setStartOpen(false)}
        contentKey="booking-start"
        footer={
          <Btn
            variant="primary"
            size="lg"
            block
            disabled={dStartKind === "date" && !dStartDate}
            onClick={saveStart}
          >
            Salva
          </Btn>
        }
      >
        <div>
          <PanelTitle title="Prenotazioni aperte dal" sub="Prima di questa data il calendario resta chiuso." />
          <div className="mt-4">
            <Choice<"always" | "date">
              value={dStartKind}
              onChange={setDStartKind}
              options={[
                { value: "always", label: "Sempre aperte", sub: "Gli allievi prenotano da subito." },
                { value: "date", label: "Da una data", sub: "Il calendario apre il giorno che scegli." },
              ]}
            />
          </div>
          {dStartKind === "date" ? (
            <div className={cn("mt-6", FADE)}>
              <div className="mb-2.5 text-[14px] font-semibold text-[#222222]">Data di apertura</div>
              <DatePickerInput
                value={dStartDate}
                onChange={setDStartDate}
                placeholder="Scegli una data"
                className={DATE_FIELD}
              />
            </div>
          ) : null}
        </div>
      </SettingsSidePanel>

      <SettingsSidePanel
        open={holidaysOpen}
        onClose={() => setHolidaysOpen(false)}
        contentKey="holidays"
        footer={
          <Btn variant="primary" size="lg" block onClick={saveHolidays}>
            Salva
          </Btn>
        }
      >
        <div>
          <PanelTitle title="Festività" sub="Nei giorni accesi gli allievi non prenotano." />
          {/* L'interruttore vale anche per i festivi segnati a mano sul calendario. */}
          <div className="mt-2">
            <SettingRow
              title="Festività non prenotabili"
              right={<Switch checked={dHolEnabled} onToggle={() => setDHolEnabled((v) => !v)} />}
            />
          </div>
          {dHolEnabled ? (
            <div className={FADE}>
              <div className="mb-1 mt-6 text-[14px] font-semibold text-[#222222]">Nazionali · {holidayYear}</div>
              {NATIONAL_HOLIDAYS.map((h) => {
                const on = !dHolDisabled.includes(h.id);
                return (
                  <SettingRow
                    key={h.id}
                    title={h.label}
                    sub={holidayDayText(nationalHolidayDate(h, holidayYear))}
                    right={
                      <Switch
                        checked={on}
                        onToggle={() =>
                          setDHolDisabled((prev) => (on ? [...prev, h.id] : prev.filter((id) => id !== h.id)))
                        }
                      />
                    }
                  />
                );
              })}
            </div>
          ) : null}
        </div>
      </SettingsSidePanel>
    </div>
  );
}

"use client";

/**
 * Scheda «Gestione autonoma» dell'istruttore (UI v2, fase 7 — anteprima
 * approvata f7.html: aut-1, aut-2, aut-3, aut-off, aut-panel).
 *
 * In alto, sempre: Modalità autonoma e Orario di lavoro. Con la modalità accesa
 * sfumano dentro Guide, Prenotazioni e Allievi assegnati. Le regole si salvano
 * da sole (il JSON settings viaggia sempre intero), tranne dove l'anteprima ha
 * un «Salva»: Orario di lavoro e i pannelli laterali.
 */

import React from "react";
import { createPortal } from "react-dom";
import { Plus, X } from "lucide-react";
import {
  WEEKLY_LIMIT_MINUTES_MAX,
  WEEKLY_LIMIT_MINUTES_MIN,
  minutesToHoursInput,
  parseHoursInput,
} from "@/lib/autoscuole/weekly-limit";
import {
  LEGACY_INSTRUCTORS_EXCEPTIONS,
  parseStudentBookingExceptions,
  parseStudentBookingExceptionsByPath,
  resolveStudentBookingMode,
  type StudentBookingExceptions,
} from "@/lib/autoscuole/student-booking-policy";
import {
  LICENSE_PATH_BUCKETS as LICENSE_PATH_BUCKET_KEYS,
  LICENSE_PATH_BUCKET_CATEGORIES,
  LICENSE_PATH_BUCKET_LABELS,
  QUALIFICATION_BASE_VEHICLES,
  licenseCategoryShort,
  licensePathPhrase,
} from "@/lib/autoscuole/license";
import { ExceptionsList, toExceptions } from "@/components/pages/Autoscuole/tabs/BookingsTab";
import { updateAutoscuolaInstructor, type getAutoscuolaStudentsWithProgress } from "@/lib/actions/autoscuole.actions";
import type { getAutoscuolaSettings } from "@/lib/actions/autoscuole-settings.actions";
import { InlineToggle } from "@/components/ui/inline-toggle";
import { TimePickerInput } from "@/components/ui/time-picker";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { NameAvatar } from "@/components/ui/name-avatar";
import { UserPhotoCircle, useUserPhotoUrl } from "@/components/ui/user-photo";
import { SkBar, SkCircle } from "@/components/ui/skeleton-v2";
import { PROTO_INPUT } from "@/components/ui/proto-styles";
import type { useFeedbackToast } from "@/components/ui/feedback-toast";
import { Btn, Check, Choice, IcoSearch, SidePanel } from "@/components/agenda-v3/kit";
import { IcoChevL, IcoChevR, OutlineButton, RowLink, SectionHead } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { cn } from "@/lib/utils";
import type { InstructorDetail } from "@/components/pages/Autoscuole/tabs/InstructorsTab";

// ── Tipi ───────────────────────────────────────────────────────────────────────

type ToastApi = ReturnType<typeof useFeedbackToast>;

type InstructorLike = InstructorDetail;

type StudentEntry = {
  id: string;
  firstName: string;
  lastName: string;
  assignedInstructorId: string | null;
  licenseCategory?: string | null;
  transmission?: string | null;
};

type CompanyDefaults = {
  actorsText: string;
  modeText: string;
};

type Settings = Record<string, unknown>;

// ── Costanti e aiuti ───────────────────────────────────────────────────────────

type TriState = "default" | "on" | "off";
const triOf = (v: unknown): TriState => (typeof v === "boolean" ? (v ? "on" : "off") : "default");
const triToBool = (v: TriState): boolean | undefined => (v === "default" ? undefined : v === "on");
const TRI_OPTIONS: Array<{ value: TriState; label: string }> = [
  { value: "default", label: "Autoscuola" },
  { value: "on", label: "Sì" },
  { value: "off", label: "No" },
];

const DURATIONS = [30, 45, 60, 90, 120];
const NOTIF_TIMES = ["08:00", "10:00", "12:00", "14:00", "16:00", "18:00", "20:00"];
const MOTO = new Set(["AM", "A1", "A2", "A"]);

/** Opzioni di «Prenotazione degli allievi dall'app» (REG-426 + «solo eccezioni»). */
const ACTOR_TEXT: Record<string, string> = {
  default: "Come l'autoscuola",
  students: "Attiva per gli allievi",
  both: "Attiva anche per gli istruttori",
  exceptions: "Solo eccezioni",
  closed: "Disattivata",
  // Gruppi salvati prima delle eccezioni: «Solo istruttori» senza eccezioni proprie.
  instructors: "Eccezioni dell'autoscuola",
  per_path: "Diversa per percorso",
};
const ACTOR_BASE = ["default", "students", "both", "exceptions", "closed"] as const;

const MODE_TEXT: Record<string, string> = {
  default: "Come l'autoscuola",
  manual_full: "Manuale totale",
  manual_engine: "Manuale con il motore degli annullamenti",
};

const CLUSTER_PATH_BUCKETS = LICENSE_PATH_BUCKET_KEYS.map((key) => ({
  key,
  label: LICENSE_PATH_BUCKET_LABELS[key],
  cats: LICENSE_PATH_BUCKET_CATEGORIES[key],
}));
type ClusterBucket = (typeof LICENSE_PATH_BUCKET_KEYS)[number];

const lcFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const fullName = (s: StudentEntry) => `${s.firstName} ${s.lastName}`.trim();

/** «B · Manuale», «A2», «CQC persone». */
const licenseText = (s: StudentEntry) => {
  const cat = s.licenseCategory;
  if (!cat) return "";
  const short = licenseCategoryShort(cat);
  if (cat in QUALIFICATION_BASE_VEHICLES || MOTO.has(cat) || !s.transmission) return short;
  return `${short} · ${s.transmission === "automatic" ? "Automatico" : "Manuale"}`;
};

/** Valore del menu a partire da actors + eccezioni salvate sul gruppo. */
const clusterOptionValue = (actors: string | undefined, ex: StudentBookingExceptions | undefined) => {
  if (!actors) return "default";
  if (actors !== "instructors") return actors;
  if (!ex) return "instructors";
  return resolveStudentBookingMode("instructors", ex) === "exceptions" ? "exceptions" : "closed";
};

/** Da scelta del menu ad actors + eccezioni (undefined = eredita). */
const clusterOptionToSettings = (
  v: string,
  currentEx: StudentBookingExceptions | undefined,
): { actors: string | undefined; ex: StudentBookingExceptions | undefined } => {
  if (v === "default") return { actors: undefined, ex: undefined };
  if (v === "students" || v === "both") return { actors: v, ex: currentEx };
  if (v === "instructors") return { actors: "instructors", ex: undefined };
  const base = currentEx ?? LEGACY_INSTRUCTORS_EXCEPTIONS;
  return v === "exceptions"
    ? { actors: "instructors", ex: toExceptions(base) }
    : { actors: "instructors", ex: { ...base, enabled: false } };
};

const cleanByPath = <T,>(next: Partial<Record<ClusterBucket, T | undefined>>) => {
  const out: Partial<Record<ClusterBucket, T>> = {};
  for (const key of LICENSE_PATH_BUCKET_KEYS) {
    if (next[key]) out[key] = next[key]!;
  }
  return Object.keys(out).length ? out : undefined;
};

const actorOptions = (current: string, withPerPath: boolean, sub?: string) => {
  const keys: string[] = [...ACTOR_BASE];
  if (current === "instructors") keys.push("instructors");
  if (withPerPath) keys.push("per_path");
  return keys.map((k) => ({ value: k, label: ACTOR_TEXT[k], sub: k === "default" ? sub : undefined }));
};

/** Campo orario delle anteprime: 48 di altezza, filo #b0b0b0, raggio unico. */
const TIME_FIELD =
  "h-12 w-auto min-w-[104px] justify-start rounded-[var(--radius)] border border-[#b0b0b0] bg-white px-3.5 text-[16px] tabular-nums text-[#222222] shadow-none transition-colors duration-150 hover:border-[#222222] data-[state=open]:border-[#222222] [&>svg]:hidden";

const FADE = "animate-[settings-fade_200ms_ease-out]";

// ── Atomi ──────────────────────────────────────────────────────────────────────

/** Riga impostazione: titolo 16, sottotitolo 14 attaccato, controllo a destra. */
function SettingRow({
  title,
  sub,
  right,
  children,
  testId,
}: {
  title: string;
  sub?: React.ReactNode;
  right?: React.ReactNode;
  children?: React.ReactNode;
  testId?: string;
}) {
  return (
    <div data-testid={testId} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4 border-b border-[#ebebeb] py-6">
      <div className="min-w-[220px] flex-1">
        <div className="text-[16px] leading-5 text-[#222222]">{title}</div>
        {sub ? <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">{sub}</div> : null}
        {children}
      </div>
      {right}
    </div>
  );
}

/** Tessere a larghezza uguale (durate, orari dell'avviso): scelta = filo 2px nero. */
function Tiles<T extends string | number>({
  items,
  selected,
  onToggle,
  cols,
  small,
  label,
}: {
  items: T[];
  selected: T[];
  onToggle: (v: T) => void;
  cols: number;
  small?: boolean;
  label: (v: T) => string;
}) {
  return (
    <div
      className={cn("mt-4 grid", small ? "gap-2" : "gap-3")}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {items.map((it) => {
        const on = selected.includes(it);
        return (
          <button
            key={String(it)}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(it)}
            className={cn(
              "grid cursor-pointer place-items-center rounded-[var(--radius)] tabular-nums text-[#222222] transition-[box-shadow,background-color] duration-200 ease-out",
              small ? "h-12 text-[14px]" : "h-14 text-[16px]",
              on
                ? "bg-[#f7f7f7] font-semibold shadow-[inset_0_0_0_2px_#222222]"
                : "bg-white shadow-[inset_0_0_0_1px_#dddddd] hover:shadow-[inset_0_0_0_1px_#222222]",
            )}
          >
            {label(it)}
          </button>
        );
      })}
    </div>
  );
}

function TriSeg({ value, onChange }: { value: TriState; onChange: (v: TriState) => void }) {
  return (
    <SegmentedControl
      value={value}
      onChange={onChange}
      options={TRI_OPTIONS}
      className="[&>button]:min-w-[84px]"
    />
  );
}

/** Limite settimanale controllato: si risincronizza dalle impostazioni quando il campo non è a fuoco. */
function WeeklyLimitInput({
  unit,
  lessons,
  minutes,
  onCommit,
}: {
  unit: "lessons" | "minutes";
  lessons: number | undefined;
  minutes: number | undefined;
  onCommit: (key: "weeklyBookingLimit" | "weeklyBookingLimitMinutes", value: number | undefined) => void;
}) {
  const fromSettings =
    unit === "lessons"
      ? typeof lessons === "number"
        ? String(lessons)
        : ""
      : typeof minutes === "number"
        ? minutesToHoursInput(minutes)
        : "";
  const [draft, setDraft] = React.useState(fromSettings);
  const focused = React.useRef(false);
  React.useEffect(() => {
    if (!focused.current) setDraft(fromSettings);
  }, [fromSettings]);

  const commit = () => {
    focused.current = false;
    if (unit === "lessons") {
      const next = draft.trim() ? Math.max(1, Math.min(50, Number(draft))) : undefined;
      const value = next === undefined || !Number.isFinite(next) ? undefined : Math.round(next);
      setDraft(value === undefined ? "" : String(value));
      if (value !== lessons) onCommit("weeklyBookingLimit", value);
    } else {
      const parsed = draft.trim() ? parseHoursInput(draft) : null;
      const value =
        parsed === null ? undefined : Math.max(WEEKLY_LIMIT_MINUTES_MIN, Math.min(WEEKLY_LIMIT_MINUTES_MAX, parsed));
      setDraft(value === undefined ? "" : minutesToHoursInput(value));
      if (value !== minutes) onCommit("weeklyBookingLimitMinutes", value);
    }
  };

  return (
    <div className={cn("mt-4 flex flex-wrap items-center gap-3 text-[16px] text-[#222222]", FADE)}>
      <span>Al massimo</span>
      <input
        type={unit === "lessons" ? "number" : "text"}
        inputMode={unit === "lessons" ? "numeric" : "decimal"}
        min={unit === "lessons" ? 1 : undefined}
        max={unit === "lessons" ? 50 : undefined}
        placeholder={unit === "lessons" ? "10" : "4,5"}
        aria-label={unit === "lessons" ? "Guide a settimana" : "Ore a settimana"}
        value={draft}
        onFocus={() => {
          focused.current = true;
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        className={cn(PROTO_INPUT, "h-12 w-[72px] px-3.5 text-[16px] tabular-nums")}
      />
      <span>{unit === "lessons" ? "guide a settimana per allievo" : "ore a settimana per allievo"}</span>
    </div>
  );
}

function StudentAvatar({ student, size = 40 }: { student: StudentEntry; size?: number }) {
  return (
    <UserPhotoCircle userId={student.id} size={size}>
      <NameAvatar name={fullName(student)} size={size} />
    </UserPhotoCircle>
  );
}

/** Riga del pannello «Assegna allievi»: avatar 40, nome, patente (e chi lo segue), casella. */
function PickRow({
  student,
  sub,
  checked,
  onToggle,
}: {
  student: StudentEntry;
  sub: string;
  checked: boolean;
  onToggle: () => void;
}) {
  const photo = useUserPhotoUrl(student.id);
  return (
    <div className="border-b border-[#ebebeb] py-2.5">
      <Check checked={checked} onChange={onToggle}>
        <span className="flex items-center gap-4">
          <NameAvatar name={fullName(student)} src={photo} size={40} />
          <span className="min-w-0">
            <span className="block truncate text-[16px] leading-5 text-[#222222]">{fullName(student)}</span>
            {sub ? <span className="mt-0.5 block truncate text-[14px] leading-[18px] text-[#6a6a6a]">{sub}</span> : null}
          </span>
        </span>
      </Check>
    </div>
  );
}

const PanelTitle = ({ title, sub }: { title: string; sub?: string }) => (
  <div className="pt-2">
    <div className="text-[26px] font-semibold leading-8 tracking-[-0.5px] text-[#222222]">{title}</div>
    {sub ? <p className="mt-1 text-[14px] leading-5 text-[#6a6a6a]">{sub}</p> : null}
  </div>
);

// ═══ SCHEDA ════════════════════════════════════════════════════════════════════

export function AutonomaTab({
  instructor,
  instructors,
  setInstructors,
  reloadInstructors,
  toast,
}: {
  instructor: InstructorLike;
  instructors: InstructorLike[];
  setInstructors: React.Dispatch<React.SetStateAction<InstructorLike[]>>;
  reloadInstructors: () => Promise<void>;
  toast: ToastApi;
}) {
  const first = firstNameOf(instructor.name);

  // Draft locale dei settings (il backend RIMPIAZZA il JSON: si salva sempre l'oggetto intero).
  const [settings, setSettingsState] = React.useState<Settings>(() => ({ ...((instructor.settings ?? {}) as Settings) }));
  const settingsRef = React.useRef(settings);
  const setSettings = (next: Settings) => {
    settingsRef.current = next;
    setSettingsState(next);
  };
  const [autonomous, setAutonomous] = React.useState(instructor.autonomousMode ?? false);
  const [students, setStudents] = React.useState<StudentEntry[]>([]);
  const [assignedIds, setAssignedIds] = React.useState<string[]>([]);
  const [studentsLoaded, setStudentsLoaded] = React.useState(false);
  // REG-840: il limite del gruppo si conta nell'unità dell'autoscuola.
  const [countUnit, setCountUnit] = React.useState<"lessons" | "minutes">("lessons");
  const [company, setCompany] = React.useState<CompanyDefaults | null>(null);

  // Impostazioni dell'autoscuola e allievi partono insieme al montaggio.
  React.useEffect(() => {
    let alive = true;
    type SettingsData = NonNullable<Awaited<ReturnType<typeof getAutoscuolaSettings>>["data"]>;
    type StudentsData = NonNullable<Awaited<ReturnType<typeof getAutoscuolaStudentsWithProgress>>["data"]>;
    void fetch(`/api/autoscuole/instructors/${instructor.id}/autonomy`, { cache: "no-store" })
      .then((r) => r.json() as Promise<{ success: boolean; data?: { settings: SettingsData; students: StudentsData | null } }>)
      .catch(() => ({ success: false, data: undefined }))
      .then((res) => {
      if (!alive) return;
      const set = { success: Boolean(res.success && res.data), data: res.data?.settings };
      const stu = { success: Boolean(res.success && res.data?.students), data: res.data?.students ?? undefined };
      if (set.success && set.data) {
        const d = set.data;
        setCountUnit(d.lessonCreditUnit);
        setCompany({
          actorsText: ACTOR_TEXT[clusterOptionValue(d.appBookingActors, d.studentBookingExceptions)] ?? "",
          modeText: MODE_TEXT[d.instructorBookingMode] ?? "",
        });
      }
      if (stu.success && stu.data) {
        const list = stu.data.map((s) => ({
          id: s.id,
          firstName: s.firstName,
          lastName: s.lastName,
          assignedInstructorId: (s as Record<string, unknown>).assignedInstructorId as string | null,
          licenseCategory: s.licenseCategory ?? null,
          transmission: s.transmission ?? null,
        }));
        setStudents(list);
        setAssignedIds(list.filter((s) => s.assignedInstructorId === instructor.id).map((s) => s.id));
      }
      setStudentsLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [instructor.id]);

  /** Persiste l'istruttore (settings SEMPRE completi). Rollback su errore. */
  const persist = async (
    patch: { settings?: Settings; autonomousMode?: boolean; assignStudentIds?: string[] },
    rollback: () => void,
  ): Promise<boolean> => {
    const res = await updateAutoscuolaInstructor({
      instructorId: instructor.id,
      ...(patch.autonomousMode !== undefined ? { autonomousMode: patch.autonomousMode } : {}),
      ...(patch.settings !== undefined
        ? { settings: patch.settings as Parameters<typeof updateAutoscuolaInstructor>[0]["settings"] }
        : {}),
      ...(patch.assignStudentIds !== undefined ? { assignStudentIds: patch.assignStudentIds } : {}),
    });
    if (!res.success) {
      rollback();
      toast.error({ description: res.message ?? "Impossibile salvare l'impostazione." });
      return false;
    }
    if (patch.settings !== undefined || patch.autonomousMode !== undefined) {
      setInstructors((list) =>
        list.map((i) =>
          i.id === instructor.id
            ? {
                ...i,
                ...(patch.autonomousMode !== undefined ? { autonomousMode: patch.autonomousMode } : {}),
                ...(patch.settings !== undefined ? { settings: patch.settings } : {}),
              }
            : i,
        ),
      );
    }
    if (patch.assignStudentIds !== undefined) void reloadInstructors();
    return true;
  };

  /** Salva più chiavi in un colpo solo (undefined = chiave tolta, cioè «come l'autoscuola»). */
  const saveMany = (patch: Settings) => {
    const prev = settingsRef.current;
    const next = { ...prev };
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete next[key];
      else next[key] = value;
    }
    setSettings(next);
    return persist({ settings: next }, () => setSettings(prev));
  };
  const saveSetting = (key: string, value: unknown) => void saveMany({ [key]: value });

  const toggleAutonomous = () => {
    const prev = autonomous;
    const next = !prev;
    setAutonomous(next);
    void persist({ autonomousMode: next, settings: settingsRef.current }, () => setAutonomous(prev));
  };

  /** Usato dal Parco Allievi (un tocco = un salvataggio, come prima). */
  const toggleStudent = (id: string) => {
    const prev = assignedIds;
    const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    setAssignedIds(next);
    void persist({ assignStudentIds: next }, () => setAssignedIds(prev));
  };

  // ── Orario di lavoro (riga con «Modifica» e Salva) ──
  const wStart = (settings.workingHoursStart as string | undefined) ?? null;
  const wEnd = (settings.workingHoursEnd as string | undefined) ?? null;
  const [hoursOpen, setHoursOpen] = React.useState(false);
  const [hStart, setHStart] = React.useState<string | null>(wStart);
  const [hEnd, setHEnd] = React.useState<string | null>(wEnd);
  const [hoursSaving, setHoursSaving] = React.useState(false);
  const hoursValue =
    wStart || wEnd
      ? `${wStart ?? "…"} – ${wEnd ?? "…"} · le guide fuori da quest'orario contano come ore extra`
      : "Non impostato · serve a contare le ore extra";
  const saveHours = async () => {
    setHoursSaving(true);
    const ok = await saveMany({ workingHoursStart: hStart ?? undefined, workingHoursEnd: hEnd ?? undefined });
    setHoursSaving(false);
    if (ok) setHoursOpen(false);
  };

  // ── Guide ──
  const durations = Array.isArray(settings.bookingSlotDurations) ? (settings.bookingSlotDurations as number[]) : [30, 60];
  const toggleDuration = (d: number) => {
    const next = durations.includes(d) ? durations.filter((x) => x !== d) : [...durations, d].sort((a, b) => a - b);
    if (!next.length) {
      toast.error({ description: "Seleziona almeno una durata." });
      return;
    }
    saveSetting("bookingSlotDurations", next);
  };
  const notifTimes = Array.isArray(settings.emptySlotNotificationTimes) ? (settings.emptySlotNotificationTimes as string[]) : [];

  // ── Prenotazione degli allievi dall'app ──
  const byPath = (settings.appBookingActorsByPath ?? {}) as Partial<Record<ClusterBucket, string>>;
  const exByPath = parseStudentBookingExceptionsByPath(settings.studentBookingExceptionsByPath);
  const clusterEx = parseStudentBookingExceptions(settings.studentBookingExceptions);
  const hasOverrides = Boolean(byPath.moto || byPath.auto || byPath.pro);
  const actorsValue = hasOverrides ? "per_path" : clusterOptionValue(settings.appBookingActors as string | undefined, clusterEx);
  const inheritText = (own: string, companyText: string | undefined) =>
    own === "default" ? (companyText ? `Come l'autoscuola: ${lcFirst(companyText)}` : "Come l'autoscuola") : ACTOR_TEXT[own];

  const [host, setHost] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => setHost(document.body), []);

  const [actorsOpen, setActorsOpen] = React.useState(false);
  const [actorsView, setActorsView] = React.useState<"main" | ClusterBucket>("main");
  const [dActors, setDActors] = React.useState<string | undefined>(undefined);
  const [dEx, setDEx] = React.useState<StudentBookingExceptions | undefined>(undefined);
  const [dPerPath, setDPerPath] = React.useState(false);
  const [dByPath, setDByPath] = React.useState<Partial<Record<ClusterBucket, string>>>({});
  const [dExByPath, setDExByPath] = React.useState<Partial<Record<ClusterBucket, StudentBookingExceptions>>>({});
  const [actorsSaving, setActorsSaving] = React.useState(false);

  const openActors = () => {
    setActorsView("main");
    setDActors(settings.appBookingActors as string | undefined);
    setDEx(clusterEx);
    setDPerPath(hasOverrides);
    setDByPath({ ...byPath });
    setDExByPath({ ...exByPath });
    setActorsOpen(true);
  };
  const dValue = dPerPath ? "per_path" : clusterOptionValue(dActors, dEx);
  const pickActors = (v: string) => {
    if (v === "per_path") {
      // Porta la scelta corrente nei tre percorsi (se concreta): le righe
      // «Come l'autoscuola» ereditano poi davvero dall'autoscuola.
      setDPerPath(true);
      const empty = !dByPath.moto && !dByPath.auto && !dByPath.pro;
      if (empty && dActors) {
        setDByPath({ moto: dActors, auto: dActors, pro: dActors });
        setDExByPath(dEx ? { moto: dEx, auto: dEx, pro: dEx } : {});
      }
      return;
    }
    setDPerPath(false);
    const next = clusterOptionToSettings(v, dEx);
    setDActors(next.actors);
    setDEx(next.ex);
  };
  const pickBucket = (bucket: ClusterBucket, v: string) => {
    const next = clusterOptionToSettings(v, dExByPath[bucket]);
    setDByPath((p) => ({ ...p, [bucket]: next.actors }));
    setDExByPath((p) => ({ ...p, [bucket]: next.ex }));
  };
  const saveActors = async () => {
    setActorsSaving(true);
    const ok = await saveMany(
      dPerPath
        ? {
            appBookingActors: undefined,
            studentBookingExceptions: undefined,
            appBookingActorsByPath: cleanByPath(dByPath),
            studentBookingExceptionsByPath: cleanByPath(dExByPath),
          }
        : {
            appBookingActors: dActors,
            studentBookingExceptions: dEx,
            appBookingActorsByPath: undefined,
            studentBookingExceptionsByPath: undefined,
          },
    );
    setActorsSaving(false);
    if (ok) setActorsOpen(false);
  };

  // ── Modalità prenotazione ──
  const modeValue = (settings.instructorBookingMode as string | undefined) ?? "default";
  const [modeOpen, setModeOpen] = React.useState(false);
  const [dMode, setDMode] = React.useState(modeValue);
  const [modeSaving, setModeSaving] = React.useState(false);
  const saveMode = async () => {
    setModeSaving(true);
    const ok = await saveMany({ instructorBookingMode: dMode === "default" ? undefined : dMode });
    setModeSaving(false);
    if (ok) setModeOpen(false);
  };
  const modeRowText =
    modeValue === "default"
      ? company?.modeText
        ? `Come l'autoscuola: ${lcFirst(company.modeText)}`
        : "Come l'autoscuola"
      : MODE_TEXT[modeValue] ?? modeValue;

  // ── Allievi assegnati ──
  const [showAll, setShowAll] = React.useState(false);
  const [removing, setRemoving] = React.useState<string | null>(null);
  const assigned = React.useMemo(
    () =>
      assignedIds
        .map((id) => students.find((s) => s.id === id))
        .filter((s): s is StudentEntry => Boolean(s))
        .sort((a, b) => fullName(a).localeCompare(fullName(b))),
    [assignedIds, students],
  );
  const assignedCount = studentsLoaded ? assignedIds.length : instructor._count?.assignedStudents ?? 0;
  const assignedSub =
    assignedCount === 0
      ? `Nessun allievo seguito da ${first}`
      : `${assignedCount} ${assignedCount === 1 ? "allievo seguito" : "allievi seguiti"} da ${first}`;
  const visible = showAll ? assigned : assigned.slice(0, 5);

  const applyAssignment = (nextIds: string[]) => {
    setAssignedIds(nextIds);
    setStudents((list) =>
      list.map((s) =>
        nextIds.includes(s.id)
          ? { ...s, assignedInstructorId: instructor.id }
          : s.assignedInstructorId === instructor.id
            ? { ...s, assignedInstructorId: null }
            : s,
      ),
    );
  };
  const removeStudent = async (id: string) => {
    setRemoving(id);
    const next = assignedIds.filter((x) => x !== id);
    const ok = await persist({ assignStudentIds: next }, () => undefined);
    setRemoving(null);
    if (ok) applyAssignment(next);
  };

  const [assignOpen, setAssignOpen] = React.useState(false);
  const [assignQuery, setAssignQuery] = React.useState("");
  const [draftIds, setDraftIds] = React.useState<string[]>([]);
  const [pickOrder, setPickOrder] = React.useState<StudentEntry[]>([]);
  const [assignSaving, setAssignSaving] = React.useState(false);
  const openAssign = () => {
    // Ordine fermato all'apertura: prima i liberi, poi quelli di altri, in fondo i suoi.
    const rank = (s: StudentEntry) =>
      assignedIds.includes(s.id) ? 2 : s.assignedInstructorId && s.assignedInstructorId !== instructor.id ? 1 : 0;
    setPickOrder([...students].sort((a, b) => rank(a) - rank(b) || fullName(a).localeCompare(fullName(b))));
    setDraftIds([...assignedIds]);
    setAssignQuery("");
    setAssignOpen(true);
  };
  const pickList = React.useMemo(() => {
    const q = assignQuery.trim().toLowerCase();
    return q ? pickOrder.filter((s) => fullName(s).toLowerCase().includes(q)) : pickOrder;
  }, [pickOrder, assignQuery]);
  const added = draftIds.filter((id) => !assignedIds.includes(id)).length;
  const removed = assignedIds.filter((id) => !draftIds.includes(id)).length;
  const assignCta =
    added > 0 ? `Assegna ${added} ${added === 1 ? "allievo" : "allievi"}` : removed > 0 ? "Salva" : "Assegna allievi";
  const saveAssign = async () => {
    setAssignSaving(true);
    const ok = await persist({ assignStudentIds: draftIds }, () => undefined);
    setAssignSaving(false);
    if (ok) {
      applyAssignment(draftIds);
      setAssignOpen(false);
    }
  };
  const otherName = (s: StudentEntry) =>
    s.assignedInstructorId && s.assignedInstructorId !== instructor.id
      ? instructors.find((x) => x.id === s.assignedInstructorId)?.name ?? null
      : null;

  const [parcoOpen, setParcoOpen] = React.useState(false);

  // ── Righe di governance ──
  const tri = (key: string) => triOf(settings[key]);
  const triRow = (key: string, title: string, sub: string | undefined, detail?: React.ReactNode) => {
    const v = tri(key);
    return (
      <SettingRow
        key={key}
        testId={`gov-${key}`}
        title={title}
        sub={sub}
        right={<TriSeg value={v} onChange={(next) => saveSetting(key, triToBool(next))} />}
      >
        {v === "on" && detail ? detail : null}
      </SettingRow>
    );
  };

  return (
    <div data-testid="instructor-autonoma">
      <SettingRow
        title="Modalità autonoma"
        sub="L'istruttore gestisce da solo i suoi allievi e le sue regole di prenotazione dall'app."
        right={<InlineToggle checked={autonomous} onChange={toggleAutonomous} size="lg" />}
      />

      {/* Orario di lavoro: sempre visibile, anche a modalità spenta */}
      <div className="border-b border-[#ebebeb] py-6">
        <div className="flex items-start justify-between gap-6">
          <div className="min-w-0">
            <div className="text-[16px] leading-5 text-[#222222]">Orario di lavoro</div>
            <div className="mt-1 text-[14px] leading-[18px] tabular-nums text-[#6a6a6a]">
              {hoursOpen ? "Le guide fuori da quest'orario contano come ore extra." : hoursValue}
            </div>
          </div>
          {hoursOpen ? (
            <RowLink onClick={() => setHoursOpen(false)} disabled={hoursSaving}>
              Annulla
            </RowLink>
          ) : (
            <RowLink
              onClick={() => {
                setHStart(wStart);
                setHEnd(wEnd);
                setHoursOpen(true);
              }}
            >
              Modifica
            </RowLink>
          )}
        </div>
        {hoursOpen ? (
          <div className={cn("pt-5", FADE)}>
            <div className="flex flex-wrap items-center gap-2">
              <TimePickerInput
                value={hStart}
                onChange={setHStart}
                minTime="06:00"
                maxTime="23:00"
                placeholder="Non impostato"
                onClear={() => setHStart(null)}
                clearLabel="Non impostato"
                className={TIME_FIELD}
              />
              <span className="text-[#6a6a6a]">–</span>
              <TimePickerInput
                value={hEnd}
                onChange={setHEnd}
                minTime="06:00"
                maxTime="24:00"
                placeholder="Non impostato"
                onClear={() => setHEnd(null)}
                clearLabel="Non impostato"
                className={TIME_FIELD}
              />
            </div>
            <div className="mt-5">
              <Btn variant="primary" loading={hoursSaving} onClick={() => void saveHours()} className="h-12 px-6 text-[16px]">
                Salva
              </Btn>
            </div>
          </div>
        ) : null}
      </div>

      {autonomous ? (
        <div className={FADE}>
          {/* ── Guide ── */}
          <section className="mt-12">
            <SectionHead title="Guide" />
            <div className="border-b border-[#ebebeb] py-6">
              <div className="text-[16px] leading-5 text-[#222222]">Durate proponibili</div>
              <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">
                Le durate che l&apos;istruttore può proporre agli allievi. Almeno una.
              </div>
              <Tiles items={DURATIONS} selected={durations} onToggle={toggleDuration} cols={5} label={(m) => `${m} min`} />
            </div>
            <SettingRow
              title="Solo orari tondi"
              sub="Le guide iniziano solo allo scoccare dell'ora (16:00, 17:00)."
              right={
                <InlineToggle
                  checked={settings.roundedHoursOnly === true}
                  onChange={() => saveSetting("roundedHoursOnly", settings.roundedHoursOnly !== true)}
                  size="lg"
                />
              }
            />
          </section>

          {/* ── Prenotazioni ── */}
          <section className="mt-12">
            <SectionHead
              title="Prenotazioni"
              sub="«Autoscuola» segue la regola dell'autoscuola; «Sì» e «No» valgono solo per questo istruttore."
            />
            <SettingRow
              title="Prenotazione degli allievi dall'app"
              sub={inheritText(actorsValue, company?.actorsText)}
              right={<RowLink onClick={openActors}>Modifica</RowLink>}
            />
            <SettingRow
              title="Modalità prenotazione"
              sub={modeRowText}
              right={
                <RowLink
                  onClick={() => {
                    setDMode(modeValue);
                    setModeOpen(true);
                  }}
                >
                  Modifica
                </RowLink>
              }
            />
            {triRow("swapEnabled", "Scambio guide", "Gli allievi si scambiano o spostano le guide tra loro.")}
            {triRow("studentCancellationEnabled", "Annullamento dall'app", "Gli allievi annullano da soli le loro guide.")}
            {triRow(
              "bookingCutoffEnabled",
              "Termine per prenotare e annullare",
              undefined,
              <div className={cn("mt-4 flex flex-wrap items-center gap-3 text-[16px] text-[#222222]", FADE)}>
                <span>Entro le</span>
                <TimePickerInput
                  value={(settings.bookingCutoffTime as string) ?? null}
                  onChange={(v) => saveSetting("bookingCutoffTime", v)}
                  minTime="12:00"
                  maxTime="22:00"
                  minuteStep={30}
                  placeholder="Come l'autoscuola"
                  onClear={() => saveSetting("bookingCutoffTime", undefined)}
                  clearLabel="Come l'autoscuola"
                  className={TIME_FIELD}
                />
                <span className="text-[14px] text-[#6a6a6a]">del giorno prima</span>
              </div>,
            )}
            {triRow(
              "weeklyBookingLimitEnabled",
              "Limite settimanale",
              undefined,
              <WeeklyLimitInput
                unit={countUnit}
                lessons={typeof settings.weeklyBookingLimit === "number" ? settings.weeklyBookingLimit : undefined}
                minutes={typeof settings.weeklyBookingLimitMinutes === "number" ? settings.weeklyBookingLimitMinutes : undefined}
                onCommit={(key, value) => saveSetting(key, value)}
              />,
            )}
            {triRow(
              "emptySlotNotificationEnabled",
              "Avviso posti liberi",
              "Avvisa gli allievi quando restano guide libere.",
              <div className={FADE}>
                <Tiles
                  items={NOTIF_TIMES}
                  selected={notifTimes}
                  cols={7}
                  small
                  label={(t) => t}
                  onToggle={(t) =>
                    saveSetting(
                      "emptySlotNotificationTimes",
                      notifTimes.includes(t) ? notifTimes.filter((x) => x !== t) : [...notifTimes, t].sort(),
                    )
                  }
                />
              </div>,
            )}
            {triRow(
              "restrictedTimeRangeEnabled",
              "Fascia oraria ristretta",
              "Gli allievi prenotano solo dentro una fascia.",
              <div className={cn("mt-4 flex flex-wrap items-center gap-3 text-[16px] text-[#222222]", FADE)}>
                <span>Dalle</span>
                <TimePickerInput
                  value={(settings.restrictedTimeRangeStart as string) ?? null}
                  onChange={(v) => saveSetting("restrictedTimeRangeStart", v)}
                  minTime="06:00"
                  maxTime="14:00"
                  minuteStep={30}
                  placeholder="Come l'autoscuola"
                  onClear={() => saveSetting("restrictedTimeRangeStart", undefined)}
                  clearLabel="Come l'autoscuola"
                  className={TIME_FIELD}
                />
                <span>alle</span>
                <TimePickerInput
                  value={(settings.restrictedTimeRangeEnd as string) ?? null}
                  onChange={(v) => saveSetting("restrictedTimeRangeEnd", v)}
                  minTime="09:00"
                  maxTime="16:00"
                  minuteStep={30}
                  placeholder="Come l'autoscuola"
                  onClear={() => saveSetting("restrictedTimeRangeEnd", undefined)}
                  clearLabel="Come l'autoscuola"
                  className={TIME_FIELD}
                />
              </div>,
            )}
            {triRow("weeklyAbsenceEnabled", "Assenza settimanale degli allievi", "Gli allievi segnano le settimane in cui non ci sono.")}
          </section>

          {/* ── Allievi assegnati ── */}
          <section className="mt-12">
            <SectionHead
              title="Allievi assegnati"
              sub={assignedSub}
              action={<OutlineButton onClick={openAssign}>Assegna allievi</OutlineButton>}
            />
            {!studentsLoaded ? (
              <div aria-hidden>
                {Array.from({ length: Math.min(5, Math.max(1, assignedCount)) }, (_, i) => (
                  <div key={i} className="flex items-center gap-4 border-b border-[#ebebeb] py-3">
                    <SkCircle size={40} />
                    <div className="flex-1 space-y-2">
                      <SkBar w={140} h={12} />
                      <SkBar w={90} h={10} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className={FADE}>
                {visible.map((s) => {
                  const lic = licenseText(s);
                  return (
                    <div key={s.id} className="flex items-center gap-4 border-b border-[#ebebeb] py-3">
                      <StudentAvatar student={s} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[16px] leading-5 text-[#222222]">{fullName(s)}</div>
                        {lic ? <div className="mt-0.5 truncate text-[14px] leading-[18px] text-[#6a6a6a]">{lic}</div> : null}
                      </div>
                      <RowLink onClick={() => void removeStudent(s.id)} busy={removing === s.id} disabled={removing !== null}>
                        Togli
                      </RowLink>
                    </div>
                  );
                })}
                {assigned.length > 5 ? (
                  <div className="border-b border-[#ebebeb] py-5">
                    <RowLink onClick={() => setShowAll((v) => !v)}>
                      {showAll ? "Mostra meno" : `Mostra tutti e ${assigned.length}`}
                    </RowLink>
                  </div>
                ) : null}
              </div>
            )}
            <SettingRow
              title="Parco Allievi"
              sub="La vista a bolle per scegliere gli allievi a colpo d'occhio."
              right={<RowLink onClick={() => setParcoOpen(true)}>Apri</RowLink>}
            />
          </section>
        </div>
      ) : null}

      {parcoOpen && (
        <ParcoAllievi students={students} assignedIds={assignedIds} onToggle={toggleStudent} onClose={() => setParcoOpen(false)} />
      )}

      {host
        ? createPortal(
            <>
              {/* Prenotazione degli allievi dall'app */}
              <SidePanel
                open={actorsOpen}
                onClose={() => setActorsOpen(false)}
                contentKey={`actors-${actorsView}`}
                top={72}
                footer={
                  <Btn variant="primary" size="lg" block loading={actorsSaving} onClick={() => void saveActors()}>
                    Salva
                  </Btn>
                }
              >
                {actorsView === "main" ? (
                  <div>
                    <PanelTitle title="Prenotazione degli allievi dall'app" sub={`Chi prenota le guide di ${first} dall'app.`} />
                    <div className="mt-4">
                      <Choice value={dValue} onChange={pickActors} options={actorOptions(dValue, true, company?.actorsText)} />
                    </div>
                    {dValue === "exceptions" && dEx ? (
                      <div className={FADE}>
                        <ExceptionsList value={dEx} onChange={setDEx} />
                      </div>
                    ) : null}
                    {dPerPath ? (
                      <div className={FADE}>
                        <div className="mt-6 border-t border-[#ebebeb]">
                          {CLUSTER_PATH_BUCKETS.map((b) => (
                            <button
                              key={b.key}
                              type="button"
                              onClick={() => setActorsView(b.key)}
                              className="flex w-full cursor-pointer items-center gap-4 border-b border-[#ebebeb] py-4 text-left transition-opacity active:opacity-60"
                            >
                              <span className="min-w-0 flex-1">
                                <span className="block text-[16px] leading-5 text-[#222222]">{b.label}</span>
                                <span className="mt-1 block text-[14px] leading-[18px] text-[#6a6a6a]">
                                  {ACTOR_TEXT[clusterOptionValue(dByPath[b.key], dExByPath[b.key])]} · {b.cats}
                                </span>
                              </span>
                              <IcoChevR size={18} />
                            </button>
                          ))}
                        </div>
                        <p className="mt-3 text-[14px] leading-5 text-[#6a6a6a]">
                          «Come l&apos;autoscuola» segue, per quel percorso, la regola dell&apos;autoscuola.
                        </p>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  (() => {
                    const b = CLUSTER_PATH_BUCKETS.find((x) => x.key === actorsView)!;
                    const v = clusterOptionValue(dByPath[b.key], dExByPath[b.key]);
                    const bEx = dExByPath[b.key];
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
                          <Choice value={v} onChange={(next) => pickBucket(b.key, next)} options={actorOptions(v, false)} />
                        </div>
                        {v === "exceptions" && bEx ? (
                          <div className={FADE}>
                            <ExceptionsList value={bEx} onChange={(nextEx) => setDExByPath((p) => ({ ...p, [b.key]: nextEx }))} />
                          </div>
                        ) : null}
                      </div>
                    );
                  })()
                )}
              </SidePanel>

              {/* Modalità prenotazione */}
              <SidePanel
                open={modeOpen}
                onClose={() => setModeOpen(false)}
                contentKey="mode"
                top={72}
                footer={
                  <Btn variant="primary" size="lg" block loading={modeSaving} onClick={() => void saveMode()}>
                    Salva
                  </Btn>
                }
              >
                <div>
                  <PanelTitle title="Modalità prenotazione" sub={`Come si prenotano le guide di ${first}.`} />
                  <div className="mt-4">
                    <Choice
                      value={dMode}
                      onChange={setDMode}
                      options={(["default", "manual_full", "manual_engine"] as const).map((k) => ({
                        value: k,
                        label: MODE_TEXT[k],
                        sub: k === "default" && company?.modeText ? company.modeText : undefined,
                      }))}
                    />
                  </div>
                </div>
              </SidePanel>

              {/* Assegna allievi */}
              <SidePanel
                open={assignOpen}
                onClose={() => setAssignOpen(false)}
                contentKey="assign"
                top={72}
                footer={
                  <Btn
                    variant="primary"
                    size="lg"
                    block
                    loading={assignSaving}
                    disabled={added === 0 && removed === 0}
                    onClick={() => void saveAssign()}
                  >
                    {assignCta}
                  </Btn>
                }
              >
                <div>
                  <PanelTitle title="Assegna allievi" sub={`Scegli chi segue ${first}`} />
                  <label className="mt-5 flex h-12 items-center gap-2.5 rounded-full border border-[#b0b0b0] px-4 transition-colors focus-within:border-[#222222]">
                    <IcoSearch size={18} className="text-[#6a6a6a]" />
                    <input
                      value={assignQuery}
                      onChange={(e) => setAssignQuery(e.target.value)}
                      placeholder="Cerca allievo"
                      aria-label="Cerca allievo"
                      className="min-w-0 flex-1 bg-transparent text-[16px] text-[#222222] outline-none placeholder:text-[#929292]"
                    />
                  </label>
                  <div className="mb-1 mt-6 text-[14px] font-semibold text-[#222222]">
                    {assignQuery.trim() ? "Risultati" : "Suggeriti"}
                  </div>
                  {!studentsLoaded ? (
                    <div aria-hidden>
                      {Array.from({ length: 6 }, (_, i) => (
                        <div key={i} className="flex items-center gap-4 border-b border-[#ebebeb] py-3.5">
                          <SkCircle size={40} />
                          <div className="flex-1 space-y-2">
                            <SkBar w={140} h={12} />
                            <SkBar w={90} h={10} />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : pickList.length ? (
                    pickList.map((s) => {
                      const other = otherName(s);
                      const lic = licenseText(s);
                      const sub = [lic, other ? `con ${other}` : ""].filter(Boolean).join(" · ");
                      const checked = draftIds.includes(s.id);
                      return (
                        <PickRow
                          key={s.id}
                          student={s}
                          sub={sub}
                          checked={checked}
                          onToggle={() =>
                            setDraftIds((ids) => (ids.includes(s.id) ? ids.filter((x) => x !== s.id) : [...ids, s.id]))
                          }
                        />
                      );
                    })
                  ) : (
                    <p className="py-6 text-[14px] text-[#6a6a6a]">Nessun allievo trovato.</p>
                  )}
                </div>
              </SidePanel>
            </>,
            host,
          )
        : null}
    </div>
  );
}

// ═══ PARCO ALLIEVI — overlay fisheye a bolle esagonali (invariato) ═════════════

const PARCO_PAL: Array<{ bg: string; fg: string }> = [
  { bg: "#dbeafe", fg: "#1e3a5f" },
  { bg: "#fce7f0", fg: "#be1250" },
  { bg: "#dcfce7", fg: "#15803d" },
  { bg: "#ede9fe", fg: "#5b21b6" },
  { bg: "#fff0dd", fg: "#b45309" },
  { bg: "#d9f2f4", fg: "#0e7490" },
  { bg: "#ffe4e6", fg: "#be123c" },
  { bg: "#e7eaf6", fg: "#3730a3" },
];

const initialsOf = (name: string) =>
  name
    .split(/[\s.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

/** Coordinate assiali di una spirale esagonale (centro incluso). */
function hexSpiral(count: number): Array<[number, number]> {
  const dirs: Array<[number, number]> = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
  const cells: Array<[number, number]> = [[0, 0]];
  for (let rad = 1; cells.length < count; rad++) {
    let q = dirs[4][0] * rad;
    let r = dirs[4][1] * rad;
    for (let s = 0; s < 6; s++) {
      for (let st = 0; st < rad; st++) {
        if (cells.length < count) cells.push([q, r]);
        q += dirs[s][0];
        r += dirs[s][1];
      }
    }
  }
  return cells;
}

function ParcoAllievi({
  students,
  assignedIds,
  onToggle,
  onClose,
}: {
  students: StudentEntry[];
  assignedIds: string[];
  onToggle: (id: string) => void;
  onClose: () => void;
}) {
  const gridRef = React.useRef<HTMLDivElement>(null);
  const bubbleRefs = React.useRef(new Map<string, HTMLDivElement>());
  const mouse = React.useRef({ x: 0.5, y: 0.5 });
  const pan = React.useRef({ x: 0, y: 0 });
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [addOpen, setAddOpen] = React.useState(false);
  const [addQuery, setAddQuery] = React.useState("");

  const colorOf = React.useCallback(
    (id: string) => {
      const i = students.findIndex((s) => s.id === id);
      return PARCO_PAL[(i < 0 ? 0 : i) % PARCO_PAL.length];
    },
    [students],
  );

  const assigned = assignedIds
    .map((id) => students.find((s) => s.id === id))
    .filter((s): s is StudentEntry => Boolean(s));
  // prima bolla = "aggiungi", poi gli assegnati in spirale
  const items: Array<{ add: true } | StudentEntry> = [{ add: true as const }, ...assigned];
  const coords = hexSpiral(items.length);
  const SZ = 52;
  const BUB = 74;

  // blocco scroll body + Escape
  React.useEffect(() => {
    const prevHtml = document.documentElement.style.overflow;
    const prevBody = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.style.overflow = prevHtml;
      document.body.style.overflow = prevBody;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  // parallax + fisheye (rAF, niente re-render React)
  React.useEffect(() => {
    let alive = true;
    const onMove = (e: MouseEvent) => {
      if (addOpen) return; // fermo mentre si cerca
      mouse.current = { x: e.clientX / window.innerWidth, y: e.clientY / window.innerHeight };
    };
    window.addEventListener("mousemove", onMove);
    const frame = () => {
      if (!alive) return;
      const bubbles = Array.from(bubbleRefs.current.values());
      let extX = 0;
      let extY = 0;
      for (const b of bubbles) {
        extX = Math.max(extX, Math.abs(Number(b.dataset.bx)));
        extY = Math.max(extY, Math.abs(Number(b.dataset.by)));
      }
      const tx = -(mouse.current.x - 0.5) * (extX * 1.1 + 80) * 2;
      const ty = -(mouse.current.y - 0.5) * (extY * 1.1 + 80) * 2;
      pan.current.x += (tx - pan.current.x) * 0.12;
      pan.current.y += (ty - pan.current.y) * 0.12;
      if (gridRef.current) gridRef.current.style.transform = `translate(${pan.current.x}px, ${pan.current.y}px)`;
      const cw = window.innerWidth / 2;
      const ch = window.innerHeight / 2;
      for (const b of bubbles) {
        const sx = Number(b.dataset.bx) + pan.current.x + cw;
        const sy = Number(b.dataset.by) + pan.current.y + ch;
        const d = Math.hypot(sx - cw, sy - ch);
        const sc = Math.max(0.4, Math.min(1.25, 1.25 - d / 460));
        b.style.transform = `scale(${sc})`;
        b.style.zIndex = String(Math.round(sc * 100));
        b.style.opacity = String(Math.max(0.35, Math.min(1, sc)));
      }
      requestAnimationFrame(frame);
    };
    const raf = requestAnimationFrame(frame);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("mousemove", onMove);
    };
  }, [addOpen]);

  const detail = detailId ? students.find((s) => s.id === detailId) ?? null : null;
  const addable = students.filter(
    (s) =>
      !assignedIds.includes(s.id) &&
      (addQuery.trim() ? `${s.firstName} ${s.lastName}`.toLowerCase().includes(addQuery.trim().toLowerCase()) : true),
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[80] overflow-hidden"
      style={{ background: "radial-gradient(circle at 50% 40%, #ffffff 0%, #ebebeb 78%)", fontFamily: "inherit" }}
    >
      {/* Header */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-[5] flex items-center justify-between px-7 py-[22px]">
        <div className="pointer-events-auto">
          <div className="text-xl font-semibold tracking-[-0.3px] text-[#222222]">Parco Allievi</div>
          <div className="mt-0.5 text-[14px] font-normal text-[#6a6a6a]">
            Muovi il mouse per esplorare · clicca per i dettagli
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="pointer-events-auto flex size-8 cursor-pointer items-center justify-center rounded-full bg-transparent transition-colors hover:bg-[#f7f7f7]"
        >
          <X className="size-3.5 text-[#6a6a6a]" strokeWidth={1.8} />
        </button>
      </div>

      {/* Stage */}
      <div className="absolute inset-0">
        <div ref={gridRef} className="absolute left-1/2 top-1/2 will-change-transform">
          {items.map((it, i) => {
            const [q, r] = coords[i];
            const x = SZ * Math.sqrt(3) * (q + r / 2);
            const y = SZ * 1.5 * r;
            const key = "add" in it ? "__add__" : it.id;
            return (
              <div
                key={key}
                ref={(el) => {
                  if (el) bubbleRefs.current.set(key, el);
                  else bubbleRefs.current.delete(key);
                }}
                data-bx={x}
                data-by={y}
                className="absolute flex cursor-pointer items-center justify-center will-change-transform"
                style={{ width: BUB, height: BUB, left: x - BUB / 2, top: y - BUB / 2, borderRadius: "50%" }}
                onClick={() => {
                  if ("add" in it) {
                    setDetailId(null);
                    setAddOpen(true);
                    setAddQuery("");
                  } else {
                    setAddOpen(false);
                    setDetailId(it.id);
                  }
                }}
              >
                {"add" in it ? (
                  <div className="flex size-full items-center justify-center rounded-full border-2 border-dashed border-[#c4c4cc] bg-black/[0.03]">
                    <Plus className="size-6 text-[#7a7a7a]" strokeWidth={2.2} />
                  </div>
                ) : (
                  (() => {
                    const col = colorOf(it.id);
                    return (
                      <UserPhotoCircle userId={it.id} size={BUB}>
                        <div
                          className="flex size-full items-center justify-center rounded-full text-[22px] font-semibold"
                          style={{ background: col.bg, color: col.fg }}
                        >
                          {initialsOf(`${it.firstName} ${it.lastName}`)}
                        </div>
                      </UserPhotoCircle>
                    );
                  })()
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Card dettaglio allievo */}
      {detail && (
        <div className="absolute bottom-9 left-1/2 z-20 w-[340px] max-w-[90vw] -translate-x-1/2 rounded-[var(--radius)] border border-[#ececec] bg-white p-[22px] shadow-[0_16px_50px_rgba(0,0,0,0.18)]">
          <button
            type="button"
            onClick={() => setDetailId(null)}
            className="absolute right-3.5 top-3.5 flex size-8 cursor-pointer items-center justify-center rounded-full bg-transparent transition-colors hover:bg-[#f7f7f7]"
          >
            <X className="size-3.5 text-[#6a6a6a]" strokeWidth={1.8} />
          </button>
          <div className="mb-[18px] flex items-center gap-3.5 pr-[38px]">
            <UserPhotoCircle userId={detail.id} size={52}>
              <div
                className="flex size-[52px] shrink-0 items-center justify-center rounded-full text-[19px] font-semibold"
                style={{ background: colorOf(detail.id).bg, color: colorOf(detail.id).fg }}
              >
                {initialsOf(`${detail.firstName} ${detail.lastName}`)}
              </div>
            </UserPhotoCircle>
            <div className="min-w-0 flex-1">
              <div className="text-[17px] font-semibold text-[#222222]">
                {detail.firstName} {detail.lastName}
              </div>
              <div className="mt-0.5 text-[14px] font-normal text-[#6a6a6a]">
                {detail.licenseCategory ? `${licensePathPhrase(detail.licenseCategory)} · ` : ""}
                {assignedIds.includes(detail.id) ? "Assegnato" : "Non assegnato"}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onToggle(detail.id)}
            className={cn(
              "flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-[var(--radius)] px-6 text-base font-medium transition-colors duration-200",
              assignedIds.includes(detail.id)
                ? "bg-[#f4f4f4] text-[#c13515] hover:bg-[#eeeeee]"
                : "bg-[#222222] text-white shadow-clay-cta hover:bg-[#2a2a2a]",
            )}
          >
            {assignedIds.includes(detail.id) ? "Rimuovi dall'istruttore" : "Assegna all'istruttore"}
          </button>
        </div>
      )}

      {/* Card aggiungi allievo */}
      {addOpen && (
        <div className="absolute bottom-9 left-1/2 z-20 w-[360px] max-w-[90vw] -translate-x-1/2 rounded-[var(--radius)] border border-[#ececec] bg-white p-[22px] shadow-[0_16px_50px_rgba(0,0,0,0.18)]">
          <button
            type="button"
            onClick={() => setAddOpen(false)}
            className="absolute right-3.5 top-3.5 flex size-8 cursor-pointer items-center justify-center rounded-full bg-transparent transition-colors hover:bg-[#f7f7f7]"
          >
            <X className="size-3.5 text-[#6a6a6a]" strokeWidth={1.8} />
          </button>
          <div className="mb-3.5 pr-[38px] text-base font-semibold text-[#222222]">Aggiungi allievo</div>
          <div className="relative mb-2.5">
            <input
              autoFocus
              placeholder="Cerca allievo…"
              value={addQuery}
              onChange={(e) => setAddQuery(e.target.value)}
              className={cn(PROTO_INPUT, "pl-[38px]")}
            />
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" className="absolute left-[13px] top-1/2 -translate-y-1/2">
              <circle cx="7" cy="7" r="5" stroke="#aaaaaa" strokeWidth="1.5" />
              <path d="M11 11l3 3" stroke="#aaaaaa" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </div>
          <div className="flex max-h-[220px] flex-col overflow-y-auto rounded-[var(--radius)] border border-[#eeeeee]">
            {!addable.length ? (
              <div className="p-4 text-center text-[13px] text-[#aaaaaa]">Nessun allievo trovato</div>
            ) : (
              addable.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onToggle(s.id)}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 px-3.5 py-[11px] text-left hover:bg-[#fafafa]",
                    i < addable.length - 1 && "border-b border-[#f4f4f4]",
                  )}
                >
                  <span className="flex-1 truncate text-[15px] text-[#222222]">
                    {s.firstName} {s.lastName}
                  </span>
                  {s.licenseCategory ? (
                    <span className="shrink-0 text-[14px] text-[#6a6a6a]">{licenseCategoryShort(s.licenseCategory)}</span>
                  ) : null}
                  <Plus className="size-3.5 shrink-0 text-navy-900" strokeWidth={2} />
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

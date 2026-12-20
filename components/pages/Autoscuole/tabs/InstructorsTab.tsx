"use client";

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
import { ExceptionsList, toExceptions } from "@/components/pages/Autoscuole/tabs/BookingsTab";
import React from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, Loader2, Plus, X } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { InlineToggle } from "@/components/ui/inline-toggle";
import { TimePickerInput } from "@/components/ui/time-picker";
import { PROTO_INPUT, PROTO_SELECT_TRIGGER } from "@/components/ui/proto-styles";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { Button } from "@/components/ui/button";
import { UserPhotoCircle } from "@/components/ui/user-photo";
import {
  updateAutoscuolaInstructor,
  getAutoscuolaInstructors,
  getAutoscuolaStudentsWithProgress,
} from "@/lib/actions/autoscuole.actions";
import { InstructorPublicationEditor } from "@/components/pages/Autoscuole/InstructorPublicationEditor";
import { groupDaysByRanges, scheduleFromWeekly } from "@/lib/autoscuole/weekly-schedule";
import { cn } from "@/lib/utils";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  LICENSE_PATH_BUCKETS as LICENSE_PATH_BUCKET_KEYS,
  LICENSE_PATH_BUCKET_CATEGORIES,
  LICENSE_PATH_BUCKET_LABELS,
  licenseCategoryShort,
  licensePathPhrase,
} from "@/lib/autoscuole/license";
import { CodiceTab } from "@/components/pages/Autoscuole/instructor-qr/CodiceTab";
import { type RangeLocationOption } from "@/components/pages/Autoscuole/locations/RangeLocationSelect";
import { getAutoscuolaLocations } from "@/lib/actions/autoscuola-locations.actions";
import { getAutoscuolaSettings } from "@/lib/actions/autoscuole-settings.actions";
import { availabilityByLocationEnabled } from "@/lib/autoscuole/location-availability";
import { UnderlineTabs } from "@/components/ui/underline-tabs";
import { NameAvatar } from "@/components/ui/name-avatar";
import { ExpandingSearch } from "@/components/ui/expanding-search";
import { useInstructorPhotoUrl } from "@/components/ui/user-photo";
import { nextAbsenceLabel, useInstructorsOverview } from "@/components/pages/Autoscuole/instructors-v2/overview";
import { WeekEditor } from "@/components/pages/Autoscuole/instructors-v2/WeekEditor";
import { SpecialDays } from "@/components/pages/Autoscuole/instructors-v2/SpecialDays";
import { AbsenceTab } from "@/components/pages/Autoscuole/instructors-v2/AbsenceTab";
import { IcoChevL, IcoChevR, IcoPlus, PrimaryButton, weekSummary } from "@/components/pages/Autoscuole/instructors-v2/shared";

// ── Types ──────────────────────────────────────────────────────────────────────

export type InstructorDetail = {
  id: string;
  name: string;
  status: string;
  autonomousMode?: boolean;
  settings?: unknown;
  color?: string | null;
  inviteCode?: string | null;
  _count?: { assignedStudents: number };
};

/** `locationId` (REG-705c): luogo della fascia, assente = tutti i luoghi. */
type Range = { startMinutes: number; endMinutes: number; locationId?: string | null };

export type WeeklyAvailability = {
  daysOfWeek: number[];
  startMinutes: number;
  endMinutes: number;
  ranges?: Range[];
  /** Orari indipendenti per giorno ({ "1": [...] }, 0=Dom..6=Sab). Quando c'è vince sui campi piatti. */
  rangesByDay?: Record<string, Range[]>;
};


type StudentEntry = {
  id: string;
  firstName: string;
  lastName: string;
  assignedInstructorId: string | null;
  licenseCategory?: string | null;
  transmission?: string | null;
};

// ── Costanti ───────────────────────────────────────────────────────────────────

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
const DAY_LABELS: Record<number, string> = { 1: "Lun", 2: "Mar", 3: "Mer", 4: "Gio", 5: "Ven", 6: "Sab", 0: "Dom" };

const LBL = "mb-3 text-base text-[#222222]";

// ── Helpers ────────────────────────────────────────────────────────────────────

const pad2 = (n: number) => String(n).padStart(2, "0");
const mmToLabel = (m: number) => `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
const weeklySummary = (w: WeeklyAvailability | null | undefined) => weekSummary(w);

// ── Atomi UI ───────────────────────────────────────────────────────────────────

function BlueChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        // UI v2: casella quadrata col raggio unico, scelta = filo nero 1,5px (come Visualizzazione).
        "h-10 min-w-[52px] cursor-pointer rounded-[var(--radius)] bg-white px-3 text-[14px] transition-[box-shadow,color] duration-200 ease-out",
        active
          ? "text-[#222222] shadow-[inset_0_0_0_1.5px_#222222]"
          : "text-[#929292] shadow-[inset_0_0_0_1px_#dddddd] hover:text-[#222222] hover:shadow-[inset_0_0_0_1px_#b0b0b0]",
      )}
    >
      {children}
    </button>
  );
}

/** UI v2: lo stesso segmentato trascinabile di tutta la web app. */
function Seg<T extends string>({
  options,
  value,
  onChange,
  small,
}: {
  options: Array<{ v: T; l: string }>;
  value: T;
  onChange: (v: T) => void;
  small?: boolean;
}) {
  return (
    <SegmentedControl
      value={value}
      onChange={onChange}
      options={options.map((o) => ({ value: o.v, label: o.l }))}
      size={small ? "sm" : "default"}
      className="shrink-0"
    />
  );
}

function OptField<T extends string>({
  value,
  onChange,
  options,
  placeholder,
}: {
  value: T | "";
  onChange: (v: T) => void;
  options: Array<{ v: T; l: string }>;
  placeholder?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger className={PROTO_SELECT_TRIGGER}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.v} value={o.v}>{o.l}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Riga flat: titolo + descrizione a sinistra, controllo a destra. */
function Row({
  title,
  description,
  control,
  border,
}: {
  title: string;
  description?: string;
  control: React.ReactNode;
  border?: boolean;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-6 py-5", border && "border-t border-[#ebebeb]")}>
      <div className="min-w-0 flex-1">
        <div className="text-base text-[#222222]">{title}</div>
        {description ? (
          <div className="mt-1 max-w-[460px] text-[14px] leading-snug text-[#6a6a6a]">{description}</div>
        ) : null}
      </div>
      {control}
    </div>
  );
}

// ── Props ──────────────────────────────────────────────────────────────────────

interface InstructorsTabProps {
  instructors: InstructorDetail[];
  setInstructors: React.Dispatch<React.SetStateAction<InstructorDetail[]>>;
  instructorWeeklyAvailability: Record<string, WeeklyAvailability>;
  setInstructorWeeklyAvailability: React.Dispatch<React.SetStateAction<Record<string, WeeklyAvailability>>>;
  setInviteInstructorOpen: (open: boolean) => void;
  /** Ricarica gli slot agenda (dopo modifiche a disponibilità/malattia). */
  refreshAgenda: () => void;
  /** Notifica il parent quando si entra/esce dal dettaglio (nasconde il titolo pane). */
  onDetailOpenChange?: (open: boolean) => void;
}

type DetailTab = "disp" | "malattia" | "ferie" | "autonoma" | "codice";

const LIST_COLS = "md:grid-cols-[1.5fr_1.1fr_1fr_24px]";

/** Riga della lista (tavola 1): avatar, nome ed email, settimana tipo, assenze. */
function InstructorRow({
  instructor,
  email,
  week,
  absence,
  onOpen,
}: {
  instructor: InstructorDetail;
  email: string | null | undefined;
  week: { text: string; todo: boolean };
  absence: string;
  onOpen: () => void;
}) {
  const photo = useInstructorPhotoUrl(instructor.id);
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="instructor-row"
      className={cn(
        "grid min-h-[76px] w-full cursor-pointer grid-cols-[1fr_24px] items-center gap-x-4 border-b border-[#ebebeb] py-3 text-left transition-colors duration-150 hover:bg-[#f7f7f7]",
        LIST_COLS,
      )}
    >
      <div className="flex min-w-0 items-center gap-4">
        <NameAvatar name={instructor.name} src={photo} size={44} />
        <div className="min-w-0">
          <div className="truncate text-[16px] font-medium leading-5 text-[#222222]">{instructor.name}</div>
          <div className="mt-0.5 truncate text-[14px] leading-[18px] text-[#6a6a6a] md:hidden">
            <span className={week.todo ? "font-semibold text-[#222222]" : undefined}>{week.text}</span>
            {absence ? ` · ${absence}` : ""}
          </div>
          <div className="mt-0.5 hidden truncate text-[14px] leading-[18px] text-[#6a6a6a] md:block">{email ?? " "}</div>
        </div>
      </div>
      <div className={cn("hidden min-w-0 pr-4 text-[14px] leading-5 tabular-nums md:block", week.todo ? "font-semibold text-[#222222]" : "text-[#6a6a6a]")}>
        {week.text}
      </div>
      <div className="hidden min-w-0 pr-4 text-[14px] leading-5 text-[#6a6a6a] md:block">{absence}</div>
      <span className="justify-self-end text-[#222222]">
        <IcoChevR size={20} />
      </span>
    </button>
  );
}

// ── Componente principale ──────────────────────────────────────────────────────

export default function InstructorsTab({
  instructors,
  setInstructors,
  instructorWeeklyAvailability,
  setInstructorWeeklyAvailability,
  setInviteInstructorOpen,
  refreshAgenda,
  onDetailOpenChange,
}: InstructorsTabProps) {
  const toast = useFeedbackToast();
  const overview = useInstructorsOverview();
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<DetailTab>("disp");
  const [query, setQuery] = React.useState("");

  const selected = instructors.find((i) => i.id === selectedId) ?? null;

  const reloadInstructors = React.useCallback(async () => {
    const res = await getAutoscuolaInstructors();
    if (res.success && res.data) setInstructors(res.data);
  }, [setInstructors]);

  const q = query.trim().toLowerCase();
  const shown = q
    ? instructors.filter((i) => i.name.toLowerCase().includes(q) || (overview?.emails[i.id] ?? "").toLowerCase().includes(q))
    : instructors;

  const weekOf = (i: InstructorDetail) => {
    const publication = ((i.settings ?? {}) as Record<string, unknown>).availabilityMode === "publication";
    if (publication) return { text: "A pubblicazione", todo: false };
    const summary = weeklySummary(instructorWeeklyAvailability[i.id]);
    return summary ? { text: summary, todo: false } : { text: "Orari da impostare", todo: true };
  };

  const open = (id: string) => {
    setSelectedId(id);
    setTab("disp");
    onDetailOpenChange?.(true);
  };
  const back = () => {
    setSelectedId(null);
    onDetailOpenChange?.(false);
  };

  // Il colore istruttore si gestisce nel pannello «Aspetto» delle Impostazioni.
  const TABS = selected
    ? [
        { key: "disp" as const, label: "Disponibilità" },
        { key: "malattia" as const, label: "Malattia" },
        { key: "ferie" as const, label: "Ferie" },
        { key: "autonoma" as const, label: "Gestione autonoma" },
        // Chiave e card QR hanno senso solo per chi gestisce i propri allievi.
        ...(selected.autonomousMode ? [{ key: "codice" as const, label: "Codice" }] : []),
      ]
    : [];
  const activeTab: DetailTab = selected && tab === "codice" && !selected.autonomousMode ? "disp" : tab;

  return (
    <div data-testid="instructors-pane">
      {/* Lista: resta montata sotto il dettaglio, così il ritorno è immediato e la ricerca resta com'era. */}
      <div className={selected ? "hidden" : undefined}>
        <div className="mb-8 flex items-center justify-between gap-4">
          <h2 className="text-[32px] font-semibold leading-9 tracking-[-0.6px] text-[#222222]">Istruttori</h2>
          <div className="flex items-center gap-3">
            <ExpandingSearch value={query} onChange={setQuery} placeholder="Cerca istruttore" width={260} />
            <PrimaryButton onClick={() => setInviteInstructorOpen(true)} testId="add-instructor">
              <IcoPlus size={16} />
              <span className="hidden sm:inline">Aggiungi istruttore</span>
              <span className="sm:hidden">Aggiungi</span>
            </PrimaryButton>
          </div>
        </div>
        <div className={cn("hidden h-11 items-center border-b border-[#ebebeb] text-[14px] text-[#6a6a6a] md:grid", LIST_COLS)}>
          <span>Istruttore</span>
          <span>Settimana tipo</span>
          <span>Assenze</span>
          <span />
        </div>
        {shown.map((instructor) => (
          <InstructorRow
            key={instructor.id}
            instructor={instructor}
            email={overview?.emails[instructor.id]}
            week={weekOf(instructor)}
            absence={nextAbsenceLabel(overview, instructor.id)}
            onOpen={() => open(instructor.id)}
          />
        ))}
        {q && !shown.length ? (
          <div className="py-6 text-[16px] text-[#6a6a6a]">Nessun istruttore per «{query.trim()}».</div>
        ) : null}
      </div>

      {selected ? (
        <InstructorDetailView
          key={selected.id}
          instructor={selected}
          email={overview?.emails[selected.id]}
          tabs={TABS}
          activeTab={activeTab}
          setTab={setTab}
          onBack={back}
        >
          {activeTab === "disp" && (
            <DisponibilitaTab
              instructor={selected}
              weekly={instructorWeeklyAvailability[selected.id] ?? null}
              setInstructorWeeklyAvailability={setInstructorWeeklyAvailability}
              setInstructors={setInstructors}
              refreshAgenda={refreshAgenda}
              toast={toast}
            />
          )}
          {activeTab === "malattia" && <AbsenceTab kind="sick_leave" instructorId={selected.id} refreshAgenda={refreshAgenda} toast={toast} />}
          {activeTab === "ferie" && <AbsenceTab kind="ferie" instructorId={selected.id} refreshAgenda={refreshAgenda} toast={toast} />}
          {activeTab === "codice" && <CodiceTab instructorId={selected.id} />}
          {activeTab === "autonoma" && (
            <AutonomaTab
              instructor={selected}
              instructors={instructors}
              setInstructors={setInstructors}
              reloadInstructors={reloadInstructors}
              toast={toast}
            />
          )}
        </InstructorDetailView>
      ) : null}
    </div>
  );
}

/** Testata della scheda (tavola 2): «‹ Istruttori», avatar 72, nome ed email, schede sottolineate. */
function InstructorDetailView({
  instructor,
  email,
  tabs,
  activeTab,
  setTab,
  onBack,
  children,
}: {
  instructor: InstructorDetail;
  email: string | null | undefined;
  tabs: Array<{ key: DetailTab; label: string }>;
  activeTab: DetailTab;
  setTab: (t: DetailTab) => void;
  onBack: () => void;
  children: React.ReactNode;
}) {
  const photo = useInstructorPhotoUrl(instructor.id);
  return (
    <div data-testid="instructor-detail">
      <button
        type="button"
        onClick={onBack}
        className="-ml-1 mb-6 inline-flex h-8 cursor-pointer select-none items-center gap-1.5 rounded-[8px] px-1 text-[14px] font-semibold text-[#222222] transition-colors hover:bg-[#f7f7f7]"
      >
        <IcoChevL size={16} />
        Istruttori
      </button>
      <div className="mb-8 flex items-center gap-6">
        <NameAvatar name={instructor.name} src={photo} size={72} />
        <div className="min-w-0">
          <h2 className="truncate text-[32px] font-semibold leading-9 tracking-[-0.6px] text-[#222222]">{instructor.name}</h2>
          <div className="mt-1.5 truncate text-[16px] text-[#6a6a6a]">{email ?? " "}</div>
        </div>
      </div>
      <UnderlineTabs size="lg" className="mb-2 -mx-6 px-6 sm:mx-0 sm:px-0" items={tabs} value={activeTab} onChange={setTab} ariaLabel={instructor.name} />
      <div>{children}</div>
    </div>
  );
}

type ToastApi = ReturnType<typeof useFeedbackToast>;

// ═══ TAB DISPONIBILITÀ ═════════════════════════════════════════════════════════

function DisponibilitaTab({
  instructor,
  weekly,
  setInstructorWeeklyAvailability,
  setInstructors,
  refreshAgenda,
  toast,
}: {
  instructor: InstructorDetail;
  weekly: WeeklyAvailability | null;
  setInstructorWeeklyAvailability: React.Dispatch<React.SetStateAction<Record<string, WeeklyAvailability>>>;
  setInstructors: React.Dispatch<React.SetStateAction<InstructorDetail[]>>;
  refreshAgenda: () => void;
  toast: ToastApi;
}) {
  const settings = (instructor.settings ?? {}) as Record<string, unknown>;
  const [mode, setMode] = React.useState<"default" | "publication">(
    settings.availabilityMode === "publication" ? "publication" : "default",
  );

  // REG-705c: luogo delle fasce, solo con «Disponibilità per luogo» accesa
  // (Impostazioni → Sede e luoghi) e almeno due luoghi.
  const [rangeLocations, setRangeLocations] = React.useState<RangeLocationOption[]>([]);
  const [availabilityByLocationStored, setAvailabilityByLocationStored] = React.useState(false);
  React.useEffect(() => {
    let alive = true;
    void Promise.all([getAutoscuolaLocations(), getAutoscuolaSettings()]).then(([locs, set]) => {
      if (!alive) return;
      if (locs.success && Array.isArray(locs.data)) {
        setRangeLocations(
          locs.data.map((l: { id: string; name: string; address?: string | null; isPrecise?: boolean }) => ({
            id: l.id,
            name: l.name,
            address: l.address ?? null,
            isPrecise: Boolean(l.isPrecise),
          })),
        );
      }
      if (set.success && set.data) setAvailabilityByLocationStored(set.data.availabilityByLocation === true);
    });
    return () => {
      alive = false;
    };
  }, []);
  const locationMode = availabilityByLocationEnabled(availabilityByLocationStored, rangeLocations.length);
  const locations = locationMode ? rangeLocations : null;

  // ── chi decide gli orari (predefinita / a pubblicazione) ──
  const saveMode = async (next: "default" | "publication") => {
    if (next === mode) return;
    const prev = mode;
    setMode(next);
    const merged = { ...settings, availabilityMode: next };
    const res = await updateAutoscuolaInstructor({
      instructorId: instructor.id,
      settings: merged as Parameters<typeof updateAutoscuolaInstructor>[0]["settings"],
    });
    if (!res.success) {
      setMode(prev);
      toast.error({ description: res.message ?? "Impossibile cambiare modalità." });
      return;
    }
    setInstructors((list) => list.map((i) => (i.id === instructor.id ? { ...i, settings: merged } : i)));
  };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4 pb-6 pt-8">
        <div className="min-w-0 max-w-[420px]">
          <div className="text-[16px] leading-5 text-[#222222]">Chi decide gli orari</div>
          <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">
            Con «A pubblicazione» l&apos;istruttore pubblica la sua disponibilità settimana per settimana dall&apos;app.
          </div>
        </div>
        <SegmentedControl
          value={mode}
          onChange={(v) => void saveMode(v)}
          options={[
            { value: "default", label: "Predefinita" },
            { value: "publication", label: "A pubblicazione" },
          ]}
        />
      </div>

      <div key={mode} className="animate-[settings-fade_200ms_ease-out]">
        {mode === "publication" ? (
          // In modalità pubblicazione è l'istruttore a compilare le settimane:
          // il titolare vede/gestisce il rail di pubblicazione (editor esistente).
          <InstructorPublicationEditor instructorId={instructor.id} onChanged={refreshAgenda} locations={locations} />
        ) : (
          <>
            <WeekEditor
              instructorId={instructor.id}
              weekly={weekly}
              toast={toast}
              locations={locations}
              onSaved={(next) => {
                setInstructorWeeklyAvailability((prev) => ({ ...prev, [instructor.id]: next as WeeklyAvailability }));
                refreshAgenda();
              }}
              onRemoved={() => {
                setInstructorWeeklyAvailability((prev) => {
                  const next = { ...prev };
                  delete next[instructor.id];
                  return next;
                });
                refreshAgenda();
                toast.success({ description: "Orari rimossi." });
              }}
            />
            <div className="mt-12">
              <SpecialDays instructorId={instructor.id} weekly={weekly} refreshAgenda={refreshAgenda} toast={toast} locations={locations} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}


// ═══ TAB GESTIONE AUTONOMA ═════════════════════════════════════════════════════

type TriState = "default" | "on" | "off";
const triOf = (v: unknown): TriState => (typeof v === "boolean" ? (v ? "on" : "off") : "default");
const triToBool = (v: TriState): boolean | undefined => (v === "default" ? undefined : v === "on");

/** Le righe che, accese, hanno altro da scegliere sotto (le altre non lasciano spazio vuoto). */
const GOV_DETAIL_KEYS = new Set(["cutoff", "limite", "notifiche", "fascia"]);
const GOV_ROWS: Array<{ key: string; settingKey: string; title: string; sub: string }> = [
  { key: "scambio", settingKey: "swapEnabled", title: "Scambio guide", sub: "Scambio o spostamento di guide tra slot" },
  { key: "annullamento", settingKey: "studentCancellationEnabled", title: "Annullamento guide allievi", sub: "Gli allievi possono annullare le guide" },
  { key: "cutoff", settingKey: "bookingCutoffEnabled", title: "Cutoff prenotazione", sub: "Termine minimo per prenotare o annullare" },
  { key: "limite", settingKey: "weeklyBookingLimitEnabled", title: "Limite settimanale", sub: "Tetto massimo di guide a settimana" },
  { key: "notifiche", settingKey: "emptySlotNotificationEnabled", title: "Notifiche slot vuoti", sub: "Avvisa quando restano slot liberi" },
  { key: "fascia", settingKey: "restrictedTimeRangeEnabled", title: "Fascia oraria ristretta", sub: "Restringe la fascia oraria prenotabile" },
  { key: "assenza", settingKey: "weeklyAbsenceEnabled", title: "Assenza settimanale allievi", sub: "Gestione assenza settimanale lato allievi" },
];

const NOTIF_TIMES = ["08:00", "10:00", "12:00", "14:00", "16:00", "18:00", "20:00"];

// REG-426 + prenotazione «solo eccezioni»: opzioni a livello cluster (include
// l'ereditarietà dall'autoscuola) e i tre bucket di percorso patente.
// Sotto: appBookingActors (+ByPath) e studentBookingExceptions (+ByPath).
const CLUSTER_ACTOR_OPTIONS: Array<{ v: string; l: string }> = [
  { v: "default", l: "Default autoscuola" },
  { v: "students", l: "Attiva · solo allievi" },
  { v: "both", l: "Attiva · anche istruttori" },
  { v: "exceptions", l: "Solo eccezioni" },
  { v: "closed", l: "Disattiva" },
];
// Gruppi salvati prima delle eccezioni: «Solo istruttori» senza eccezioni proprie.
const CLUSTER_INHERIT_EXCEPTIONS_OPTION = { v: "instructors", l: "Eccezioni dell'autoscuola" };

// Didascalie dal modulo patenti: era la terza copia a mano della stessa lista
// (le altre due in BookingsTab e in license.ts), e una patente nuova le avrebbe
// lasciate a mentire tutte e tre in modo diverso.
const CLUSTER_PATH_BUCKETS = LICENSE_PATH_BUCKET_KEYS.map((key) => ({
  key,
  label: LICENSE_PATH_BUCKET_LABELS[key],
  cats: LICENSE_PATH_BUCKET_CATEGORIES[key],
}));

type ClusterBucket = (typeof LICENSE_PATH_BUCKET_KEYS)[number];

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

/** "Chi prenota" del cluster: un solo controllo. Il dropdown ha una voce
 * "Differenzia per percorso…" che, quando scelta, espande il pannello con le
 * righe moto/auto/professionali. Ogni riga può ereditare («Default autoscuola»)
 * o forzare un valore; con «Solo eccezioni» si aprono le eccezioni del gruppo. */
function ClusterBookingActorsField({
  settings,
  saveMany,
}: {
  settings: Record<string, unknown>;
  saveMany: (patch: Record<string, unknown>) => void;
}) {
  const byPath = (settings.appBookingActorsByPath ?? {}) as Partial<Record<ClusterBucket, string>>;
  const exByPath = parseStudentBookingExceptionsByPath(settings.studentBookingExceptionsByPath);
  const clusterEx = parseStudentBookingExceptions(settings.studentBookingExceptions);
  const clusterDefault = clusterOptionValue(settings.appBookingActors as string | undefined, clusterEx);
  const hasOverrides = Boolean(byPath.moto || byPath.auto || byPath.pro);
  const [perPathMode, setPerPathMode] = React.useState(hasOverrides);
  // Se gli override arrivano dal server dopo il mount, apri il pannello.
  React.useEffect(() => {
    if (hasOverrides) setPerPathMode(true);
  }, [hasOverrides]);

  const clean = <T,>(next: Partial<Record<ClusterBucket, T | undefined>>) => {
    const out: Partial<Record<ClusterBucket, T>> = {};
    for (const key of LICENSE_PATH_BUCKET_KEYS) {
      if (next[key]) out[key] = next[key]!;
    }
    return Object.keys(out).length ? out : undefined;
  };

  const optionsFor = (value: string) =>
    value === "instructors" ? [...CLUSTER_ACTOR_OPTIONS, CLUSTER_INHERIT_EXCEPTIONS_OPTION] : CLUSTER_ACTOR_OPTIONS;

  return (
    <div className="border-t border-[#f0f0f0] py-5">
      <div className="text-base text-[#222222]">Prenotazione degli allievi dall&apos;app</div>
      <div className="mt-4 w-[260px]">
        <OptField
          value={perPathMode ? "per_path" : clusterDefault}
          onChange={(v) => {
            if (v === "per_path") {
              // Entra in modalità differenzia: porta il default corrente nelle
              // 3 righe (se concreto) e azzera il default cluster, così le righe
              // «Default autoscuola» ereditano davvero dall'autoscuola.
              setPerPathMode(true);
              const actors = settings.appBookingActors as string | undefined;
              if (actors) {
                saveMany({
                  appBookingActors: undefined,
                  studentBookingExceptions: undefined,
                  appBookingActorsByPath: { moto: actors, auto: actors, pro: actors },
                  studentBookingExceptionsByPath: clusterEx
                    ? { moto: clusterEx, auto: clusterEx, pro: clusterEx }
                    : undefined,
                });
              }
            } else {
              setPerPathMode(false);
              const next = clusterOptionToSettings(v, clusterEx);
              saveMany({
                appBookingActors: next.actors,
                studentBookingExceptions: next.ex,
                appBookingActorsByPath: undefined,
                studentBookingExceptionsByPath: undefined,
              });
            }
          }}
          options={[...optionsFor(clusterDefault), { v: "per_path", l: "Differenzia per percorso…" }]}
        />
      </div>
      <AnimatePresence initial={false}>
        {!perPathMode && clusterDefault === "exceptions" && clusterEx ? (
          <motion.div
            key="cluster-exceptions"
            initial={{ height: 0, opacity: 0, overflow: "hidden" }}
            animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
            exit={{ height: 0, opacity: 0, overflow: "hidden" }}
            transition={{ duration: 0.24, ease: [0.25, 0.1, 0.25, 1] }}
          >
            <ExceptionsList
              value={clusterEx}
              onChange={(nextEx) => saveMany({ studentBookingExceptions: nextEx })}
            />
          </motion.div>
        ) : null}
        {perPathMode && (
          <motion.div
            key="cluster-per-path"
            initial={{ height: 0, opacity: 0, overflow: "hidden" }}
            animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
            exit={{ height: 0, opacity: 0, overflow: "hidden" }}
            transition={{ duration: 0.24, ease: [0.25, 0.1, 0.25, 1] }}
          >
            <div className="mt-3 rounded-[var(--radius)] border border-[#e2e2e2] bg-white">
              {CLUSTER_PATH_BUCKETS.map((bucket, i) => {
                const bucketEx = exByPath[bucket.key];
                const value = clusterOptionValue(byPath[bucket.key], bucketEx);
                return (
                  <div key={bucket.key} className={cn(i > 0 && "border-t border-[#f0f0f0]")}>
                    <div className="flex items-center justify-between gap-4 px-4 py-3">
                      <div className="min-w-0">
                        <div className="text-[14px] font-medium text-[#222222]">{bucket.label}</div>
                        <div className="mt-0.5 text-[13px] font-normal text-[#6a6a6a]">{bucket.cats}</div>
                      </div>
                      <div className="w-[210px] shrink-0">
                        <OptField
                          value={value}
                          onChange={(v) => {
                            const next = clusterOptionToSettings(v, bucketEx);
                            saveMany({
                              appBookingActorsByPath: clean({ ...byPath, [bucket.key]: next.actors }),
                              studentBookingExceptionsByPath: clean({ ...exByPath, [bucket.key]: next.ex }),
                            });
                          }}
                          options={optionsFor(value)}
                        />
                      </div>
                    </div>
                    <AnimatePresence initial={false}>
                      {value === "exceptions" && bucketEx ? (
                        <motion.div
                          key="bucket-exceptions"
                          initial={{ height: 0, opacity: 0, overflow: "hidden" }}
                          animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
                          exit={{ height: 0, opacity: 0, overflow: "hidden" }}
                          transition={{ duration: 0.22, ease: [0.25, 0.1, 0.25, 1] }}
                          className="border-t border-[#f0f0f0] pb-2"
                        >
                          <ExceptionsList
                            compact
                            value={bucketEx}
                            onChange={(nextEx) =>
                              saveMany({ studentBookingExceptionsByPath: clean({ ...exByPath, [bucket.key]: nextEx }) })
                            }
                          />
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
            <div className="mt-2 text-sm font-normal leading-[1.45] text-[#6a6a6a]">
              «Default autoscuola» eredita, per quel percorso, il valore impostato dall&apos;autoscuola.
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function AutonomaTab({
  instructor,
  instructors,
  setInstructors,
  reloadInstructors,
  toast,
}: {
  instructor: InstructorDetail;
  instructors: InstructorDetail[];
  setInstructors: React.Dispatch<React.SetStateAction<InstructorDetail[]>>;
  reloadInstructors: () => Promise<void>;
  toast: ToastApi;
}) {
  // Draft locale dei settings (il backend RIMPIAZZA il JSON: si salva sempre l'oggetto intero)
  const [settings, setSettings] = React.useState<Record<string, unknown>>(
    () => ({ ...((instructor.settings ?? {}) as Record<string, unknown>) }),
  );
  const [autonomous, setAutonomous] = React.useState(instructor.autonomousMode ?? false);
  const [students, setStudents] = React.useState<StudentEntry[]>([]);
  const [assignedIds, setAssignedIds] = React.useState<string[]>([]);
  const [studentsLoaded, setStudentsLoaded] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [parcoOpen, setParcoOpen] = React.useState(false);
  // REG-840: il limite del gruppo si conta nell'unità dell'autoscuola
  // («Le guide si contano», Generali): un solo campo, quello giusto.
  const [countUnit, setCountUnit] = React.useState<"lessons" | "minutes">("lessons");
  React.useEffect(() => {
    let alive = true;
    void getAutoscuolaSettings().then((res) => {
      if (alive && res.success && res.data) setCountUnit(res.data.lessonCreditUnit);
    });
    return () => {
      alive = false;
    };
  }, []);

  React.useEffect(() => {
    let active = true;
    getAutoscuolaStudentsWithProgress().then((res) => {
      if (!active || !res.success || !res.data) return;
      const list = res.data.map((s) => ({
        id: s.id,
        firstName: s.firstName,
        lastName: s.lastName,
        assignedInstructorId: (s as Record<string, unknown>).assignedInstructorId as string | null,
        licenseCategory: s.licenseCategory ?? null,
        transmission: s.transmission ?? null,
      }));
      setStudents(list);
      setAssignedIds(list.filter((s) => s.assignedInstructorId === instructor.id).map((s) => s.id));
      setStudentsLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [instructor.id]);

  /** Persiste l'istruttore (settings SEMPRE completi). Rollback su errore. */
  const persist = async (
    patch: { settings?: Record<string, unknown>; autonomousMode?: boolean; assignStudentIds?: string[] },
    rollback: () => void,
  ) => {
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
      return;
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
  };

  const saveSetting = (key: string, value: unknown) => {
    const prev = settings;
    const next = { ...settings };
    if (value === undefined) delete next[key];
    else next[key] = value;
    setSettings(next);
    void persist({ settings: next }, () => setSettings(prev));
  };

  /** Salva più chiavi in un colpo solo (il JSON settings viene rimpiazzato
   * intero: due saveSetting in sequenza si sovrascriverebbero). */
  const saveMany = (patch: Record<string, unknown>) => {
    const prev = settings;
    const next = { ...settings };
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete next[key];
      else next[key] = value;
    }
    setSettings(next);
    void persist({ settings: next }, () => setSettings(prev));
  };

  const saveTri = (settingKey: string, v: TriState) => saveSetting(settingKey, triToBool(v));

  const toggleAutonomous = () => {
    const prev = autonomous;
    const next = !prev;
    setAutonomous(next);
    void persist({ autonomousMode: next, settings }, () => setAutonomous(prev));
  };

  const toggleStudent = (id: string) => {
    const prev = assignedIds;
    const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    setAssignedIds(next);
    void persist({ assignStudentIds: next }, () => setAssignedIds(prev));
  };

  const durations = Array.isArray(settings.bookingSlotDurations)
    ? (settings.bookingSlotDurations as number[])
    : [30, 60];
  const toggleDuration = (d: number) => {
    const next = durations.includes(d) ? durations.filter((x) => x !== d) : [...durations, d].sort((a, b) => a - b);
    if (!next.length) {
      toast.error({ description: "Seleziona almeno una durata." });
      return;
    }
    saveSetting("bookingSlotDurations", next);
  };

  const notifTimes = Array.isArray(settings.emptySlotNotificationTimes)
    ? (settings.emptySlotNotificationTimes as string[])
    : [];

  const filteredStudents = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = q ? students.filter((s) => `${s.firstName} ${s.lastName}`.toLowerCase().includes(q)) : students;
    return [...base].sort((a, b) => {
      const aa = assignedIds.includes(a.id) ? 0 : 1;
      const bb = assignedIds.includes(b.id) ? 0 : 1;
      if (aa !== bb) return aa - bb;
      return `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`);
    });
  }, [students, query, assignedIds]);

  return (
    <div>
      {/* Orario di lavoro */}
      <div className={LBL}>Orario di lavoro</div>
      <div className="mb-2 flex items-center gap-2.5">
        <TimePickerInput
          value={(settings.workingHoursStart as string) ?? null}
          onChange={(v) => saveSetting("workingHoursStart", v)}
          minTime="06:00"
          maxTime="23:00"
          placeholder="Non impostato"
          onClear={() => saveSetting("workingHoursStart", undefined)}
          clearLabel="Non impostato"
          className="h-12 min-w-0 flex-1 justify-between"
        />
        <span className="text-[13px] text-[#999999]">–</span>
        <TimePickerInput
          value={(settings.workingHoursEnd as string) ?? null}
          onChange={(v) => saveSetting("workingHoursEnd", v)}
          minTime="06:00"
          maxTime="24:00"
          placeholder="Non impostato"
          onClear={() => saveSetting("workingHoursEnd", undefined)}
          clearLabel="Non impostato"
          className="h-12 min-w-0 flex-1 justify-between"
        />
      </div>
      <div className="mb-[22px] text-sm font-normal leading-[1.45] text-[#6a6a6a]">
        Definisci la fascia lavorativa per identificare le ore extra.
      </div>

      {/* Modalità autonoma */}
      <Row
        border
        title="Modalità autonoma"
        description="L'istruttore gestisce i propri allievi e impostazioni."
        control={<InlineToggle checked={autonomous} onChange={toggleAutonomous} size="lg" />}
      />

      {autonomous && (
        <div>
          {/* Durata guide */}
          <div className="border-t border-[#f0f0f0] py-5">
            <div className="text-base text-[#222222]">Durata guide</div>
            <div className="mt-0.5 text-[14px] font-normal text-[#6a6a6a]">Durate proponibili per le guide</div>
            <div className="mt-4 flex flex-wrap gap-2">
              {[30, 45, 60, 90, 120].map((d) => (
                <BlueChip key={d} active={durations.includes(d)} onClick={() => toggleDuration(d)}>
                  {d} min
                </BlueChip>
              ))}
            </div>
          </div>

          <Row
            border
            title="Solo orari tondi"
            description="Gli slot partono solo a ore intere (es. 16:00, 17:00)."
            control={
              <InlineToggle
                checked={settings.roundedHoursOnly === true}
                onChange={() => saveSetting("roundedHoursOnly", settings.roundedHoursOnly !== true)}
                size="lg"
              />
            }
          />

          {/* Governance */}
          <div className={cn(LBL, "mt-[22px]")}>Governance prenotazione</div>
          <div className="mb-4 flex gap-2.5 rounded-[var(--radius)] bg-[#f6f7f9] px-[15px] py-[13px]">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="mt-px shrink-0">
              <circle cx="8" cy="8" r="6.5" stroke="#8a8a8a" strokeWidth="1.4" />
              <path d="M8 7.2v3.6" stroke="#8a8a8a" strokeWidth="1.4" strokeLinecap="round" />
              <circle cx="8" cy="5" r="0.9" fill="#8a8a8a" />
            </svg>
            <div className="text-[13px] font-normal leading-normal text-[#6a6a6a]">
              Le opzioni impostate su <b className="font-normal text-[#222222]">Autoscuola</b> (o{" "}
              <b className="font-normal text-[#222222]">Default autoscuola</b>) ereditano l&apos;impostazione definita
              dall&apos;autoscuola.
            </div>
          </div>

          {/* Chi prenota (REG-426: default cluster + differenzia per percorso) */}
          <ClusterBookingActorsField settings={settings} saveMany={saveMany} />

          {/* Modalità prenotazione */}
          <div className="border-t border-[#f0f0f0] py-5">
            <div className="text-base text-[#222222]">Modalità prenotazione</div>
            <div className="mt-4">
              <OptField
                value={(settings.instructorBookingMode as string) ?? "default"}
                onChange={(v) => saveSetting("instructorBookingMode", v === "default" ? undefined : v)}
                options={[
                  { v: "default", l: "Default autoscuola" },
                  { v: "manual_full", l: "Manuale totale" },
                  { v: "manual_engine", l: "Manuale + motore annullamenti" },
                ]}
              />
            </div>
          </div>

          {/* Righe governance con segmented Autoscuola/Sì/No */}
          {GOV_ROWS.map((g) => {
            const tri = triOf(settings[g.settingKey]);
            return (
              <div key={g.key} className="border-t border-[#f0f0f0]">
                <div className="flex items-center gap-3.5 py-[18px]">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-[#222222]">{g.title}</div>
                    <div className="mt-0.5 text-sm font-normal leading-[1.45] text-[#6a6a6a]">{g.sub}</div>
                  </div>
                  <Seg
                    small
                    options={[
                      { v: "default", l: "Autoscuola" },
                      { v: "on", l: "Sì" },
                      { v: "off", l: "No" },
                    ]}
                    value={tri}
                    onChange={(v) => saveTri(g.settingKey, v)}
                  />
                </div>
                {tri === "on" && GOV_DETAIL_KEYS.has(g.key) && (
                  <div className="-mt-0.5 pb-[18px] pt-1">
                    {g.key === "cutoff" && (
                      <div>
                        <div className={LBL}>Orario limite</div>
                        <TimePickerInput
                          value={(settings.bookingCutoffTime as string) ?? null}
                          onChange={(v) => saveSetting("bookingCutoffTime", v)}
                          minTime="12:00"
                          maxTime="22:00"
                          minuteStep={30}
                          placeholder="Default autoscuola"
                          onClear={() => saveSetting("bookingCutoffTime", undefined)}
                          clearLabel="Default autoscuola"
                          className="h-12 w-full justify-between"
                        />
                      </div>
                    )}
                    {g.key === "limite" && (
                      <>
                        {/* REG-782: il limite del gruppo, a guide o a ore. REG-840: si conta
                            nell'unità dell'autoscuola, i due valori restano salvati. */}
                        {countUnit === "lessons" ? (
                        <div>
                          <div className={LBL}>Max guide a settimana</div>
                          <input
                            type="number"
                            min={1}
                            max={50}
                            placeholder="es. 10"
                            className={PROTO_INPUT}
                            defaultValue={typeof settings.weeklyBookingLimit === "number" ? settings.weeklyBookingLimit : ""}
                            onBlur={(e) =>
                              saveSetting(
                                "weeklyBookingLimit",
                                e.target.value ? Math.max(1, Math.min(50, Number(e.target.value))) : undefined,
                              )
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                            }}
                          />
                        </div>
                        ) : (
                        <div>
                          <div className={LBL}>Max ore a settimana</div>
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="es. 4,5"
                            className={PROTO_INPUT}
                            defaultValue={
                              typeof settings.weeklyBookingLimitMinutes === "number"
                                ? minutesToHoursInput(settings.weeklyBookingLimitMinutes)
                                : ""
                            }
                            onBlur={(e) => {
                              const minutes = e.target.value ? parseHoursInput(e.target.value) : null;
                              saveSetting(
                                "weeklyBookingLimitMinutes",
                                minutes === null
                                  ? undefined
                                  : Math.max(WEEKLY_LIMIT_MINUTES_MIN, Math.min(WEEKLY_LIMIT_MINUTES_MAX, minutes)),
                              );
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                            }}
                          />
                        </div>
                        )}
                      </>
                    )}
                    {g.key === "notifiche" && (
                      <>
                        <div>
                          <div className={LBL}>Orari notifica</div>
                          <div className="flex flex-wrap gap-2">
                            {NOTIF_TIMES.map((t) => (
                              <BlueChip
                                key={t}
                                active={notifTimes.includes(t)}
                                onClick={() =>
                                  saveSetting(
                                    "emptySlotNotificationTimes",
                                    notifTimes.includes(t)
                                      ? notifTimes.filter((x) => x !== t)
                                      : [...notifTimes, t].sort(),
                                  )
                                }
                              >
                                {t}
                              </BlueChip>
                            ))}
                          </div>
                        </div>
                      </>
                    )}
                    {g.key === "fascia" && (
                      <div className="flex gap-3">
                        <div className="flex-1">
                          <div className={LBL}>Inizio fascia</div>
                          <TimePickerInput
                            value={(settings.restrictedTimeRangeStart as string) ?? null}
                            onChange={(v) => saveSetting("restrictedTimeRangeStart", v)}
                            minTime="06:00"
                            maxTime="14:00"
                            minuteStep={30}
                            placeholder="Default autoscuola"
                            onClear={() => saveSetting("restrictedTimeRangeStart", undefined)}
                            clearLabel="Default autoscuola"
                            className="h-12 w-full justify-between"
                          />
                        </div>
                        <div className="flex-1">
                          <div className={LBL}>Fine fascia</div>
                          <TimePickerInput
                            value={(settings.restrictedTimeRangeEnd as string) ?? null}
                            onChange={(v) => saveSetting("restrictedTimeRangeEnd", v)}
                            minTime="09:00"
                            maxTime="16:00"
                            minuteStep={30}
                            placeholder="Default autoscuola"
                            onClear={() => saveSetting("restrictedTimeRangeEnd", undefined)}
                            clearLabel="Default autoscuola"
                            className="h-12 w-full justify-between"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Allievi assegnati */}
          <div className="border-t border-[#f0f0f0] py-5">
            <div className="text-base text-[#222222]">
              Allievi assegnati ({assignedIds.length})
            </div>
            <div className="mt-0.5 text-[14px] font-normal text-[#6a6a6a]">
              Assegna gli allievi gestiti da questo istruttore.
            </div>
            <div className="mt-3.5">
              <div className="relative mb-2.5">
                <input
                  placeholder="Cerca allievo…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className={cn(PROTO_INPUT, "pl-[38px]")}
                />
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" className="absolute left-[13px] top-1/2 -translate-y-1/2">
                  <circle cx="7" cy="7" r="5" stroke="#aaaaaa" strokeWidth="1.5" />
                  <path d="M11 11l3 3" stroke="#aaaaaa" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </div>
              <div className="flex max-h-[230px] flex-col overflow-y-auto rounded-[var(--radius)] border border-[#eeeeee]">
                {!studentsLoaded ? (
                  <div className="flex items-center justify-center p-4">
                    <Loader2 className="size-4 animate-spin text-[#929292]" />
                  </div>
                ) : !filteredStudents.length ? (
                  <div className="p-4 text-center text-[13px] text-[#aaaaaa]">Nessun allievo trovato</div>
                ) : (
                  filteredStudents.map((s, i) => {
                    const on = assignedIds.includes(s.id);
                    const other =
                      !on && s.assignedInstructorId && s.assignedInstructorId !== instructor.id
                        ? instructors.find((x) => x.id === s.assignedInstructorId)?.name
                        : null;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => toggleStudent(s.id)}
                        className={cn(
                          "flex cursor-pointer items-center gap-3 px-3.5 py-[11px] text-left",
                          i < filteredStudents.length - 1 && "border-b border-[#f4f4f4]",
                          on ? "bg-[#f7f7f7]" : "bg-white hover:bg-[#fafafa]",
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-5 shrink-0 items-center justify-center rounded-md border-[1.5px]",
                            on ? "border-navy-900 bg-navy-900" : "border-[#d5d5d5] bg-white",
                          )}
                        >
                          {on && <Check className="size-3 text-white" strokeWidth={2.4} />}
                        </span>
                        <span className="flex-1 truncate text-[15px] text-[#222222]">
                          {s.firstName} {s.lastName}
                        </span>
                        {other ? (
                          <span className="shrink-0 text-[14px] text-[#6a6a6a]">
                            {other}
                          </span>
                        ) : s.licenseCategory ? (
                          <span className="shrink-0 text-[14px] text-[#6a6a6a]">
                            {licenseCategoryShort(s.licenseCategory)}
                          </span>
                        ) : null}
                      </button>
                    );
                  })
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                size="bare"
                onClick={() => setParcoOpen(true)}
                className="mt-2.5 w-full gap-2 px-3 py-[11px] text-[13.5px]"
              >
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <circle cx="4.5" cy="4.5" r="2.2" stroke="currentColor" strokeWidth="1.3" />
                  <circle cx="11.5" cy="4.5" r="2.2" stroke="currentColor" strokeWidth="1.3" />
                  <circle cx="8" cy="10.5" r="2.2" stroke="currentColor" strokeWidth="1.3" />
                </svg>
                Apri Parco Allievi
              </Button>
            </div>
          </div>
        </div>
      )}
      {parcoOpen && (
        <ParcoAllievi
          students={students}
          assignedIds={assignedIds}
          onToggle={toggleStudent}
          onClose={() => setParcoOpen(false)}
        />
      )}
    </div>
  );
}

// ═══ PARCO ALLIEVI — overlay fisheye a bolle esagonali ═════════════════════════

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
                    <span className="shrink-0 text-[14px] text-[#6a6a6a]">
                      {licenseCategoryShort(s.licenseCategory)}
                    </span>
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

"use client";

import { readSettings } from "@/lib/autoscuole/settings-read";
import { rememberShape } from "@/lib/ui/shape-memory";
import React from "react";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import {
  updateAutoscuolaInstructor,
} from "@/lib/actions/autoscuole.actions";
import { InstructorPublicationEditor } from "@/components/pages/Autoscuole/InstructorPublicationEditor";
import { groupDaysByRanges, scheduleFromWeekly } from "@/lib/autoscuole/weekly-schedule";
import { cn } from "@/lib/utils";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { CodiceTab } from "@/components/pages/Autoscuole/instructor-qr/CodiceTab";
import { type RangeLocationOption } from "@/components/pages/Autoscuole/locations/RangeLocationSelect";
import { availabilityByLocationEnabled } from "@/lib/autoscuole/location-availability";
import { UnderlineTabs } from "@/components/ui/underline-tabs";
import { NameAvatar } from "@/components/ui/name-avatar";
import { ExpandingSearch } from "@/components/ui/expanding-search";
import { useInstructorPhotoUrl } from "@/components/ui/user-photo";
import { nextAbsenceLabel, refreshInstructorsOverview, useInstructorsOverview } from "@/components/pages/Autoscuole/instructors-v2/overview";
import { WeekEditor } from "@/components/pages/Autoscuole/instructors-v2/WeekEditor";
import { SpecialDays } from "@/components/pages/Autoscuole/instructors-v2/SpecialDays";
import { AbsenceTab } from "@/components/pages/Autoscuole/instructors-v2/AbsenceTab";
import { CreateInstructorPanel } from "@/components/pages/Autoscuole/instructors-v2/CreatePanels";
import { AutonomaTab } from "@/components/pages/Autoscuole/instructors-v2/AutonomaTab";
import { IcoChevR, IcoPlus, PrimaryButton, revealWeekEditor, weekSummary } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { LeadCard, LeadRow } from "@/components/ui/v2";
import { useIsDesktop } from "@/lib/ui/use-is-desktop";
import { BackGlyph } from "@/components/ui/v2/close-glyph";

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

// ── Costanti ───────────────────────────────────────────────────────────────────

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
const DAY_LABELS: Record<number, string> = { 1: "Lun", 2: "Mar", 3: "Mer", 4: "Gio", 5: "Ven", 6: "Sab", 0: "Dom" };

// ── Helpers ────────────────────────────────────────────────────────────────────

const pad2 = (n: number) => String(n).padStart(2, "0");
const mmToLabel = (m: number) => `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
const weeklySummary = (w: WeeklyAvailability | null | undefined) => weekSummary(w);

// ── Props ──────────────────────────────────────────────────────────────────────

interface InstructorsTabProps {
  instructors: InstructorDetail[];
  setInstructors: React.Dispatch<React.SetStateAction<InstructorDetail[]>>;
  instructorWeeklyAvailability: Record<string, WeeklyAvailability>;
  setInstructorWeeklyAvailability: React.Dispatch<React.SetStateAction<Record<string, WeeklyAvailability>>>;
  /** Ricarica gli slot agenda (dopo modifiche a disponibilità/malattia). */
  refreshAgenda: () => void;
  /** Notifica il parent quando si entra/esce dal dettaglio (nasconde il titolo pane). */
  onDetailOpenChange?: (open: boolean) => void;
}

type DetailTab = "disp" | "malattia" | "ferie" | "autonoma" | "codice";


/** Riga della lista: avatar, nome, sotto settimana tipo e assenza (l’email sta nella scheda). */
function InstructorRow({
  instructor,
  week,
  absence,
  onOpen,
  current,
}: {
  instructor: InstructorDetail;
  week: { text: string; todo: boolean };
  absence: string;
  onOpen: () => void;
  current?: boolean;
}) {
  const photo = useInstructorPhotoUrl(instructor.id);
  return (
    // Riga dell'elenco del mobile: volto 48, nome, sotto settimana e assenze; niente fili né colonne.
    <button
      type="button"
      onClick={onOpen}
      data-testid="instructor-row"
      aria-current={current || undefined}
      className={cn(
        "-mx-3 flex min-h-[76px] w-[calc(100%+24px)] cursor-pointer items-center gap-4 rounded-[14px] px-3 py-3.5 text-left transition-colors duration-150 ease-v2 hover:bg-tile active:scale-[0.995]",
        current && "bg-tile",
      )}
    >
      <NameAvatar name={instructor.name} src={photo} instructorId={instructor.id} size={48} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[16px] leading-5 text-ink">{instructor.name}</div>
        <div className="mt-0.5 truncate text-[14px] leading-[18px] text-ink-2">
          <span className={week.todo ? "text-ink" : undefined}>{week.text}</span>
          {absence ? ` · ${absence}` : ""}
        </div>
      </div>
      <span className="text-ink-2 lg:hidden">
        <IcoChevR size={20} />
      </span>
    </button>
  );
}

/** Vero se all'istruttore mancano gli orari (stessa regola di `weekOf`). */
function weekOfPlain(i: InstructorDetail, weekly: Record<string, WeeklyAvailability>) {
  const publication = ((i.settings ?? {}) as Record<string, unknown>).availabilityMode === "publication";
  return !publication && !weeklySummary(weekly[i.id]);
}

// ── Componente principale ──────────────────────────────────────────────────────

export default function InstructorsTab({
  instructors,
  setInstructors,
  instructorWeeklyAvailability,
  setInstructorWeeklyAvailability,
  refreshAgenda,
  onDetailOpenChange,
}: InstructorsTabProps) {
  const toast = useFeedbackToast();
  const overview = useInstructorsOverview();
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<DetailTab>("disp");
  const [query, setQuery] = React.useState("");
  const [adding, setAdding] = React.useState(false);

  const desktop = useIsDesktop();
  const picked = instructors.find((i) => i.id === selectedId) ?? null;

  const reloadInstructors = React.useCallback(async () => {
    const res = await readSettings("instructors");
    if (res.success && res.data) setInstructors(res.data);
  }, [setInstructors]);

  const q = query.trim().toLowerCase();
  const shown = q
    ? instructors.filter((i) => i.name.toLowerCase().includes(q) || (overview?.emails[i.id] ?? "").toLowerCase().includes(q))
    : instructors;
  // Piano ui/009: sul desktop elenco a sinistra e scheda a destra, sempre una aperta (la prima da sistemare).
  const selected = picked ?? (desktop ? instructors.find((i) => weekOfPlain(i, instructorWeeklyAvailability)) ?? shown[0] ?? null : null);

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
  // Dopo «Aggiungi istruttore» si apre la scheda di chi è appena entrato.
  const knownIds = React.useRef<Set<string>>(new Set());
  knownIds.current = new Set(instructors.map((i) => i.id));
  const afterCreate = async () => {
    const before = knownIds.current;
    const res = await readSettings("instructors");
    if (!res.success || !res.data) return;
    setInstructors(res.data);
    void refreshInstructorsOverview();
    const fresh = (res.data as InstructorDetail[]).find((i) => !before.has(i.id));
    if (fresh) open(fresh.id);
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

  // lo skeleton della prossima apertura avrà le stesse misure
  const missingHours = instructors.some((i) => weekOfPlain(i, instructorWeeklyAvailability));
  React.useEffect(() => {
    if (instructors.length) rememberShape("instructors", { lead: missingHours, n: instructors.length });
  }, [instructors.length, missingHours]);

  return (
    <div data-testid="instructors-pane">
      <CreateInstructorPanel open={adding} onClose={() => setAdding(false)} onCreated={afterCreate} toast={toast} />
      {/* Lista: resta montata sotto il dettaglio, così il ritorno è immediato e la ricerca resta com'era. */}
      <div className={picked ? "hidden lg:block" : "v2-fade"}>
        <div className="mb-6 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-[32px] font-semibold leading-9 tracking-[-0.6px] text-ink">Istruttori</h2>
          </div>
          <div className="flex items-center gap-3">
            <ExpandingSearch value={query} onChange={setQuery} placeholder="Cerca istruttore" width={260} />
            <PrimaryButton onClick={() => setAdding(true)} testId="add-instructor">
              <IcoPlus size={16} />
              <span className="hidden sm:inline">Aggiungi istruttore</span>
              <span className="sm:hidden">Aggiungi</span>
            </PrimaryButton>
          </div>
        </div>
        {!q ? (
          (() => {
            const missing = instructors.filter((i) => weekOf(i).todo);
            return (
              // la protagonista solo se c'è qualcosa da fare: senza istruttori da sistemare, solo righe
              missing.length ? (
              <LeadRow className="mb-8">
                  <LeadCard
                    art="/images/v2/3d/agenda@3x.png"
                    title={missing.length === 1 ? `${missing[0].name} non ha ancora gli orari` : `${missing.length} istruttori senza orari`}
                    sub="Senza la settimana tipo non ricevono prenotazioni"
                    cta="Imposta gli orari"
                    ctaVariant="secondary"
                    onClick={() => open(missing[0].id)}
                    onCta={() => {
                      open(missing[0].id);
                      revealWeekEditor();
                    }}
                  />
              </LeadRow>
              ) : null
            );
          })()
        ) : null}
      </div>
      <div className="lg:grid lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start lg:gap-12">
      <div className={cn(picked ? "hidden lg:block" : "v2-fade", "lg:sticky lg:top-0")}>
        <div className="grid grid-cols-1 gap-x-10 md:grid-cols-2 lg:grid-cols-1">
        {shown.map((instructor) => (
          <InstructorRow
            key={instructor.id}
            instructor={instructor}
            week={weekOf(instructor)}
            absence={nextAbsenceLabel(overview, instructor.id)}
            onOpen={() => open(instructor.id)}
            current={desktop && selected?.id === instructor.id}
          />
        ))}
        </div>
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
              key={selected.id}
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
    <div data-testid="instructor-detail" className="v2-enter-fast min-w-0 lg:[animation-name:v2-fade]">
      <button
        type="button"
        onClick={onBack}
        className="-ml-1 mb-6 lg:hidden inline-flex h-8 cursor-pointer select-none items-center gap-1.5 rounded-[8px] px-1 text-[14px] font-semibold text-[#222222] transition-colors hover:bg-[#f7f7f7]"
      >
        <BackGlyph />
        Istruttori
      </button>
      <div className="mb-8 flex items-center gap-6">
        <NameAvatar name={instructor.name} src={photo} instructorId={instructor.id} size={72} />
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
    void Promise.all([readSettings("locations"), readSettings("settings")]).then(([locs, set]) => {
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

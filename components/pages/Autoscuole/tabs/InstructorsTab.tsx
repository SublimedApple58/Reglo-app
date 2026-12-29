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
import { LineIcon } from "@/components/ui/line-icon";
import { ProfileDialog, TabsLayer, useAfterZoom, useCloseOnHistory } from "@/components/students-v2/dialog/ProfileDialog";
import d from "@/components/students-v2/dialog/dialog.module.css";
import { NameAvatar } from "@/components/ui/name-avatar";
import { DataBody, DataList, DataRow } from "@/components/ui/v2/data";
import { ExpandingSearch } from "@/components/ui/expanding-search";
import { useInstructorPhotoUrl } from "@/components/ui/user-photo";
import { nextAbsenceLabel, refreshInstructorsOverview, useInstructorsOverview } from "@/components/pages/Autoscuole/instructors-v2/overview";
import { WeekEditor } from "@/components/pages/Autoscuole/instructors-v2/WeekEditor";
import { SpecialDays } from "@/components/pages/Autoscuole/instructors-v2/SpecialDays";
import { AbsenceTab } from "@/components/pages/Autoscuole/instructors-v2/AbsenceTab";
import { CreateInstructorPanel } from "@/components/pages/Autoscuole/instructors-v2/CreatePanels";
import { AutonomaTab } from "@/components/pages/Autoscuole/instructors-v2/AutonomaTab";
import { InstructorDataTab } from "@/components/pages/Autoscuole/instructors-v2/DataTab";
import { IcoPlus, PrimaryButton, weekSummary } from "@/components/pages/Autoscuole/instructors-v2/shared";

// ── Types ──────────────────────────────────────────────────────────────────────

export type InstructorDetail = {
  id: string;
  name: string;
  status: string;
  autonomousMode?: boolean;
  settings?: unknown;
  color?: string | null;
  inviteCode?: string | null;
  firstName?: string | null;
  lastName?: string | null;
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
  /** Piano 014: col Gestionale acceso c'è la scheda «Dati» (nome e cognome per il Portale). */
  gestionaleEnabled?: boolean;
}

type DetailTab = "disp" | "malattia" | "ferie" | "autonoma" | "codice" | "dati";


/** Riga dell'elenco come Allievi: volto, nome e una riga sotto (settimana tipo e assenze). */
function InstructorRow({ instructor, week, absence, onOpen }: { instructor: InstructorDetail; week: { text: string; todo: boolean }; absence: string; onOpen: (row: HTMLElement) => void }) {
  const photo = useInstructorPhotoUrl(instructor.id);
  return (
    <DataRow
      testId="instructor-row"
      face={<NameAvatar name={instructor.name} src={photo} instructorId={instructor.id} size={48} />}
      title={instructor.name}
      sub={
        <>
          <span className={week.todo ? "text-ink" : undefined}>{week.text}</span>
          {absence ? ` · ${absence}` : ""}
        </>
      }
      onClick={onOpen}
    />
  );
}

// ── Componente principale ──────────────────────────────────────────────────────

export default function InstructorsTab({
  instructors,
  setInstructors,
  instructorWeeklyAvailability,
  setInstructorWeeklyAvailability,
  refreshAgenda,
  gestionaleEnabled = false,
}: InstructorsTabProps) {
  const toast = useFeedbackToast();
  const overview = useInstructorsOverview();
  const [query, setQuery] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  // la scheda resta montata finché la chiusura non è finita
  const [mounted, setMounted] = React.useState<string | null>(null);
  const [isOpen, setIsOpen] = React.useState(false);
  const origin = React.useRef<HTMLElement | null>(null);
  const picked = instructors.find((i) => i.id === mounted) ?? null;

  const reloadInstructors = React.useCallback(async () => {
    const res = await readSettings("instructors");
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

  const open = (id: string, row: HTMLElement | null) => {
    origin.current = row;
    setMounted(id);
    setIsOpen(true);
  };
  const close = React.useCallback(() => setIsOpen(false), []);
  useCloseOnHistory(close);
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
    if (fresh) open(fresh.id, null);
  };

  // lo skeleton della prossima apertura avrà le stesse misure
  React.useEffect(() => {
    if (instructors.length) rememberShape("instructors", { lead: false, n: instructors.length });
  }, [instructors.length]);

  return (
    <div data-testid="instructors-pane">
      <CreateInstructorPanel open={adding} onClose={() => setAdding(false)} onCreated={afterCreate} toast={toast} />
      <div className="-mt-2 flex items-center justify-between gap-4">
        <h2 className="min-w-0 text-t-step tracking-normal text-ink">Istruttori</h2>
        <div className="flex items-center gap-3">
          <ExpandingSearch value={query} onChange={setQuery} placeholder="Cerca istruttore" width={260} />
          <PrimaryButton onClick={() => setAdding(true)} testId="add-instructor">
            <IcoPlus size={16} />
            <span className="hidden sm:inline">Aggiungi istruttore</span>
            <span className="sm:hidden">Aggiungi</span>
          </PrimaryButton>
        </div>
      </div>
      <DataBody>
        {q && !shown.length ? (
          <div className="text-[16px] text-ink-2">Nessun istruttore per «{query.trim()}».</div>
        ) : (
          <DataList>
            {shown.map((instructor) => (
              <InstructorRow
                key={instructor.id}
                instructor={instructor}
                week={weekOf(instructor)}
                absence={nextAbsenceLabel(overview, instructor.id)}
                onOpen={(row) => open(instructor.id, row)}
              />
            ))}
          </DataList>
        )}
      </DataBody>

      {picked ? (
        <InstructorDialog
          key={picked.id}
          instructor={picked}
          email={overview?.emails[picked.id] ?? null}
          absence={nextAbsenceLabel(overview, picked.id)}
          open={isOpen}
          origin={origin.current}
          onClose={close}
          onExited={() => setMounted(null)}
          content={{
            disp: (
              <DisponibilitaTab
                instructor={picked}
                weekly={instructorWeeklyAvailability[picked.id] ?? null}
                setInstructorWeeklyAvailability={setInstructorWeeklyAvailability}
                setInstructors={setInstructors}
                refreshAgenda={refreshAgenda}
                toast={toast}
              />
            ),
            malattia: <AbsenceTab kind="sick_leave" instructorId={picked.id} refreshAgenda={refreshAgenda} toast={toast} />,
            ferie: <AbsenceTab kind="ferie" instructorId={picked.id} refreshAgenda={refreshAgenda} toast={toast} />,
            autonoma: (
              <div className="-mt-6">
                <AutonomaTab instructor={picked} instructors={instructors} setInstructors={setInstructors} reloadInstructors={reloadInstructors} toast={toast} />
              </div>
            ),
            // Chiave e card QR hanno senso solo per chi gestisce i propri allievi.
            codice: picked.autonomousMode ? <CodiceTab instructorId={picked.id} /> : null,
            dati: gestionaleEnabled ? (
              <InstructorDataTab
                instructor={picked}
                toast={toast}
                onSaved={(patch) => setInstructors((prev) => prev.map((i) => (i.id === picked.id ? { ...i, ...patch } : i)))}
              />
            ) : null,
          }}
        />
      ) : null}
    </div>
  );
}

const TAB_LABELS: Record<DetailTab, string> = {
  disp: "Disponibilità",
  malattia: "Malattia",
  ferie: "Ferie",
  autonoma: "Gestione autonoma",
  codice: "Codice",
  dati: "Dati",
};

/** La scheda dell'istruttore: lo stesso grande dialog della scheda allievo, con le pill in cima. */
function InstructorDialog({
  instructor,
  email,
  absence,
  open,
  origin,
  onClose,
  onExited,
  content,
}: {
  instructor: InstructorDetail;
  email: string | null;
  absence: string;
  open: boolean;
  origin: HTMLElement | null;
  onClose: () => void;
  onExited: () => void;
  content: Record<DetailTab, React.ReactNode>;
}) {
  const photo = useInstructorPhotoUrl(instructor.id);
  const [tab, setTab] = React.useState<DetailTab>("disp");
  const rest = useAfterZoom();
  const keys = (Object.keys(TAB_LABELS) as DetailTab[]).filter((k) => content[k] !== null);
  const active = keys.includes(tab) ? tab : "disp";
  const students = instructor.autonomousMode ? instructor._count?.assignedStudents ?? 0 : null;
  return (
    <ProfileDialog
      open={open}
      origin={origin}
      label={instructor.name}
      testId="instructor-detail"
      onClose={onClose}
      onExited={onExited}
      aside={
        <>
          <div className={d.who}>
            <NameAvatar name={instructor.name} src={photo} instructorId={instructor.id} size={128} />
            <div className={d.name}>{instructor.name}</div>
            <div className={d.meta}>Istruttore</div>
          </div>
          <div className={cn(d.figures, d.figuresNone)} />
          <div className={d.facts}>
            {email ? (
              <div className={d.fact}>
                <LineIcon name="mail" size={22} />
                <span>{email}</span>
              </div>
            ) : null}
            {students !== null ? (
              <div className={d.fact}>
                <LineIcon name="people" size={22} />
                <span>{students === 1 ? "Gestisce 1 allievo" : students ? `Gestisce ${students} allievi` : "Gestisce i suoi allievi"}</span>
              </div>
            ) : null}
            {absence ? (
              <div className={d.fact}>
                <LineIcon name="calendar" size={22} />
                <span>{absence}</span>
              </div>
            ) : null}
          </div>
        </>
      }
    >
      <TabsLayer
        label={instructor.name}
        value={active}
        onChange={setTab}
        tabs={keys.map((k) => ({ key: k, label: TAB_LABELS[k], content: rest || k === active ? content[k] : null }))}
      />
    </ProfileDialog>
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
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4 pb-10">
        <div className="min-w-0 max-w-[420px]">
          <div className="text-[16px] leading-5 text-[#222222]">Chi decide gli orari</div>
          <div className="mt-1 text-[14px] leading-[18px] text-[#6a6a6a]">
            Con «A pubblicazione» li pubblica l&apos;istruttore, ogni settimana.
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

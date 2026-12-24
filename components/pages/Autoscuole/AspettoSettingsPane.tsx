"use client";

import { refreshSettings } from "@/components/agenda-v3/agenda-cache";
import { readSettings } from "@/lib/autoscuole/settings-read";
import { PaneSkeleton } from "@/components/pages/Autoscuole/settings-v2/PaneSkeleton";
import { Reveal } from "@/components/ui/skeleton-v2";
import React from "react";
import { Reorder, useDragControls } from "motion/react";

import {
  updateAutoscuolaSettings,
} from "@/lib/actions/autoscuole-settings.actions";
import {
  DEFAULT_AGENDA_COLOR_CRITERION,
  DEFAULT_AUTOMATIC_MARKER_COLOR,
  asAgendaColorExceptions,
  type AgendaColorCriterion,
  type AgendaColorExceptions,
  type AgendaColorOverrides,
} from "@/lib/autoscuole/agenda-color-criterion";
import { sortInstructorsForAgenda } from "@/lib/autoscuole/agenda-instructor-order";
import {
  DEFAULT_STUDENT_NAME_ORDER,
  STUDENT_NAME_ORDER_HINTS,
  type StudentNameOrder,
} from "@/lib/autoscuole/student-name-order";
import { Toggle } from "@/components/ui/v2/toggle";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { INSTRUCTOR_COLOR_CHOICES } from "@/lib/autoscuole/instructor-colors";
import { ColorSwatchPicker } from "@/components/ui/color-swatch-picker";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { RowLink, SectionHead } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { FADE, SettingRow } from "@/components/pages/Autoscuole/settings-v2/atoms";
import { AgendaColorPanel, ChangeLink, Swatch } from "@/components/pages/Autoscuole/settings-v2/AgendaColorPanel";
import { cn } from "@/lib/utils";

// ─── Types ───────────────────────────────────────────────────────────────────

/** Sottoinsieme di InstructorDetail (AutoscuoleResourcesPage) che serve qui. */
type AspettoInstructor = { id: string; name: string; color?: string | null };

const GRIP = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <circle cx="9" cy="6" r="1.5" />
    <circle cx="15" cy="6" r="1.5" />
    <circle cx="9" cy="12" r="1.5" />
    <circle cx="15" cy="12" r="1.5" />
    <circle cx="9" cy="18" r="1.5" />
    <circle cx="15" cy="18" r="1.5" />
  </svg>
);

const CRITERION_SUB: Record<AgendaColorCriterion, string> = {
  durata: "Per durata della guida. Esami, gruppi e blocchi hanno sempre il loro colore.",
  patente: "Per patente della guida. Esami, gruppi e blocchi hanno sempre il loro colore.",
};

/** Nome del bordo delle guide automatiche: «Bordo nero» o il colore scelto. */
const markerName = (hex: string | null) => {
  if (!hex || hex.toUpperCase() === DEFAULT_AUTOMATIC_MARKER_COLOR.toUpperCase()) return "Bordo nero";
  const choice = INSTRUCTOR_COLOR_CHOICES.find((c) => c.hex.toUpperCase() === hex.toUpperCase());
  return choice ? `Bordo ${choice.name.toLowerCase()}` : "Bordo colorato";
};

// ─── Riga istruttore (trascinabile) ──────────────────────────────────────────

/**
 * Una riga di «Istruttori in agenda»: maniglia, nome e pallino del colore (32)
 * che apre il selettore. Il drag parte SOLO dalla maniglia (`dragListener={false}`
 * + `dragControls`), così il clic sul pallino non diventa un trascinamento.
 */
function InstructorOrderRow<T extends AspettoInstructor>({
  instructor,
  dotHex,
  taken,
  disabled,
  handleRef,
  onMove,
  onCommit,
  onColor,
}: {
  instructor: T;
  dotHex: string;
  taken: string[];
  disabled: boolean;
  handleRef: (el: HTMLButtonElement | null) => void;
  onMove: (direction: -1 | 1) => void;
  onCommit: () => void;
  onColor: (hex: string | null) => Promise<void>;
}) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={instructor}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onCommit}
      className="list-none"
      whileDrag={{ scale: 1.01, boxShadow: "0 6px 16px rgba(0,0,0,0.12)" }}
    >
      <div className="flex items-center gap-4 border-b border-[#ebebeb] bg-white py-4">
        {/* Maniglia: trascinabile col mouse, ↑/↓ da tastiera. */}
        <button
          ref={handleRef}
          type="button"
          disabled={disabled}
          onPointerDown={(e) => !disabled && controls.start(e)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            onMove(e.key === "ArrowUp" ? -1 : 1);
          }}
          aria-label={`Sposta ${instructor.name}`}
          className="-ml-1 flex h-8 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-[6px] text-[#b0b0b0] transition-colors hover:text-[#6a6a6a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#222222]/25 active:cursor-grabbing disabled:cursor-default"
        >
          {GRIP}
        </button>
        <div className="min-w-0 flex-1 truncate text-[16px] leading-5 text-[#222222]">{instructor.name}</div>
        <ColorSwatchPicker
          value={instructor.color}
          taken={taken}
          title={`Colore di ${instructor.name}`}
          onSelect={onColor}
          renderTrigger={({ saving }) => (
            <button
              type="button"
              title={`Colore di ${instructor.name}`}
              aria-label={`Colore di ${instructor.name}`}
              data-testid={`instructor-color-${instructor.id}`}
              className={cn(
                "size-8 shrink-0 cursor-pointer rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,0.1)] transition-[transform,opacity,background-color] duration-200 hover:scale-105",
                saving && "opacity-50",
              )}
              style={{ backgroundColor: dotHex }}
            />
          )}
        />
      </div>
    </Reorder.Item>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

/**
 * Pane «Aspetto» delle Impostazioni v2 (piano 004 fase 9, tavole 14–16).
 * - Agenda: colore delle guide (pannello laterale), bordo delle guide
 *   automatiche, guide annullate, veicolo nei blocchi.
 * - Allievi: come si scrive il nome.
 * - Istruttori in agenda: ordine delle colonne (drag&drop, REG-449) e colore.
 * Gli istruttori arrivano via props dal parent (stesso stato di InstructorsTab)
 * così il cambio colore resta coerente in tutto l'overlay.
 */
export function AspettoSettingsPane<T extends AspettoInstructor>({
  instructors,
  changeInstructorColor,
  waitingInstructors = false,
}: {
  instructors: T[];
  /** L'elenco sta ancora arrivando: lo skeleton del riquadro aspetta anche lui. */
  waitingInstructors?: boolean;
  changeInstructorColor: (instructor: T, color: string | null) => Promise<void>;
}) {
  const toast = useFeedbackToast();

  const [loading, setLoading] = React.useState(true);
  const waiting = loading || waitingInstructors;
  const [criterion, setCriterion] = React.useState<AgendaColorCriterion>(DEFAULT_AGENDA_COLOR_CRITERION);
  const [overrides, setOverrides] = React.useState<AgendaColorOverrides>({});
  const [exceptions, setExceptions] = React.useState<AgendaColorExceptions>(() => asAgendaColorExceptions(null));
  const [colorPanelOpen, setColorPanelOpen] = React.useState(false);
  const [nameOrder, setNameOrder] = React.useState<StudentNameOrder>(DEFAULT_STUDENT_NAME_ORDER);
  // Contrassegno guide automatiche (REG-622): bordo on/off + colore (null = nero).
  const [markerEnabled, setMarkerEnabled] = React.useState(true);
  const [markerColor, setMarkerColor] = React.useState<string | null>(null);
  const [cancelledBlocks, setCancelledBlocks] = React.useState(false);
  // REG-633: veicolo nei blocchi, solo col modulo veicoli attivo.
  const [showLicense, setShowLicense] = React.useState(true);
  const [showVehicle, setShowVehicle] = React.useState(false);
  const [vehiclesEnabled, setVehiclesEnabled] = React.useState(false);
  // Ordine custom delle colonne istruttore (REG-449). Vuoto = alfabetico.
  const [order, setOrder] = React.useState<string[]>([]);
  // Lista visualizzata: si muove subito col drag, il salvataggio la conferma.
  const [rows, setRows] = React.useState<T[]>([]);
  const [savingOrder, setSavingOrder] = React.useState(false);
  const handleRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  // Interruttori in volo: un secondo tocco aspetta la risposta del primo.
  const busy = React.useRef<Set<string>>(new Set());

  React.useEffect(() => {
    let active = true;
    const load = async () => {
      const res = await readSettings("settings");
      if (!active) return;
      if (res.success && res.data) {
        setCriterion(res.data.agendaColorCriterion);
        setNameOrder(res.data.studentNameOrder);
        setOverrides(res.data.agendaColorOverrides);
        setExceptions(res.data.agendaColorExceptions);
        setMarkerEnabled(res.data.automaticLessonMarker);
        setMarkerColor(res.data.automaticLessonMarkerColor);
        setCancelledBlocks(res.data.cancelledLessonBlocks);
        setShowLicense(res.data.agendaShowLicense);
        setShowVehicle(res.data.agendaShowVehicle);
        setVehiclesEnabled(res.data.vehiclesEnabled);
        setOrder(res.data.agendaInstructorOrder);
      }
      setLoading(false);
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  type Patch = Parameters<typeof updateAutoscuolaSettings>[0];
  type Saved = NonNullable<Awaited<ReturnType<typeof updateAutoscuolaSettings>>["data"]>;

  /**
   * Scelta che salva al tocco: il controllo si muove subito, la risposta la
   * conferma; se il server rifiuta torna com'era e compare l'errore.
   */
  const saveNow = async <V,>(
    key: string,
    next: V,
    previous: V,
    set: (v: V) => void,
    patch: Patch,
    pick: (data: Saved) => V,
  ) => {
    if (busy.current.has(key)) return;
    busy.current.add(key);
    set(next);
    const res = await updateAutoscuolaSettings(patch);
    busy.current.delete(key);
    if (!res.success || !res.data) {
      set(previous);
      toast.error({ description: res.message ?? "Impossibile salvare l'impostazione." });
      return;
    }
    set(pick(res.data));
    void refreshSettings();
  };

  // Colore del bordo: il selettore aspetta la promise (trigger attenuato).
  const saveMarkerColor = async (hex: string | null) => {
    const res = await updateAutoscuolaSettings({ automaticLessonMarkerColor: hex });
    if (!res.success || !res.data) {
      toast.error({ description: res.message ?? "Impossibile salvare il colore." });
      return;
    }
    setMarkerColor(res.data.automaticLessonMarkerColor);
    void refreshSettings();
  };

  // Pannello colori: criterio, colori ed eccezioni in una sola richiesta.
  const saveColors = async (patch: {
    criterion?: AgendaColorCriterion;
    overrides?: AgendaColorOverrides;
    exceptions?: AgendaColorExceptions;
  }) => {
    const res = await updateAutoscuolaSettings({
      ...(patch.criterion ? { agendaColorCriterion: patch.criterion } : {}),
      ...(patch.overrides ? { agendaColorOverrides: patch.overrides } : {}),
      ...(patch.exceptions ? { agendaColorExceptions: patch.exceptions } : {}),
    });
    if (!res.success || !res.data) {
      toast.error({ description: res.message ?? "Impossibile salvare i colori." });
      return false;
    }
    setCriterion(res.data.agendaColorCriterion);
    setOverrides(res.data.agendaColorOverrides);
    setExceptions(res.data.agendaColorExceptions);
    void refreshSettings();
    return true;
  };

  // La lista mostrata segue l'ordine salvato; gli istruttori non ancora
  // ordinati (es. aggiunti dopo) restano in coda in ordine alfabetico.
  React.useEffect(() => {
    setRows(sortInstructorsForAgenda(instructors, order));
  }, [instructors, order]);

  const saveOrder = async (next: T[]) => {
    const previous = rows;
    setRows(next);
    setSavingOrder(true);
    // Si salva l'elenco COMPLETO: l'ordine è esplicito e un istruttore nuovo
    // finisce in fondo invece che in mezzo.
    const res = await updateAutoscuolaSettings({ agendaInstructorOrder: next.map((i) => i.id) });
    setSavingOrder(false);
    if (!res.success || !res.data) {
      setRows(previous);
      toast.error({ description: res.message ?? "Impossibile salvare l'ordine." });
      return;
    }
    setOrder(res.data.agendaInstructorOrder);
    void refreshSettings();
  };

  // Fine trascinamento: `rows` è già l'ordine nuovo; si persiste solo se è
  // davvero cambiato, così un drag annullato a metà non scrive niente.
  const commitOrder = () => {
    const nextIds = rows.map((i) => i.id);
    const currentIds = sortInstructorsForAgenda(instructors, order).map((i) => i.id);
    if (nextIds.join("|") === currentIds.join("|")) return;
    void saveOrder(rows);
  };

  // ↑/↓ da tastiera sulla maniglia: sposta di una posizione e ridà il focus.
  const moveRow = (id: string, direction: -1 | 1) => {
    const from = rows.findIndex((i) => i.id === id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= rows.length) return;
    const next = [...rows];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    void saveOrder(next);
    requestAnimationFrame(() => handleRefs.current[id]?.focus());
  };

  const resetOrder = async () => {
    setSavingOrder(true);
    const res = await updateAutoscuolaSettings({ agendaInstructorOrder: [] });
    setSavingOrder(false);
    if (!res.success || !res.data) {
      toast.error({ description: res.message ?? "Impossibile ripristinare l'ordine." });
      return;
    }
    setOrder(res.data.agendaInstructorOrder);
    void refreshSettings();
  };

  // Colore mostrato: custom oppure palette posizionale ALFABETICA (come in
  // agenda), così riordinare le colonne non cambia il colore di nessuno.
  const alphaIndexById = React.useMemo(() => {
    const map = new Map<string, number>();
    [...instructors]
      .sort((a, b) => a.name.localeCompare(b.name, "it"))
      .forEach((instructor, index) => map.set(instructor.id, index));
    return map;
  }, [instructors]);
  const effectiveHex = (instructor: AspettoInstructor) =>
    instructor.color ?? INSTRUCTOR_COLOR_CHOICES[(alphaIndexById.get(instructor.id) ?? 0) % 8].hex;

  // il corpo si disegna solo a dati pronti: uno stato di caricamento solo, una sola dissolvenza
  const body = () => {
  return (
    <div data-testid="aspetto-settings-pane">
      {/* ── Agenda ── */}
      <section className="mt-2">
        <SectionHead title="Agenda" />
        <SettingRow
          testId="agenda-color-setting"
          title="Colore delle guide"
          sub={CRITERION_SUB[criterion]}
          right={<RowLink onClick={() => setColorPanelOpen(true)}>Modifica</RowLink>}
        />

        {/* Guide con mezzi automatici (REG-622): bordo, non colore. */}
        <SettingRow
          testId="automatic-marker-setting"
          title="Guide con mezzi automatici"
          sub="Hanno un bordo in più."
          right={
            <Toggle
              checked={markerEnabled}
              onChange={() =>
                void saveNow("marker", !markerEnabled, markerEnabled, setMarkerEnabled, { automaticLessonMarker: !markerEnabled }, (d) => d.automaticLessonMarker)
              }
            />
          }
        >
          {markerEnabled ? (
            <div className={cn(FADE, "mt-4 flex items-center gap-3")}>
              <Swatch color={markerColor ?? DEFAULT_AUTOMATIC_MARKER_COLOR} />
              <span className="text-[16px] text-[#222222]">{markerName(markerColor)}</span>
              <ColorSwatchPicker
                value={markerColor}
                title="Colore del bordo"
                resetLabel="Nero (standard)"
                resetHex={DEFAULT_AUTOMATIC_MARKER_COLOR}
                onSelect={saveMarkerColor}
                renderTrigger={({ saving }) => (
                  <ChangeLink saving={saving} data-testid="automatic-marker-color" aria-label="Cambia il colore del bordo" />
                )}
              />
            </div>
          ) : null}
        </SettingRow>

        <SettingRow
          testId="cancelled-blocks-setting"
          title="Guide annullate non ancora sostituite"
          sub="Restano in agenda, barrate."
          right={
            <Toggle
              checked={cancelledBlocks}
              onChange={() =>
                void saveNow("cancelled", !cancelledBlocks, cancelledBlocks, setCancelledBlocks, { cancelledLessonBlocks: !cancelledBlocks }, (d) => d.cancelledLessonBlocks)
              }
            />
          }
        />

        <SettingRow
          testId="agenda-license-setting"
          title="Patente nei blocchi"
          right={
            <Toggle
              checked={showLicense}
              onChange={() =>
                void saveNow("license", !showLicense, showLicense, setShowLicense, { agendaShowLicense: !showLicense }, (d) => d.agendaShowLicense)
              }
            />
          }
        />

        {vehiclesEnabled ? (
          <SettingRow
            testId="agenda-vehicle-setting"
            title="Veicolo nei blocchi"
            right={
              <Toggle
                checked={showVehicle}
                onChange={() =>
                  void saveNow("vehicle", !showVehicle, showVehicle, setShowVehicle, { agendaShowVehicle: !showVehicle }, (d) => d.agendaShowVehicle)
                }
              />
            }
          />
        ) : null}
      </section>

      {/* ── Allievi (REG-507) ── */}
      <section className="mt-12">
        <SectionHead title="Allievi" />
        <SettingRow
          testId="student-name-order-setting"
          title="Come si scrive il nome"
          right={
            <SegmentedControl<StudentNameOrder>
              value={nameOrder}
              onChange={(v) => {
                if (v === nameOrder) return;
                void saveNow("name", v, nameOrder, setNameOrder, { studentNameOrder: v }, (d) => d.studentNameOrder);
              }}
              options={[
                { value: "nome_cognome", label: STUDENT_NAME_ORDER_HINTS.nome_cognome },
                { value: "cognome_nome", label: STUDENT_NAME_ORDER_HINTS.cognome_nome },
              ]}
            />
          }
        />
      </section>

      {/* ── Istruttori in agenda: ordine delle colonne + colore ── */}
      <section className="mt-12" data-testid="agenda-instructor-order">
        <SectionHead
          title="Istruttori in agenda"
        />
        {rows.length === 0 ? (
          <div className="py-6 text-[14px] text-[#6a6a6a]">Nessun istruttore attivo.</div>
        ) : (
          <>
            <Reorder.Group
              axis="y"
              values={rows}
              onReorder={(next) => setRows(next as T[])}
              className="flex list-none flex-col"
            >
              {rows.map((instructor) => (
                <InstructorOrderRow
                  key={instructor.id}
                  instructor={instructor}
                  dotHex={effectiveHex(instructor)}
                  taken={rows.filter((i) => i.id !== instructor.id && i.color).map((i) => i.color as string)}
                  disabled={savingOrder}
                  handleRef={(el) => {
                    handleRefs.current[instructor.id] = el;
                  }}
                  onMove={(direction) => moveRow(instructor.id, direction)}
                  onCommit={commitOrder}
                  onColor={(hex) => changeInstructorColor(instructor, hex)}
                />
              ))}
            </Reorder.Group>
            {order.length > 0 ? (
              <div className={cn(FADE, "mt-6")}>
                <RowLink onClick={() => void resetOrder()} disabled={savingOrder} className="text-[14px]">
                  Ripristina l&apos;ordine alfabetico
                </RowLink>
              </div>
            ) : null}
          </>
        )}
      </section>

      <AgendaColorPanel
        open={colorPanelOpen}
        onClose={() => setColorPanelOpen(false)}
        criterion={criterion}
        overrides={overrides}
        exceptions={exceptions}
        save={saveColors}
      />
    </div>
  );
  };

  return (
    <Reveal ready={!waiting} skeleton={<PaneSkeleton pane="aspetto" />}>
      {!waiting ? body() : null}
    </Reveal>
  );
}

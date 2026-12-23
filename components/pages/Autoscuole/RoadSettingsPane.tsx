"use client";

import { readSettings } from "@/lib/autoscuole/settings-read";
import { PaneSkeleton } from "@/components/pages/Autoscuole/settings-v2/PaneSkeleton";
import { Reveal } from "@/components/ui/skeleton-v2";
import React from "react";
import Link from "next/link";
import { useLocale } from "next-intl";

import {
  updateAutoscuolaSettings,
} from "@/lib/actions/autoscuole-settings.actions";
import {
  ROAD_CUSTOM_MARKER_LABEL_MAX,
  ROAD_CUSTOM_MARKERS_MAX,
  type RoadCustomMarker,
} from "@/lib/autoscuole/road/catalog";
import { CUSTOM_MARKER_SYMBOL, ROAD_BASE_SYMBOLS } from "@/lib/autoscuole/road/symbols";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { Toggle } from "@/components/ui/v2/toggle";
import { LoadingDots } from "@/components/ui/loading-dots";
import { SkBar, SkBlock } from "@/components/ui/skeleton-v2";
import { Btn, IcoDots, IcoPlus, Menu, MenuItem } from "@/components/agenda-v3/kit";
import { RowLink, SectionHead } from "@/components/pages/Autoscuole/instructors-v2/shared";
import { FADE, PanelTitle, SettingRow, SettingsSidePanel } from "@/components/pages/Autoscuole/settings-v2/atoms";
import { cn } from "@/lib/utils";
import { RoadHeadquartersGate } from "./road/RoadHeadquartersGate";

const newId = () =>
  (typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2)
  ).slice(0, 8);

type PlanKey = "roadPlanEnabled" | "roadPlanAlertsEnabled";
type Plan = Record<PlanKey, boolean>;
/** Contenuto del pannello laterale: scelta di fine guida, nuova segnalazione o rinomina. */
type PanelView = { kind: "early" } | { kind: "add" } | { kind: "rename"; id: string };

const EARLY_SUMMARY = {
  real: "Orari reali: partita alle 8:45 e terminata alle 9:50, in agenda 8:45–9:50",
  keep: "Alla durata prenotata: partita alle 8:45, una guida da 60 minuti finisce alle 9:45",
};

/**
 * Impostazioni › Reglo Road v2 (piano 004 fase 9, tavole 03–05).
 *
 * - «Il giro» (REG-651): «Proponi il giro» (`roadPlanEnabled`) e «Avvisi delle
 *   tappe» (`roadPlanAlertsEnabled`, spento se il giro è spento), al tocco.
 * - «Guide partite in anticipo» (Ricca 07/11): una riga col riassunto della
 *   scelta; «Modifica» apre il pannello con le due scelte e un solo «Salva»
 *   (`roadEarlyKeepDuration`).
 * - «Segnalazioni»: le 12 di base, sola lettura.
 * - «Le tue segnalazioni» (REG-638): fino a 12 personalizzate; «Aggiungi» e
 *   «Rinomina» aprono il pannello, «Togli» sta nel menu dei tre puntini.
 *   Salvate con `updateAutoscuolaSettings({ roadCustomMarkers })`.
 * - «Percorsi d'esame» (REG-716): solo la strada verso la tab di Road.
 */
export function RoadSettingsPane() {
  const toast = useFeedbackToast();
  const locale = useLocale();
  const [items, setItems] = React.useState<RoadCustomMarker[] | null>(null);
  const [plan, setPlan] = React.useState<Plan | null>(null);
  const [planSaving, setPlanSaving] = React.useState<PlanKey | null>(null);
  // false = orari reali (default), true = durata prenotata.
  const [keepDuration, setKeepDuration] = React.useState<boolean | null>(null);

  // Pannello laterale: sempre montato, `view` resta l'ultimo contenuto anche in chiusura.
  const [panelOpen, setPanelOpen] = React.useState(false);
  const [view, setView] = React.useState<PanelView>({ kind: "early" });
  const [draftKeep, setDraftKeep] = React.useState(false);
  const [draftName, setDraftName] = React.useState("");
  const [panelSaving, setPanelSaving] = React.useState(false);
  const nameRef = React.useRef<HTMLInputElement>(null);

  // Menu dei tre puntini: uno solo, ancorato al bottone della riga toccata.
  const menuAnchor = React.useRef<HTMLElement | null>(null);
  const [menuFor, setMenuFor] = React.useState<RoadCustomMarker | null>(null);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [removing, setRemoving] = React.useState<string | null>(null);

  React.useEffect(() => {
    let alive = true;
    void readSettings("settings").then((res) => {
      if (!alive) return;
      if (res.success && res.data) {
        setItems(res.data.roadCustomMarkers ?? []);
        setPlan({
          roadPlanEnabled: res.data.roadPlanEnabled !== false,
          roadPlanAlertsEnabled: res.data.roadPlanAlertsEnabled !== false,
        });
        setKeepDuration(res.data.roadEarlyKeepDuration === true);
      } else {
        setItems([]);
        toast.error({ description: res.message ?? "Impossibile caricare le segnalazioni." });
      }
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const togglePlan = async (key: PlanKey) => {
    if (!plan || planSaving) return;
    const value = !plan[key];
    setPlanSaving(key);
    const res = await updateAutoscuolaSettings({ [key]: value });
    setPlanSaving(null);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile salvare l'impostazione." });
      return;
    }
    setPlan({ ...plan, [key]: value });
  };

  const saveMarkers = async (next: RoadCustomMarker[], done: string) => {
    const res = await updateAutoscuolaSettings({ roadCustomMarkers: next });
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile salvare le segnalazioni." });
      return false;
    }
    setItems(next);
    toast.success({ description: done });
    return true;
  };

  const openPanel = (next: PanelView) => {
    if (next.kind === "early") setDraftKeep(keepDuration === true);
    if (next.kind === "add") setDraftName("");
    if (next.kind === "rename") setDraftName(items?.find((i) => i.id === next.id)?.label ?? "");
    setView(next);
    setPanelOpen(true);
    if (next.kind !== "early") window.setTimeout(() => nameRef.current?.focus({ preventScroll: true }), 220);
  };

  const count = items?.length ?? 0;
  const full = count >= ROAD_CUSTOM_MARKERS_MAX;
  const renaming = view.kind === "rename" ? items?.find((i) => i.id === view.id) ?? null : null;
  const name = draftName.trim();
  const duplicate =
    view.kind !== "early" &&
    !!name &&
    !!items?.some((i) => i.id !== renaming?.id && i.label.toLowerCase() === name.toLowerCase());

  const panelDirty =
    view.kind === "early"
      ? keepDuration !== null && draftKeep !== keepDuration
      : view.kind === "add"
        ? !!name && !duplicate && !full
        : !!name && !duplicate && !!renaming && name !== renaming.label;

  const savePanel = async () => {
    if (!panelDirty || panelSaving || !items) return;
    setPanelSaving(true);
    let ok = false;
    if (view.kind === "early") {
      const res = await updateAutoscuolaSettings({ roadEarlyKeepDuration: draftKeep });
      if (res.success) {
        setKeepDuration(draftKeep);
        ok = true;
      } else {
        toast.error({ description: res.message ?? "Impossibile salvare l'impostazione." });
      }
    } else if (view.kind === "add") {
      ok = await saveMarkers([...items, { id: newId(), label: name }], "Segnalazione aggiunta.");
    } else {
      ok = await saveMarkers(
        items.map((i) => (i.id === view.id ? { ...i, label: name } : i)),
        "Segnalazione rinominata.",
      );
    }
    setPanelSaving(false);
    if (ok) setPanelOpen(false);
  };

  const remove = async (marker: RoadCustomMarker) => {
    setMenuOpen(false);
    if (!items || removing) return;
    setRemoving(marker.id);
    await saveMarkers(
      items.filter((i) => i.id !== marker.id),
      "Segnalazione tolta.",
    );
    setRemoving(null);
  };

  const panelTitle =
    view.kind === "early"
      ? { title: "Guide partite in anticipo", sub: "Quando finisce una guida partita prima dell'orario." }
      : {
          title: view.kind === "add" ? "Aggiungi segnalazione" : "Rinomina segnalazione",
          sub: "Compare tra le segnalazioni dell'istruttore in guida.",
        };
  const left = ROAD_CUSTOM_MARKERS_MAX - count;

  return (
    <Reveal ready={items !== null} skeleton={<PaneSkeleton pane="road" />} keepMounted>
    <div data-testid="road-settings-pane">
      {/* REG-656: senza l'indirizzo della sede il titolare viene fermato qui come nelle pagine Road. */}
      <RoadHeadquartersGate />

      {/* ── Il giro ── */}
      <section data-testid="road-plan-settings">
        <SectionHead title="Il giro" />
        <SettingRow
          title="Proponi il giro della prossima guida"
          sub="Prima di partire l'istruttore vede le tappe consigliate; in guida una linea le collega e torna in sede."
          right={
            <PlanToggle
              plan={plan}
              k="roadPlanEnabled"
              saving={planSaving === "roadPlanEnabled"}
              onToggle={() => void togglePlan("roadPlanEnabled")}
              testId="road-plan-toggle"
            />
          }
        />
        <SettingRow
          title={<span className={cn("transition-opacity duration-200", plan && !plan.roadPlanEnabled && "opacity-50")}>Avvisi delle tappe</span>}
          sub={<span className={cn("transition-opacity duration-200", plan && !plan.roadPlanEnabled && "opacity-50")}>Poco prima di ogni tappa un avviso sullo schermo, senza voce.</span>}
          right={
            <PlanToggle
              plan={plan}
              k="roadPlanAlertsEnabled"
              disabled={!plan?.roadPlanEnabled}
              saving={planSaving === "roadPlanAlertsEnabled"}
              onToggle={() => void togglePlan("roadPlanAlertsEnabled")}
              testId="road-plan-alerts-toggle"
            />
          }
        />
      </section>

      {/* ── Guide partite in anticipo ── */}
      <section className="mt-12" data-testid="road-early-settings">
        <SectionHead title="Guide partite in anticipo" />
        <SettingRow
          title="Quando finiscono"
          sub={
            keepDuration === null ? (
              <SkBar text={EARLY_SUMMARY.real} h={14} className="align-middle" />
            ) : (
              <span key={String(keepDuration)} className={FADE} data-testid="road-early-summary">
                {keepDuration ? EARLY_SUMMARY.keep : EARLY_SUMMARY.real}
              </span>
            )
          }
          right={
            <RowLink onClick={() => openPanel({ kind: "early" })} disabled={keepDuration === null}>
              Modifica
            </RowLink>
          }
        />
      </section>

      {/* ── Segnalazioni di base ── */}
      <section className="mt-12">
        <SectionHead
          title="Segnalazioni"
          sub={`In guida l'istruttore le segna sul punto esatto del percorso. Queste ${ROAD_BASE_SYMBOLS.length} sono uguali per tutti.`}
        />
        <div className="mt-5 grid grid-cols-3 gap-x-3 gap-y-2 sm:grid-cols-6">
          {ROAD_BASE_SYMBOLS.map((m) => (
            <div key={m.key} title={m.label} className="flex flex-col items-center gap-2 py-2 text-[14px] text-[#222222]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.src} alt="" className="size-11 object-contain" draggable={false} />
              {m.shortLabel}
            </div>
          ))}
        </div>
      </section>

      {/* ── Le tue segnalazioni ── */}
      <section className="mt-12" data-testid="road-custom-settings">
        <SectionHead
          title="Le tue segnalazioni"
          sub={`Fino a ${ROAD_CUSTOM_MARKERS_MAX}, oltre a quelle di base. Rinominarle o toglierle non cambia le guide già fatte.`}
          action={
            <button
              type="button"
              disabled={!items || full}
              onClick={() => openPanel({ kind: "add" })}
              data-testid="road-custom-add"
              className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-[12px] bg-[#f2f2f2] px-4 text-[14px] font-semibold text-[#222222] transition-[background-color,transform,opacity] duration-150 hover:bg-[#e8e8e8] active:scale-[0.98] disabled:cursor-default disabled:opacity-40"
            >
              <IcoPlus size={16} />
              Aggiungi
            </button>
          }
        />
        {items?.map((item) => (
          <div
            key={item.id}
            data-testid="road-custom-row"
            className={cn("flex items-center gap-4 border-b border-[#ebebeb] py-4", FADE)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={CUSTOM_MARKER_SYMBOL} alt="" className="size-10 shrink-0 object-contain" draggable={false} />
            <span className="min-w-0 flex-1 truncate text-[16px] leading-5 text-[#222222]">{item.label}</span>
            <RowLink onClick={() => openPanel({ kind: "rename", id: item.id })} disabled={removing === item.id}>
              Rinomina
            </RowLink>
            <button
              type="button"
              aria-label={`Altre azioni per ${item.label}`}
              aria-haspopup="menu"
              disabled={removing === item.id}
              onClick={(e) => {
                const same = menuOpen && menuFor?.id === item.id;
                menuAnchor.current = e.currentTarget;
                setMenuFor(item);
                setMenuOpen(!same);
              }}
              className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full text-[#222222] transition-colors hover:bg-[#f7f7f7] disabled:cursor-default"
            >
              {removing === item.id ? <LoadingDots className="scale-[0.6]" /> : <IcoDots />}
            </button>
          </div>
        ))}
      </section>

      {/* ── Percorsi d'esame (REG-716): contenuti di Road, qui solo la strada ── */}
      <section className="mt-6 border-t border-[#ebebeb]">
        <SettingRow
          title="Percorsi d'esame"
          sub="Si disegnano e si modificano in Road."
          right={
            <Link
              href={`/${locale}/user/autoscuole/road?view=routes`}
              data-testid="road-settings-exam-routes-link"
              className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-[12px] bg-[#f2f2f2] px-4 text-[14px] font-semibold leading-[18px] text-[#222222] transition-[background-color,transform] duration-200 hover:bg-[#e8e8e8] active:scale-[0.97]"
            >
              Apri in Road
            </Link>
          }
        />
      </section>

      <Menu open={menuOpen} onClose={() => setMenuOpen(false)} anchor={menuAnchor}>
        <MenuItem onClick={() => menuFor && void remove(menuFor)}>Togli segnalazione</MenuItem>
      </Menu>

      <SettingsSidePanel
        open={panelOpen}
        onClose={() => setPanelOpen(false)}
        contentKey={view.kind === "rename" ? `rename-${view.id}` : view.kind}
        footer={
          <Btn
            variant="primary"
            size="lg"
            block
            loading={panelSaving}
            disabled={!panelDirty}
            onClick={() => void savePanel()}
            data-testid="road-panel-save"
          >
            {view.kind === "add" ? "Aggiungi" : "Salva"}
          </Btn>
        }
      >
        <div>
          <PanelTitle title={panelTitle.title} sub={panelTitle.sub} />
          {view.kind === "early" ? (
            <div role="radiogroup" aria-label="Guide partite in anticipo" className="mt-4">
              <RadioRow
                title="Orari reali"
                sub="Inizia quando l'istruttore parte e finisce quando la termina. Partita alle 8:45 e terminata alle 9:50: in agenda 8:45–9:50."
                selected={!draftKeep}
                onSelect={() => setDraftKeep(false)}
                testId="road-early-real"
              />
              <RadioRow
                title="Alla durata prenotata"
                sub="Dura quanto prenotato da quando parte. Una guida da 60 minuti partita alle 8:45 finisce alle 9:45."
                selected={draftKeep}
                onSelect={() => setDraftKeep(true)}
                testId="road-early-keep"
              />
            </div>
          ) : (
            <form
              className="mt-6"
              onSubmit={(e) => {
                e.preventDefault();
                void savePanel();
              }}
            >
              <label className="flex min-h-[56px] cursor-text flex-col justify-center rounded-[var(--radius)] border border-[#b0b0b0] bg-white px-3.5 py-2 focus-within:border-[#222222] focus-within:shadow-[inset_0_0_0_1px_#222222]">
                <span className="text-[12px] leading-4 text-[#6a6a6a]">Nome</span>
                <input
                  ref={nameRef}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="Es. Precedenza ai ciclisti"
                  maxLength={ROAD_CUSTOM_MARKER_LABEL_MAX}
                  autoComplete="off"
                  data-testid="road-custom-name"
                  className="w-full border-0 bg-transparent p-0 text-[16px] leading-6 text-[#222222] outline-none placeholder:text-[#b0b0b0]"
                />
              </label>
              {duplicate || view.kind === "add" ? (
                <p className="mt-2 text-[14px] leading-5 text-[#6a6a6a]">
                  {duplicate ? "Questa segnalazione c'è già." : `Ne puoi aggiungere ancora ${left}.`}
                </p>
              ) : null}
            </form>
          )}
        </div>
      </SettingsSidePanel>
    </div>
    </Reveal>
  );
}

/** Interruttore del giro; finché le impostazioni non arrivano, la sua sagoma. */
function PlanToggle({
  plan,
  k,
  disabled,
  saving,
  onToggle,
  testId,
}: {
  plan: Plan | null;
  k: PlanKey;
  disabled?: boolean;
  saving: boolean;
  onToggle: () => void;
  testId: string;
}) {
  return (
    <div className="flex items-center gap-3">
      {saving ? <LoadingDots /> : null}
      <div data-testid={testId}>
        {plan ? (
          <Toggle checked={plan[k]} onChange={onToggle} disabled={disabled || saving} />
        ) : (
          <SkBlock className="h-[26px] w-11 !rounded-full" />
        )}
      </div>
    </div>
  );
}

/** Scelta del pannello (tavola 05): titolo, testo e tondo a destra, riga intera toccabile. */
function RadioRow({
  title,
  sub,
  selected,
  onSelect,
  testId,
}: {
  title: string;
  sub: string;
  selected: boolean;
  onSelect: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      data-testid={testId}
      className="flex w-full cursor-pointer items-center gap-4 border-b border-[#ebebeb] py-[18px] text-left"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] leading-5 text-[#222222]">{title}</span>
        <span className="mt-0.5 block text-[14px] leading-5 text-[#6a6a6a]">{sub}</span>
      </span>
      <span
        aria-hidden
        className={cn(
          "size-6 shrink-0 rounded-full transition-shadow duration-200",
          selected ? "shadow-[inset_0_0_0_7px_#222222]" : "shadow-[inset_0_0_0_1.5px_#b0b0b0]",
        )}
      />
    </button>
  );
}

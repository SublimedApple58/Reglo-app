"use client";

import React from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { Check, ChevronRight, Pencil, X } from "lucide-react";

import {
  getAutoscuolaSettings,
  updateAutoscuolaSettings,
} from "@/lib/actions/autoscuole-settings.actions";
import {
  ROAD_CUSTOM_MARKER_LABEL_MAX,
  ROAD_CUSTOM_MARKERS_MAX,
  type RoadCustomMarker,
} from "@/lib/autoscuole/road/catalog";
import { CUSTOM_MARKER_SYMBOL, ROAD_BASE_SYMBOLS } from "@/lib/autoscuole/road/symbols";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { InlineToggle } from "@/components/ui/inline-toggle";
import { LoadingDots } from "@/components/ui/loading-dots";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { RoadHeadquartersGate } from "./road/RoadHeadquartersGate";
import { Button } from "@/components/ui/button";

const newId = () =>
  (typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2)
  ).slice(0, 8);

/**
 * Impostazioni › Reglo Road (REG-638): la lista base delle segnalazioni (sola
 * lettura) e quelle personalizzate dell'autoscuola, che compaiono agli
 * istruttori nella sezione «Della tua autoscuola». Ogni modifica si salva
 * subito (`updateAutoscuolaSettings({ roadCustomMarkers })`). Sotto, i percorsi
 * d'esame: dal REG-716 un link alla tab di Road.
 *
 * In cima (REG-651) i due interruttori del giro, accesi di default e salvati
 * al tocco: «Proponi il giro» (`roadPlanEnabled`) e «Avvisi delle tappe»
 * (`roadPlanAlertsEnabled`, conta solo col giro acceso). Sotto (Ricca 07/11)
 * «Guide avviate in anticipo»: orari reali (default) o durata prenotata
 * (`roadEarlyKeepDuration`).
 */
export function RoadSettingsPane() {
  const toast = useFeedbackToast();
  const [items, setItems] = React.useState<RoadCustomMarker[] | null>(null);
  const [draft, setDraft] = React.useState("");
  const [saving, setSaving] = React.useState<"add" | string | null>(null);
  const [editing, setEditing] = React.useState<{ id: string; label: string } | null>(null);
  const [plan, setPlan] = React.useState<{ roadPlanEnabled: boolean; roadPlanAlertsEnabled: boolean } | null>(null);
  const [planSaving, setPlanSaving] = React.useState<PlanKey | null>(null);
  // Ricca 07/11: guide avviate in anticipo (false = orari reali, default).
  const [keepDuration, setKeepDuration] = React.useState<boolean | null>(null);
  const [keepSaving, setKeepSaving] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    let alive = true;
    void getAutoscuolaSettings().then((res) => {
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

  const save = async (next: RoadCustomMarker[], busy: "add" | string, done: string) => {
    setSaving(busy);
    const res = await updateAutoscuolaSettings({ roadCustomMarkers: next });
    setSaving(null);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile salvare le segnalazioni." });
      return false;
    }
    setItems(next);
    toast.success({ description: done });
    return true;
  };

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

  const chooseEarly = async (value: boolean) => {
    if (keepDuration === null || keepSaving !== null || value === keepDuration) return;
    setKeepSaving(value);
    const res = await updateAutoscuolaSettings({ roadEarlyKeepDuration: value });
    setKeepSaving(null);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile salvare l'impostazione." });
      return;
    }
    setKeepDuration(value);
  };

  const add = async () => {
    const label = draft.trim();
    if (!label || !items || saving) return;
    if (items.some((i) => i.label.toLowerCase() === label.toLowerCase())) {
      toast.error({ description: "Questa segnalazione c'è già." });
      return;
    }
    if (await save([...items, { id: newId(), label }], "add", "Segnalazione aggiunta.")) setDraft("");
  };

  const rename = async () => {
    if (!editing || !items) return;
    const label = editing.label.trim();
    const current = items.find((i) => i.id === editing.id);
    if (!label || !current || label === current.label) {
      setEditing(null);
      return;
    }
    const ok = await save(
      items.map((i) => (i.id === editing.id ? { ...i, label } : i)),
      editing.id,
      "Segnalazione rinominata.",
    );
    if (ok) setEditing(null);
  };

  const remove = (id: string) => {
    if (!items || saving) return;
    void save(
      items.filter((i) => i.id !== id),
      id,
      "Segnalazione tolta.",
    );
  };

  const full = (items?.length ?? 0) >= ROAD_CUSTOM_MARKERS_MAX;

  return (
    <div className="-mt-7" data-testid="road-settings-pane">
      {/* REG-656: senza l'indirizzo della sede il titolare viene fermato qui come nelle pagine Road. */}
      <RoadHeadquartersGate />
      <p className="max-w-[680px] text-[15px] leading-[1.5] text-[#6a6a6a]">
        Durante la guida l&apos;istruttore segna gli errori sul punto esatto del percorso. Qui scegli quali
        segnalazioni avere sotto mano oltre a quelle di base.
      </p>

      <div className="mt-[30px] text-base font-semibold text-[#222222]">Il giro</div>
      <div className="mt-3.5 rounded-[var(--radius)] border border-[#ebebeb]" data-testid="road-plan-settings">
        {!plan ? (
          <div className="space-y-3 p-[18px]">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-2/3" />
          </div>
        ) : (
          <>
            <PlanToggleRow
              title="Proponi il giro della prossima guida"
              description="Prima di partire l'istruttore vede le tappe consigliate: gli errori ripetuti dell'allievo, i punti critici della zona e i percorsi d'esame. In guida, una linea suggerita le collega e torna in sede."
              checked={plan.roadPlanEnabled}
              saving={planSaving === "roadPlanEnabled"}
              onToggle={() => void togglePlan("roadPlanEnabled")}
              testId="road-plan-toggle"
            />
            <PlanToggleRow
              title="Avvisi delle tappe durante la guida"
              description="Poco prima di ogni tappa compare un avviso sullo schermo dell'istruttore, senza voce."
              checked={plan.roadPlanAlertsEnabled}
              disabled={!plan.roadPlanEnabled}
              saving={planSaving === "roadPlanAlertsEnabled"}
              onToggle={() => void togglePlan("roadPlanAlertsEnabled")}
              testId="road-plan-alerts-toggle"
              divided
            />
          </>
        )}
      </div>

      {/* Ricca 07/11: guida partita prima dell'orario prenotato. */}
      <div className="mt-[30px] text-base font-semibold text-[#222222]">Guide avviate in anticipo</div>
      <div className="mt-3.5 rounded-[var(--radius)] border border-[#ebebeb]" data-testid="road-early-settings">
        {keepDuration === null ? (
          <div className="space-y-3 p-[18px]">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-2/3" />
          </div>
        ) : (
          <div role="radiogroup" aria-label="Guide avviate in anticipo">
            <ChoiceRow
              title="Orari reali"
              description="La guida inizia quando l'istruttore parte in Road e finisce quando la termina. Partita alle 8:45 e terminata alle 9:50: in agenda 8:45–9:50."
              selected={!keepDuration}
              saving={keepSaving === false}
              onSelect={() => void chooseEarly(false)}
              testId="road-early-real"
            />
            <ChoiceRow
              title="Mantieni la durata prenotata"
              description="La guida dura quanto prenotato da quando parte. Una guida da 60 minuti partita alle 8:45 finisce alle 9:45: in app minuti rimasti e avvisi di fine contano da lì."
              selected={keepDuration}
              saving={keepSaving === true}
              onSelect={() => void chooseEarly(true)}
              testId="road-early-keep"
              divided
            />
          </div>
        )}
      </div>

      <div className="mt-[30px] flex items-baseline justify-between text-base font-semibold text-[#222222]">
        Segnalazioni di base
        <span className="text-[13px] font-medium text-[#6a6a6a]">uguali per tutte le autoscuole</span>
      </div>
      <div className="mt-3.5 grid grid-cols-3 gap-2.5 sm:grid-cols-6">
        {ROAD_BASE_SYMBOLS.map((m) => (
          <div
            key={m.key}
            title={m.label}
            className="flex h-[92px] flex-col items-center justify-center gap-1.5 rounded-2xl bg-[#f7f7f7] text-[13px] text-[#333333]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.src} alt="" className="size-9 object-contain" draggable={false} />
            {m.shortLabel}
          </div>
        ))}
      </div>

      <div className="mt-[30px] flex items-baseline justify-between text-base font-semibold text-[#222222]">
        Le tue segnalazioni
        <span className="text-[13px] font-medium text-[#6a6a6a]">
          {items ? `${items.length} di ${ROAD_CUSTOM_MARKERS_MAX}` : ""}
        </span>
      </div>

      <div className="mt-3.5 rounded-[var(--radius)] border border-[#ebebeb]">
        {!items ? (
          <div className="space-y-3 p-[18px]">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-2/3" />
          </div>
        ) : null}
        {items?.map((item, index) => {
          const isEditing = editing?.id === item.id;
          return (
            <div
              key={item.id}
              data-testid="road-custom-row"
              className={cn("flex h-16 items-center gap-3.5 px-[18px]", index > 0 && "border-t border-[#f0f0f0]")}
            >
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#f7f7f7]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={CUSTOM_MARKER_SYMBOL} alt="" className="w-[26px]" draggable={false} />
              </div>
              {isEditing ? (
                <input
                  autoFocus
                  value={editing.label}
                  maxLength={ROAD_CUSTOM_MARKER_LABEL_MAX}
                  aria-label="Nome della segnalazione"
                  onChange={(e) => setEditing({ id: item.id, label: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void rename();
                    if (e.key === "Escape") setEditing(null);
                  }}
                  onBlur={() => void rename()}
                  className="h-10 min-w-0 flex-1 rounded-[var(--radius)] border-0 bg-white px-3 text-[15px] text-[#222222] shadow-clay-sink outline-none transition-shadow duration-200 focus:shadow-clay-focus"
                />
              ) : (
                <b className="min-w-0 flex-1 truncate text-[15px] font-medium text-[#222222]">{item.label}</b>
              )}
              {saving === item.id ? <LoadingDots className="mr-2" /> : null}
              <div className="flex gap-1.5">
                <button
                  type="button"
                  aria-label={`Rinomina ${item.label}`}
                  disabled={Boolean(saving)}
                  onMouseDown={(e) => isEditing && e.preventDefault()}
                  onClick={() => (isEditing ? void rename() : setEditing({ id: item.id, label: item.label }))}
                  className="grid size-[34px] cursor-pointer place-items-center rounded-full text-[#6a6a6a] transition-colors hover:bg-[#f2f2f2] hover:text-[#222222] disabled:cursor-default"
                >
                  <Pencil className="size-4" strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  aria-label={`Togli ${item.label}`}
                  disabled={Boolean(saving)}
                  onClick={() => remove(item.id)}
                  className="grid size-[34px] cursor-pointer place-items-center rounded-full text-[#6a6a6a] transition-colors hover:bg-[#f2f2f2] hover:text-[#222222] disabled:cursor-default"
                >
                  <X className="size-[18px]" strokeWidth={1.8} />
                </button>
              </div>
            </div>
          );
        })}
        {items ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void add();
            }}
            className={cn(
              "flex gap-2.5 rounded-b-[18px] bg-[#fcfcfc] px-[18px] py-3.5",
              items.length > 0 ? "border-t border-[#f0f0f0]" : "rounded-t-[18px]",
            )}
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={ROAD_CUSTOM_MARKER_LABEL_MAX}
              disabled={full}
              placeholder={full ? `Hai già ${ROAD_CUSTOM_MARKERS_MAX} segnalazioni` : "Es. Uso del freno a mano"}
              aria-label="Nuova segnalazione"
              className="h-11 min-w-0 flex-1 rounded-[var(--radius)] border-0 bg-white px-3.5 text-[14.5px] text-[#222222] shadow-clay-sink outline-none transition-shadow duration-200 placeholder:text-[#9a9a9a] focus:shadow-clay-focus disabled:bg-[#f7f7f7]"
            />
            <Button
              type="submit"
              size="bare"
              disabled={(full || !draft.trim() || Boolean(saving)) && saving !== "add"}
              loading={saving === "add"}
              className="h-11 min-w-[106px] px-[18px] text-[14.5px]"
            >
              Aggiungi
            </Button>
          </form>
        ) : null}
      </div>

      <p className="mt-3 max-w-[680px] text-[13px] leading-[1.5] text-[#6a6a6a]">
        Le segnalazioni personalizzate compaiono agli istruttori nella sezione «Della tua autoscuola». Rinominarle o
        toglierle non cambia le guide già fatte.
      </p>

      <RoadExamRoutesLink />
    </div>
  );
}

type PlanKey = "roadPlanEnabled" | "roadPlanAlertsEnabled";

function PlanToggleRow({
  title,
  description,
  checked,
  disabled,
  saving,
  onToggle,
  testId,
  divided,
}: {
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  saving: boolean;
  onToggle: () => void;
  testId: string;
  divided?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-4 px-[18px] py-4", divided && "border-t border-[#f0f0f0]")}>
      <div className={cn("min-w-0 flex-1", disabled && "opacity-50")}>
        <b className="block text-[15px] font-medium text-[#222222]">{title}</b>
        <span className="mt-0.5 block text-[13.5px] leading-[1.45] text-[#6a6a6a]">{description}</span>
      </div>
      {saving ? <LoadingDots className="mr-1" /> : null}
      <div data-testid={testId}>
        <InlineToggle checked={checked} onChange={onToggle} disabled={disabled || saving} size="lg" />
      </div>
    </div>
  );
}

/** Una scelta fra due (Ricca 07/11): riga intera cliccabile, spunta a destra. */
function ChoiceRow({
  title,
  description,
  selected,
  saving,
  onSelect,
  testId,
  divided,
}: {
  title: string;
  description: string;
  selected: boolean;
  saving: boolean;
  onSelect: () => void;
  testId: string;
  divided?: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      data-testid={testId}
      className={cn(
        "flex w-full cursor-pointer items-center gap-4 px-[18px] py-4 text-left transition-colors duration-200 first:rounded-t-[18px] last:rounded-b-[18px] hover:bg-[#fafafa]",
        divided && "border-t border-[#f0f0f0]",
      )}
    >
      <span className="min-w-0 flex-1">
        <b className="block text-[15px] font-medium text-[#222222]">{title}</b>
        <span className="mt-0.5 block text-[13.5px] leading-[1.45] text-[#6a6a6a]">{description}</span>
      </span>
      <span className="grid w-6 shrink-0 place-items-center">
        {saving ? (
          <LoadingDots />
        ) : (
          <Check
            className={cn("size-5 text-[#222222] transition-opacity duration-200", selected ? "opacity-100" : "opacity-0")}
            strokeWidth={2.2}
            aria-hidden
          />
        )}
      </span>
    </button>
  );
}

/**
 * REG-716: i percorsi d'esame sono contenuti, non impostazioni: stanno nella
 * tab «Percorsi d'esame» di Road. Qui resta solo la strada per arrivarci.
 */
function RoadExamRoutesLink() {
  const locale = useLocale();
  return (
    <Link
      href={`/${locale}/user/autoscuole/road?view=routes`}
      data-testid="road-settings-exam-routes-link"
      className="mt-[30px] flex items-center justify-between gap-4 rounded-[var(--radius)] border border-[#ebebeb] px-[18px] py-4 transition-colors duration-200 hover:bg-[#fafafa]"
    >
      <span className="min-w-0">
        <b className="block text-[15px] font-medium text-[#222222]">Percorsi d&apos;esame</b>
        <span className="text-[13px] text-[#6a6a6a]">Si disegnano e si modificano in Road › Percorsi d&apos;esame.</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-[#b0b0b0]" strokeWidth={2} />
    </Link>
  );
}

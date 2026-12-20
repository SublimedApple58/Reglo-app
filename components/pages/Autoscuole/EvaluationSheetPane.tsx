"use client";

import React from "react";
import { Reorder, useDragControls } from "motion/react";
import { GripVertical, Plus, Star, X } from "lucide-react";

import {
  getEvaluationSheet,
  saveEvaluationSheet,
} from "@/lib/actions/autoscuole-evaluation.actions";
import {
  BASE_EVALUATION_TEMPLATE,
  DEFAULT_EVALUATION_SCALE,
  EVALUATION_SCALES,
  MAX_EVALUATION_ITEMS,
  MAX_EVALUATION_LABEL_LENGTH,
  type EvaluationScale,
} from "@/lib/autoscuole/evaluation-sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { InlineToggle } from "@/components/ui/inline-toggle";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// ─── Types ───────────────────────────────────────────────────────────────────

/** Riga in editing: `id` assente = voce non ancora salvata. `key` è stabile e
 *  serve a React/Reorder anche prima che la voce esista a DB. */
type DraftItem = {
  key: string;
  id?: string;
  label: string;
  scaleMax: EvaluationScale;
};

const newKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `tmp-${Math.random().toString(36).slice(2)}`;

const scaleLabel = (scale: number) => `${scale} stelline`;

// ─── Stelline ────────────────────────────────────────────────────────────────

/** Fila di stelline non interattiva: mostra com'è fatta la voce sul telefono. */
function StarRow({
  total,
  filled,
  size = 15,
}: {
  total: number;
  filled?: number;
  size?: number;
}) {
  const on = filled ?? total;
  return (
    <span className="flex items-center gap-[3px]" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <Star
          key={i}
          width={size}
          height={size}
          strokeWidth={0}
          className={i < on ? "fill-[#222222]" : "fill-[#dddddd]"}
        />
      ))}
    </span>
  );
}

// ─── Riga voce ───────────────────────────────────────────────────────────────

function ItemRow({
  item,
  disabled,
  onChange,
  onRemove,
}: {
  item: DraftItem;
  disabled: boolean;
  onChange: (next: DraftItem) => void;
  onRemove: () => void;
}) {
  // dragListener={false} + controls sulla maniglia: altrimenti il drag parte
  // anche selezionando il testo dentro l'input del nome.
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      className="list-none border-b border-[#ebebeb] bg-white"
      whileDrag={{ scale: 1.01, boxShadow: "0 6px 20px rgba(0,0,0,0.12)" }}
    >
      {/* A 390 stelle e scala scendono sotto il nome. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 pl-3 pr-1">
        <button
          type="button"
          onPointerDown={(e) => !disabled && controls.start(e)}
          className={cn(
            "order-1 flex h-10 w-6 shrink-0 cursor-grab items-center justify-center text-[#b0b0b0] hover:text-[#222222] active:cursor-grabbing",
            disabled && "cursor-default opacity-50",
          )}
          aria-label={`Sposta ${item.label || "voce"}`}
        >
          <GripVertical className="size-4" strokeWidth={2} />
        </button>
        <input
          value={item.label}
          maxLength={MAX_EVALUATION_LABEL_LENGTH}
          disabled={disabled}
          onChange={(e) => onChange({ ...item, label: e.target.value })}
          placeholder="Nome della voce"
          className="order-2 h-10 min-w-0 flex-1 bg-transparent text-base font-normal text-[#222222] outline-none placeholder:text-[#929292]"
        />
        <div className="order-4 flex w-full items-center justify-between gap-3 pb-1 pl-9 pr-3 sm:order-3 sm:w-auto sm:p-0">
          <StarRow total={item.scaleMax} />
          <Select
            value={String(item.scaleMax)}
            disabled={disabled}
            onValueChange={(v) => onChange({ ...item, scaleMax: Number(v) as EvaluationScale })}
          >
            <SelectTrigger className="h-10 w-[140px] rounded-[var(--radius)] border-0 bg-white px-3 text-[14px] font-normal text-[#222222] shadow-clay-sink focus-visible:shadow-clay-focus data-[state=open]:shadow-clay-focus">
              <SelectValue />
            </SelectTrigger>
            {/* L'overlay Impostazioni è sopra la pagina: il dropdown deve stargli sopra. */}
            <SelectContent className="z-[300]">
              {EVALUATION_SCALES.map((scale) => (
                <SelectItem key={scale} value={String(scale)}>
                  {scaleLabel(scale)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <button
          type="button"
          onClick={onRemove}
          disabled={disabled}
          aria-label={`Togli ${item.label || "voce"}`}
          className="order-3 flex size-11 shrink-0 cursor-pointer sm:order-4 items-center justify-center rounded-full text-[#6a6a6a] transition-colors hover:bg-[#f7f7f7] hover:text-[#222222] disabled:opacity-50"
        >
          <X className="size-4" strokeWidth={2} />
        </button>
      </div>
    </Reorder.Item>
  );
}

// ─── Pane ────────────────────────────────────────────────────────────────────

export function EvaluationSheetPane() {
  const toast = useFeedbackToast();
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [enabled, setEnabled] = React.useState(false);
  const [items, setItems] = React.useState<DraftItem[]>([]);
  /** true finché l'autoscuola non ha mai salvato un pagellino: mostra il
   *  modello base invece di una lista vuota. */
  const [pristine, setPristine] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    (async () => {
      const res = await getEvaluationSheet();
      if (!alive) return;
      if (res.success) {
        setEnabled(res.data.enabled);
        setItems(
          res.data.items.map((i) => ({
            key: i.id,
            id: i.id,
            label: i.label,
            scaleMax: (i.scaleMax as EvaluationScale) ?? DEFAULT_EVALUATION_SCALE,
          })),
        );
        setPristine(res.data.items.length === 0);
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const addItem = () => {
    if (items.length >= MAX_EVALUATION_ITEMS) return;
    setPristine(false);
    setItems((prev) => [
      ...prev,
      { key: newKey(), label: "", scaleMax: DEFAULT_EVALUATION_SCALE },
    ]);
  };

  const useTemplate = () => {
    setPristine(false);
    setEnabled(true);
    setItems(
      BASE_EVALUATION_TEMPLATE.map((t) => ({
        key: newKey(),
        label: t.label,
        scaleMax: t.scaleMax,
      })),
    );
  };

  const handleSave = async () => {
    const cleaned = items.map((i) => ({ ...i, label: i.label.trim() }));
    if (cleaned.some((i) => !i.label)) {
      toast.error({ description: "Dai un nome a tutte le voci prima di salvare." });
      return;
    }
    setSaving(true);
    const res = await saveEvaluationSheet({
      enabled,
      items: cleaned.map((i) => ({ id: i.id, label: i.label, scaleMax: i.scaleMax })),
    });
    setSaving(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile salvare il pagellino." });
      return;
    }
    setItems(
      res.data.items.map((i) => ({
        key: i.id,
        id: i.id,
        label: i.label,
        scaleMax: i.scaleMax as EvaluationScale,
      })),
    );
    setPristine(false);
    toast.success({ description: "Pagellino aggiornato." });
  };

  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-[86px] w-full rounded-[var(--radius)]" />
        <Skeleton className="h-[52px] w-full rounded-[var(--radius)]" />
        <Skeleton className="h-[52px] w-full rounded-[var(--radius)]" />
        <Skeleton className="h-[52px] w-full rounded-[var(--radius)]" />
      </div>
    );
  }

  // Prima apertura: modello base pronto da adottare.
  if (pristine && !items.length) {
    return (
      <div className="py-10 text-center">
        <div className="text-[18px] font-semibold text-[#222222]">
          Modello base, 5 voci a 5 stelline
        </div>
        <div className="mx-auto mt-2 max-w-[440px] text-[15px] font-normal leading-[1.45] text-[#6a6a6a]">
          Sono le voci più usate dalle autoscuole. Puoi rinominarle, cambiarne la scala o
          toglierle in qualsiasi momento.
        </div>
        <div className="mx-auto mt-6 max-w-[440px] rounded-[var(--radius)] border border-[#ebebeb] bg-white px-4 text-left">
          {BASE_EVALUATION_TEMPLATE.map((t, i) => (
            <div
              key={t.label}
              className={cn(
                "flex items-center justify-between py-3",
                i > 0 && "border-t border-[#ebebeb]",
              )}
            >
              <span className="text-[15px] font-normal text-[#222222]">{t.label}</span>
              <StarRow total={t.scaleMax} size={16} />
            </div>
          ))}
        </div>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Button
            type="button"
            size="bare"
            onClick={useTemplate}
            className="h-12 px-6 text-base"
          >
            Usa il modello base
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="bare"
            onClick={addItem}
            className="h-12 px-6 text-base"
          >
            Parti da zero
          </Button>
        </div>
      </div>
    );
  }

  const previewItems = items.filter((i) => i.label.trim()).slice(0, 3);

  return (
    <div>
      <div className="flex items-center justify-between gap-6 border-b border-[#ebebeb] pb-6">
        <div>
          <div className="text-base font-normal text-[#222222]">Pagellino attivo</div>
          <div className="mt-1 max-w-[560px] text-sm font-normal leading-[1.45] text-[#6a6a6a]">
            Spento, gli istruttori non valutano più le guide. Le valutazioni già salvate restano leggibili.
          </div>
        </div>
        <InlineToggle
          checked={enabled}
          size="lg"
          disabled={saving}
          onChange={() => setEnabled((v) => !v)}
        />
      </div>

      <h3 className="mt-10 text-[18px] font-semibold tracking-[-0.2px] text-[#222222]">Voci</h3>
      <div className="mt-3 overflow-hidden rounded-[var(--radius)] border border-[#ebebeb]">
        <Reorder.Group
          axis="y"
          values={items}
          onReorder={setItems}
          className="flex list-none flex-col"
        >
          {items.map((item) => (
            <ItemRow
              key={item.key}
              item={item}
              disabled={saving}
              onChange={(next) =>
                setItems((prev) => prev.map((i) => (i.key === item.key ? next : i)))
              }
              onRemove={() => setItems((prev) => prev.filter((i) => i.key !== item.key))}
            />
          ))}
        </Reorder.Group>

        {items.length < MAX_EVALUATION_ITEMS && (
          <button
            type="button"
            onClick={addItem}
            disabled={saving}
            className="flex w-full cursor-pointer items-center gap-2 bg-white px-4 py-3.5 text-left text-[15px] font-normal text-[#222222] transition-colors duration-200 hover:bg-[#f7f7f7]"
          >
            <Plus className="size-3.5" strokeWidth={2} />
            Aggiungi voce
          </button>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          type="button"
          size="bare"
          onClick={handleSave}
          loading={saving}
          className="h-12 min-w-[160px] px-6 text-base"
        >
          Salva pagellino
        </Button>
        <span className="text-sm font-normal text-[#6a6a6a]">
          {items.length === 0
            ? "Nessuna voce: gli istruttori vedranno solo le stelle complessive"
            : `${items.length} ${items.length === 1 ? "voce" : "voci"}`}
        </span>
      </div>

      {previewItems.length > 0 && (
        <div className="mt-10 border-t border-[#ebebeb] pt-10">
          <h3 className="text-[18px] font-semibold tracking-[-0.2px] text-[#222222]">
            Come la vede l&apos;istruttore
          </h3>
          <div className="mt-4 w-[360px] max-w-full rounded-[var(--radius)] border border-[#ebebeb] bg-white px-4">
            {previewItems.map((item, i) => (
              <div
                key={item.key}
                className={cn(
                  "flex items-center justify-between py-3",
                  i > 0 && "border-t border-[#ebebeb]",
                )}
              >
                <span className="text-[15px] font-normal text-[#222222]">{item.label}</span>
                {/* Stelline VUOTE: l'istruttore parte da zero e tocca solo ciò
                    che vuole davvero valutare (niente più precompilazione). */}
                <StarRow total={item.scaleMax} filled={0} size={18} />
              </div>
            ))}
          </div>
          <div className="mt-3 text-sm font-normal text-[#6a6a6a]">
            L&apos;istruttore valuta solo le voci che quella guida ha toccato.
          </div>
        </div>
      )}
    </div>
  );
}

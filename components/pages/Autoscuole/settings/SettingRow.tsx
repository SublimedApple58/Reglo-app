"use client";

import * as React from "react";

import { InlineToggle } from "@/components/ui/inline-toggle";
import { cn } from "@/lib/utils";

/** Select delle righe impostazione: stessa metrica di `Input` (48, testo 16, raggio unico). */
export const SETTING_SELECT_TRIGGER_CLASS =
  "h-12 max-w-full rounded-[var(--radius)] border-0 bg-white px-4 text-[16px] font-normal text-[#222222] shadow-clay-sink focus:ring-0 focus-visible:shadow-clay-focus data-[state=open]:shadow-clay-focus";

/**
 * Riga setting flat (stile lista Airbnb): titolo 16 regolare + descrizione grigia 14,
 * toggle grande a destra. Solo il toggle è cliccabile.
 *
 * `stack` (REG-780): sotto i 640px il controllo va a tutta riga sotto il
 * testo, così una select non tronca il valore.
 */
export function SettingRow({
  title,
  titleExtra,
  description,
  checked,
  onToggle,
  control,
  nested,
  stack,
}: {
  title: string;
  titleExtra?: React.ReactNode;
  description: string;
  checked?: boolean;
  onToggle?: () => void;
  /** Sostituisce il toggle (es. select, bottone pausa) */
  control?: React.ReactNode;
  /** Riga annidata sotto un setting padre (spaziatura ridotta) */
  nested?: boolean;
  /** Sotto sm il controllo va sotto il testo, a tutta riga. */
  stack?: boolean;
}) {
  return (
    <div
      className={cn(
        stack
          ? "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
          : "flex items-center justify-between gap-6",
        nested && "mt-5",
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-[16px] font-normal text-[#222222]">
          {title}
          {titleExtra}
        </div>
        <div className="mt-1 max-w-[560px] text-[14px] font-normal leading-[1.45] text-[#6a6a6a]">
          {description}
        </div>
      </div>
      {control ?? <InlineToggle checked={Boolean(checked)} onChange={onToggle} size="lg" />}
    </div>
  );
}

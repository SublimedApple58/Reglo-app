"use client";

import * as React from "react";

import { IcoClose } from "@/components/agenda-v3/kit";
import { cn } from "@/lib/utils";

/** Filtro scelto = capsula nera, la X lo toglie; senza `onRemove` è una scorciatoia col filo al foglio dei filtri. */
export function FilterChip({ label, onRemove, onClick, className }: { label: string; onRemove?: () => void; onClick?: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onRemove ?? onClick}
      aria-label={onRemove ? `Togli il filtro ${label}` : `Filtra: ${label}`}
      className={cn(
        "flex h-10 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-4 text-[13px] font-medium leading-[18px] transition-[background-color,box-shadow,color] duration-200 ease-v2",
        onRemove ? "bg-[#222222] text-white" : "bg-white text-[#222222] shadow-[inset_0_0_0_1px_#dddddd] hover:bg-[#f7f7f7]",
        className,
      )}
    >
      {label}
      {onRemove ? (
        <span aria-hidden className="-mr-1.5 grid size-[18px] place-items-center rounded-full bg-white/20">
          <IcoClose size={10} />
        </span>
      ) : null}
    </button>
  );
}

"use client";

import React from "react";
import { cn } from "@/lib/utils";

/**
 * ToggleChip — casella di scelta multipla (UI v2): raggio unico, spenta col filo
 * grigio chiaro e testo grigio, accesa col filo #222 da 1,5px su bianco (come i
 * giorni di Visualizzazione e della disponibilità). Cambio in dissolvenza 200 ms.
 * Used for day selectors, duration selectors, filter chips.
 */
export function ToggleChip({
  active,
  onClick,
  children,
  size = "default",
  className,
  disabled,
  "aria-label": ariaLabel,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  size?: "sm" | "default";
  className?: string;
  disabled?: boolean;
  "aria-label"?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      aria-label={ariaLabel}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "cursor-pointer rounded-[var(--radius)] bg-white font-normal transition-[color,box-shadow] duration-200 ease-out",
        size === "sm"
          ? "h-9 min-w-[48px] px-3 text-[13px]"
          : "h-10 min-w-[52px] px-4 text-[14px]",
        active
          ? "text-[#222222] shadow-[inset_0_0_0_1.5px_#222222]"
          : "text-[#929292] shadow-[inset_0_0_0_1px_#dddddd] hover:text-[#222222] hover:shadow-[inset_0_0_0_1px_#b0b0b0]",
        disabled && "pointer-events-none opacity-40",
        className,
      )}
    >
      {children}
    </button>
  );
}

"use client";

import React from "react";
import { cn } from "@/lib/utils";

/**
 * ToggleChip — chip di filtro/scelta (UI v2, come i filtri Airbnb): raggio unico
 * 12, spenta bianca col filo grigio (nero al passaggio), accesa nera; il colore
 * cambia in dissolvenza 200 ms. Non si trascina.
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
        "cursor-pointer rounded-[var(--radius)] font-normal transition-[background-color,color,box-shadow] duration-200 ease-out",
        size === "sm"
          ? "h-8 px-3 text-[13px]"
          : "h-9 px-4 text-[14px]",
        active
          ? "bg-[#222222] text-white shadow-[inset_0_0_0_1px_#222222]"
          : "bg-white text-[#222222] shadow-[inset_0_0_0_1px_#dddddd] hover:shadow-[inset_0_0_0_1px_#222222]",
        disabled && "pointer-events-none opacity-40",
        className,
      )}
    >
      {children}
    </button>
  );
}

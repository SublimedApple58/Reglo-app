"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { IcoPlus } from "@/components/agenda-v3/kit";

/**
 * «+ Aggiungi …» delle testate di sezione: il `Button` secondario da 40 col più, con `data-testid` per gli e2e.
 */
export function AddButton({
  children,
  onClick,
  testId,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  testId?: string;
  disabled?: boolean;
}) {
  return (
    <Button type="button" variant="secondary" size="sm" onClick={onClick} disabled={disabled} data-testid={testId}>
      <IcoPlus size={16} />
      {children}
    </Button>
  );
}

/** Campo con etichetta flottante (come «Nome» di Sede e luoghi): 56 di altezza, filo #b0b0b0. */
export function FloatingField({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  autoFocus,
  onEnter,
  testId,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
  autoFocus?: boolean;
  onEnter?: () => void;
  testId?: string;
}) {
  return (
    <label className="flex min-h-[58px] cursor-text flex-col justify-center rounded-[var(--radius)] border border-[#b0b0b0] bg-white px-3.5 py-2 transition-[border-color,box-shadow] duration-[180ms] ease-v2 focus-within:border-[#222222] focus-within:shadow-[inset_0_0_0_1px_#222222]">
      <span className="text-[12px] leading-4 text-[#6a6a6a]">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && onEnter) {
            e.preventDefault();
            onEnter();
          }
        }}
        placeholder={placeholder}
        maxLength={maxLength}
        autoFocus={autoFocus}
        autoComplete="off"
        data-testid={testId}
        className="w-full border-0 bg-transparent p-0 text-[16px] leading-6 text-[#222222] outline-none placeholder:text-[#929292]"
      />
    </label>
  );
}

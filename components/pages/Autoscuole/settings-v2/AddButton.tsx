"use client";

import * as React from "react";
import { IcoPlus } from "@/components/agenda-v3/kit";

/**
 * «+ Aggiungi …» delle testate di sezione: lo stesso bottone secondario di
 * `OutlineButton`: il secondario grigio delle azioni (piano ui/009: un solo stile), con `data-testid` per gli e2e.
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
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-[12px] bg-[#f2f2f2] px-4 text-[14px] font-semibold text-[#222222] transition-[background-color,transform,opacity] duration-150 hover:bg-[#e8e8e8] active:scale-[0.98] disabled:cursor-default disabled:opacity-40 disabled:hover:bg-[#f2f2f2] disabled:active:scale-100"
    >
      <IcoPlus size={16} />
      {children}
    </button>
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

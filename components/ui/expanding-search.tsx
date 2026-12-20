"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Ricerca unica della web app v2 (Tiziano, 20/12/2026): un BOTTONE con la lente
 * che al tocco si allarga in campo, come nell'Agenda v3. Mai un campo sempre aperto
 * nelle barre delle pagine. Si richiude da sola quando perde il fuoco ed è vuota;
 * Esc svuota e chiude; con del testo compare la X per svuotare.
 * L'apertura è interna; `open`/`onOpenChange` restano opzionali per chi la controlla.
 * Le ricerche DENTRO una vista di scelta (elenco allievi in un foglio) restano campi
 * aperti con il fuoco: lì cercare è l'unica cosa da fare.
 */
export function ExpandingSearch({
  value,
  onChange,
  open: openProp,
  onOpenChange,
  placeholder = "Cerca",
  ariaLabel,
  width = 300,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  placeholder?: string;
  ariaLabel?: string;
  width?: number;
  className?: string;
}) {
  const [openState, setOpenState] = React.useState(false);
  const open = (openProp ?? openState) || value.length > 0;
  const setOpen = (o: boolean) => {
    setOpenState(o);
    onOpenChange?.(o);
  };
  const ref = React.useRef<HTMLInputElement>(null);

  return (
    <div
      role="search"
      className={cn(
        "relative flex h-11 shrink-0 cursor-pointer items-center overflow-hidden rounded-[var(--radius)] text-[#222222]",
        "transition-[width,box-shadow,background-color] duration-[260ms] ease-[cubic-bezier(0.2,0,0,1)]",
        open ? "cursor-text bg-white shadow-[inset_0_0_0_1px_#b0b0b0]" : "hover:bg-[#f7f7f7]",
        className,
      )}
      style={{ width: open ? width : 44 }}
      onClick={() => {
        if (!open) setOpen(true);
        ref.current?.focus();
      }}
    >
      <svg aria-hidden width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="mx-3 flex-none">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => !value && setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            onChange("");
            setOpen(false);
            ref.current?.blur();
          }
        }}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        tabIndex={open ? 0 : -1}
        className={cn(
          "min-w-0 flex-1 border-0 bg-transparent pr-2 text-[16px] text-[#222222] outline-none placeholder:text-[#6a6a6a]",
          "transition-opacity duration-200 ease-[cubic-bezier(0.2,0,0,1)]",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />
      {!open && (
        <button type="button" aria-label={ariaLabel ?? placeholder} className="absolute inset-0" onClick={() => { setOpen(true); ref.current?.focus(); }} />
      )}
      {value && (
        <button
          type="button"
          aria-label="Svuota la ricerca"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            onChange("");
            ref.current?.focus();
          }}
          className="mr-2.5 flex size-6 flex-none items-center justify-center rounded-full bg-[#ebebeb] text-[#222222] transition-colors hover:bg-[#dddddd]"
        >
          <svg aria-hidden width={10} height={10} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      )}
    </div>
  );
}

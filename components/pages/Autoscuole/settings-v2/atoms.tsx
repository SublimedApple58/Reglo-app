"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { SidePanel } from "@/components/agenda-v3/kit";
import { cn } from "@/lib/utils";

/**
 * Atomi delle Impostazioni v2 (piano 004): righe, tessere, contatore − +,
 * titolo e pannello laterale. Nati in Gestione autonoma (fase 7), usati da
 * Sede e luoghi, Prenotazioni e allievi e Policy tipi guida (fase 8).
 */

/** Campo orario delle anteprime: 48 di altezza, filo #b0b0b0, raggio unico. */
export const TIME_FIELD =
  "h-12 w-auto min-w-[104px] justify-start rounded-[var(--radius)] border border-[#b0b0b0] bg-white px-3.5 text-[16px] tabular-nums text-[#222222] shadow-none transition-colors duration-150 hover:border-[#222222] data-[state=open]:border-[#222222] [&>svg]:hidden";

export const FADE = "animate-[settings-fade_240ms_cubic-bezier(0.25,0.1,0.25,1)]";

/** Riga impostazione (misure di Airbnb): 24 · etichetta 16/20 a 600 · 4 · valore 14/18 grigio · 24, filo; comando a destra all'altezza dell'etichetta. */
export function SettingRow({
  title,
  sub,
  right,
  children,
  testId,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  right?: React.ReactNode;
  children?: React.ReactNode;
  testId?: string;
}) {
  return (
    <div data-testid={testId} className={cn("flex flex-wrap justify-between gap-x-6 gap-y-4 border-b border-line py-6", sub || children ? "items-start" : "items-center")}>
      <div className="min-w-[220px] flex-1">
        <div className="text-[16px] font-semibold leading-5 text-ink">{title}</div>
        {sub ? <div className="mt-1 text-[14px] leading-[18px] text-ink-2">{sub}</div> : null}
        {children}
      </div>
      {right}
    </div>
  );
}

/** Tessere a larghezza uguale (durate, orari dell'avviso): scelta = filo 2px nero. */
export function Tiles<T extends string | number>({
  items,
  selected,
  onToggle,
  cols,
  small,
  label,
  testId,
  className,
}: {
  items: T[];
  selected: T[];
  onToggle: (v: T) => void;
  cols: number;
  small?: boolean;
  label: (v: T) => string;
  /** `data-testid` di ogni tessera (es. `location-license-B`). */
  testId?: (v: T) => string;
  className?: string;
}) {
  return (
    <div
      className={cn("mt-4 grid", small ? "gap-2" : "gap-3", className)}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {items.map((it) => {
        const on = selected.includes(it);
        return (
          <button
            key={String(it)}
            type="button"
            aria-pressed={on}
            data-testid={testId?.(it)}
            onClick={() => onToggle(it)}
            className={cn(
              "grid cursor-pointer place-items-center rounded-[var(--radius)] tabular-nums text-[#222222] transition-[box-shadow,background-color] duration-200 ease-out",
              small ? "h-12 text-[14px]" : "h-14 text-[16px]",
              on
                ? "bg-[#f7f7f7] font-semibold shadow-[inset_0_0_0_2px_#222222]"
                : "bg-white shadow-[inset_0_0_0_1px_#dddddd] hover:shadow-[inset_0_0_0_1px_#222222]",
            )}
          >
            {label(it)}
          </button>
        );
      })}
    </div>
  );
}

export const PanelTitle = ({ title, sub }: { title: string; sub?: string }) => (
  <div className="pt-2">
    <div className="text-[26px] font-semibold leading-8 tracking-[-0.5px] text-[#222222]">{title}</div>
    {sub ? <p className="mt-1 text-[14px] leading-5 text-[#6a6a6a]">{sub}</p> : null}
  </div>
);


/** Contatore − + (36 tondo, grigio pieno): valore al centro, tetti spenti. */
export function Stepper({
  value,
  label,
  onChange,
  min,
  max,
  step = 1,
  options,
  ariaLabel,
  width = 112,
}: {
  value: number;
  label: (v: number) => string;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Valori ammessi in ordine (preavviso: 1, 2, 4…): − e + saltano al vicino. */
  options?: readonly number[];
  ariaLabel: string;
  width?: number;
}) {
  const idx = options ? options.indexOf(value) : -1;
  const prev = options ? (idx > 0 ? options[idx - 1] : idx === -1 ? [...options].reverse().find((o) => o < value) : undefined) : value - step;
  const next = options ? (idx >= 0 && idx < options.length - 1 ? options[idx + 1] : idx === -1 ? options.find((o) => o > value) : undefined) : value + step;
  const canDown = prev !== undefined && (min === undefined || prev >= min);
  const canUp = next !== undefined && (max === undefined || next <= max);
  const btn =
    "grid size-9 shrink-0 cursor-pointer place-items-center rounded-full bg-[#f2f2f2] text-[#222222] transition-[background-color,transform] duration-150 hover:bg-[#e8e8e8] active:scale-95 disabled:cursor-not-allowed disabled:text-[#c1c1c1] disabled:hover:bg-[#f2f2f2] disabled:active:scale-100";
  return (
    <div role="group" aria-label={ariaLabel} className="inline-flex items-center gap-3">
      <button type="button" aria-label="Meno" disabled={!canDown} onClick={() => canDown && onChange(prev!)} className={btn}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M5 12h14" /></svg>
      </button>
      <span className="text-center text-[16px] tabular-nums text-[#222222]" style={{ minWidth: width }} aria-live="polite">
        {label(value)}
      </span>
      <button type="button" aria-label="Più" disabled={!canUp} onClick={() => canUp && onChange(next!)} className={btn}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
      </button>
    </div>
  );
}

/** Pannello laterale delle Impostazioni (440, sotto la testata da 72), in portale su body. */
export function SettingsSidePanel(props: React.ComponentProps<typeof SidePanel>) {
  const [host, setHost] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => setHost(document.body), []);
  return host ? createPortal(<SidePanel top={72} {...props} />, host) : null;
}

/** Valore numerico a contatore che salva al rilascio: niente salvataggio a ogni clic ravvicinato. */
export function useDebouncedCommit<T>(value: T, commit: (v: T) => void, delay = 600) {
  const [draft, setDraft] = React.useState(value);
  const timer = React.useRef<number | null>(null);
  const latest = React.useRef(commit);
  latest.current = commit;
  React.useEffect(() => {
    if (timer.current === null) setDraft(value);
  }, [value]);
  React.useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);
  const change = (v: T) => {
    setDraft(v);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      latest.current(v);
    }, delay);
  };
  return [draft, change] as const;
}

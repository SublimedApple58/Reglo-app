"use client";

import * as React from "react";
import { TimePickerInput } from "@/components/ui/time-picker";
import { LoadingDots } from "@/components/ui/loading-dots";
import { cn } from "@/lib/utils";
import { groupDaysByRanges, scheduleFromWeekly } from "@/lib/autoscuole/weekly-schedule";

/** Fascia oraria: `locationId` assente = tutti i luoghi (REG-705c). */
export type Range = { startMinutes: number; endMinutes: number; locationId?: string | null };

export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
export const DAY_NAME: Record<number, string> = { 1: "Lunedì", 2: "Martedì", 3: "Mercoledì", 4: "Giovedì", 5: "Venerdì", 6: "Sabato", 0: "Domenica" };
export const MONTHS = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];

const pad2 = (n: number) => String(n).padStart(2, "0");
export const mmToLabel = (m: number) => `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
export const labelToMm = (l: string) => {
  const [h, m] = l.split(":").map(Number);
  return h * 60 + m;
};
/** «08–13» nelle celle del calendario; i minuti solo se ci sono («08:30–13»). */
export const compactRange = (r: Range) => {
  const f = (m: number) => (m % 60 ? mmToLabel(m) : pad2(Math.floor(m / 60)));
  return `${f(r.startMinutes)}–${f(r.endMinutes)}`;
};
export const rangesText = (rs: Range[]) => rs.map((r) => `${mmToLabel(r.startMinutes)}–${mmToLabel(r.endMinutes)}`).join(", ");

/** Fascia suggerita quando se ne aggiunge una: un'ora dopo l'ultima. */
export const nextRangeAfter = (rs: Range[]): Range => {
  if (!rs.length) return { startMinutes: 9 * 60, endMinutes: 18 * 60 };
  const start = Math.min(rs[rs.length - 1].endMinutes + 60, 21 * 60);
  return { startMinutes: start, endMinutes: Math.min(start + 120, 23 * 60) };
};

/** Campo orario delle anteprime: 104 × 48, filo #b0b0b0, raggio unico. */
const TIME_FIELD =
  "h-12 w-[104px] justify-start rounded-[var(--radius)] border border-[#b0b0b0] bg-white px-3.5 text-[16px] tabular-nums text-[#222222] shadow-none transition-colors duration-150 hover:border-[#222222] data-[state=open]:border-[#222222] [&>svg]:hidden";

export function TimeRangeFields({
  range,
  onChange,
  label,
}: {
  range: Range;
  onChange: (side: "a" | "b", value: string) => void;
  label: string;
}) {
  return (
    <div className="flex items-center gap-2" aria-label={label} role="group">
      <TimePickerInput value={mmToLabel(range.startMinutes)} onChange={(v) => onChange("a", v)} minTime="06:00" maxTime="23:00" className={TIME_FIELD} />
      <span className="text-[#6a6a6a]">–</span>
      <TimePickerInput value={mmToLabel(range.endMinutes)} onChange={(v) => onChange("b", v)} minTime="06:00" maxTime="24:00" className={TIME_FIELD} />
    </div>
  );
}

export function RoundIcon({
  label,
  onClick,
  children,
  className,
  disabled,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
  /** Spento davvero (niente fuoco né clic), non solo sbiadito. */
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-[#222222] transition-[background-color,opacity,transform] duration-150 hover:bg-[#f7f7f7] active:scale-95 disabled:pointer-events-none disabled:opacity-30",
        className,
      )}
    >
      {children}
    </button>
  );
}

const svg = (d: React.ReactNode, size = 20, w = 2) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);
export const IcoX = ({ size = 18 }: { size?: number }) => svg(<path d="M6 6l12 12M18 6 6 18" />, size);
export const IcoPlus = ({ size = 20 }: { size?: number }) => svg(<path d="M12 5v14M5 12h14" />, size);
export const IcoCopy = ({ size = 18 }: { size?: number }) =>
  svg(
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>,
    size,
    1.8,
  );
export const IcoChevL = ({ size = 18 }: { size?: number }) => svg(<path d="m15 18-6-6 6-6" />, size);
export const IcoChevR = ({ size = 18 }: { size?: number }) => svg(<path d="m9 18 6-6-6-6" />, size);

/** Comando delle righe (Modifica, Rimuovi…): bottone secondario grigio come il mobile (mai testo sottolineato, Tiziano 22/12/2026), coi tre puntini mentre lavora. */
export function RowLink({
  children,
  onClick,
  busy,
  className,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  busy?: boolean;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy || disabled}
      aria-busy={busy || undefined}
      className={cn(
        "relative inline-flex h-10 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-[12px] bg-[#f2f2f2] px-4 text-[14px] font-semibold leading-[18px] text-[#222222] transition-[background-color,transform] duration-200 hover:bg-[#e8e8e8] active:scale-[0.97] disabled:cursor-default disabled:hover:bg-[#f2f2f2]",
        disabled && !busy && "opacity-40",
        className,
      )}
    >
      <span className={busy ? "opacity-0" : undefined}>{children}</span>
      {busy ? (
        <span className="absolute inset-0 grid place-items-center">
          <LoadingDots className="scale-[0.6]" />
        </span>
      ) : null}
    </button>
  );
}

/** Titolo di sezione (22/600) con sottotitolo corto attaccato. */
export function SectionHead({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h3 className="text-[22px] font-semibold leading-[26px] tracking-[-0.4px] text-[#222222]">{title}</h3>
        {sub ? <p className="mt-1 max-w-[560px] text-[14px] leading-5 text-[#6a6a6a]">{sub}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** Bottone secondario vero, come «Aggiungi malattia»: il grigio delle azioni (piano ui/009, un solo stile di secondario). */
export function OutlineButton({
  children,
  onClick,
  className,
}: {
  children: React.ReactNode;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-[12px] bg-[#f2f2f2] px-4 text-[14px] font-semibold text-[#222222] transition-[background-color,transform,opacity] duration-150 hover:bg-[#e8e8e8] active:scale-[0.98]${className ? ` ${className}` : ""}`}
    >
      {children}
    </button>
  );
}

/** CTA primaria della testata («Aggiungi istruttore»). */
export function PrimaryButton({ children, onClick, testId }: { children: React.ReactNode; onClick: () => void; testId?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      data-cta=""
      className="inline-flex h-12 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-[var(--radius)] bg-brand px-6 text-[16px] font-semibold text-brand-on transition-[background-color,transform] duration-150 hover:bg-brand-hover active:scale-[0.98]"
    >
      {children}
    </button>
  );
}

const DAY_SHORT: Record<number, string> = { 1: "Lun", 2: "Mar", 3: "Mer", 4: "Gio", 5: "Ven", 6: "Sab", 0: "Dom" };

/** «Lun–Ven» · «Lun · Mer · Ven»: comprime i giorni contigui nell'ordine Lun→Dom. */
export function compressDays(days: number[]): string {
  const idx = days
    .map((d) => DAY_ORDER.indexOf(d as (typeof DAY_ORDER)[number]))
    .filter((i) => i >= 0)
    .sort((a, b) => a - b);
  const runs: Array<[number, number]> = [];
  for (const i of idx) {
    const last = runs[runs.length - 1];
    if (last && i === last[1] + 1) last[1] = i;
    else runs.push([i, i]);
  }
  return runs
    .map(([a, b]) =>
      b - a >= 2
        ? `${DAY_SHORT[DAY_ORDER[a]]}–${DAY_SHORT[DAY_ORDER[b]]}`
        : Array.from({ length: b - a + 1 }, (_, k) => DAY_SHORT[DAY_ORDER[a + k]]).join(" · "),
    )
    .join(" · ");
}

/** Colonna «Settimana tipo»/«Orari» delle liste: «Lun–Ven · 08:00–13:00», o «Orari diversi per giorno». */
export function weekSummary(w: Parameters<typeof scheduleFromWeekly>[0]): string | null {
  const groups = groupDaysByRanges(scheduleFromWeekly(w), DAY_ORDER);
  if (!groups.length) return null;
  if (groups.length > 1) return "Orari diversi per giorno";
  return `${compressDays(groups[0].days)} · ${rangesText(groups[0].ranges)}`;
}

/**
 * Porta la vista sulla «Settimana tipo» della scheda aperta e mette il fuoco sul primo comando.
 * Serve alle strisce «Imposta gli orari»: sul desktop la scheda è già aperta a destra
 * e senza questo il clic non mostrerebbe niente.
 */
export function revealWeekEditor() {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>('[data-testid="week-editor"]');
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      el.querySelector<HTMLElement>("button:not([disabled])")?.focus({ preventScroll: true });
    }),
  );
}

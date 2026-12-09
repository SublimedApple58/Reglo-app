"use client";

import * as React from "react";

import { LoadingDots } from "@/components/ui/loading-dots";
import { cn } from "@/lib/utils";

/**
 * REG-861 — pezzi della pagina del genitore, 1:1 con l'anteprima approvata
 * `plans/gestionale/anteprime-approvate/reg-844/genitore.html` (g01–g04):
 * testata con la scuola, barra dei passi, titolo, bottoni a capsula, righe.
 */

export const EASE = "cubic-bezier(.33,1,.68,1)";

/** Dissolvenza d'entrata dei contenuti (240 ms, come `.fade` dell'anteprima). */
export function FadeStyles() {
  return (
    <style>{`@keyframes guardian-fade{from{opacity:0}}.guardian-fade{animation:guardian-fade 240ms ${EASE} both}@keyframes guardian-pulse{to{opacity:.55}}.guardian-sk{background:#F1F1F1;animation:guardian-pulse 1.1s ease-in-out infinite alternate}`}</style>
  );
}

export function Shell({ school, bar, children, foot }: {
  school: string | null;
  /** Passi accesi (1–3); 0 = niente barra (g01). */
  bar?: number;
  children: React.ReactNode;
  foot?: React.ReactNode;
}) {
  return (
    <main className="flex min-h-svh flex-col bg-white text-[#222222] antialiased">
      <FadeStyles />
      <header className="sticky top-0 z-10 bg-white">
        <div className="mx-auto w-full max-w-[480px]">
          <div className="flex h-16 items-center gap-[10px] px-5 text-[15px] font-semibold">
            {school ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/settings/sede-autoscuola.png" alt="" className="size-[34px] object-contain" />
                <span className="truncate">{school}</span>
              </>
            ) : null}
          </div>
          {bar ? (
            <div className="flex gap-1.5 px-5" aria-label={`Passo ${bar} di 3`}>
              {[1, 2, 3].map((i) => (
                <i
                  key={i}
                  className="h-[3px] flex-1 rounded-[2px]"
                  style={{ background: i <= bar ? "#111111" : "#ececec", transition: `background 250ms ${EASE}` }}
                />
              ))}
            </div>
          ) : null}
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-[480px] flex-1 flex-col">{children}</div>
      {foot ? (
        <footer className="sticky bottom-0 z-10 bg-white">
          <div className="mx-auto flex w-full max-w-[480px] flex-col gap-2.5 px-5 pb-[max(34px,env(safe-area-inset-bottom))] pt-3">
            {foot}
          </div>
        </footer>
      ) : null}
    </main>
  );
}

export function Title({ title, sub }: { title: string; sub?: React.ReactNode }) {
  return (
    <>
      <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.6px] text-[#111111]">{title}</h1>
      {sub ? <p className="mt-2 text-[15.5px] font-medium leading-[22px] text-[#6a6a6a]">{sub}</p> : null}
    </>
  );
}

/** Contenuto di un passo: entra con la dissolvenza a ogni cambio di passo. */
export function Main({ children }: { children: React.ReactNode }) {
  return <section className="guardian-fade flex-1 px-5 pb-6 pt-[26px]">{children}</section>;
}

export const Block = ({ children }: { children: React.ReactNode }) => (
  <div className="mt-[26px] flex flex-col gap-4">{children}</div>
);

export function Button({
  children,
  onClick,
  disabled,
  loading,
  variant = "primary",
  testId,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: "primary" | "outline";
  testId?: string;
}) {
  const off = disabled && !loading;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      data-testid={testId}
      className={cn(
        "inline-flex h-[52px] w-full items-center justify-center rounded-full text-[16px] font-semibold active:scale-[.98]",
        variant === "outline"
          ? cn("bg-white shadow-clay-raise", off ? "text-[#b0b0b0]" : "text-[#111111]")
          : off
            ? "bg-[#d9d9d9] text-white shadow-none"
            : "bg-[#1e1e1e] text-white shadow-clay-cta",
      )}
      style={{ transition: `transform 200ms ${EASE}, background-color 200ms ${EASE}, color 200ms ${EASE}` }}
    >
      {loading ? <LoadingDots /> : children}
    </button>
  );
}

/** Riga del dettaglio (`.drow`): etichetta a sinistra, valore grigio a destra. */
export function Row({ label, value, lead }: { label: string; value?: React.ReactNode; lead?: React.ReactNode }) {
  return (
    <div className="flex min-h-[60px] items-center gap-3.5 py-3">
      {lead}
      <div className="min-w-0 flex-1 text-[15px] font-medium leading-[1.3] text-[#222222]">{label}</div>
      {value != null ? (
        <div className="min-w-0 break-words text-right text-[15px] font-medium text-[#6a6a6a]">{value}</div>
      ) : null}
    </div>
  );
}

export const Rows = ({ children }: { children: React.ReactNode }) => (
  <div className="[&>div+div]:border-t [&>div+div]:border-[#efefef]">{children}</div>
);

export function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <div className="mb-[7px] ml-[2px] text-[14px] font-medium">{label}</div>
      {children}
      {error ? (
        <div className="guardian-fade ml-[2px] mt-1.5 text-[13px] font-medium text-[#d92d20]">{error}</div>
      ) : null}
    </label>
  );
}

export const inputClass = (invalid?: boolean) =>
  cn(
    "h-11 w-full rounded-[18px] bg-white px-3.5 text-[16px] font-medium text-[#222222] outline-none placeholder:text-[#b0b0b0] focus:shadow-clay-focus",
    invalid ? "shadow-[inset_0_0_0_1.5px_#d92d20]" : "shadow-clay-sink",
  );

/**
 * Segmentato trascinabile (come `ClaySegmented` del mobile): il cursore nero
 * segue il dito e al rilascio si ferma sull'opzione più vicina.
 */
export function DragSegmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const track = React.useRef<HTMLDivElement>(null);
  const [drag, setDrag] = React.useState<number | null>(null);
  const start = React.useRef<{ x: number; moved: boolean } | null>(null);
  const n = options.length;
  const index = Math.max(0, options.findIndex((o) => o.value === value));

  const fraction = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    const inner = r.width - 8;
    return Math.min(n - 1, Math.max(0, (clientX - r.left - 4) / (inner / n) - 0.5));
  };
  const pos = drag ?? index;

  return (
    <div
      ref={track}
      role="tablist"
      className="relative flex touch-none select-none rounded-full bg-white p-1 shadow-clay-sink"
      onPointerDown={(e) => {
        start.current = { x: e.clientX, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        if (!start.current.moved && Math.abs(e.clientX - start.current.x) < 4) return;
        start.current.moved = true;
        setDrag(fraction(e.clientX));
      }}
      onPointerUp={(e) => {
        if (!start.current) return;
        const target = Math.round(fraction(e.clientX));
        start.current = null;
        setDrag(null);
        if (options[target] && options[target].value !== value) onChange(options[target].value);
      }}
      onPointerCancel={() => {
        start.current = null;
        setDrag(null);
      }}
    >
      <span
        aria-hidden
        className="absolute bottom-1 left-1 top-1 rounded-full bg-[#1e1e1e] shadow-clay-ink-sm"
        style={{
          width: `calc((100% - 8px) / ${n})`,
          transform: `translateX(${pos * 100}%)`,
          transition: drag === null ? `transform 250ms ${EASE}` : "none",
        }}
      />
      {options.map((o, i) => {
        const on = Math.round(pos) === i;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={o.value === value}
            // Da tastiera (Invio/Spazio): il tocco lo gestisce il binario sopra.
            onClick={(e) => {
              if (e.detail === 0 && o.value !== value) onChange(o.value);
            }}
            className="relative z-[1] flex h-9 flex-1 items-center justify-center whitespace-nowrap rounded-full text-[13px] font-semibold"
            style={{ color: on ? "#ffffff" : "#6a6a6a", transition: `color 200ms ${EASE}` }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

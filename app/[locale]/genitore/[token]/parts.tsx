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
          <div className="flex h-16 items-center gap-[10px] px-5 text-[16px] font-semibold">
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
                  style={{ background: i <= bar ? "#222222" : "#ececec", transition: `background 250ms ${EASE}` }}
                />
              ))}
            </div>
          ) : null}
        </div>
      </header>
      <div className={cn("mx-auto flex w-full max-w-[480px] flex-1 flex-col", foot && "md:flex-none md:pt-6")}>{children}</div>
      {/* Barra fissa in fondo solo su telefono; da md la CTA segue subito il contenuto. */}
      {foot ? (
        <footer className="sticky bottom-0 z-10 bg-white md:static">
          <div className="mx-auto flex w-full max-w-[480px] flex-col gap-2.5 px-5 pb-[max(34px,env(safe-area-inset-bottom))] pt-3 md:pb-16">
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
      <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.6px] text-[#222222]">{title}</h1>
      {sub ? <p className="mt-2 text-[16px] font-normal leading-[22px] text-[#6a6a6a]">{sub}</p> : null}
    </>
  );
}

/** Contenuto di un passo: entra con la dissolvenza a ogni cambio di passo. */
export function Main({ children }: { children: React.ReactNode }) {
  return <section className="guardian-fade flex-1 px-5 pb-6 pt-[26px] md:flex-none">{children}</section>;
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
        // v2: raggio unico, niente capsule né ombre clay.
        "inline-flex h-12 w-full items-center justify-center rounded-[var(--radius)] text-[16px] font-semibold active:scale-[.98]",
        variant === "outline"
          ? cn("bg-white shadow-[inset_0_0_0_1px_#222222]", off ? "text-[#b0b0b0] shadow-[inset_0_0_0_1px_#dddddd]" : "text-[#222222]")
          : off
            ? "bg-[#dddddd] text-white"
            : "bg-brand text-brand-on hover:bg-brand-hover",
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
      <div className="min-w-0 flex-1 text-[15px] font-normal leading-[1.3] text-[#222222]">{label}</div>
      {value != null ? (
        <div className="min-w-0 break-words text-right text-[15px] font-normal text-[#6a6a6a]">{value}</div>
      ) : null}
    </div>
  );
}

export const Rows = ({ children }: { children: React.ReactNode }) => (
  <div className="[&>div+div]:border-t [&>div+div]:border-[#ebebeb]">{children}</div>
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
      <div className="mb-2 text-[14px] font-normal">{label}</div>
      {children}
      {error ? (
        <div className="guardian-fade mt-1.5 text-[14px] font-normal text-[#c13515]">{error}</div>
      ) : null}
    </label>
  );
}

export const inputClass = (invalid?: boolean) =>
  cn(
    // v2: campo 48, filo #B0B0B0, al fuoco 2px #222, errore filo rosso.
    "h-12 w-full rounded-[var(--radius)] border bg-white px-4 text-[16px] font-normal text-[#222222] outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-[#929292]",
    invalid
      ? "border-[#c13515] shadow-[inset_0_0_0_1px_#c13515]"
      : "border-[#b0b0b0] hover:border-[#717171] focus:border-[#222222] focus:shadow-[inset_0_0_0_1px_#222222]",
  );

// Il segmentato trascinabile è un componente unico di tutta la web app (REG-865).
export { DragSegmented } from "@/components/ui/drag-segmented";

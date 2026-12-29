"use client";

/**
 * Road v2 (piano plans/ui/005-giro-finale-v2.md, punto 3) — i pezzi comuni
 * delle schede di Road: variabili del kit, dissolvenza, link con l'aspetto dei
 * bottoni, titoli di sezione, stati vuoti e d'errore. La cornice sta in
 * `road-frame.tsx`, i filtri in `road-filters.tsx`.
 */

import * as React from "react";
import { buttonVariants } from "@/components/ui/button";

import { Btn } from "@/components/agenda-v3/kit";
import { cn } from "@/lib/utils";

/**
 * Le variabili del kit (inchiostro, fili, raggio, curva) sulla radice delle
 * pagine Road: `Btn`, `Row` e compagni le leggono da qui.
 */
export const ROAD_VARS = {
  "--ink": "#222222",
  "--ink2": "#6a6a6a",
  "--ink3": "#929292",
  "--fill": "#f2f2f2",
  "--fill-pressed": "#e8e8e8",
  "--hover": "#f7f7f7",
  "--line": "#ebebeb",
  "--line-strong": "#dddddd",
  "--field": "#b0b0b0",
  "--r": "var(--radius)",
  "--ease": "cubic-bezier(0.2, 0, 0, 1)",
  "--danger": "#c13515",
} as React.CSSProperties;

/** Dissolvenza di entrata (200 ms, solo opacità): contenuti, viste, sotto-parti di un pannello. */
export const FADE = "animate-[settings-fade_240ms_cubic-bezier(0.25,0.1,0.25,1)_both]";

/** Ciò che galleggia sulla mappa (card della guida, mirino, tratto). */
export const ROAD_FLOAT =
  "rounded-[var(--radius)] bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_8px_28px_rgba(0,0,0,0.18)]";

/** Link con l'aspetto del `Button` unico: primaria e secondaria alte 48, secondaria da 40. */
export const LINK_PRIMARY = buttonVariants();
export const LINK_SECONDARY = buttonVariants({ variant: "secondary" });

/** Titolo di sezione dentro una colonna (18 semibold) con la nota corta attaccata. */
export function RoadSectionTitle({ title, aside, className }: { title: React.ReactNode; aside?: React.ReactNode; className?: string }) {
  return (
    <h3 className={cn("flex items-baseline justify-between gap-3 text-[18px] font-semibold leading-6 tracking-[-0.2px] text-[#222222]", className)}>
      <span className="min-w-0">{title}</span>
      {aside ? <span className="shrink-0 text-[14px] font-normal tracking-normal text-[#6a6a6a]">{aside}</span> : null}
    </h3>
  );
}

/** Stato vuoto centrato: titolo, una riga corta, al più un comando. */
export function RoadEmpty({
  title,
  children,
  action,
  testId,
  className,
}: {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  testId?: string;
  className?: string;
}) {
  return (
    <div data-testid={testId} className={cn("flex min-h-[240px] flex-col items-center justify-center px-4 text-center", className)}>
      <b className="text-[18px] font-semibold text-[#222222]">{title}</b>
      {children ? <p className="mt-1 max-w-[440px] text-[15px] leading-[1.45] text-[#6a6a6a]">{children}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function RoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <RoadEmpty
      title="Non siamo riusciti a caricare i dati"
      action={
        <Btn variant="secondary" onClick={onRetry}>
          Riprova
        </Btn>
      }
    >
      {message}
    </RoadEmpty>
  );
}


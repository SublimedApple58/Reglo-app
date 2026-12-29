"use client";

import * as React from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * REG-778 — l'unica tab bar della web app: testo, linea grigia sotto e una
 * linea nera che si allarga sotto la scheda attiva (250 ms, senza rimbalzo).
 * Nata nel drawer dell'allievo (REG-775), ora la usano anche Impostazioni,
 * Road e il backoffice. I segmentati (`SegmentedPill`/`SegmentedControl`)
 * restano per i filtri e le scelte di valore: questa è navigazione.
 *
 * - `fill`: schede a larghezza uguale (drawer), con la linea sotto. Altrimenti
 *   (piano ui/007, 22/12/2026) sono le capsule `FilterPills` del mobile: alte
 *   40, raggio 20, spente #F0F0F0, accesa nera col testo bianco; il colore
 *   scorre in 200 ms. Se non ci stanno (390 px) scorrono e tengono in vista
 *   l'attiva.
 * - Con `href` le schede sono link (`aria-current`), altrimenti bottoni
 *   `role="tab"`.
 */
export type UnderlineTabItem<T extends string> = {
  key: T;
  label: React.ReactNode;
  href?: string;
  testId?: string;
};

const EASE = "ease-[cubic-bezier(.22,.7,.24,1)]";

export function UnderlineTabs<T extends string>({
  items,
  value,
  onChange,
  fill: fillProp = false,
  line = false,
  ariaLabel,
  className,
  testId,
  size = "md",
}: {
  /** `lg`: 16 px e spazi larghi (solo per `fill`; le capsule hanno una misura sola). */
  size?: "md" | "lg";
  items: ReadonlyArray<UnderlineTabItem<T>>;
  value: T;
  /** Con `href` arriva anche il clic: chi naviga da sé chiama `preventDefault`. */
  onChange?: (key: T, e?: React.MouseEvent<HTMLAnchorElement>) => void;
  fill?: boolean;
  /** Navigazione fra sezioni della pagina: linea sotto, schede a larghezza del testo, allineate a sinistra. */
  line?: boolean;
  ariaLabel?: string;
  className?: string;
  testId?: string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const fill = fillProp || line;
  const asLinks = items.some((item) => item.href);

  // La scheda attiva resta sempre in vista quando la barra scorre.
  React.useEffect(() => {
    const list = ref.current;
    if (!list || fillProp || list.scrollWidth <= list.clientWidth) return;
    const tab = list.querySelector<HTMLElement>('[data-active="true"]');
    if (!tab) return;
    const left = tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2;
    list.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
  }, [value, fillProp]);

  return (
    <div
      ref={ref}
      role={asLinks ? "navigation" : "tablist"}
      aria-label={ariaLabel}
      data-testid={testId}
      className={cn(
        // La linea grigia è un'ombra interna: un bordo verrebbe tagliato
        // dall'overflow e la linea nera non ci si sovrapporrebbe.
        "relative flex",
        fill
          ? cn("items-stretch shadow-[inset_0_-1px_0_#ebebeb]", line && "gap-x-8 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden")
          : "items-center gap-x-2 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        className,
      )}
    >
      {items.map((item) => {
        const active = item.key === value;
        const classes = fill
          ? cn(
              "relative cursor-pointer select-none whitespace-nowrap transition-colors duration-200",
              line ? "min-h-11 shrink-0 pb-3.5 pt-1 text-[16px] leading-5" : cn(size === "lg" ? "py-3.5 text-[16px]" : "py-3 text-sm", "flex-1 px-1 text-center sm:px-2"),
              active ? "font-semibold text-foreground" : cn(size === "lg" ? "font-normal" : "font-medium", "text-[#6a6a6a] hover:text-foreground"),
            )
          : cn(
              "relative flex h-10 shrink-0 cursor-pointer select-none items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[13px] font-medium leading-[18px] transition-[background-color,color] duration-200",
              EASE,
              active ? "bg-[#222222] text-white" : "bg-[#f0f0f0] text-[#222222] hover:bg-[#e6e6e6]",
            );
        const bar = !fill ? null : (
          <span
            aria-hidden
            className={cn(
              "absolute inset-x-0 bottom-0 h-[2px] origin-center bg-[#222222] transition-transform duration-[250ms]",
              EASE,
              active ? "scale-x-100" : "scale-x-0",
            )}
          />
        );
        if (item.href) {
          return (
            <Link
              key={item.key}
              href={item.href}
              scroll={false}
              onClick={(e) => onChange?.(item.key, e)}
              aria-current={active ? "page" : undefined}
              data-active={active}
              data-testid={item.testId}
              className={classes}
            >
              {item.label}
              {bar}
            </Link>
          );
        }
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={active}
            data-active={active}
            data-testid={item.testId}
            onClick={() => onChange?.(item.key)}
            className={classes}
          >
            {item.label}
            {bar}
          </button>
        );
      })}
    </div>
  );
}

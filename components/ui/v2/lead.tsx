"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Gerarchia delle pagine del mobile (piano ui/008): UNA card protagonista
 * grande con la cosa più importante, poi capsule e righe. Niente card fatte
 * solo di un numero e un'icona (Tiziano, 22/12/2026): i numeri stanno nelle
 * capsule o dentro la protagonista.
 */

type Art = string;

export function LeadRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "v2-enter grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)] [&>*:only-child]:md:col-span-3",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Protagonista: card bianca 24 con l'ombra delle card, icona 3D, titolo 25/600, riga grigia, CTA a destra. */
export function LeadCard({
  art,
  title,
  sub,
  cta,
  ctaVariant = "primary",
  onClick,
  onCta,
  className,
  children,
}: {
  art: Art;
  title: React.ReactNode;
  sub?: React.ReactNode;
  cta?: React.ReactNode;
  ctaVariant?: "primary" | "secondary";
  onClick?: () => void;
  onCta?: () => void;
  className?: string;
  children?: React.ReactNode;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick } : {})}
      className={cn(
        "flex min-h-[168px] w-full items-center gap-6 rounded-hero bg-white px-8 py-7 text-left shadow-[var(--shadow-v2-card)] transition-[box-shadow,transform] duration-200 ease-v2",
        onClick && "cursor-pointer hover:shadow-[var(--shadow-v2-card-hover)] active:scale-[0.99]",
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- icone 3D statiche, stessi file del mobile */}
      <img src={art} alt="" draggable={false} className="size-[96px] shrink-0 select-none object-contain" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[25px] font-semibold leading-[30px] tracking-[-0.4px] text-ink">{title}</span>
        {sub ? <span className="mt-1 text-[16px] leading-[22px] text-ink-2">{sub}</span> : null}
        {children}
      </span>
      {cta ? (
        <span
          role={onCta ? "button" : undefined}
          tabIndex={onCta ? 0 : undefined}
          onClick={
            onCta
              ? (e) => {
                  e.stopPropagation();
                  onCta();
                }
              : undefined
          }
          className={cn(
            "inline-flex h-12 shrink-0 cursor-pointer items-center rounded-[12px] px-[22px] text-[16px] font-semibold transition-colors duration-200",
            ctaVariant === "primary" ? "bg-ink text-white hover:bg-black" : "bg-[#f2f2f2] text-ink hover:bg-[#ebebeb]",
          )}
        >
          {cta}
        </span>
      ) : null}
    </Tag>
  );
}

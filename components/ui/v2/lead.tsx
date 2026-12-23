"use client";

import * as React from "react";

import { LoadingDots } from "@/components/ui/loading-dots";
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

/** Protagonista: card bianca 24 con l'ombra delle card, icona 3D, titolo 25/600, riga grigia, CTA a destra.
 * La CTA è un'azione vera (Tiziano, 23/12/2026): mai «Apri», «Vedi» o un redirect, piuttosto niente CTA. */
export function LeadCard({
  art,
  title,
  sub,
  cta,
  ctaVariant = "primary",
  ctaLoading = false,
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
  ctaLoading?: boolean;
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
        // piano ui/009: sul desktop è una striscia sopra il contenuto, non una card grande
        "flex min-h-[168px] w-full items-center gap-6 rounded-hero bg-white px-8 py-7 text-left max-sm:min-h-0 max-sm:flex-wrap max-sm:gap-4 max-sm:rounded-card max-sm:p-5 shadow-[var(--shadow-v2-card)] transition-[box-shadow,transform] duration-200 ease-v2 lg:min-h-[80px] lg:gap-4 lg:rounded-card lg:py-3 lg:pl-5 lg:pr-4",
        onClick && "cursor-pointer hover:shadow-[var(--shadow-v2-card-hover)] active:scale-[0.99]",
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- icone 3D statiche, stessi file del mobile */}
      <img src={art} alt="" draggable={false} className="size-[96px] shrink-0 select-none object-contain max-sm:size-14 lg:size-14" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[25px] font-semibold leading-[30px] tracking-[-0.4px] text-ink max-sm:text-[18px] max-sm:leading-6 max-sm:tracking-[-0.2px] lg:text-[18px] lg:leading-6 lg:tracking-[-0.2px]">{title}</span>
        {sub ? <span className="mt-1 text-[16px] leading-[22px] text-ink-2 max-sm:text-[14px] max-sm:leading-[18px] lg:mt-0.5 lg:text-[14px] lg:leading-[18px]">{sub}</span> : null}
        {children}
      </span>
      {cta ? (
        <span
          role={onCta ? "button" : undefined}
          tabIndex={onCta ? 0 : undefined}
          data-cta={ctaVariant === "primary" ? "" : undefined}
          onClick={
            onCta
              ? (e) => {
                  e.stopPropagation();
                  if (!ctaLoading) onCta();
                }
              : undefined
          }
          onKeyDown={
            onCta
              ? (e) => {
                  if (e.key !== "Enter" && e.key !== " ") return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (!ctaLoading) onCta();
                }
              : undefined
          }
          aria-busy={ctaLoading || undefined}
          className={cn(
            "relative inline-flex h-12 shrink-0 cursor-pointer items-center rounded-[12px] px-[22px] text-[16px] font-semibold transition-colors duration-200 max-sm:basis-full max-sm:justify-center lg:h-10 lg:px-4 lg:text-[14px]",
            ctaVariant === "primary" ? "bg-brand text-brand-on hover:bg-brand-hover" : "bg-[#f2f2f2] text-ink hover:bg-[#ebebeb]",
          )}
        >
          <span className={ctaLoading ? "invisible" : undefined}>{cta}</span>
          {ctaLoading ? (
            <span className="absolute inset-0 grid place-items-center">
              <LoadingDots className="scale-[0.85]" />
            </span>
          ) : null}
        </span>
      ) : null}
    </Tag>
  );
}

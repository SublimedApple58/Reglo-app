"use client";

/* eslint-disable @next/next/no-img-element */

import * as React from "react";
import { ChevronRight, FileText, Undo2 } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { fileKindOfUrl } from "@/lib/files/file-kind";
import { cn } from "@/lib/utils";

/**
 * REG-865 / REG-868 — i pezzi comuni di «Fascicolo» e «Da fare», 1:1 con
 * le anteprime approvate (`plans/gestionale/anteprime-approvate/reg-844`,
 * `base-web.css`): un solo raggio da 18 px per card, campi, finestre e
 * miniature; bottoni a capsula alti 44; righe da 60 con il filo sottile;
 * sezioni separate da una fascia grigia di 8 px.
 */

export const FASCICOLO_EASE = "ease-[cubic-bezier(.33,1,.68,1)]";

/** Bottone a capsula dell'anteprima: 44 di altezza, 22 di margine. Va con `<Button size="bare">`. */
export const fascicoloButtonClass = "h-11 px-[22px] text-[15px]";
/** Bottone piccolo delle righe («Guarda»): 38 di altezza. */
export const fascicoloRowButtonClass = "h-[38px] px-4 text-[14px]";

/* ------------------------------------------------------------ card in alto */

/** La card protagonista: icona 3D, titolo, una riga, al massimo due bottoni. */
export function FascicoloLeadCard({
  icon,
  title,
  text,
  actions,
  footer,
  testId,
}: {
  icon: "cartellina" | "chiave";
  title: React.ReactNode;
  text: React.ReactNode;
  actions?: React.ReactNode;
  /** In fondo alla card, sotto una riga sottile (REG-981: «App bloccata da …»). */
  footer?: React.ReactNode;
  testId?: string;
}) {
  return (
    <div data-testid={testId} className="rounded-card bg-white p-[22px] shadow-[var(--shadow-v2-card)]">
      <div className="flex items-center gap-[18px]">
        <img
          src={icon === "chiave" ? "/images/3d/chiave-3d.png" : "/images/3d/cartellina.png"}
          alt=""
          width={60}
          height={60}
          className="size-[60px] shrink-0 object-contain"
        />
        <div className="min-w-0">
          <p className="text-[20px] font-semibold leading-[1.25] tracking-[-0.3px] text-[#222222]">{title}</p>
          <p className="mt-[3px] text-[14px] font-medium leading-[1.4] text-[#6a6a6a]">{text}</p>
        </div>
      </div>
      {actions ? <div className="mt-[18px] flex flex-wrap gap-2.5">{actions}</div> : null}
      {footer ? <div className="mt-[18px]">{footer}</div> : null}
    </div>
  );
}

/* ----------------------------------------------------------------- sezioni */

/** Le sezioni, una sotto l'altra con la fascia grigia di 8 px in mezzo. */
export function FascicoloSections({ children, className }: { children: React.ReactNode; className?: string }) {
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <div className={className}>
      {items.map((child, index) => (
        <div key={index} className={cn(index > 0 && "border-t-8 border-[#f7f7f7]")}>
          {child}
        </div>
      ))}
    </div>
  );
}

export function FascicoloSection({
  title,
  aside,
  children,
  testId,
}: {
  title: React.ReactNode;
  /** A destra del titolo: un numero in grigio. */
  aside?: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <section data-testid={testId} className="pb-1.5 pt-[22px]">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[17px] font-semibold text-[#222222]">{title}</h3>
        {aside != null ? <span className="text-[14px] font-medium tabular-nums text-[#6a6a6a]">{aside}</span> : null}
      </div>
      <div className="mt-1.5 divide-y divide-[#efefef]">{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------- righe */

/** Miniatura del documento (54×36) o della foto (tonda, 36). */
export function FascicoloThumb({ url, shape }: { url: string | null; shape: "card" | "round" }) {
  const [loaded, setLoaded] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  // PDF, file non immagine o immagine che non si apre: l'icona del file, mai un riquadro vuoto.
  const asFile = Boolean(url) && (failed || fileKindOfUrl(url!) !== "image");
  return (
    <span
      aria-hidden
      className={cn(
        "relative block h-9 shrink-0 overflow-hidden bg-[linear-gradient(160deg,#f7f7f7,#ebebeb)] shadow-[0_0_0_1px_rgba(0,0,0,0.06)]",
        shape === "round" ? "w-9 rounded-full" : "w-[54px] rounded-[8px]",
      )}
    >
      {url && asFile ? (
        <span className="flex size-full items-center justify-center">
          <FileText className="size-4 text-[#6a6a6a]" strokeWidth={1.6} />
        </span>
      ) : url ? (
        <img
          src={url}
          alt=""
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={cn(
            "size-full object-cover transition-opacity duration-200",
            FASCICOLO_EASE,
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      ) : null}
    </span>
  );
}

/**
 * Riga: (miniatura) etichetta con la riga grigia sotto, valore a destra.
 * Con `onClick` tutta la riga è un bottone con la freccia. In nero (`strong`)
 * solo ciò che tocca alla segreteria.
 */
export function FascicoloRowItem({
  leading,
  label,
  description,
  value,
  strong,
  sentBack,
  right,
  onClick,
  testId,
}: {
  leading?: React.ReactNode;
  label: React.ReactNode;
  description?: React.ReactNode;
  value?: React.ReactNode;
  strong?: boolean;
  /** Voce rimandata all'allievo: il valore porta il segno del «torna indietro». */
  sentBack?: boolean;
  right?: React.ReactNode;
  onClick?: () => void;
  testId?: string;
}) {
  const content = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium leading-[1.3] text-[#222222]">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-[13px] font-medium leading-[1.35] text-[#6a6a6a]">{description}</span>
        ) : null}
      </span>
      {value ? (
        <span
          className={cn(
            "max-w-[58%] shrink-0 text-right text-[15px] leading-[1.35] [overflow-wrap:anywhere]",
            strong ? "font-semibold text-[#222222]" : "font-medium text-[#6a6a6a]",
            sentBack && "inline-flex items-center gap-1.5 text-[#222222]",
          )}
        >
          {sentBack ? <Undo2 aria-hidden className="size-4 shrink-0" strokeWidth={2} /> : null}
          {value}
        </span>
      ) : null}
      {right}
      {onClick ? <ChevronRight aria-hidden className="size-4 shrink-0 text-[#b8b8b8]" strokeWidth={2} /> : null}
    </>
  );
  const base = "flex min-h-[60px] w-full items-center gap-3.5 py-3 text-left";
  if (onClick) {
    return (
      <button
        type="button"
        data-testid={testId}
        onClick={onClick}
        className={cn(base, "cursor-pointer transition-opacity duration-200 hover:opacity-75", FASCICOLO_EASE)}
      >
        {content}
      </button>
    );
  }
  return (
    <div data-testid={testId} className={base}>
      {content}
    </div>
  );
}

/* ---------------------------------------------------------------- skeleton */

/** Skeleton sobrio della scheda: la card e due sezioni di righe. */
export function FascicoloSkeleton() {
  return (
    <div data-testid="fascicolo-skeleton">
      <div className="rounded-[18px] p-[22px] shadow-[0_0_0_1px_rgba(0,0,0,0.06)]">
        <div className="flex items-center gap-[18px]">
          <Skeleton className="size-[60px] rounded-[18px]" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-48 max-w-full rounded-md" />
            <Skeleton className="h-3.5 w-64 max-w-full rounded-md" />
          </div>
        </div>
        <Skeleton className="mt-[18px] h-11 w-40 rounded-full" />
      </div>
      {[4, 3].map((rows, section) => (
        <div key={section} className={cn("pb-1.5 pt-[22px]", section > 0 && "mt-0 border-t-8 border-[#f7f7f7]", section === 0 && "mt-[22px]")}>
          <Skeleton className="h-[18px] w-24 rounded-md" />
          <div className="mt-1.5 divide-y divide-[#efefef]">
            {Array.from({ length: rows }).map((_, index) => (
              <div key={index} className="flex min-h-[60px] items-center justify-between gap-4 py-3">
                <Skeleton className="h-3.5 w-36 max-w-[45%] rounded-md" />
                <Skeleton className="h-3.5 w-28 max-w-[35%] rounded-md" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Skeleton unico della web app v2 (Tiziano, 20/12/2026).
 *
 * Regole:
 * - lo skeleton ricalca l'impalcatura VERA della schermata (stesse classi e
 *   misure), così all'arrivo dei dati non si sposta niente;
 * - compare subito (nessun ritardo) e sfuma in 200 ms mentre il contenuto
 *   vero sfuma dentro nello stesso punto;
 * - se i dati ci sono già, niente skeleton: il contenuto si mostra e basta.
 *
 * Pezzi: `SkBar` (riga di testo), `SkCircle` (avatar), `SkBlock` (blocco
 * pieno) e `SkeletonSwap` (lo scambio skeleton → contenuto). Forme pronte che
 * ricalcano i componenti v2 (`components/ui/v2`): `SkSectionTitle`,
 * `SkListRows` (ListRow), `SkRowCards` (RowCard), `SkCard` (Surface).
 */

// Respiro come il mobile (`SkeletonPulse`): opacità 1 → 0,55 in 700 ms, niente luccichio.
const SHIMMER = "block bg-[#f2f2f2] animate-[v2-pulse_1.4s_ease-in-out_infinite]";

/**
 * Riga di testo fantasma. Con `text` la barra è larga esattamente quanto quel
 * testo (scritto trasparente): utile quando la larghezza vera dipende dal testo.
 */
export function SkBar({
  w = "100%",
  h = 12,
  text,
  className,
  style,
}: {
  w?: number | string;
  h?: number;
  text?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  if (text)
    return (
      <span aria-hidden className={cn(SHIMMER, "inline-block overflow-hidden whitespace-nowrap text-transparent", className)} style={{ height: h, borderRadius: Math.min(6, h / 2), lineHeight: `${h}px`, ...style }}>
        {text}
      </span>
    );
  return <span aria-hidden className={cn(SHIMMER, "block", className)} style={{ width: w, height: h, borderRadius: Math.min(6, h / 2), ...style }} />;
}

export function SkCircle({ size = 40, className }: { size?: number; className?: string }) {
  return <span aria-hidden className={cn(SHIMMER, "block flex-none rounded-full", className)} style={{ width: size, height: size }} />;
}

export function SkBlock({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <span aria-hidden className={cn(SHIMMER, "block rounded-[var(--radius)]", className)} style={style} />;
}

export const SKELETON_FADE_MS = 200;

/**
 * Scambio skeleton → contenuto, fermo nello stesso riquadro.
 * Il contenuto resta sempre montato (opacità 0 finché non è pronto) e lo
 * skeleton gli sta sopra in assoluto: all'arrivo dei dati il primo sfuma via
 * e il secondo sfuma dentro, poi lo skeleton si smonta.
 */
export function SkeletonSwap({
  ready,
  skeleton,
  children,
  className,
}: {
  ready: boolean;
  skeleton: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  // pronto al primo disegno = niente skeleton e niente dissolvenza
  const [shown, setShown] = React.useState(!ready);
  const [fading, setFading] = React.useState(false);
  React.useEffect(() => {
    if (!ready) {
      setShown(true);
      setFading(false);
      return;
    }
    if (!shown) return;
    setFading(true);
    const t = window.setTimeout(() => setShown(false), SKELETON_FADE_MS + 40);
    return () => window.clearTimeout(t);
  }, [ready, shown]);

  return (
    <div className={cn("relative", className)}>
      <div
        className="absolute inset-0"
        style={{
          opacity: ready ? 1 : 0,
          transition: shown ? `opacity ${SKELETON_FADE_MS}ms cubic-bezier(0.2,0,0,1)` : undefined,
        }}
        aria-busy={!ready}
      >
        {children}
      </div>
      {shown && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            opacity: fading ? 0 : 1,
            transition: `opacity ${SKELETON_FADE_MS}ms cubic-bezier(0.2,0,0,1)`,
          }}
        >
          {skeleton}
        </div>
      )}
    </div>
  );
}

/** Una riga di testo alta quanto la riga vera (`line`), l'osso al centro alto `h`. */
export function SkText({ w, line, h, className }: { w: number | string; line: number; h: number; className?: string }) {
  return (
    <span aria-hidden className={cn("flex items-center", className)} style={{ height: line }}>
      <SkBar w={w} h={h} />
    </span>
  );
}

/** Titolo di sezione 18/24 (`text-t-section`). */
export function SkSectionTitle({ w = 232, className }: { w?: number | string; className?: string }) {
  return <SkText w={w} line={24} h={16} className={className} />;
}

const ROW_WIDTHS = ["48%", "56%", "40%", "52%", "44%", "58%"] as const;

/** `n` righe come `ListRow` (alte 72, filo fra le righe), con icona 24, avatar o niente davanti. */
export function SkListRows({ n = 5, lead = "icon", sub = false, className }: { n?: number; lead?: "icon" | "avatar" | "none"; sub?: boolean; className?: string }) {
  return (
    <div aria-hidden className={className}>
      {Array.from({ length: n }, (_, i) => (
        <React.Fragment key={i}>
          {i > 0 ? <div className="h-px bg-line" /> : null}
          <div className="flex min-h-[72px] items-center gap-[13px] py-5">
            {lead === "icon" ? <SkBlock className="size-6 rounded-[6px]" /> : lead === "avatar" ? <SkCircle size={48} /> : null}
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <SkBar w={ROW_WIDTHS[i % ROW_WIDTHS.length]} h={14} />
              {sub ? <SkBar w="34%" h={11} /> : null}
            </span>
          </div>
        </React.Fragment>
      ))}
    </div>
  );
}

/** `n` righe-card come `RowCard` (alte 80, raggio 20, ombra card, miniatura 64), 12 fra l'una e l'altra. */
export function SkRowCards({ n = 3, className }: { n?: number; className?: string }) {
  return (
    <div aria-hidden className={cn("flex flex-col gap-3", className)}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="flex min-h-[80px] items-center gap-3 rounded-card bg-white p-2 shadow-[var(--shadow-v2-card)]">
          <SkBlock className="size-16" />
          <span className="flex min-w-0 flex-1 flex-col gap-2">
            <SkBar w={ROW_WIDTHS[i % ROW_WIDTHS.length]} h={13} />
            <SkBar w="38%" h={11} />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Una card intera (protagonista, mappa, copertina): un osso solo col raggio delle card. */
export function SkCard({ h, hero, className }: { h: number; hero?: boolean; className?: string }) {
  return <SkBlock className={cn(hero ? "rounded-hero" : "rounded-card", className)} style={{ height: h }} />;
}

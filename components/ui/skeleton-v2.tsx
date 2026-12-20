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
 * pieno) e `SkeletonSwap` (lo scambio skeleton → contenuto).
 */

const SHIMMER =
  "relative overflow-hidden bg-[#f2f2f2] after:absolute after:inset-0 after:-translate-x-full after:animate-[skeleton-shimmer_1.6s_ease-in-out_infinite] after:bg-gradient-to-r after:from-transparent after:via-white/70 after:to-transparent";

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
      <span aria-hidden className={cn(SHIMMER, "inline-block overflow-hidden whitespace-nowrap rounded-full text-transparent", className)} style={{ height: h, lineHeight: `${h}px`, ...style }}>
        {text}
      </span>
    );
  return <span aria-hidden className={cn(SHIMMER, "block rounded-full", className)} style={{ width: w, height: h, ...style }} />;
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

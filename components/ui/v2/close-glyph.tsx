import * as React from "react";

/**
 * X nuda = `CloseX` del mobile: glifo 12 × 12, tratto 1,5, punte tonde, #222.
 * Il bersaglio (44) lo dà il bottone che la contiene; tondo #F7F7F7 solo al
 * passaggio del mouse.
 */
export function CloseGlyph({ size = 12, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden focusable="false" className={className}>
      <path d="M1 1 L11 11 M11 1 L1 11" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" fill="none" />
    </svg>
  );
}

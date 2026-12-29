"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

const EASE = "cubic-bezier(0.2,0,0,1)"; // = V2_EASE del mobile

export type SegmentedOption<T extends string> = {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  /** Conteggio grigio accanto all'etichetta */
  count?: number;
};

/**
 * UI v2 (20/12/2026) — IL segmentato della web app, come quello nativo di iOS
 * e del mobile v2: binario grigio #F2F2F2, indicatore bianco con un'ombra
 * leggera che scorre sotto l'opzione scelta. Si trascina col dito/mouse: il
 * cursore segue il puntatore e al rilascio si ferma sull'opzione più vicina.
 * Segmenti a larghezza del contenuto (o `fluid`: uguali, a tutta larghezza).
 * `SegmentedPill` e `DragSegmented` sono la stessa cosa con altri nomi.
 */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  fluid,
  className,
}: {
  /** Un valore assente dalle opzioni (es. `null`) = niente scelto, nessun cursore. */
  value: T | null;
  onChange: (value: T) => void;
  options: Array<SegmentedOption<T>>;
  fluid?: boolean;
  /** Ignorata: il segmentato ha una sola misura, come il mobile. */
  size?: "default" | "sm";
  className?: string;
}) {
  const track = React.useRef<HTMLDivElement>(null);
  const btns = React.useRef<(HTMLButtonElement | null)[]>([]);
  const [rects, setRects] = React.useState<{ left: number; width: number }[]>([]);
  const [drag, setDrag] = React.useState<number | null>(null); // x del centro del cursore
  const start = React.useRef<{ x: number; moved: boolean; grab: number } | null>(null);
  const found = options.findIndex((o) => o.value === value);
  const empty = found < 0 && drag === null;
  const index = Math.max(0, found);

  const measure = React.useCallback(() => {
    setRects(btns.current.map((b) => (b ? { left: b.offsetLeft, width: b.offsetWidth } : { left: 0, width: 0 })));
  }, []);
  React.useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    if (track.current) ro.observe(track.current);
    return () => ro.disconnect();
  }, [measure, options.length]);

  const nearest = (x: number) => {
    let best = 0;
    let dist = Infinity;
    rects.forEach((r, i) => {
      const d = Math.abs(r.left + r.width / 2 - x);
      if (d < dist) { dist = d; best = i; }
    });
    return best;
  };
  const localX = (clientX: number) => clientX - (track.current?.getBoundingClientRect().left ?? 0);

  // Posizione del cursore: durante il trascinamento interpola larghezza fra i vicini.
  let ind = rects[index];
  if (drag !== null && rects.length) {
    const first = rects[0];
    const last = rects[rects.length - 1];
    const min = first.left + first.width / 2;
    const max = last.left + last.width / 2;
    const x = Math.min(max, Math.max(min, drag));
    const i = nearest(x);
    const w = rects[i].width;
    ind = { left: x - w / 2, width: w };
  }
  const visualIndex = drag !== null ? nearest(drag) : index;

  return (
    <div
      ref={track}
      role="tablist"
      className={cn(
        // come il mobile (§2.5): voci di pari larghezza, capsula alta 40
        "relative inline-grid shrink-0 touch-none select-none auto-cols-fr grid-flow-col rounded-full bg-[#f2f2f2] p-[2px]",
        fluid && "grid w-full",
        className,
      )}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        start.current = { x: e.clientX, moved: false, grab: localX(e.clientX) };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        if (!start.current.moved && Math.abs(e.clientX - start.current.x) < 4) return;
        start.current.moved = true;
        setDrag(localX(e.clientX));
      }}
      onPointerUp={(e) => {
        if (!start.current) return;
        const target = nearest(localX(e.clientX));
        start.current = null;
        setDrag(null);
        const opt = options[target];
        if (opt && opt.value !== value) onChange(opt.value);
      }}
      onPointerCancel={() => {
        start.current = null;
        setDrag(null);
      }}
    >
      {ind && (
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-[2px] top-[2px] rounded-full bg-white shadow-[var(--shadow-thumb),0_0_0_0.5px_rgba(0,0,0,0.04)]"
          style={{
            left: 0,
            width: ind.width,
            transform: `translateX(${ind.left}px)`,
            opacity: empty ? 0 : 1,
            transition:
              drag === null
                ? `transform 220ms ${EASE}, width 220ms ${EASE}, opacity 200ms ${EASE}`
                : `width 150ms ${EASE}`,
          }}
        />
      )}
      {options.map((opt, i) => {
        const on = !empty && visualIndex === i;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              btns.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={opt.value === value}
            // Da tastiera (Invio/Spazio): il tocco lo gestisce il binario.
            onClick={(e) => {
              if (e.detail === 0 && opt.value !== value) onChange(opt.value);
            }}
            className={cn(
              "relative z-[1] flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full transition-colors duration-200 ease-v2",
              // §2.5: etichette 13, grigie #6A6A6A; quella scelta nera 600. Una sola misura (40).
              "h-9 px-4 text-[13px] leading-[19px]",
              on ? "font-semibold text-[#222222]" : "font-normal text-[#6a6a6a] hover:text-[#222222]",
            )}
          >
            {opt.icon}
            {opt.label}
            {opt.count != null && <span className="text-[13px] font-normal text-[#929292]">{opt.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

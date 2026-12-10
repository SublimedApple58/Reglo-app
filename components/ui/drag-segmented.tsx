"use client";

import * as React from "react";

const EASE = "cubic-bezier(.33,1,.68,1)";

/**
 * Segmentato trascinabile (come `ClaySegmented` del mobile): il cursore nero
 * segue il dito e al rilascio si ferma sull'opzione più vicina. Componente
 * unico della web app: nato nella pagina del genitore (REG-861), usato anche
 * dal via in blocco (REG-866).
 */
export function DragSegmented<T extends string>({
  value,
  options,
  onChange,
}: {
  /** Un valore che non è tra le opzioni (es. `null`) = niente ancora scelto: il cursore non c'è. */
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const track = React.useRef<HTMLDivElement>(null);
  const [drag, setDrag] = React.useState<number | null>(null);
  const start = React.useRef<{ x: number; moved: boolean } | null>(null);
  const n = options.length;
  const found = options.findIndex((o) => o.value === value);
  const index = Math.max(0, found);
  const empty = found < 0 && drag === null;

  const fraction = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    const inner = r.width - 8;
    return Math.min(n - 1, Math.max(0, (clientX - r.left - 4) / (inner / n) - 0.5));
  };
  const pos = drag ?? index;

  return (
    <div
      ref={track}
      role="tablist"
      className="relative flex touch-none select-none rounded-full bg-white p-1 shadow-clay-sink"
      onPointerDown={(e) => {
        start.current = { x: e.clientX, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        if (!start.current.moved && Math.abs(e.clientX - start.current.x) < 4) return;
        start.current.moved = true;
        setDrag(fraction(e.clientX));
      }}
      onPointerUp={(e) => {
        if (!start.current) return;
        const target = Math.round(fraction(e.clientX));
        start.current = null;
        setDrag(null);
        if (options[target] && options[target].value !== value) onChange(options[target].value);
      }}
      onPointerCancel={() => {
        start.current = null;
        setDrag(null);
      }}
    >
      <span
        aria-hidden
        className="absolute bottom-1 left-1 top-1 rounded-full bg-[#1e1e1e] shadow-clay-ink-sm"
        style={{
          width: `calc((100% - 8px) / ${n})`,
          transform: `translateX(${pos * 100}%)`,
          opacity: empty ? 0 : 1,
          transition: drag === null ? `transform 250ms ${EASE}, opacity 200ms ${EASE}` : "none",
        }}
      />
      {options.map((o, i) => {
        const on = !empty && Math.round(pos) === i;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={o.value === value}
            // Da tastiera (Invio/Spazio): il tocco lo gestisce il binario sopra.
            onClick={(e) => {
              if (e.detail === 0 && o.value !== value) onChange(o.value);
            }}
            className="relative z-[1] flex h-9 flex-1 items-center justify-center whitespace-nowrap rounded-full text-[13px] font-semibold"
            style={{ color: on ? "#ffffff" : "#6a6a6a", transition: `color 200ms ${EASE}` }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { styles as s } from "./kit";
import { hm } from "./model";
import type { Slot } from "./Grid";
import { durLabel, pad } from "./panel-kit";

/**
 * REG-1005 — «Quando» come il «Quando?» di Airbnb e del calendario v2 del
 * mobile (`reglo-mobile/src/components/v2/MonthsCalendar.tsx`): calendario
 * senza cornice, giorno scelto in lime col numero verde scuro; l'orario è un
 * intervallo sulla fila dei quarti d'ora (clic sull'inizio, clic o shift-clic
 * sulla fine, oppure trascinamento), i preset di durata lo scelgono da soli.
 * Niente controlli nativi del browser (Tiziano, 27/12/2026). Lo usano la sotto-vista
 * «Quando» del pannello «Nuovo» e il pannello «Sposta».
 */

const MONTHS_LC = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const WEEKDAYS = ["L", "M", "M", "G", "V", "S", "D"];
const EASE = "cubic-bezier(0.2, 0, 0, 1)";
const isoOf = (y: number, m0: number, d: number) => `${y}-${pad(m0 + 1)}-${pad(d)}`;
const DAY_END = 24 * 60;

export const DEFAULT_DURATIONS = [30, 60, 90, 120];
/** Esami: dalla teoria (mezz'ora) alla mattinata di guida con più allievi. */
export const EXAM_DURATIONS = [30, 60, 120, 180, 240];

export function WhenFields({ slot, onPick, durations = DEFAULT_DURATIONS }: { slot: Slot; onPick: (x: Slot) => void; durations?: number[] }) {
  return (
    <>
      <MonthGrid value={slot.day} onPick={(day) => onPick({ ...slot, day })} />
      <div className={s.wfSec}>
        <RangeStrip start={slot.startMin} end={slot.endMin} onPick={(startMin, endMin) => onPick({ ...slot, startMin, endMin })} />
      </div>
      <div className={s.wfSec}>
        <p className={s.lbl}>Durata</p>
        <DurationChips slot={slot} onPick={onPick} durations={durations} />
      </div>
    </>
  );
}

/** Preset di durata: capsule, la scelta è nera piena. Una durata fuori lista resta libera (l'intervallo si sceglie sulla fila degli orari). */
export function DurationChips({ slot, onPick, durations = DEFAULT_DURATIONS }: { slot: Slot; onPick: (x: Slot) => void; durations?: number[] }) {
  const dur = slot.endMin - slot.startMin;
  return (
    <div className={s.wfChips} role="radiogroup" aria-label="Durata">
      {durations.map((m) => {
        const on = m === dur;
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={on}
            className={cn(s.wfChip, on && s.wfChipOn)}
            disabled={slot.startMin + m > DAY_END}
            onClick={() => onPick({ ...slot, endMin: Math.min(DAY_END, slot.startMin + m) })}
          >
            {durLabel(m)}
          </button>
        );
      })}
    </div>
  );
}

/* ── calendario ───────────────────────────────────────────────────────── */

function MonthGrid({ value, onPick }: { value: string; onPick: (day: string) => void }) {
  const [vy, vm] = value.split("-").map(Number);
  const [view, setView] = React.useState({ y: vy, m: vm - 1 });
  // il giorno scelto da fuori (trascinamento sulla griglia) riporta il mese in vista
  React.useEffect(() => setView({ y: vy, m: vm - 1 }), [vy, vm]);
  const gridRef = React.useRef<HTMLDivElement>(null);
  const go = (dir: -1 | 1) => {
    setView((v) => {
      const m = v.m + dir;
      return { y: v.y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 };
    });
    // il mese nuovo entra dal lato giusto, senza rimontare la griglia
    gridRef.current?.animate(
      [
        { opacity: 0, transform: `translateX(${dir * 12}px)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: 220, easing: EASE },
    );
  };
  const first = new Date(view.y, view.m, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const cells: Array<number | null> = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  return (
    <div className={s.wfCal}>
      <div className={s.wfMonth}>
        <span>
          {MONTHS_LC[view.m]} {view.y}
        </span>
        <span className={s.wfNav}>
          <button type="button" className={s.wfNavBtn} aria-label="Mese prima" onClick={() => go(-1)}>
            <Chevron dir="left" />
          </button>
          <button type="button" className={s.wfNavBtn} aria-label="Mese dopo" onClick={() => go(1)}>
            <Chevron dir="right" />
          </button>
        </span>
      </div>
      <div className={s.wfWeek} aria-hidden>
        {WEEKDAYS.map((w, i) => (
          <span key={i}>{w}</span>
        ))}
      </div>
      <div ref={gridRef} className={s.wfGrid} role="grid">
        {cells.map((d, i) => {
          if (d === null) return <span key={`e${i}`} />;
          const iso = isoOf(view.y, view.m, d);
          const on = iso === value;
          return (
            <button key={iso} type="button" className={cn(s.wfDay, on && s.wfDayOn)} aria-pressed={on} onClick={() => onPick(iso)}>
              <span className={s.num}>{d}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={dir === "left" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
    </svg>
  );
}

/* ── orari ────────────────────────────────────────────────────────────── */

const Q = 15;

/**
 * Fila dei quarti d'ora a intervallo: ogni casella è un quarto [m, m+15).
 * - clic: l'intervallo si sposta lì tenendo la durata, e quella casella diventa
 *   l'inizio; il clic dopo, più avanti, fissa la fine;
 * - shift-clic: la fine (o l'inizio, se è prima) arriva fin lì;
 * - trascinamento col mouse: l'intervallo va dalla casella premuta a quella
 *   sotto il puntatore, e la fila scorre da sola vicino ai bordi.
 */
function RangeStrip({ start, end, onPick }: { start: number; end: number; onPick: (start: number, end: number) => void }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const times = React.useMemo(() => {
    const from = Math.min(6 * 60, start);
    const to = Math.max(22 * 60 + 45, end - Q);
    const list: number[] = [];
    for (let m = from - (from % Q); m <= to; m += Q) list.push(m);
    return list;
  }, [start, end]);
  /** Inizio fissato dal primo clic: il clic dopo, più avanti, mette la fine. */
  const anchor = React.useRef<number | null>(null);
  const drag = React.useRef<{ from: number; moved: boolean } | null>(null);
  const pick = React.useRef(onPick);
  pick.current = onPick;

  const [edges, setEdges] = React.useState({ l: false, r: true });
  const readEdges = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEdges({ l: el.scrollLeft > 4, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }, []);
  // l'intervallo scelto resta in vista: tutto, se ci sta, altrimenti dall'inizio
  // (al primo disegno senza animazione, mai mentre si trascina)
  const mounted = React.useRef(false);
  React.useLayoutEffect(() => {
    const el = ref.current;
    const a = el?.querySelector<HTMLElement>(`[data-m="${start}"]`);
    const z = el?.querySelector<HTMLElement>(`[data-m="${end - Q}"]`) ?? a;
    if (el && a && z && !drag.current) {
      const left = a.offsetLeft;
      const right = z.offsetLeft + z.offsetWidth;
      const pad = 24;
      const visible = left >= el.scrollLeft + pad && right <= el.scrollLeft + el.clientWidth - pad;
      if (!mounted.current || !visible) {
        const target = right - left <= el.clientWidth - 2 * pad ? left - (el.clientWidth - (right - left)) / 2 : left - pad;
        el.scrollTo({ left: target, behavior: mounted.current ? "smooth" : "auto" });
      }
    }
    mounted.current = true;
    readEdges();
  }, [start, end, readEdges]);
  // rotella verticale → scorrimento orizzontale
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const span = (a: number, b: number) => pick.current(Math.min(a, b), Math.max(a, b) + Q);
  const click = (m: number, shift: boolean) => {
    if (shift) {
      if (m >= start) pick.current(start, m + Q);
      else pick.current(m, end);
      anchor.current = null;
      return;
    }
    // l'inizio del primo clic vale finché nessun altro (preset, giorno) ha cambiato l'intervallo
    if (anchor.current !== null && anchor.current === start && m > anchor.current) {
      span(anchor.current, m);
      anchor.current = null;
      return;
    }
    anchor.current = m;
    pick.current(m, Math.min(24 * 60, m + (end - start)));
  };
  const chipAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-m]");
    return el && ref.current?.contains(el) ? Number(el.dataset.m) : null;
  };
  const scrollTimer = React.useRef<number | null>(null);
  const stopEdgeScroll = () => {
    if (scrollTimer.current) window.clearInterval(scrollTimer.current);
    scrollTimer.current = null;
  };
  React.useEffect(() => stopEdgeScroll, []);

  const page = (dir: -1 | 1) => ref.current?.scrollBy({ left: dir * (ref.current.clientWidth - 80), behavior: "smooth" });
  return (
    <>
      <div className={s.wfMonth}>
        <span>Orario</span>
        <span className={s.wfNav}>
          <button type="button" className={s.wfNavBtn} aria-label="Orari prima" disabled={!edges.l} onClick={() => page(-1)}>
            <Chevron dir="left" />
          </button>
          <button type="button" className={s.wfNavBtn} aria-label="Orari dopo" disabled={!edges.r} onClick={() => page(1)}>
            <Chevron dir="right" />
          </button>
        </span>
      </div>
      <div
        ref={ref}
        className={s.wfStrip}
        onScroll={readEdges}
        role="group"
        aria-label="Orario"
        style={{ marginTop: 8 }}
        onPointerDown={(e) => {
          const m = chipAt(e.clientX, e.clientY);
          if (m === null || e.button !== 0) return;
          if (e.pointerType === "mouse") e.preventDefault();
          drag.current = { from: m, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || e.pointerType !== "mouse" || !(e.buttons & 1)) return;
          const m = chipAt(e.clientX, e.clientY);
          if (m !== null && (d.moved || m !== d.from)) {
            d.moved = true;
            span(d.from, m);
          }
          // vicino ai bordi la fila scorre da sola
          const r = ref.current!.getBoundingClientRect();
          const dir = e.clientX < r.left + 40 ? -1 : e.clientX > r.right - 40 ? 1 : 0;
          stopEdgeScroll();
          if (dir && d.moved) scrollTimer.current = window.setInterval(() => ref.current?.scrollBy({ left: dir * 12 }), 16);
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          stopEdgeScroll();
          if (!d) return;
          if (d.moved) {
            anchor.current = null;
            return;
          }
          click(d.from, e.shiftKey);
        }}
        onPointerCancel={() => {
          drag.current = null;
          stopEdgeScroll();
        }}
      >
        {times.map((m) => {
          const inside = m >= start && m < end;
          return (
            <button
              key={m}
              type="button"
              data-m={m}
              aria-pressed={inside}
              className={cn(s.wfTime, s.num, inside && s.wfTimeIn, inside && m === start && s.wfTimeFirst, inside && m + Q >= end && s.wfTimeLast)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  click(m, e.shiftKey);
                }
              }}
            >
              <span>{hm(m)}</span>
            </button>
          );
        })}
      </div>
      <p className={cn(s.wfRange, s.num)}>
        {hm(start)} – {hm(end)} · {durLabel(end - start)}
      </p>
    </>
  );
}

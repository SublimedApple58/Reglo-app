"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { styles as s } from "./kit";
import { hm } from "./model";
import type { Slot } from "./Grid";
import { TimePickerInput } from "@/components/ui/time-picker";
import { DAY_LONG, MONTHS, durLabel, pad } from "./panel-kit";

/**
 * REG-1005 — «Quando» (Tiziano, 27/12/2026): la sotto-vista sceglie SOLO il
 * giorno, sul calendario senza cornice col giorno lime (come il calendario v2
 * del mobile, `reglo-mobile/src/components/v2/MonthsCalendar.tsx`). L'orario sta
 * nel modulo: capsule di durata e accanto «Inizio» e «Fine» col
 * `TimePickerInput` di sempre. Le capsule mettono la fine partendo
 * dall'inizio; una fine scelta a mano spegne le capsule. Vale per «Nuovo» e
 * per «Sposta».
 */

const MONTHS_LC = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const WEEKDAYS = ["L", "M", "M", "G", "V", "S", "D"];
const EASE = "cubic-bezier(0.2, 0, 0, 1)";
const isoOf = (y: number, m0: number, d: number) => `${y}-${pad(m0 + 1)}-${pad(d)}`;
const DAY_END = 24 * 60;

export const DEFAULT_DURATIONS = [30, 60, 90, 120];
/** Esami: dalla teoria (mezz'ora) alla mattinata di guida con più allievi. */
export const EXAM_DURATIONS = [30, 60, 120, 180, 240];

/** «Sabato 26 dicembre»: la riga «Quando» del modulo mostra solo il giorno. */
export const dayLabel = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return `${DAY_LONG[date.getDay()]} ${d} ${MONTHS[m - 1]}`;
};

/** Il giorno sul calendario (sotto-vista «Quando» e pannello «Sposta»). */
export function WhenFields({ slot, onPick }: { slot: Slot; onPick: (x: Slot) => void }) {
  return <MonthGrid value={slot.day} onPick={(day) => onPick({ ...slot, day })} />;
}

const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};
const hhmm = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

/** Capsule di durata e, accanto, «Inizio» e «Fine» (`TimePickerInput`). */
export function TimeAndDuration({ slot, onPick, durations = DEFAULT_DURATIONS }: { slot: Slot; onPick: (x: Slot) => void; durations?: number[] }) {
  // una fine scelta a mano spegne le capsule, anche se cade su una durata della lista
  const [manual, setManual] = React.useState(false);
  const dur = slot.endMin - slot.startMin;
  return (
    <>
      <DurationChips
        slot={slot}
        durations={durations}
        manual={manual}
        onPick={(x) => {
          setManual(false);
          onPick(x);
        }}
      />
      <div className={s.footRow} style={{ marginTop: 16 }}>
        <div style={{ flex: 1 }}>
          <p className={s.lbl}>Inizio</p>
          <TimePickerInput
            value={hhmm(slot.startMin)}
            onChange={(v) => {
              const st = toMin(v);
              onPick({ ...slot, startMin: st, endMin: Math.min(DAY_END, st + dur) });
            }}
          />
        </div>
        <div style={{ flex: 1 }}>
          <p className={s.lbl}>Fine</p>
          <TimePickerInput
            value={hhmm(slot.endMin)}
            minTime={hm(slot.startMin + 15)}
            onChange={(v) => {
              const f = toMin(v);
              if (f <= slot.startMin) return;
              setManual(true);
              onPick({ ...slot, endMin: f });
            }}
          />
        </div>
      </div>
    </>
  );
}

/** Preset di durata: capsule, la scelta è nera piena. */
function DurationChips({ slot, onPick, durations, manual }: { slot: Slot; onPick: (x: Slot) => void; durations: number[]; manual: boolean }) {
  const dur = slot.endMin - slot.startMin;
  return (
    <div className={s.wfChips} role="radiogroup" aria-label="Durata">
      {durations.map((m) => {
        const on = !manual && m === dur;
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

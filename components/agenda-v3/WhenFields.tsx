"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Row, Rows, styles as s } from "./kit";
import { hm } from "./model";
import type { Slot } from "./Grid";
import { TimePickerInput } from "@/components/ui/time-picker";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DAY_LONG, MONTHS, StepBack, durLabel, pad } from "./panel-kit";

/**
 * REG-1005 — «Quando» (Tiziano, 27/12/2026): la sotto-vista sceglie SOLO il
 * giorno, sul calendario senza cornice col giorno lime (come il calendario v2
 * del mobile, `reglo-mobile/src/components/v2/MonthsCalendar.tsx`). L'orario sta
 * nel modulo: un solo campo «inizio – fine» col `TimePickerInput` di sempre e
 * sotto le capsule di durata, scorciatoie dello stesso intervallo. Vale per «Nuovo» e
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

/**
 * Step 2 dei pannelli «Nuovo» (Tiziano, 27/12/2026), uguale per Guida, Gruppo,
 * Esame e Blocco: titolo, la riga della scelta dello step 1 (si tocca per
 * cambiarla), «Quando» col giorno, il blocco orario e poi le righe dei
 * dettagli. Righe a 56 e spazi corti: a 1440×900 sta tutto senza scorrere.
 */
export function StepDetails({
  title,
  choice,
  slot,
  onDay,
  daySub,
  onPick,
  durations,
  note,
  repeat,
  onBack,
  children,
}: {
  /** Freccia indietro allo step 1. */
  onBack?: () => void;
  title: string;
  choice: { k: string; value: React.ReactNode; face?: { name: string; color?: string | null }; onClick: () => void };
  slot: Slot;
  onDay: () => void;
  /** Riga grigia sotto il giorno (REG-882: «Seduta del Portale · Torino · 5 posti»). */
  daySub?: React.ReactNode;
  onPick: (x: Slot) => void;
  durations?: number[];
  /** Settimane di ripetizione (si scelgono nella pagina «Quando», sotto il calendario). */
  repeat?: number;
  /** Avvisi sotto l'orario (fuori disponibilità, allievo già impegnato). */
  note?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className={s.stepForm}>
      {onBack && <StepBack onClick={onBack} />}
      <h2 className={s.ptitle}>{title}</h2>
      <Rows>
        <Row k={choice.k} face={choice.face} onClick={choice.onClick}>
          {choice.value}
        </Row>
        <Row k="Quando" onClick={onDay} sub={daySub}>
          {dayLabel(slot.day)}
          {repeat && repeat > 1 ? `, per ${repeat} settimane` : ""}
        </Row>
      </Rows>
      <div style={{ marginTop: 16 }}>
        <TimeAndDuration slot={slot} onPick={onPick} durations={durations} />
      </div>
      {note}
      {children}
    </div>
  );
}

/** «Ripeti ogni settimana» nella pagina «Quando», sotto il calendario: 1 = solo questa. */
export function RepeatPick({ value, options, onChange }: { value: number; options: readonly number[]; onChange: (weeks: number) => void }) {
  return (
    <div className={s.sec}>
      <p className={s.lbl}>Ripeti ogni settimana</p>
      <SegmentedControl
        fluid
        value={String(value)}
        onChange={(v) => onChange(Number(v))}
        options={[{ value: "1", label: "No" }, ...options.map((w) => ({ value: String(w), label: `${w} sett.` }))]}
      />
    </div>
  );
}

/**
 * Intervallo di giorni interi (ferie, malattia, chiusura dell'autoscuola):
 * il primo tocco sceglie un giorno ed è già un intervallo valido (1 giorno);
 * il secondo su un giorno dopo lo estende, sullo stesso resta un giorno solo;
 * un tocco prima del primo giorno, o dopo aver esteso, ricomincia da lì.
 */
/** «29 – 31 dicembre», «30 dicembre – 2 gennaio». */
const shortSpan = (from: string, to: string) => {
  const [, fm, fd] = from.split("-").map(Number);
  const [, tm, td] = to.split("-").map(Number);
  return fm === tm ? `${fd} – ${td} ${MONTHS[tm - 1]}` : `${fd} ${MONTHS[fm - 1]} – ${td} ${MONTHS[tm - 1]}`;
};

export function DayRange({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  const [pickEnd, setPickEnd] = React.useState(false);
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  return (
    <>
      <MonthGrid
        value={from}
        to={to}
        onPick={(d) => {
          if (pickEnd && d >= from) {
            onChange(from, d);
            setPickEnd(false);
          } else {
            onChange(d, d);
            setPickEnd(true);
          }
        }}
      />
      <p className={cn(s.wfRangeTxt, s.num)}>
        {days === 1 ? `${Number(from.slice(8))} ${MONTHS[Number(from.slice(5, 7)) - 1]} · 1 giorno` : `${shortSpan(from, to)} · ${days} giorni`}
      </p>
    </>
  );
}

/** Il giorno sul calendario (sotto-vista «Quando» e pannello «Sposta»). */
export function WhenFields({ slot, onPick, hideValue }: { slot: Slot; onPick: (x: Slot) => void; /** Nessun giorno acceso (scelta una seduta sopra). */ hideValue?: boolean }) {
  return <MonthGrid value={slot.day} hideValue={hideValue} onPick={(day) => onPick({ ...slot, day })} />;
}

const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};
const hhmm = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

/**
 * Un solo controllo per l'orario: «09:00 – 10:00» nello stesso campo (due
 * `TimePickerInput` a testo, uniti dal trattino) con la durata in grigio, e
 * subito sotto le capsule di durata come scorciatoie. La capsula è accesa
 * quando l'intervallo dura esattamente così; una fine diversa le spegne tutte.
 */
export function TimeAndDuration({ slot, onPick, durations = DEFAULT_DURATIONS }: { slot: Slot; onPick: (x: Slot) => void; durations?: number[] }) {
  const dur = slot.endMin - slot.startMin;
  return (
    <div className={s.trBlock}>
      <div className={s.trField}>
        <TimePickerInput
          variant="text"
          className={s.trTime}
          value={hhmm(slot.startMin)}
          onChange={(v) => {
            const st = toMin(v);
            onPick({ ...slot, startMin: st, endMin: Math.min(DAY_END, st + dur) });
          }}
        />
        <span className={s.trDash} aria-hidden>
          –
        </span>
        <TimePickerInput
          variant="text"
          className={s.trTime}
          value={hhmm(slot.endMin)}
          minTime={hm(slot.startMin + 15)}
          onChange={(v) => {
            const f = toMin(v);
            if (f > slot.startMin) onPick({ ...slot, endMin: f });
          }}
        />
        <span className={cn(s.trDur, s.num)}>{durLabel(dur)}</span>
      </div>
      <DurationChips slot={slot} durations={durations} onPick={onPick} />
    </div>
  );
}

/** Preset di durata: capsule, la scelta è nera piena. */
function DurationChips({ slot, onPick, durations }: { slot: Slot; onPick: (x: Slot) => void; durations: number[] }) {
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

function MonthGrid({ value, to, hideValue, onPick }: { value: string; /** Fine di un intervallo di giorni (ferie, chiusure). */ to?: string; hideValue?: boolean; onPick: (day: string) => void }) {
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
          const end = to ?? value;
          const on = !hideValue && (iso === value || iso === end);
          const span = end > value;
          return (
            <button
              key={iso}
              type="button"
              className={cn(
                s.wfDay,
                on && s.wfDayOn,
                span && iso > value && iso < end && s.wfDayIn,
                span && iso === value && s.wfDayFrom,
                span && iso === end && s.wfDayTo,
              )}
              aria-pressed={on}
              onClick={() => onPick(iso)}
            >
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

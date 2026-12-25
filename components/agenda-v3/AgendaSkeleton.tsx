"use client";

/**
 * Skeleton dell'Agenda v3: la stessa impalcatura della griglia vera (stesse
 * classi di `agenda.module.css`, stesse misure) con istruttori e blocchi
 * fantasma. Numero di colonne e ore sono quelli dell'ultima visita
 * (`lastLayout`), così quando arrivano i dati non si sposta niente.
 *
 * - `AgendaGridSkeleton`: solo la griglia, sopra la griglia vera mentre i dati
 *   arrivano (la barra è già quella vera);
 * - `AgendaSkeleton`: pagina intera, mentre arriva il codice dell'Agenda.
 * Leggero apposta: niente modello né azioni, entra nel guscio delle schede.
 */

import * as React from "react";
import { cn } from "@/lib/utils";
import { SkBar, SkBlock, SkCircle, SkGhost } from "@/components/ui/skeleton-v2";
import { HOUR_PX, CW_DAY, CW_WEEK, DAY_GAP, HCW, addDays, dayName, fitColumns, lastLayout, type AgendaLayout } from "./agenda-cache";
import s from "./agenda.module.css";

// blocchi fantasma fissi (ora d'inizio relativa, durata in ore): sempre gli stessi, niente sfarfallio
const GHOSTS: Array<Array<[number, number]>> = [
  [[0, 1], [2, 1], [5, 1.5]],
  [[1, 1], [3.5, 1]],
  [[0, 1.5], [4, 1]],
  [[2, 1], [6, 1]],
];

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const weekStartFor = (d: Date) => {
  const day = startOfDay(d);
  return d.getDay() === 0 ? addDays(day, 1) : addDays(day, -((d.getDay() + 6) % 7));
};

function GhostCol({ i, j, H, HH }: { i: number; j: number; H: number; HH: number }) {
  const g = GHOSTS[(i + j) % GHOSTS.length];
  return (
    <div className={s.col} style={{ height: H, cursor: "default" }}>
      {g.map(([at, len], k) => {
        const top = at * HH;
        if (top + len * HH > H) return null;
        return <SkBlock key={k} style={{ position: "absolute", left: 3, right: 3, top: top + 2, height: len * HH - 4, opacity: 0.8 }} />;
      })}
    </div>
  );
}

function HourLabels({ h0, h1, HH }: { h0: number; h1: number; HH: number }) {
  const labels = [];
  for (let x = h0 + 1; x < h1; x++)
    labels.push(
      <span key={x} className={s.num} style={{ top: (x - h0) * HH }}>
        {x}:00
      </span>,
    );
  return (
    <div className={s.hcol} style={{ height: (h1 - h0) * HH }}>
      {labels}
    </div>
  );
}

/** La griglia fantasma: Settimana (giorni × istruttori) o Giorno (istruttori). */
export function AgendaGridSkeleton({
  view,
  days,
  layout,
}: {
  view: "week" | "day" | "one";
  days: Date[];
  layout?: AgendaLayout;
}) {
  const { n, h0, h1, hourPx, names } = layout ?? lastLayout();
  const HH = hourPx ?? HOUR_PX;
  const H = (h1 - h0) * HH;
  const today = startOfDay(new Date()).getTime();
  const cols = Array.from({ length: view === "one" ? 1 : n }, (_, i) => i);
  const showDays = view === "day" ? days.slice(0, 1) : days;
  const cw = view === "day" ? CW_DAY : CW_WEEK;

  // stesso punto di partenza della griglia vera (`scrollHome` in Grid.tsx):
  // l'ora attuale se oggi è in vista, altrimenti le 8; in Settimana, su oggi
  const ref = React.useRef<HTMLDivElement>(null);
  const todayShown = showDays.some((d) => d.getTime() === today);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    fitColumns(el, cw, view === "day" ? 0 : cols.length);
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    el.scrollTop =
      todayShown && nowMin >= h0 * 60 && nowMin <= h1 * 60
        ? Math.max(0, ((nowMin - h0 * 60) / 60) * HH - el.clientHeight / 3)
        : Math.max(0, (8 - h0) * HH - 16);
    if (view !== "day") {
      const g = el.querySelector<HTMLElement>("[data-today]");
      el.scrollLeft = g ? g.offsetLeft - HCW : 0;
    }
  }, [todayShown, h0, h1, view, HH, cw, cols.length]);

  const heads = (big: boolean) =>
    cols.map((c) => (
      <div key={c} className={s.ih} style={{ cursor: "default" }}>
        <SkCircle size={big ? 36 : 28} />
        {names?.[c] ? (
          // stessa larghezza del nome vero (testo trasparente), così la colonna non cambia
          <SkBar h={10} text={big ? names[c] : firstName(names[c])} className={s.ihName} />
        ) : (
          <SkBar w={big ? 72 : 40} h={10} />
        )}
      </div>
    ));

  return (
    <div ref={ref} className={s.view} style={{ overflow: "hidden" }}>
      <div className={cn(s.cal, view !== "day" && s.wkv)} style={{ "--cw": `var(--fit, ${cw}px)`, "--dgap": `${DAY_GAP}px`, "--hh": `${HH}px`, "--inset": view === "day" ? "3px" : "2px" } as React.CSSProperties}>
        <div className={s.chead}>
          <div className={s.corner} />
          {view === "day"
            ? heads(true)
            : showDays.map((d) => (
                <div key={d.getTime()} className={cn(s.dg, d.getTime() === today && s.today)} data-today={d.getTime() === today ? "" : undefined}>
                  <div className={s.dl} style={{ cursor: "default" }}>
                    <span className={s.stick}>
                      <span className={s.dname}>{dayName(d, cols.length > 1)}</span>
                      <span className={cn(s.dnum, s.num)}>
                        <i>{d.getDate()}</i>
                      </span>
                    </span>
                  </div>
                  <div className={s.subs}>{heads(false)}</div>
                </div>
              ))}
        </div>
        <div className={s.cbody}>
          <HourLabels h0={h0} h1={h1} HH={HH} />
          <div className={s.cols}>
            {showDays.map((d, i) => (
              <div key={d.getTime()} className={s.dgBody}>
                {cols.map((c) => (
                  <GhostCol key={c} i={i} j={c} H={H} HH={HH} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const noop = () => () => {};
let cachedState: { view: "day" | "week"; days: Date[] } | null = null;
function clientState() {
  if (!cachedState) {
    const phone = window.innerWidth < 760;
    const from = weekStartFor(new Date());
    cachedState = {
      view: phone ? "day" : "week",
      days: phone ? [startOfDay(new Date())] : Array.from({ length: 6 }, (_, i) => addDays(from, i)),
    };
  }
  return cachedState;
}

/** Pagina intera, prima che arrivi il codice dell'Agenda: barra fantasma + griglia. */
export function AgendaSkeleton() {
  // Questo skeleton arriva anche dal server, che non conosce né la memoria del
  // browser (colonne e nomi dell'ultima visita) né il fuso di chi guarda: la
  // griglia fantasma si disegna al primo istante nel browser, la barra subito.
  const state = React.useSyncExternalStore(
    noop,
    clientState,
    () => null,
  );
  return (
    <div className={s.root} aria-busy="true" aria-label="Caricamento dell'agenda">
      {/* stessi pezzi e larghezze della barra vera: va a capo nello stesso modo */}
      <div className={s.head}>
        <div className={s.titles}>
          <h1 className={s.period}>
            <SkGhost className="align-top">21 – 26 dicembre</SkGhost>
          </h1>
        </div>
        <div className={s.navs}>
          {/* le frecce vere sono icone senza fondo: qui un tondino al loro posto */}
          {[0, 1].map((k) => (
            <span key={k} className="grid size-11 place-items-center">
              <SkCircle size={20} />
            </span>
          ))}
        </div>
        <SkBlock style={{ width: 63, height: 40 }} />
        <div className={s.spacer} />
        <SkBlock className="!rounded-full" style={{ width: 208, height: 40 }} />
        {[0, 1, 2].map((k) => (
          <span key={k} className="grid size-11 place-items-center">
            <SkCircle size={20} />
          </span>
        ))}
        <SkBlock className={s.cta} style={{ width: 163, height: 48 }} />
      </div>
      <div className={s.stage}>
        {state && <AgendaGridSkeleton view={state.view} days={state.days} />}
      </div>
    </div>
  );
}

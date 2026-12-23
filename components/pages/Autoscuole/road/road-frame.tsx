"use client";

/**
 * Road: la cornice delle viste (piano ui/009, principi di Tiziano).
 *
 * - `RoadActions`: i comandi della vista aperta stanno nella testata della
 *   pagina (filtri solo icona, CTA a destra), mai in una riga di servizio.
 * - `RoadChips`: i filtri attivi accanto alle schede, capsule nere con la X.
 * - `useRoadReady`: la vista dice quando ha tutto; fino ad allora sta sotto lo
 *   skeleton totale e poi entra con una sola dissolvenza.
 */

import * as React from "react";
import { createPortal } from "react-dom";

import { SkBar, SkBlock, SkGhost } from "@/components/ui/skeleton-v2";
import { IcoClose } from "@/components/agenda-v3/kit";
import { cn } from "@/lib/utils";
import type { RoadView } from "./road-nav";

type Frame = { actions: HTMLElement | null; chips: HTMLElement | null; setReady: (v: RoadView) => void };
export const RoadFrameCtx = React.createContext<Frame>({ actions: null, chips: null, setReady: () => undefined });

export function RoadActions({ active, children }: { active: boolean; children: React.ReactNode }) {
  const { actions } = React.useContext(RoadFrameCtx);
  return active && actions ? createPortal(children, actions) : null;
}

export type RoadChip = {
  key: string;
  label: string;
  /** Filtro scelto = capsula nera, la X lo toglie; senza, è solo una scorciatoia al foglio dei filtri. */
  onRemove?: () => void;
  onClick?: () => void;
};

export function RoadChips({ active, items }: { active: boolean; items: RoadChip[] }) {
  const { chips } = React.useContext(RoadFrameCtx);
  if (!active || !chips || !items.length) return null;
  return createPortal(
    <>
      <span aria-hidden className="mx-1 h-6 w-px shrink-0 self-center bg-[#dddddd] max-md:hidden" />
      {items.map((c) => (
        <button
          key={c.key}
          type="button"
          onClick={c.onRemove ?? c.onClick}
          aria-label={c.onRemove ? `Togli il filtro ${c.label}` : `Filtra: ${c.label}`}
          className={cn(
            "flex h-10 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-4 text-[13px] font-medium leading-[18px] transition-[background-color,box-shadow,color] duration-200 ease-v2",
            c.onRemove ? "bg-[#222222] text-white" : "bg-white text-[#222222] shadow-[inset_0_0_0_1px_#dddddd] hover:bg-[#f7f7f7]",
          )}
        >
          {c.label}
          {c.onRemove ? (
            <span aria-hidden className="-mr-1.5 grid size-[18px] place-items-center rounded-full bg-white/20">
              <IcoClose size={10} />
            </span>
          ) : null}
        </button>
      ))}
    </>,
    chips,
  );
}

/** Da chiamare nella vista: `ready` = ha tutto quello che si vede. */
export function useRoadReady(view: RoadView, ready: boolean) {
  const { setReady } = React.useContext(RoadFrameCtx);
  React.useEffect(() => {
    if (ready) setReady(view);
  }, [ready, setReady, view]);
}

/** La mappa conta per «pronta» quando si vede; se la rete è lenta non tiene ferma la pagina oltre 3 s. */
export function useMapSettled(shown: boolean) {
  const [late, setLate] = React.useState(false);
  React.useEffect(() => {
    const t = window.setTimeout(() => setLate(true), 3000);
    return () => window.clearTimeout(t);
  }, []);
  return shown || late;
}

export const ROAD_MAP_H = "lg:h-[calc(100vh-244px)] lg:min-h-[520px]";

/* ── skeleton: la forma vera di ogni vista ───────────────────────────────── */

function SkRow({ grid, cells }: { grid: string; cells: Array<string | null> }) {
  return (
    <div className={cn("border-b border-[#ebebeb]", grid, "min-h-[76px] py-3")}>
      {cells.map((c, i) =>
        c === null ? (
          <SkBlock key={i} className="size-14" />
        ) : (
          <span key={i} className={cn("text-[16px] leading-6", i !== 2 && "max-md:hidden")}>
            {c ? <SkGhost className="align-top">{c}</SkGhost> : null}
          </span>
        ),
      )}
    </div>
  );
}

function SkHead({ grid, cells }: { grid: string; cells: string[] }) {
  return (
    <div className={cn("border-b border-[#ebebeb] py-3 text-[14px] leading-[18px] max-md:hidden", grid)}>
      {cells.map((c, i) => (
        <span key={i}>{c ? <SkGhost className="align-top">{c}</SkGhost> : null}</span>
      ))}
    </div>
  );
}

const LIST_CELLS = ["mer 30 dic", null, "Nome Cognome", "Nome Cognome", "Toyota Yaris", "58 min", "15,6 km", "3 segnalazioni"];

export function RoadViewSkeleton({ view }: { view: RoadView }) {
  if (view === "today" || view === "history") {
    const grid = view === "today" ? TODAY_GRID : HISTORY_GRID;
    return (
      <>
        <SkHead grid={grid} cells={view === "today" ? TODAY_COLS : HISTORY_COLS} />
        {Array.from({ length: 7 }, (_, i) => (
          <SkRow key={i} grid={grid} cells={view === "today" ? ["08:30", ...LIST_CELLS.slice(1, 5), "Da iniziare", ...LIST_CELLS.slice(6)] : LIST_CELLS} />
        ))}
      </>
    );
  }
  if (view === "routes")
    return (
      <>
        <div className="flex min-h-11 items-center gap-3 pb-3 text-[18px] leading-6">
          <SkGhost>Nome esaminatore</SkGhost>
        </div>
        <div className="border-t border-[#ebebeb]">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex min-h-[76px] items-center gap-4 border-b border-[#ebebeb] py-3">
              <SkBlock className="h-[42px] w-14" />
              <span className="grid gap-2">
                <SkBar w={180} h={14} />
                <SkBar w={260} h={12} />
              </span>
            </div>
          ))}
        </div>
      </>
    );
  const map = <SkBlock className={cn("rounded-card", view === "live" ? "h-[460px]" : "h-[340px] sm:h-[420px]", ROAD_MAP_H)} />;
  if (view === "live")
    return (
      <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
        <div>
          <h2 className="text-[22px] font-semibold leading-[26px] tracking-[-0.4px]">
            <SkGhost className="align-top">In giro adesso</SkGhost>
          </h2>
          <div className="flex min-h-[76px] items-center gap-4 border-b border-line py-3">
            <SkBlock className="size-12" />
            <SkBar w={170} h={14} />
          </div>
          <div className="mt-6 text-[18px] leading-6">
            <SkGhost className="align-top">In sede</SkGhost>
          </div>
          <div className="mt-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex min-h-[76px] items-center gap-4 py-3">
                <SkBlock className="size-14" />
                <span className="grid flex-1 gap-2">
                  <SkBar w={110 + (i % 3) * 16} h={14} />
                  <SkBar w={76} h={12} />
                </span>
                <SkBar w={44} h={12} />
              </div>
            ))}
          </div>
        </div>
        {map}
      </div>
    );
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
      {map}
      <div>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="grid min-h-[76px] grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-4 border-b border-[#ebebeb] px-2 py-3">
            <SkBlock className="size-8 !rounded-full" />
            <span className="grid gap-2">
              <SkBar w={150 - i * 10} h={14} />
              <SkBar w={90} h={12} />
            </span>
            <SkBar w={48} h={14} />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── colonne delle liste (desktop: una tabella vera, con le intestazioni) ─── */

export const TODAY_COLS = ["Orario", "", "Allievo", "Istruttore", "Veicolo", "Stato", "Km", "Segnalazioni"];
export const HISTORY_COLS = ["Giorno", "", "Allievo", "Istruttore", "Veicolo", "Durata", "Km", "Segnalazioni"];
const COLS = "md:grid-cols-[112px_56px_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_132px_76px_minmax(0,1.1fr)]";
export const TODAY_GRID = `grid grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-x-4 ${COLS}`;
export const HISTORY_GRID = `grid grid-cols-[56px_minmax(0,1fr)] items-center gap-x-4 ${COLS}`;

export function RoadColumns({ grid, cols }: { grid: string; cols: string[] }) {
  return (
    <div className={cn("border-b border-[#ebebeb] py-3 text-[14px] leading-[18px] text-[#6a6a6a] max-md:hidden", grid)}>
      {cols.map((c, i) => (
        <span key={i}>{c}</span>
      ))}
    </div>
  );
}

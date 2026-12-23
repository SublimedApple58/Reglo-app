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
import { LessonItemSkeleton } from "@/components/ui/v2/lesson-item";
import { FilterChip } from "@/components/ui/v2/filter-chip";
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
        <FilterChip key={c.key} label={c.label} onRemove={c.onRemove} onClick={c.onClick} />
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

export function RoadViewSkeleton({ view }: { view: RoadView }) {
  if (view !== "live" && view !== "hotspots")
    return (
      <>
        {(view === "history" ? [1, 1, 2] : [3, 2]).map((n, g) => (
          <RoadGroup key={g} title={<SkGhost className="align-top">{view === "today" ? "Pomeriggio" : view === "routes" ? "Nome Cognome" : "Giovedì 10 dicembre"}</SkGhost>}>
            {Array.from({ length: n }, (_, i) => (
              <LessonItemSkeleton key={i} state={view !== "routes"} />
            ))}
          </RoadGroup>
        ))}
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
          <div className="flex min-h-[76px] items-center gap-4 py-3">
            <SkBlock className="size-14" />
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
          <div key={i} className="grid min-h-[76px] grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-4 py-3">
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

/* ── elenchi: un gruppo a sinistra (giorno, parte del giorno, esaminatore), le sue righe a destra ─── */

export function RoadGroup({ title, note, lead, children, testId }: { title: React.ReactNode; note?: React.ReactNode; lead?: React.ReactNode; children: React.ReactNode; testId?: string }) {
  return (
    <section data-testid={testId} className="grid gap-x-10 lg:grid-cols-[280px_minmax(0,1fr)] [&+&]:mt-6 lg:[&+&]:mt-8">
      {/* alto come una riga: il titolo sta all'altezza della prima guida */}
      <div className="flex min-h-14 items-center gap-3 lg:h-20">
        {lead}
        <div className="min-w-0">
          <h3 className="truncate text-[18px] font-semibold leading-6 tracking-[-0.2px] text-ink">{title}</h3>
          {note ? <p className="truncate text-[14px] leading-[18px] text-ink-2">{note}</p> : null}
        </div>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

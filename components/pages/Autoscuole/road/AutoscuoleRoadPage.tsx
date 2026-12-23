"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import { useAtomValue } from "jotai";
import { IconSettings } from "@tabler/icons-react";

import { companyAtom } from "@/atoms/company.store";
import { Reveal, SkBlock, SkGhost, useSkSync } from "@/components/ui/skeleton-v2";
import { isRoadEnabled } from "@/lib/services";
import { RoadTodayView } from "./RoadTodayView";
import { RoadHistoryView } from "./RoadHistoryView";
import { RoadExamRoutesSection } from "./RoadExamRoutesSection";
import { RoadTabs } from "./road-nav-ui";
import { prefetchRoad } from "./road-cache";
import { ROAD_VARS } from "./road-v2";
import { RoadFrameCtx, RoadViewSkeleton } from "./road-frame";
import {
  normalizeRoadView,
  rememberList,
  rememberPrev,
  ROAD_VIEWS,
  roadBase,
  roadViewHref,
  sessionHref,
  type RoadView,
} from "./road-nav";

export { normalizeRoadView, type RoadView } from "./road-nav";

// La mappa (MapLibre) vive solo nel browser.
const RoadLiveView = dynamic(() => import("./RoadLiveView").then((m) => ({ default: m.RoadLiveView })), {
  ssr: false,
  loading: () => null,
});

// Mappa dei punti critici (REG-644): anche lei solo nel browser.
const RoadHotspotsView = dynamic(() => import("./RoadHotspotsView").then((m) => ({ default: m.RoadHotspotsView })), {
  ssr: false,
  loading: () => null,
});

/** Guardia comune: senza modulo Road si torna all'agenda. */
export function useRoadGuard() {
  const company = useAtomValue(companyAtom);
  const router = useRouter();
  const locale = useLocale();
  const enabled = isRoadEnabled(company?.services ?? null);
  React.useEffect(() => {
    if (company && !enabled) router.replace(`/${locale}/user/autoscuole?tab=agenda`);
  }, [company, enabled, router, locale]);
  return enabled;
}

/**
 * Reglo Road (REG-638) — sezione a tab (REG-716): Dal vivo, Oggi, Storico,
 * Punti critici, Percorsi d'esame. La tab sta nell'URL (`?view=`) insieme al
 * suo stato (filtri dello Storico, punto critico aperto), così il dettaglio sa
 * tornare esattamente lì. A destra il bottone apre Impostazioni › Reglo Road.
 *
 * UI v2 (piano 005): testata e schede come Allievi. Le viste restano montate
 * dopo la prima visita (nascoste, non smontate): tornando su una scheda è
 * com'era, senza skeleton né nuove richieste; i dati delle altre schede partono
 * subito in parallelo (`prefetchRoad`). Ogni scheda ricorda il suo URL
 * (filtri, punto aperto) e il link della scheda ci riporta lì.
 */
export function AutoscuoleRoadPage() {
  const enabled = useRoadGuard();
  const company = useAtomValue(companyAtom);
  const searchParams = useSearchParams();
  const router = useRouter();
  const locale = useLocale();
  const view = normalizeRoadView(searchParams.get("view"));
  const meta = ROAD_VIEWS.find((v) => v.value === view)!;
  const settingsHref = `/${locale}/user/autoscuole?tab=settings&pane=road`;

  React.useEffect(() => {
    if (enabled) prefetchRoad();
  }, [enabled]);

  // viste già aperte: restano montate
  const [visited, setVisited] = React.useState<RoadView[]>(() => [view]);
  React.useEffect(() => {
    setVisited((cur) => (cur.includes(view) ? cur : [...cur, view]));
  }, [view]);

  // l'URL di ogni scheda (filtri, punto critico aperto), per tornarci com'era
  const query = searchParams.toString();
  const [lastUrl, setLastUrl] = React.useState<Partial<Record<RoadView, string>>>({});
  React.useEffect(() => {
    setLastUrl((cur) => {
      const url = query ? `${roadBase(locale)}?${query}` : roadBase(locale);
      return cur[view] === url ? cur : { ...cur, [view]: url };
    });
  }, [view, query, locale]);

  const openSession = React.useCallback(
    (sessionId: string, list?: string[]) => {
      rememberList(list ?? []);
      rememberPrev();
      router.push(sessionHref(locale, sessionId, view));
    },
    [router, locale, view],
  );

  /* la testata ha due posti per la vista aperta: i comandi a destra, i filtri attivi accanto alle schede */
  const [actions, setActions] = React.useState<HTMLElement | null>(null);
  const [chips, setChips] = React.useState<HTMLElement | null>(null);
  const [readyViews, setReadyViews] = React.useState<RoadView[]>([]);
  const setReady = React.useCallback((v: RoadView) => setReadyViews((cur) => (cur.includes(v) ? cur : [...cur, v])), []);
  const frame = React.useMemo(() => ({ actions, chips, setReady }), [actions, chips, setReady]);
  // entrata la prima vista, la testata resta: cambiando scheda lo skeleton è solo quello della vista
  const [entered, setEntered] = React.useState(false);
  if (!entered && readyViews.length > 0) setEntered(true);

  if (company && !enabled) return <div className="h-40 w-full" />;

  const pane = (v: RoadView) => {
    if (!enabled || !visited.includes(v)) return null;
    const active = v === view;
    return (
      <div key={v} hidden={!active}>
        <Reveal keepMounted ready={readyViews.includes(v)} skeleton={<RoadViewSkeleton view={v} />}>
          {v === "live" ? <RoadLiveView active={active} onOpen={(id) => openSession(id)} /> : null}
          {v === "today" ? <RoadTodayView active={active} onOpen={openSession} /> : null}
          {v === "history" ? <RoadHistoryView active={active} onOpen={openSession} /> : null}
          {v === "hotspots" ? <RoadHotspotsView active={active} onOpen={openSession} /> : null}
          {v === "routes" ? <RoadExamRoutesSection active={active} /> : null}
        </Reveal>
      </div>
    );
  };

  return (
    <div className="page-in-shell pb-24 lg:pt-1" style={ROAD_VARS} data-testid="autoscuole-road-page">
      <RoadFrameCtx.Provider value={frame}>
        <Reveal keepMounted ready={entered} skeleton={<RoadPageSkeleton view={view} />}>
          <div className="flex min-h-12 items-center gap-2">
            <h1 className="mr-auto whitespace-nowrap text-[26px] font-semibold leading-8 tracking-[-0.6px] text-[#222222] md:text-[32px] md:leading-[38px]">
              Road
            </h1>
            <p className="sr-only" data-testid="road-subtitle">
              {meta.subtitle}
            </p>
            <Link
              href={settingsHref}
              aria-label="Impostazioni di Road"
              title="Impostazioni di Road"
              data-testid="road-settings-link"
              className="grid size-11 shrink-0 place-items-center rounded-full text-[#222222] transition-colors duration-200 hover:bg-[#f7f7f7]"
            >
              <IconSettings size={22} stroke={1.6} />
            </Link>
            <div ref={setActions} className="flex shrink-0 items-center gap-2 empty:hidden" />
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            <RoadTabs items={ROAD_VIEWS} value={view} hrefFor={(v) => lastUrl[v] ?? roadViewHref(locale, v)} className="max-w-[calc(100%+32px)] sm:max-w-full" />
            <div ref={setChips} className="flex flex-wrap items-center gap-2 empty:hidden" />
          </div>

          <div className="pt-6">{ROAD_VIEWS.map((v) => pane(v.value))}</div>
        </Reveal>
      </RoadFrameCtx.Provider>
    </div>
  );
}

/** Lo skeleton totale: titolo, comandi, schede e la forma della vista aperta. */
function RoadPageSkeleton({ view }: { view: RoadView }) {
  const sync = useSkSync();
  return (
    <div style={sync}>
      <div className="flex min-h-12 items-center gap-2">
        <span className="mr-auto text-[26px] font-semibold leading-8 tracking-[-0.6px] md:text-[32px] md:leading-[38px]">
          <SkGhost className="align-top">Road</SkGhost>
        </span>
        <SkBlock className="size-11 !rounded-full" />
        {view === "routes" ? <SkBlock className="h-12 w-[176px] max-sm:w-[104px]" /> : view === "history" || view === "hotspots" ? <SkBlock className="size-11 !rounded-full" /> : null}
      </div>
      <div className="mt-6 flex h-11 items-center gap-2 overflow-hidden">
        {ROAD_VIEWS.map((v) => (
          <span key={v.value} className="flex h-10 shrink-0 animate-[v2-pulse_1.4s_ease-in-out_infinite] items-center whitespace-nowrap rounded-full bg-[#f2f2f2] px-4 text-[13px] font-medium text-transparent [animation-delay:var(--sk-sync,0ms)]">
            {v.label}
          </span>
        ))}
      </div>
      <div className="pt-6">
        <RoadViewSkeleton view={view} />
      </div>
    </div>
  );
}

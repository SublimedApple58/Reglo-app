"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import { useAtomValue } from "jotai";
import { Settings } from "lucide-react";

import { companyAtom } from "@/atoms/company.store";
import { SkBar, SkBlock, SkCircle } from "@/components/ui/skeleton-v2";
import { isRoadEnabled } from "@/lib/services";
import { cn } from "@/lib/utils";
import { RoadTodayView } from "./RoadTodayView";
import { RoadHistoryView } from "./RoadHistoryView";
import { RoadExamRoutesSection } from "./RoadExamRoutesSection";
import { RoadTabs } from "./road-nav-ui";
import { prefetchRoad } from "./road-cache";
import { FADE, ROAD_VARS } from "./road-v2";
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

/** Skeleton delle viste con la mappa: colonna a sinistra e riquadro della mappa, alla misura vera. */
function MapViewSkeleton({ side }: { side: "left" | "right" }) {
  const list = (
    <div className="grid content-start gap-5 pt-1" aria-hidden>
      <SkBar w={160} h={18} />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-3">
          <SkCircle size={40} />
          <div className="grid flex-1 gap-2">
            <SkBar w={`${60 - i * 6}%`} h={14} />
            <SkBar w={`${40 - i * 4}%`} h={12} />
          </div>
        </div>
      ))}
    </div>
  );
  const map = <SkBlock className="h-[460px] lg:h-[calc(100vh-300px)] lg:min-h-[520px]" />;
  return (
    <div className={cn("grid gap-6", side === "left" ? "lg:grid-cols-[380px_minmax(0,1fr)]" : "lg:grid-cols-[minmax(0,1fr)_400px]")}>
      {side === "left" ? (
        <>
          {list}
          {map}
        </>
      ) : (
        <>
          {map}
          {list}
        </>
      )}
    </div>
  );
}

// La mappa (MapLibre) vive solo nel browser.
const RoadLiveView = dynamic(() => import("./RoadLiveView").then((m) => ({ default: m.RoadLiveView })), {
  ssr: false,
  loading: () => <MapViewSkeleton side="left" />,
});

// Mappa dei punti critici (REG-644): anche lei solo nel browser.
const RoadHotspotsView = dynamic(() => import("./RoadHotspotsView").then((m) => ({ default: m.RoadHotspotsView })), {
  ssr: false,
  loading: () => <MapViewSkeleton side="right" />,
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

  if (!enabled) return <div className="h-40 w-full" />;

  const pane = (v: RoadView) => {
    if (!visited.includes(v)) return null;
    const active = v === view;
    return (
      <div key={v} hidden={!active} className={FADE}>
        {v === "live" ? <RoadLiveView active={active} onOpen={(id) => openSession(id)} /> : null}
        {v === "today" ? <RoadTodayView active={active} onOpen={openSession} /> : null}
        {v === "history" ? <RoadHistoryView active={active} onOpen={openSession} /> : null}
        {v === "hotspots" ? <RoadHotspotsView active={active} onOpen={openSession} /> : null}
        {v === "routes" ? <RoadExamRoutesSection /> : null}
      </div>
    );
  };

  return (
    <div className="w-full pb-24 lg:px-10 lg:pt-1" style={ROAD_VARS} data-testid="autoscuole-road-page">
      <div className="flex min-h-12 items-center gap-3">
        <h1 className="mr-auto whitespace-nowrap text-[26px] font-semibold leading-8 tracking-[-0.6px] text-[#222222] md:text-[32px] md:leading-[38px]">
          Road
        </h1>
        {/* UI v2: niente riga di servizio sotto il titolo; resta per i lettori di schermo. */}
        <p className="sr-only" data-testid="road-subtitle">
          {meta.subtitle}
        </p>
        <Link
          href={settingsHref}
          aria-label="Impostazioni di Road"
          data-testid="road-settings-link"
          className="inline-flex h-12 w-12 shrink-0 items-center justify-center gap-2 rounded-[var(--radius)] bg-white text-[16px] font-medium text-[#222222] shadow-[inset_0_0_0_1px_#dddddd] transition-[box-shadow,transform] duration-200 hover:shadow-[inset_0_0_0_1px_#222222] active:scale-[0.97] sm:w-auto sm:px-5"
        >
          <Settings className="size-[18px]" strokeWidth={1.8} />
          <span className="hidden sm:inline">Impostazioni</span>
        </Link>
      </div>

      <RoadTabs items={ROAD_VIEWS} value={view} hrefFor={(v) => lastUrl[v] ?? roadViewHref(locale, v)} className="mt-6" />

      <div className="pt-6">{ROAD_VIEWS.map((v) => pane(v.value))}</div>
    </div>
  );
}

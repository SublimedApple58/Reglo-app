"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import { useAtomValue } from "jotai";

import { companyAtom } from "@/atoms/company.store";
import { Reveal } from "@/components/ui/skeleton-v2";
import { isRoadEnabled } from "@/lib/services";
import { cn } from "@/lib/utils";
import { RoadExamRouteEditor, type ExamRouteEditorSource } from "./RoadExamRouteEditor";
import { RoadExamRoutesSection } from "./RoadExamRoutesSection";
import { RoadHistoryView } from "./RoadHistoryView";
import { RoadHotspotsView } from "./RoadHotspotsView";
import { RoadSessions } from "./RoadSessions";
import { RoadTodayView } from "./RoadTodayView";
import { prefetchRoad } from "./road-cache";
import { FRAME, RoadCtx, RoadFadeStack, RoadFrameSkeleton, RoadPane, type RoadReadyKey } from "./road-frame";
import { useRoadMap } from "./road-map";
import {
  canGoBackTo,
  currentUrl,
  parseRoadUrl,
  rememberList,
  rememberPrev,
  ROAD_VIEWS,
  roadBase,
  roadViewHref,
  sessionHref,
  type RoadView,
} from "./road-nav";
import { RoadTabs } from "./road-nav-ui";
import { createRoadStage, STAGE_CSS, type RoadStage } from "./road-stage";
import { RoadMapFallback, RoadMarkerStyles, ZoomControls } from "./road-ui";
import { ROAD_VARS } from "./road-v2";

/** Cambiando sezione si ridisegnano solo quella che esce e quella che entra. */
const Today = React.memo(RoadTodayView);
const History = React.memo(RoadHistoryView);
const Hotspots = React.memo(RoadHotspotsView);
const Routes = React.memo(RoadExamRoutesSection);
const Sessions = React.memo(RoadSessions);

/** Milano: si vede solo finché non c'è niente da inquadrare, sotto lo skeleton. */
const START: [number, number] = [45.4642, 9.19];
/** Da qui in su ci stanno i nomi dei luoghi. */
const NEAR_ZOOM = 13.6;

const normalize = (href: string) => {
  const u = new URL(href, window.location.origin);
  const q = new URLSearchParams(u.search).toString();
  return q ? `${u.pathname}?${q}` : u.pathname;
};

/**
 * Reglo Road (piano road/012): una schermata sola. Sta nel layout di `/road`,
 * quindi elenchi e mappa restano gli stessi passando da una scheda all'altra,
 * al dettaglio di una guida e all'editor. Le pagine sotto sono vuote: qui si
 * legge l'indirizzo e si decide che cosa va in scena.
 */
export function RoadShell({ children }: { children?: React.ReactNode }) {
  const company = useAtomValue(companyAtom);
  const router = useRouter();
  const locale = useLocale();
  const pathname = usePathname() ?? "";
  const search = useSearchParams().toString();
  const enabled = isRoadEnabled(company?.services ?? null);
  // senza il modulo Road si torna all'agenda
  React.useEffect(() => {
    if (company && !enabled) router.replace(`/${locale}/user/autoscuole?tab=agenda`);
  }, [company, enabled, router, locale]);

  const url = search ? `${pathname}?${search}` : pathname;
  if (company && !enabled) return <div className="h-40 w-full" />;
  if (!company) {
    const loc = parseRoadUrl(url);
    return (
      <div className={cn("grid grid-cols-[minmax(0,1fr)]", FRAME.root)}>
        <RoadFrameSkeleton view={loc.view} child={loc.kind !== "list"} foot={loc.kind === "route" || (loc.kind === "list" && loc.view === "routes")} />
      </div>
    );
  }
  return (
    <>
      <RoadFrame url={url} />
      {children}
    </>
  );
}

function RoadFrame({ url }: { url: string }) {
  const locale = useLocale();
  const router = useRouter();

  /* ── dove siamo: il clic vale subito, l'indirizzo lo segue ── */
  const [here, setHere] = React.useState(url);
  React.useEffect(() => {
    // Fa fede la barra degli indirizzi, mai `url`: con clic rapidi Next consegna
    // gli indirizzi in ritardo e uno di prima riaccendeva per un attimo la pill vecchia.
    const sync = () => setHere(normalize(currentUrl()));
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [url]);
  const loc = React.useMemo(() => parseRoadUrl(here), [here]);
  const query = here.split("?")[1] ?? "";
  const listView = loc.kind === "list" ? loc.view : null;
  const sessionId = loc.kind === "session" ? loc.id : null;
  const routeId = loc.kind === "route" ? loc.id : null;

  // l'ultimo indirizzo di ogni scheda (filtri, punto aperto): tornandoci è com'era
  const [queries, setQueries] = React.useState<Partial<Record<RoadView, string>>>({});
  if (listView && queries[listView] !== query) setQueries({ ...queries, [listView]: query });
  const queryOf = (v: RoadView) => (listView === v ? query : queries[v] ?? "");

  // l'indirizzo dell'editor, anche mentre sfuma via
  const routeQueries = React.useRef(new Map<string, string>());
  if (routeId) routeQueries.current.set(routeId, query);

  const go = React.useCallback(
    (href: string, opts?: { replace?: boolean }) => {
      const next = normalize(href);
      const base = roadBase(locale);
      if (!(next === base || next.startsWith(`${base}/`) || next.startsWith(`${base}?`))) return router.push(href);
      if (next === normalize(currentUrl())) return;
      // dentro Road il server non serve: Next tiene allineati indirizzo e cronologia
      window.history[opts?.replace ? "replaceState" : "pushState"](null, "", next);
      setHere(next);
    },
    [router, locale],
  );
  const goBack = React.useCallback(
    (href: string) => {
      if (canGoBackTo(href)) router.back();
      else go(href);
    },
    [go, router],
  );
  const openSession = React.useCallback(
    (id: string, from: RoadView, list?: string[]) => {
      rememberList(list ?? []);
      rememberPrev();
      go(sessionHref(locale, id, from));
    },
    [go, locale],
  );

  /* ── la mappa, una sola ── */
  const mapRef = React.useRef<HTMLDivElement>(null);
  const boxRef = React.useRef<HTMLDivElement>(null);
  const { handle, failed } = useRoadMap(mapRef, { center: START, zoom: 11, relief: true });
  const [stage, setStage] = React.useState<RoadStage | null>(null);
  const [mapShown, setMapShown] = React.useState(false);
  React.useEffect(() => {
    if (!handle) return;
    const { map } = handle;
    const s = createRoadStage(handle, () => map.once("idle", () => setMapShown(true)));
    const near = () => boxRef.current?.classList.toggle("rd-near", map.getZoom() >= NEAR_ZOOM);
    near();
    map.on("zoom", near);
    setStage(s);
    return () => {
      s.lines.destroy();
      s.camera.destroy();
      map.off("zoom", near);
      setStage(null);
    };
  }, [handle]);

  /* ── tutto insieme: skeleton totale, poi una dissolvenza sola ── */
  const [ready, setReadyKeys] = React.useState<RoadReadyKey[]>([]);
  const setReady = React.useCallback((k: RoadReadyKey) => setReadyKeys((cur) => (cur.includes(k) ? cur : [...cur, k])), []);
  const viewReady = ready.includes(listView ?? "child");
  const [late, setLate] = React.useState(false);
  React.useEffect(() => {
    // una rete lenta (o niente da inquadrare) non tiene ferma la pagina
    const t = window.setTimeout(() => setLate(true), viewReady ? 900 : 4000);
    return () => window.clearTimeout(t);
  }, [viewReady]);
  const [entered, setEntered] = React.useState(false);
  if (!entered && viewReady && (mapShown || failed || late)) setEntered(true);

  React.useEffect(() => prefetchRoad(), []);

  /* ── telefono: scorre la pagina, e ogni elenco ricorda dov'era ── */
  const point = listView === "hotspots" ? new URLSearchParams(queryOf("hotspots")).get("point") : null;
  const screen = point ? `point:${point}` : listView ?? sessionId ?? routeId ?? "";
  const screenRef = React.useRef(screen);
  const scrolls = React.useRef<Record<string, number>>({});
  React.useEffect(() => {
    const onScroll = () => {
      scrolls.current[screenRef.current] = window.scrollY;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  React.useLayoutEffect(() => {
    if (screenRef.current === screen) return;
    screenRef.current = screen;
    if (window.matchMedia("(max-width: 1023.98px)").matches) window.scrollTo(0, listView && !point ? scrolls.current[screen] ?? 0 : 0);
  }, [screen, listView, point]);

  const [actions, setActions] = React.useState<HTMLElement | null>(null);
  const [foot, setFoot] = React.useState<HTMLElement | null>(null);
  const [overlay, setOverlay] = React.useState<HTMLElement | null>(null);
  const ctx = React.useMemo(
    () => ({ locale, go, goBack, openSession, stage, actions, foot, overlay, setReady }),
    [locale, go, goBack, openSession, stage, actions, foot, overlay, setReady],
  );
  const hrefFor = (v: RoadView) => {
    const q = queryOf(v);
    return q && queries[v] !== undefined ? `${roadBase(locale)}?${q}` : roadViewHref(locale, v);
  };

  return (
    <RoadCtx.Provider value={ctx}>
      <RoadMarkerStyles />
      <style>{STAGE_CSS}</style>
      <div style={ROAD_VARS} data-testid="autoscuole-road-page">
        <Reveal keepMounted ready={entered} className={FRAME.root} skeleton={<RoadFrameSkeleton view={loc.view} child={!listView} foot={listView === "routes" || loc.kind === "route"} />}>
          <div className={FRAME.grid}>
            <div className={FRAME.aside}>
              <div className={FRAME.head}>
                <div className="flex h-12 items-center gap-2">
                  <h1 className={FRAME.title}>Road</h1>
                  <p className="sr-only" data-testid="road-subtitle">
                    {ROAD_VIEWS.find((v) => v.value === loc.view)?.subtitle}
                  </p>
                  <div ref={setActions} className="grid shrink-0 items-center" />
                </div>
                <div className="pb-3 pt-3.5">
                  <RoadTabs items={ROAD_VIEWS} value={loc.view} hrefFor={hrefFor} />
                </div>
              </div>
              <div className={FRAME.list}>
                <RoadPane on={listView === "today"}>
                  <Today active={listView === "today"} />
                </RoadPane>
                <RoadPane on={listView === "history"}>
                  <History active={listView === "history"} query={queryOf("history")} />
                </RoadPane>
                {/* elenco e punto scelto: i due piani li tiene la vista */}
                <Hotspots active={listView === "hotspots"} query={queryOf("hotspots")} />
                <RoadPane foot on={listView === "routes"}>
                  <Routes active={listView === "routes"} />
                </RoadPane>
                <Sessions id={sessionId} query={sessionId ? query : ""} />
                <RoadFadeStack
                  id={routeId}
                  foot={() => true}
                  render={(id, on) => {
                    const q = new URLSearchParams(routeQueries.current.get(id) ?? "");
                    return <RoadExamRouteEditor source={editorSource(id, q)} back={q.get("back")} active={on} />;
                  }}
                />
                <div ref={setFoot} />
              </div>
            </div>
            {/* `data-keep-panel`: spostare la mappa non chiude il pannello laterale */}
            <div className={FRAME.map} data-keep-panel>
              <div ref={boxRef} className={cn(FRAME.mapBox, "bg-[#f4ebdc] [&_.maplibregl-map]:![font-family:inherit]")} data-testid="road-map">
                <div className="absolute inset-0">
                  {/* MapLibre mette position:relative sul contenitore: niente absolute qui */}
                  <div ref={mapRef} className="h-full w-full" />
                </div>
                {!handle ? <RoadMapFallback failed={failed} /> : null}
                <div className="pointer-events-none absolute bottom-2 left-3 z-[3] text-[10.5px] leading-4 text-[#6d6047] [&_a]:pointer-events-auto [&_a:hover]:underline">
                  ©{" "}
                  <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                    OpenStreetMap
                  </a>{" "}
                  ·{" "}
                  <a href="https://openmaptiles.org" target="_blank" rel="noreferrer">
                    OpenMapTiles
                  </a>{" "}
                  ·{" "}
                  <a href="https://openfreemap.org" target="_blank" rel="noreferrer">
                    OpenFreeMap
                  </a>
                </div>
                {stage ? <ZoomControls onIn={() => stage.camera.zoomBy(1)} onOut={() => stage.camera.zoomBy(-1)} /> : null}
                <div ref={setOverlay} className="pointer-events-none absolute inset-0 z-[4]" />
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </RoadCtx.Provider>
  );
}

const num = (v: string | null) => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

function editorSource(id: string, q: URLSearchParams): ExamRouteEditorSource {
  if (id !== "nuovo") return { kind: "edit", id };
  const session = q.get("session");
  return session ? { kind: "session", sessionId: session, fromMs: num(q.get("fromMs")), toMs: num(q.get("toMs")) } : { kind: "new" };
}

"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import { useAtomValue } from "jotai";
import type { GeoJSONSource, Marker as MlMarker } from "maplibre-gl";

import { companyAtom } from "@/atoms/company.store";
import { getServiceLimits } from "@/lib/services";
import { CUSTOM_KIND_PREFIX, parseRoadCustomMarkers, ROAD_BASE_MARKERS } from "@/lib/autoscuole/road/catalog";
import {
  roadApi,
  type RoadExamRoute,
  type RoadHotspot,
  type RoadHotspotDetail,
  type RoadHotspots,
} from "@/lib/autoscuole/road/client";
import { IcoChev, IcoPrev } from "@/components/agenda-v3/kit";
import { NameAvatar } from "@/components/ui/name-avatar";
import { SkBar } from "@/components/ui/skeleton-v2";
import { cn } from "@/lib/utils";
import { loadInstructorOptions, loadLicenseOptions, loadRoutes, peek, ROUTES_KEY, type RoadOption } from "./road-cache";
import { FADE, FilterButton, RoadEmpty, RoadFiltersSheet, RoadSectionTitle, RoadToolbar, ROAD_ROW, ROAD_ROW_HOVER } from "./road-v2";
import { studentHref } from "./road-nav";
import {
  addHtmlMarker,
  escapeHtml,
  htmlElement,
  lineBounds,
  toLngLat,
  upsertExtents,
  useRoadMap,
  type RoadMapHandle,
} from "./road-map";
import {
  hhmm,
  ROAD_MAP_BOX_CLASS,
  RoadMapFallback,
  SENTIMENT_BAD,
  shortDay,
  SymbolTile,
  ZoomControls,
} from "./road-ui";

const ALL = "all";
const PERIODS: RoadOption[] = [
  { value: "30", label: "30 giorni" },
  { value: "90", label: "3 mesi" },
  { value: "365", label: "Un anno" },
];
const PERIOD_TEXT: Record<string, string> = { "30": "Ultimi 30 giorni", "90": "Ultimi 3 mesi", "365": "Ultimo anno" };
const DEFAULT_PERIOD = "90";

/** Arancio caldo dei punti «con alcuni errori» (il rosso è quello di «da migliorare»). */
const HOT_SOME = "#f59e0b";
/** Curva unica delle transizioni: veloce, decelerata, senza rimbalzo. */
const EASE = "cubic-bezier(0.2, 0, 0, 1)";
const MAP_EASE_MS = 280;

type Option = RoadOption;

/**
 * «Punti critici» (REG-644): dove gli allievi dell'autoscuola sbagliano più
 * spesso. Mappa di calore + lista numerata (dalle API REG-643); al tocco di un
 * punto il pannello mostra allievi e guide, e ogni guida apre il dettaglio.
 * Le animazioni (pannello, puntine, mappa) restano anche con «Riduci
 * movimento»: per MapLibre serve `essential: true`.
 */
export function RoadHotspotsView({
  onOpen,
  active = true,
}: {
  onOpen: (sessionId: string, list: string[]) => void;
  active?: boolean;
}) {
  const company = useAtomValue(companyAtom);
  // Le voci personalizzate stanno nei limits grezzi (`roadCustomMarkers`), non tipizzati in ServiceLimits.
  const rawCustom = (getServiceLimits(company?.services ?? null, "AUTOSCUOLE") as Record<string, unknown>).roadCustomMarkers;
  const customMarkers = React.useMemo(() => parseRoadCustomMarkers(rawCustom), [rawCustom]);

  const [period, setPeriod] = React.useState<string>(DEFAULT_PERIOD);
  const [instructorId, setInstructorId] = React.useState(ALL);
  const [license, setLicense] = React.useState(ALL);
  const [kind, setKind] = React.useState(ALL);
  const [instructors, setInstructors] = React.useState<Option[] | null>(() => peek<Option[]>("opt:instructors") ?? null);
  const [licenses, setLicenses] = React.useState<Option[] | null>(() => peek<Option[]>("opt:licenses") ?? null);
  const [sheet, setSheet] = React.useState(false);

  const [data, setData] = React.useState<RoadHotspots | null>(null);
  const [routes, setRoutes] = React.useState<RoadExamRoute[]>(
    () => peek<RoadExamRoute[]>(ROUTES_KEY)?.filter((r) => !r.archivedAt) ?? [],
  );
  const [error, setError] = React.useState<string | null>(null);
  // REG-716: il punto aperto sta nell'URL (`?point=`): il ritorno dal dettaglio
  // guida e i link dagli altri punti di Road riaprono proprio quello.
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  // Con la scheda nascosta l'URL è di un'altra scheda: il punto aperto resta quello.
  const urlPoint = searchParams.get("point");
  const [selected, setSelectedState] = React.useState<string | null>(urlPoint);
  React.useEffect(() => {
    if (active) setSelectedState(urlPoint);
  }, [active, urlPoint]);
  const setSelected = React.useCallback(
    (next: string | null | ((cur: string | null) => string | null)) => {
      const cur = new URLSearchParams(window.location.search);
      const value = typeof next === "function" ? next(cur.get("point")) : next;
      setSelectedState(value);
      if (value) cur.set("point", value);
      else cur.delete("point");
      router.replace(`${pathname}?${cur}`, { scroll: false });
    },
    [router, pathname],
  );
  const [detail, setDetail] = React.useState<RoadHotspotDetail | null>(null);
  const [detailError, setDetailError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let alive = true;
    loadRoutes()
      .then((r) => alive && setRoutes(r.filter((x) => !x.archivedAt)))
      .catch(() => undefined);
    // la patente compare nel foglio solo se ce n'è più d'una: serve saperlo subito
    void loadLicenseOptions().then((l) => alive && setLicenses(l)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const warmOptions = React.useCallback(() => {
    void loadInstructorOptions().then(setInstructors).catch(() => setInstructors([]));
    void loadLicenseOptions().then(setLicenses).catch(() => setLicenses([]));
  }, []);
  React.useEffect(() => {
    if (instructorId !== ALL) warmOptions();
  }, [instructorId, warmOptions]);

  const kinds = React.useMemo<Option[]>(
    () => [
      ...ROAD_BASE_MARKERS.filter((m) => m.key !== "altro").map((m) => ({ value: m.key, label: m.label })),
      ...customMarkers.map((c) => ({ value: `${CUSTOM_KIND_PREFIX}${c.id}`, label: c.label })),
      { value: "altro", label: "Altro" },
    ],
    [customMarkers],
  );

  const params = React.useMemo(
    () => ({
      from: new Date(Date.now() - Number(period) * 86_400_000).toISOString(),
      instructorId: instructorId === ALL ? null : instructorId,
      license: license === ALL ? null : license,
      kind: kind === ALL ? null : kind,
    }),
    [period, instructorId, license, kind],
  );

  // Cambiando i filtri il punto aperto si chiude (al primo giro no: viene dall'URL).
  // la chiave sono i filtri, non `from` (un ricalcolo di Date.now() non deve chiudere il punto)
  const paramsKey = [period, instructorId, license, kind].join("|");
  const firstParamsRef = React.useRef(paramsKey);
  React.useEffect(() => {
    if (firstParamsRef.current !== paramsKey) {
      firstParamsRef.current = "";
      setSelected(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsKey]);

  React.useEffect(() => {
    const ctrl = new AbortController();
    setError(null);
    roadApi
      .hotspots(params, ctrl.signal)
      .then(setData)
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : "Impossibile caricare i punti critici.");
      });
    return () => ctrl.abort();
  }, [params]);

  React.useEffect(() => {
    setDetail(null);
    setDetailError(null);
    if (!selected) return;
    const ctrl = new AbortController();
    roadApi
      .hotspot(selected, params, ctrl.signal)
      .then(setDetail)
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted) setDetailError(e instanceof Error ? e.message : "Punto non trovato.");
      });
    return () => ctrl.abort();
  }, [selected, params]);

  const hotspots = data?.hotspots ?? null;
  const index = React.useMemo(() => new Map((hotspots ?? []).map((h, i) => [h.key, i + 1])), [hotspots]);
  const current = hotspots?.find((h) => h.key === selected) ?? null;

  // ── mappa ──
  const containerRef = React.useRef<HTMLDivElement>(null);
  const { handle, failed } = useRoadMap(containerRef, { center: [45.07, 7.68], zoom: 13 });
  const pinsRef = React.useRef<Map<string, { marker: MlMarker; el: HTMLElement }>>(new Map());
  const fitKeyRef = React.useRef<string | null>(null);

  // Tornando sulla scheda la mappa riprende la misura del riquadro (era nascosta).
  React.useEffect(() => {
    if (active && handle) handle.map.resize();
  }, [active, handle]);

  React.useEffect(() => {
    if (!handle) return;
    drawExamRoutes(handle, routes);
  }, [handle, routes]);

  React.useEffect(() => {
    if (!handle || !hotspots) return;
    drawHeat(handle, hotspots);
    pinsRef.current.forEach(({ marker }) => marker.remove());
    pinsRef.current.clear();
    hotspots.forEach((h, i) => {
      const el = htmlElement(
        `<div><button type="button" class="road-hs" aria-label="${escapeHtml(`${i + 1}. ${h.street ?? h.label}`)}"><b>${i + 1}</b></button></div>`,
      );
      el.querySelector("button")!.addEventListener("click", () => setSelected((cur) => (cur === h.key ? null : h.key)));
      pinsRef.current.set(h.key, { marker: addHtmlMarker(handle, toLngLat(h), el), el });
    });
    // Inquadra ogni volta che cambiano i filtri (non quando si seleziona un punto).
    const fitKey = JSON.stringify(params);
    // scheda nascosta (misura 0): si inquadra al ritorno
    if (fitKeyRef.current !== fitKey && active && handle.map.getContainer().clientWidth > 0) {
      fitKeyRef.current = fitKey;
      const pts = [
        ...hotspots.map((h) => toLngLat(h)),
        ...(hotspots.length ? [] : routes.flatMap((r) => r.path.map((p) => toLngLat(p)))),
      ];
      const b = pts.length > 1 ? lineBounds(handle.lib, pts) : null;
      if (b) handle.map.fitBounds(b, { padding: 80, maxZoom: 16, duration: MAP_EASE_MS, essential: true });
      else if (pts.length === 1) handle.map.easeTo({ center: pts[0], zoom: 15, duration: MAP_EASE_MS, essential: true });
    }
  }, [handle, hotspots, params, routes, setSelected, active]);

  React.useEffect(() => {
    pinsRef.current.forEach(({ el }, key) => el.querySelector("button")?.classList.toggle("sel", key === selected));
    if (handle && current) {
      handle.map.easeTo({ center: toLngLat(current), duration: MAP_EASE_MS, essential: true });
    }
  }, [selected, current, handle]);

  React.useEffect(() => () => pinsRef.current.forEach(({ marker }) => marker.remove()), []);

  // R7: nel punto critico aperto, i tratti delle segnalazioni «zona» di ogni guida.
  React.useEffect(() => {
    if (!handle) return;
    const lines = detail && selected ? (detail.extents ?? []).map((e) => e.line.map((p) => toLngLat(p))) : [];
    upsertExtents(handle.map, "road-hotspot-extents", lines);
  }, [handle, detail, selected]);

  // Sotto lg il pannello sta sotto la mappa: toccato un punto, lo porta in vista.
  const panelRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!selected || window.matchMedia("(min-width: 1024px)").matches) return;
    panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [selected]);

  const maxErrors = hotspots?.[0]?.errors ?? 0;
  const nActive = (period !== DEFAULT_PERIOD ? 1 : 0) + (instructorId !== ALL ? 1 : 0) + (license !== ALL ? 1 : 0) + (kind !== ALL ? 1 : 0);
  const summary = [
    PERIOD_TEXT[period],
    instructorId !== ALL ? instructors?.find((o) => o.value === instructorId)?.label : null,
    license !== ALL ? `Patente ${license}` : null,
    kind !== ALL ? kinds.find((o) => o.value === kind)?.label : null,
    hotspots ? (hotspots.length === 1 ? "1 punto" : `${hotspots.length} punti`) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div data-testid="road-hotspots">
      <HotspotStyles />
      <RoadToolbar
        left={summary}
        right={
          <FilterButton
            count={nActive}
            onHover={warmOptions}
            onClick={() => {
              warmOptions();
              setSheet(true);
            }}
          />
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className={cn(ROAD_MAP_BOX_CLASS, "h-[340px] sm:h-[420px] lg:h-[calc(100vh-300px)] lg:min-h-[520px]")}>
          <div className="absolute inset-0">
            <div ref={containerRef} className="h-full w-full" data-testid="road-hotspots-map" />
          </div>
          {!handle ? <RoadMapFallback failed={failed} /> : null}
          {handle ? <ZoomControls onIn={() => handle.map.zoomIn()} onOut={() => handle.map.zoomOut()} /> : null}
          {handle && (hotspots?.length || routes.length) ? <Legend routes={routes.length > 0} /> : null}
        </div>

        <div ref={panelRef} className="relative min-h-[160px] scroll-mt-20 lg:max-h-[calc(100vh-300px)] lg:min-h-[520px] lg:overflow-y-auto">
          {error ? <RoadEmpty title="Non siamo riusciti a caricare i punti critici">{error}</RoadEmpty> : null}
          {!hotspots && !error ? <ListSkeleton /> : null}

          {hotspots && !current ? (
            <div key="list" className={FADE} data-testid="road-hotspots-list">
              {hotspots.length === 0 ? (
                <EmptyState totalErrors={data?.totalErrors ?? 0} />
              ) : (
                <ol className="border-t border-[#ebebeb]">
                  {hotspots.map((h, i) => (
                    <li key={h.key}>
                      <HotspotRow n={i + 1} h={h} hot={h.errors >= Math.max(3, maxErrors / 2)} onSelect={() => setSelected(h.key)} />
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ) : null}

          {current ? (
            <div key={current.key} className={FADE} data-testid="road-hotspot-detail">
              <HotspotDetailPanel
                n={index.get(current.key) ?? 0}
                h={current}
                detail={detail}
                error={detailError}
                onBack={() => setSelected(null)}
                onOpen={onOpen}
              />
            </div>
          ) : null}
        </div>
      </div>

      <RoadFiltersSheet
        open={sheet}
        onClose={() => setSheet(false)}
        active={nActive}
        onClear={() => {
          setPeriod(DEFAULT_PERIOD);
          setInstructorId(ALL);
          setLicense(ALL);
          setKind(ALL);
        }}
        cta="Mostra i punti"
        filters={[
          { kind: "segmented", key: "period", title: "Periodo", value: period, options: PERIODS, onChange: setPeriod },
          {
            kind: "pick",
            key: "instructor",
            title: "Istruttore",
            allLabel: "Tutti gli istruttori",
            value: instructorId === ALL ? null : instructorId,
            options: instructors,
            onChange: (v) => setInstructorId(v ?? ALL),
            placeholder: "Cerca un istruttore",
          },
          // la patente solo se l'autoscuola ne ha più d'una (dalle categorie dei veicoli)
          ...((licenses?.length ?? 0) > 1
            ? [
                {
                  kind: "pick" as const,
                  key: "license",
                  title: "Patente",
                  allLabel: "Tutte le patenti",
                  value: license === ALL ? null : license,
                  options: licenses,
                  onChange: (v: string | null) => setLicense(v ?? ALL),
                },
              ]
            : []),
          {
            kind: "pick",
            key: "kind",
            title: "Errore",
            allLabel: "Tutti gli errori",
            value: kind === ALL ? null : kind,
            options: kinds,
            onChange: (v) => setKind(v ?? ALL),
            placeholder: "Cerca un tipo di errore",
          },
        ]}
      />
    </div>
  );
}

// ─── mappa: calore e percorsi d'esame ───────────────────────────────────────

const HEAT_SRC = "road-hs-heat";
const EXAM_SRC = "road-hs-exam";

function drawHeat(handle: RoadMapHandle, hotspots: RoadHotspot[]) {
  const { map } = handle;
  const max = Math.max(1, ...hotspots.map((h) => h.errors));
  const data = {
    type: "FeatureCollection" as const,
    features: hotspots.map((h) => ({
      type: "Feature" as const,
      properties: { w: h.errors / max, hot: h.errors >= Math.max(3, max / 2) ? 1 : 0 },
      geometry: { type: "Point" as const, coordinates: toLngLat(h) },
    })),
  };
  const src = map.getSource(HEAT_SRC) as GeoJSONSource | undefined;
  if (src) {
    src.setData(data);
    return;
  }
  map.addSource(HEAT_SRC, { type: "geojson", data });
  map.addLayer({
    id: HEAT_SRC,
    type: "circle",
    source: HEAT_SRC,
    paint: {
      // Alone morbido: più errori = più largo; scala con lo zoom.
      "circle-radius": [
        "interpolate",
        ["linear"],
        ["zoom"],
        11,
        ["+", 10, ["*", 16, ["get", "w"]]],
        15,
        ["+", 34, ["*", 46, ["get", "w"]]],
        18,
        ["+", 70, ["*", 90, ["get", "w"]]],
      ],
      "circle-color": ["case", ["==", ["get", "hot"], 1], SENTIMENT_BAD, HOT_SOME],
      "circle-opacity": ["+", 0.26, ["*", 0.22, ["get", "w"]]],
      "circle-blur": 1,
    },
  });
}

function drawExamRoutes(handle: RoadMapHandle, routes: RoadExamRoute[]) {
  const { map } = handle;
  const data = {
    type: "FeatureCollection" as const,
    features: routes
      .filter((r) => r.path.length >= 2)
      .map((r) => ({
        type: "Feature" as const,
        properties: { name: r.name },
        geometry: { type: "LineString" as const, coordinates: r.path.map((p) => toLngLat(p)) },
      })),
  };
  const src = map.getSource(EXAM_SRC) as GeoJSONSource | undefined;
  if (src) {
    src.setData(data);
    return;
  }
  map.addSource(EXAM_SRC, { type: "geojson", data });
  // Sotto il calore: il tratteggio fa da sfondo, i punti restano leggibili.
  const before = map.getLayer(HEAT_SRC) ? HEAT_SRC : undefined;
  map.addLayer(
    {
      id: `${EXAM_SRC}-c`,
      type: "line",
      source: EXAM_SRC,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#ffffff", "line-width": 6, "line-opacity": 0.9 },
    },
    before,
  );
  map.addLayer(
    {
      id: EXAM_SRC,
      type: "line",
      source: EXAM_SRC,
      layout: { "line-cap": "butt", "line-join": "round" },
      paint: { "line-color": "#3a3a3a", "line-width": 2.5, "line-dasharray": [2.2, 1.6] },
    },
    before,
  );
}

// ─── pannello ───────────────────────────────────────────────────────────────

/** Numero del punto: tondo nero come la puntina sulla mappa. */
function PinNumber({ n, muted }: { n: number; muted?: boolean }) {
  return (
    <span
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold tabular-nums",
        muted ? "bg-[#f2f2f2] text-[#6a6a6a]" : "bg-[#222222] text-white",
      )}
    >
      {n}
    </span>
  );
}

function HotspotRow({ n, h, hot, onSelect }: { n: number; h: RoadHotspot; hot: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      data-testid="road-hotspot-row"
      className={cn(ROAD_ROW, ROAD_ROW_HOVER, "grid min-h-[76px] grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-4 px-2 py-3")}
    >
      <PinNumber n={n} />
      <span className="min-w-0">
        <span className="block truncate text-[16px] text-[#222222]">{h.street ?? h.label}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[14px] text-[#6a6a6a]">
          {/* il colore è il dato della mappa: rosso molti errori, arancio alcuni */}
          <i className="block size-2 shrink-0 rounded-full" style={{ background: hot ? SENTIMENT_BAD : HOT_SOME }} aria-hidden />
          <span className="truncate">
            {h.label}
            {h.examRoutes.length ? <span className="text-[#222222]"> · sul percorso d&apos;esame</span> : null}
          </span>
        </span>
      </span>
      <span className="text-right">
        <b className="block text-[20px] font-semibold tabular-nums leading-6 text-[#222222]">{h.errors}</b>
        <span className="block text-[14px] text-[#6a6a6a]">{h.students === 1 ? "1 allievo" : `${h.students} allievi`}</span>
      </span>
    </button>
  );
}

function HotspotDetailPanel({
  n,
  h,
  detail,
  error,
  onBack,
  onOpen,
}: {
  n: number;
  h: RoadHotspot;
  detail: RoadHotspotDetail | null;
  error: string | null;
  onBack: () => void;
  onOpen: (sessionId: string, list: string[]) => void;
}) {
  const locale = useLocale();
  const ids = detail?.sessions.map((s) => s.id) ?? [];
  return (
    <div className="pb-5">
      <button
        type="button"
        onClick={onBack}
        className="-ml-3 inline-flex h-11 cursor-pointer items-center gap-1 rounded-[var(--radius)] pl-2 pr-3 text-[16px] font-medium text-[#222222] transition-colors duration-200 hover:bg-[#f7f7f7]"
      >
        <IcoPrev size={20} />
        Tutti i punti
      </button>

      <div className="mt-3 flex items-start gap-3">
        <SymbolTile kind={h.kind} size={40} sentiment="bad" />
        <div className="min-w-0">
          <h3 className="text-[22px] font-semibold leading-7 tracking-[-0.4px] text-[#222222]">
            <span className="text-[#6a6a6a]">{n}.</span> {h.street ?? h.label}
          </h3>
          <p className="mt-0.5 text-[14px] text-[#6a6a6a]">
            {h.label} · ultima volta {shortDay(h.lastAt).toLowerCase()}
          </p>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-3 border-y border-[#ebebeb] py-4">
        <Num value={h.errors} label="Errori" />
        <Num value={h.students} label="Allievi" divided />
        <Num value={h.sessions} label="Guide" divided />
      </div>

      {h.examRoutes.length ? (
        <p className="mt-4 flex items-start gap-2.5 text-[14px] leading-[1.45] text-[#222222]">
          <svg width="22" height="12" viewBox="0 0 22 12" className="mt-[4px] shrink-0" aria-hidden>
            <path d="M1 6h20" stroke="#3a3a3a" strokeWidth="2.5" strokeDasharray="4.5 3.5" />
          </svg>
          <span>
            Sta sul percorso d&apos;esame{" "}
            {h.examRoutes.map((r, i) => (
              <React.Fragment key={r.id}>
                {i > 0 ? ", " : null}
                <Link
                  href={`/${locale}/user/autoscuole/road/percorsi/${r.id}`}
                  className="font-medium text-[#222222] underline decoration-[#dddddd] underline-offset-[3px] transition-colors duration-200 hover:decoration-[#222222]"
                >
                  «{r.name}»
                </Link>
              </React.Fragment>
            ))}
            : vale la pena ripassarlo prima dell&apos;esame.
          </span>
        </p>
      ) : null}

      {error ? <p className="mt-4 text-[14px] text-[#c13515]">{error}</p> : null}
      {!detail && !error ? (
        <div className="mt-6 grid gap-5" aria-hidden>
          <SkBar w={180} h={16} />
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <SkBar w={36} h={36} className="!rounded-full" />
              <div className="grid flex-1 gap-2">
                <SkBar w={`${55 - i * 8}%`} h={14} />
                <SkBar w={`${35 - i * 5}%`} h={12} />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {detail ? (
        <div className={FADE}>
          <RoadSectionTitle title="Allievi che ci sbagliano" className="mt-6" />
          <div className="mt-2 border-t border-[#ebebeb]">
            {detail.students.map((s) => (
              <Link
                key={s.id}
                href={studentHref(locale, s.id)}
                data-testid="road-hotspot-student"
                className={cn(ROAD_ROW, ROAD_ROW_HOVER, "flex min-h-16 items-center gap-3 px-2 py-2")}
              >
                <NameAvatar name={s.name ?? "Allievo"} size={36} />
                <span className="min-w-0 flex-1 truncate text-[16px] text-[#222222]">{s.name ?? "Allievo"}</span>
                <span className="flex shrink-0 items-center gap-2 text-[14px] tabular-nums text-[#6a6a6a]">
                  {s.errors === 1 ? "1 volta" : `${s.errors} volte`}
                  <IcoChev size={16} />
                </span>
              </Link>
            ))}
          </div>

          <RoadSectionTitle title="Le guide" className="mt-6" />
          <div className="mt-2 border-t border-[#ebebeb]">
            {detail.sessions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onOpen(s.id, ids)}
                data-testid="road-hotspot-session"
                className={cn(ROAD_ROW, ROAD_ROW_HOVER, "grid min-h-16 grid-cols-[76px_minmax(0,1fr)_auto_16px] items-center gap-3 px-2 py-2")}
              >
                <span className="whitespace-nowrap text-[14px] text-[#222222]">
                  {shortDay(s.startedAt)}
                  <small className="block text-[13px] tabular-nums text-[#6a6a6a]">{hhmm(s.startedAt)}</small>
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[16px] text-[#222222]">{s.student?.name ?? "Allievo"}</span>
                  <span className="block truncate text-[14px] text-[#6a6a6a]">con {s.instructor?.name ?? "istruttore"}</span>
                </span>
                <span className="text-[14px] tabular-nums text-[#6a6a6a]">{s.errors === 1 ? "1 errore" : `${s.errors} errori`}</span>
                <IcoChev size={16} />
              </button>
            ))}
          </div>
          {detail.hiddenSessions > 0 ? (
            <p className="mt-3 text-[14px] text-[#6a6a6a]">
              {detail.hiddenSessions === 1 ? "Un'altra guida" : `Altre ${detail.hiddenSessions} guide`} di altri istruttori.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Num({ value, label, divided }: { value: number; label: string; divided?: boolean }) {
  return (
    <div className={cn(divided && "border-l border-[#ebebeb] pl-4")}>
      <b className="block text-[26px] font-semibold tabular-nums leading-8 tracking-[-0.6px] text-[#222222]">{value}</b>
      <span className="text-[14px] text-[#6a6a6a]">{label}</span>
    </div>
  );
}

function EmptyState({ totalErrors }: { totalErrors: number }) {
  return (
    <RoadEmpty testId="road-hotspots-empty" title="Ancora nessun punto critico" className="min-h-[320px]">
      Un punto compare quando almeno due allievi sbagliano nello stesso posto, tre volte in tutto.{" "}
      {totalErrors === 0
        ? "In questo periodo non ci sono segnalazioni «da migliorare»."
        : totalErrors === 1
          ? "In questo periodo c'è 1 segnalazione «da migliorare», ancora isolata."
          : `In questo periodo ci sono ${totalErrors} segnalazioni «da migliorare», ancora isolate.`}
    </RoadEmpty>
  );
}

function ListSkeleton() {
  return (
    <div className="border-t border-[#ebebeb]" aria-hidden>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex min-h-[76px] items-center gap-4 border-b border-[#ebebeb] px-2">
          <SkBar w={32} h={32} className="!rounded-full" />
          <div className="grid flex-1 gap-2">
            <SkBar w={`${58 - (i % 3) * 8}%`} h={14} />
            <SkBar w={`${36 - (i % 2) * 6}%`} h={12} />
          </div>
          <SkBar w={28} h={18} />
        </div>
      ))}
    </div>
  );
}

function Legend({ routes }: { routes: boolean }) {
  return (
    <div className="absolute left-3 top-3 z-[3] flex max-w-[calc(100%-24px)] flex-wrap items-center gap-x-3.5 gap-y-1 rounded-[var(--radius)] bg-white px-3.5 py-2 text-[13px] text-[#222222] shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.1)] sm:bottom-4 sm:left-4 sm:top-auto sm:max-w-none">
      <span className="flex items-center gap-1.5">
        <i className="block size-2.5 rounded-full" style={{ background: SENTIMENT_BAD }} /> molti errori
      </span>
      <span className="flex items-center gap-1.5">
        <i className="block size-2.5 rounded-full" style={{ background: HOT_SOME }} /> alcuni
      </span>
      {routes ? (
        <span className="flex items-center gap-1.5">
          <svg width="20" height="8" viewBox="0 0 20 8" aria-hidden>
            <path d="M1 4h18" stroke="#3a3a3a" strokeWidth="2.2" strokeDasharray="4 3" />
          </svg>
          percorso d&apos;esame
        </span>
      ) : null}
    </div>
  );
}

/** Puntine e transizioni (200–260 ms, decelerate, senza overshoot; mai spente da «Riduci movimento»). */
function HotspotStyles() {
  return (
    <style>{`
@keyframes road-hs-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.hs-in{animation:road-hs-in 240ms ${EASE} both}
.hs-row{transition:background-color 200ms ${EASE}}
.road-hs{display:block;padding:0;border:0;background:none;cursor:pointer}
.road-hs b{width:30px;height:30px;border-radius:50%;background:#111;color:#fff;font-size:13px;font-weight:600;display:grid;place-items:center;border:2.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.25);font-family:inherit;transition:transform 220ms ${EASE},box-shadow 220ms ${EASE}}
.road-hs:hover b{transform:scale(1.08)}
.road-hs.sel b{transform:scale(1.18);box-shadow:0 0 0 4px rgba(17,17,17,.14),0 4px 14px rgba(0,0,0,.3)}
`}</style>
  );
}

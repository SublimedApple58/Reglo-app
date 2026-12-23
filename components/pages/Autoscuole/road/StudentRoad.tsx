"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { Marker as MlMarker } from "maplibre-gl";

import { cn } from "@/lib/utils";
import {
  roadApi,
  type RoadDetail,
  type RoadStudentHotspot,
  type RoadStudentItem,
  type RoadStudentRoad,
} from "@/lib/autoscuole/road/client";
import { roadMarkerSymbol } from "@/lib/autoscuole/road/symbols";
import {
  addHtmlMarker,
  escapeHtml,
  htmlElement,
  lineBounds,
  raiseRoute,
  removeRoute,
  toLngLat,
  upsertRoute,
  useRoadMap,
} from "./road-map";
import { RoadMapFallback, RoadMarkerStyles } from "./road-ui";
import { Fold, lessonCapsuleClass } from "../student-lessons-ui";
import { useCompanyHotspots } from "./road-hotspot-match";
import { currentUrl, hotspotHref, rememberList, rememberPrev, roadViewHref, sessionHref } from "./road-nav";

/**
 * Reglo Road nella scheda allievo (web). REG-823: Road non ha più una tab sua,
 * vive nella tab «Guide»:
 *  - in cima una card compatta (mappa piccola, tre numeri, andamento, «Dove
 *    sbaglia» in una riga) che si apre sulla mappa grande di tutti i percorsi
 *    e sull'elenco dei punti critici;
 *  - dentro ogni guida aperta, il suo percorso con le segnalazioni.
 * Dati da `GET /road/students/[id]` (titolare: tutte; istruttore: le sue); il
 * tracciato completo di una guida si carica solo quando la si apre.
 */

const km = (m: number) => (m / 1000).toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
const longDay = (iso: string) => {
  const s = new Date(iso).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Rome" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const EASE = [0.22, 1, 0.36, 1] as const;
const EASE_CSS = "ease-[cubic-bezier(0.22,1,0.36,1)]";

/** Le guide Road dell'allievo e i suoi punti critici, più l'indice per guida (`appointmentId`). */
export function useStudentRoad(studentId: string | null, enabled: boolean) {
  const [data, setData] = React.useState<RoadStudentRoad | null>(null);
  React.useEffect(() => {
    setData(null);
    if (!enabled || !studentId) return;
    const ctrl = new AbortController();
    roadApi
      .student(studentId, ctrl.signal)
      .then(setData)
      .catch(() => {
        // Road è un di più nella scheda allievo: se non risponde, il resto resta com'è.
        if (!ctrl.signal.aborted) setData({ items: [], hotspots: [] });
      });
    return () => ctrl.abort();
  }, [studentId, enabled]);
  const byLesson = React.useMemo(
    () => new Map((data?.items ?? []).map((it) => [it.appointmentId, it])),
    [data],
  );
  /** Il colore di ogni guida: lo stesso sulla mappa d'insieme, nella miniatura e nel percorso. */
  const colorByLesson = React.useMemo(() => {
    const drawable = (data?.items ?? []).filter((it) => it.thumb.length >= 2);
    return new Map(drawable.map((it, i) => [it.appointmentId, routeColor(i)]));
  }, [data]);
  return { data, byLesson, colorByLesson };
}

/** Apre il dettaglio in Road ricordando la scheda (il ritorno dice «‹ <allievo>»). */
function useOpenSessionHref() {
  const locale = useLocale();
  return (item: RoadStudentItem, all: RoadStudentItem[]) => ({
    href: sessionHref(locale, item.id, "student", currentUrl(), item.who ?? null),
    onClick: () => {
      rememberList(all.map((x) => x.id));
      rememberPrev();
    },
  });
}

/** «Apri su Road»: porta al dettaglio della guida, da cui si torna alla scheda. */
export function StudentRoadLink({ item, all, className, children }: { item: RoadStudentItem; all: RoadStudentItem[]; className?: string; children: React.ReactNode }) {
  const open = useOpenSessionHref();
  const { href, onClick } = open(item, all);
  return (
    <Link href={href} onClick={onClick} data-testid="lesson-road-open-cover" className={className}>
      {children}
    </Link>
  );
}

/**
 * La card Road in cima alla tab «Guide»: compatta di default, un clic la apre
 * sulla mappa grande (ogni percorso si clicca e porta alla guida in Road).
 */
export function StudentRoadCard({
  studentId,
  studentName,
  data,
}: {
  studentId: string;
  studentName: string;
  data: RoadStudentRoad | null;
}) {
  const locale = useLocale();
  const [open, setOpen] = React.useState(false);
  // La mappa grande si monta alla prima apertura e resta: richiuderla non la ricarica.
  const [bigMounted, setBigMounted] = React.useState(false);
  React.useEffect(() => {
    setOpen(false);
    setBigMounted(false);
  }, [studentId]);
  const company = useCompanyHotspots(open && Boolean(data?.hotspots?.length));
  const first = studentName.trim().split(/\s+/)[0] || "l'allievo";

  if (!data) {
    return <div className="h-[174px] animate-pulse rounded-[var(--radius)] bg-[#f7f7f7]" data-testid="student-road-card" />;
  }

  const items = data.items;
  if (!items.length) {
    return (
      <section
        className="flex items-stretch gap-4 rounded-card bg-white p-3 shadow-[var(--shadow-v2-card)]"
        data-testid="student-road-card"
      >
        <RoadVoidArt />
        <div className="flex min-w-0 flex-1 flex-col justify-center py-1.5 pr-1.5">
          <b className="block text-[16px] font-semibold tracking-[-0.2px] text-[#222222]">
            Ancora nessuna guida con Road
          </b>
          <span className="mt-[5px] block text-[13.5px] leading-[1.45] text-[#6a6a6a]">
            Quando l&apos;istruttore registra una guida di {first} con Road, qui trovi percorsi, errori e dove sbaglia più spesso.
          </span>
        </div>
      </section>
    );
  }

  const hotspots = (data.hotspots ?? []).slice(0, 6);
  const meters = items.reduce((a, s) => a + s.distanceMeters, 0);
  const bad = items.reduce((a, s) => a + (s.markerBad ?? 0), 0);
  // Andamento: dalla più vecchia alla più recente delle ultime tre.
  const last3 = items.slice(0, 3);
  const trend =
    last3.length >= 2
      ? { from: last3[last3.length - 1].markerBad ?? 0, to: last3[0].markerBad ?? 0, n: last3.length }
      : null;
  const toggle = () => {
    setBigMounted(true);
    setOpen((v) => !v);
  };

  return (
    <section className="overflow-hidden rounded-card bg-white shadow-[var(--shadow-v2-card)]" data-testid="student-road-card">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        data-testid="student-road-toggle"
        className="flex w-full cursor-pointer items-stretch p-3 text-left"
      >
        <span
          className={cn(
            "relative block shrink-0 overflow-hidden rounded-[var(--radius)] bg-[#f7f7f7] transition-[width,height,margin,opacity] duration-[280ms]",
            EASE_CSS,
            open ? "mr-0 h-0 w-0 opacity-0" : "mr-4 h-[150px] w-[190px] opacity-100",
          )}
        >
          {!open ? <AllRoutesMap items={items} hotspots={hotspots} variant="mini" /> : null}
        </span>
        <span className={cn("flex min-w-0 flex-1 flex-col pb-0.5 pr-1.5 pt-1.5", open && "pb-2 pl-2.5")}>
          <span className="flex justify-between">
            <Stat value={String(items.length)} label={items.length === 1 ? "guida in Road" : "guide in Road"} />
            <Stat value={km(meters)} unit="km" label="percorsi" divided />
            <Stat value={String(bad)} label="da migliorare" divided />
          </span>
          <span className="mt-3 flex items-center justify-between gap-2.5 text-[13px] text-[#6a6a6a]">
            {trend ? (
              <span data-testid="student-road-trend">
                Ultime {trend.n} guide:{" "}
                <b className="font-semibold text-[#222222]">
                  {trend.from === trend.to
                    ? `${trend.to} ${trend.to === 1 ? "errore" : "errori"} a guida`
                    : `da ${trend.from} a ${trend.to} ${trend.to === 1 ? "errore" : "errori"}`}
                </b>
              </span>
            ) : (
              <span />
            )}
            {open ? <ChevronDown className="size-[18px] rotate-180 text-[#222222]" strokeWidth={2.2} /> : null}
          </span>
          {!open ? (
            <span className="mt-auto flex items-center gap-2 border-t border-[#efefef] pt-[11px] text-[13.5px]">
              <b className="shrink-0 whitespace-nowrap font-semibold text-[#222222]">
                {hotspots.length ? "Dove sbaglia" : "Tutti i percorsi"}
              </b>
              {hotspots.length ? (
                <>
                  <span className="ml-auto flex shrink-0 pl-[5px]">
                    {hotspots.slice(0, 3).map((h) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={h.key} src={roadMarkerSymbol(h.kind)} alt="" className="-ml-[5px] size-6 object-contain" />
                    ))}
                  </span>
                  <span className="flex min-w-0 text-[#6a6a6a]">
                    <span className="truncate">{hotspots[0].street ?? hotspots[0].label}</span>
                    {hotspots.length > 1 ? (
                      <span className="shrink-0 whitespace-pre">
                        {hotspots.length === 2 ? " e un altro" : ` e altri ${hotspots.length - 1}`}
                      </span>
                    ) : null}
                  </span>
                </>
              ) : (
                <span className="ml-auto" />
              )}
              <ChevronDown className="size-[18px] shrink-0 text-[#b0b0b0]" strokeWidth={2.2} />
            </span>
          ) : null}
        </span>
      </button>

      <Fold open={open}>
        <div className="px-3 pb-1.5 pt-1">
          <div className="relative h-[300px] overflow-hidden rounded-[var(--radius)] bg-[#f7f7f7]">
            {bigMounted ? <AllRoutesMap items={items} hotspots={hotspots} variant="full" /> : null}
          </div>

          {hotspots.length ? (
            <>
              <div className="mb-0.5 mt-[18px] flex items-center justify-between gap-3 px-1.5">
                <h3 className="text-[17px] font-semibold tracking-[-0.2px] text-[#222222]">Dove sbaglia</h3>
                <Link href={roadViewHref(locale, "hotspots")} onClick={rememberPrev} className={lessonCapsuleClass}>
                  Punti critici
                </Link>
              </div>
              <div>
                {hotspots.map((h, i) => {
                  const match = company.find(h);
                  const body = (
                    <>
                      <span className="grid size-6 place-items-center rounded-full bg-[#222222] text-[12px] font-semibold text-white">
                        {i + 1}
                      </span>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={roadMarkerSymbol(h.kind)} alt="" className="size-[38px] object-contain" />
                      <span className="min-w-0">
                        <b className="block truncate text-[15px] font-semibold text-[#222222]">{h.street ?? h.label}</b>
                        <span className="block truncate text-[13px] text-[#6a6a6a]">
                          {h.label}
                          {match && match.students > 1 ? ` · ci sbagliano anche altri ${match.students - 1}` : ""}
                          {match?.examRoutes.length ? " · sul percorso d'esame" : ""}
                        </span>
                      </span>
                      <span className="text-right text-[13px] tabular-nums text-[#6a6a6a]">
                        <b className="block text-[17px] font-semibold text-[#222222]">{h.errors}</b>
                        {h.errors === 1 ? "volta" : "volte"}
                      </span>
                    </>
                  );
                  const cls =
                    "grid grid-cols-[24px_38px_minmax(0,1fr)_auto] items-center gap-3 border-b border-[#f2f2f2] px-1.5 py-3";
                  return match ? (
                    <Link
                      key={h.key}
                      href={hotspotHref(locale, match.key)}
                      onClick={rememberPrev}
                      data-testid="student-road-hotspot"
                      className={cn(cls, "transition-colors duration-200 hover:bg-[#fafafa]")}
                    >
                      {body}
                    </Link>
                  ) : (
                    <div key={h.key} className={cls} data-testid="student-road-hotspot">
                      {body}
                    </div>
                  );
                })}
              </div>
            </>
          ) : null}

          <Link
            href={roadViewHref(locale, "history", { student: studentId, days: "all" })}
            onClick={rememberPrev}
            data-testid="student-road-all"
            className="flex items-center justify-between px-1.5 py-3.5 text-[14.5px] font-semibold text-[#222222]"
          >
            Tutte le guide in Road
            <ChevronRight className="size-4" strokeWidth={2.2} />
          </Link>
        </div>
      </Fold>
    </section>
  );
}

/** Il vuoto di Road: un pezzo di mappa disegnato, l'auto e l'emblema Road. */
function RoadVoidArt() {
  return (
    <span className="relative block h-[150px] w-[190px] shrink-0 overflow-hidden rounded-[var(--radius)] bg-[#f7f7f7]" aria-hidden>
      <svg viewBox="0 0 190 150" className="block size-full">
        <rect width="190" height="150" fill="#f7f7f7" />
        <path d="M-5 122 C40 110 80 134 120 124 S170 108 195 116 V155 H-5Z" fill="#e3ebe6" />
        <g stroke="#fff" strokeLinecap="round" fill="none">
          <path d="M-5 44 H195" strokeWidth="7" />
          <path d="M-5 92 H195" strokeWidth="8" />
          <path d="M50 -5 V130" strokeWidth="6" />
          <path d="M128 -5 V126" strokeWidth="7" />
        </g>
        <path
          d="M62 100 V92 H128 V44 L150 40"
          fill="none"
          stroke="#111"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="1.5 7"
        />
      </svg>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/road/cars/auto-34-rosso.png" alt="" className="absolute left-2 top-[78px] w-[74px]" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/nav/road-3d.png" alt="" className="absolute left-[112px] top-1.5 w-[62px]" />
    </span>
  );
}

/**
 * Le tracce da inquadrare: quelle entro 25 km dal centro mediano. Una traccia
 * isolata lontana (GPS impazzito, prova fuori zona) si disegna lo stesso ma
 * non allarga la vista a mezza Italia.
 */
/** Linea in evidenza al passaggio: in un'uscita di gruppo il tratto più lungo dell'allievo. */
function hoverLine(item: RoadStudentItem) {
  if (!item.thumbParts?.length) return item.thumb;
  return item.thumbParts.reduce((a, b) => (b.length > a.length ? b : a));
}

function framedTracks(items: RoadStudentItem[]) {
  const centers = items.map((it) => {
    const n = it.thumb.length;
    return [it.thumb.reduce((a, p) => a + p[0], 0) / n, it.thumb.reduce((a, p) => a + p[1], 0) / n] as const;
  });
  const median = (xs: number[]) => {
    const sorted = [...xs].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };
  const lat = median(centers.map((c) => c[0]));
  const lng = median(centers.map((c) => c[1]));
  const kmPerDegLng = 111 * Math.cos((lat * Math.PI) / 180);
  const near = items.filter((_, i) => {
    const dLat = (centers[i][0] - lat) * 111;
    const dLng = (centers[i][1] - lng) * kmPerDegLng;
    return Math.hypot(dLat, dLng) <= 25;
  });
  return near.length ? near : items;
}

/**
 * L'attribuzione OpenFreeMap resta sempre visibile, ma chiusa sulla «i»: nelle
 * mappe piccole della scheda il testo aperto coprirebbe mezzo percorso.
 */
function collapseAttribution(map: { getContainer: () => HTMLElement }) {
  const el = map.getContainer().querySelector(".maplibregl-ctrl-attrib");
  el?.classList.remove("maplibregl-compact-show");
  el?.removeAttribute("open");
}

const ALL_ROUTES = "srt-all";
const ALL_ROUTES_HIT = "srt-all-hit";
const ALL_ROUTES_HOVER = "srt-hover";

/**
 * Un colore per guida, dalla palette istruttori dell'agenda
 * (`INSTRUCTOR_COLOR_CHOICES`) senza blu, azzurro, indaco e ciano, un tono più
 * scuro (Tailwind 600) per restare sobri e leggibili sul fondo caldo. Ordine
 * pensato perché due guide vicine nel tempo abbiano tinte lontane.
 */
const ROUTE_COLORS = [
  "#E11D48", // corallo
  "#059669", // smeraldo
  "#D97706", // ambra
  "#7C3AED", // viola
  "#0D9488", // teal
  "#EA580C", // arancio
  "#C026D3", // fucsia
  "#65A30D", // lime
  "#DB2777", // rosa
  "#57534E", // pietra
];
const routeColor = (i: number) => ROUTE_COLORS[i % ROUTE_COLORS.length];

/** I punti dove sbaglia sulla mappa: alone rosso e numero (lo stesso dell'elenco). */
const HOTSPOT_MARKER_CSS = `.srh{position:relative;width:0;height:0}.srh i{position:absolute;left:-40px;top:-40px;width:80px;height:80px;border-radius:50%;background:radial-gradient(rgba(220,38,38,.42),rgba(220,38,38,0) 70%)}.srh b{position:absolute;left:-12px;top:-12px;width:24px;height:24px;border-radius:50%;background:#111;color:#fff;border:2px solid #fff;font:600 12px/20px inherit;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.25)}.srh.mini i{left:-24px;top:-24px;width:48px;height:48px}.srh.mini b{left:-9px;top:-9px;width:18px;height:18px;border-width:1.5px;font:600 9.5px/15px inherit}`;

/**
 * «Tutti i percorsi»: le miniature (60 punti) di ogni guida sovrapposte, ognuna
 * col suo colore (le recenti più spesse e piene, le vecchie più trasparenti),
 * e sopra i punti dove sbaglia. `mini` = la mappa piccola della card chiusa,
 * ferma; `full` = quella grande: passando su una traccia si accende e le altre
 * si attenuano, il clic apre quella guida in Road.
 */
function AllRoutesMap({
  items,
  hotspots,
  variant,
}: {
  items: RoadStudentItem[];
  hotspots: RoadStudentHotspot[];
  variant: "mini" | "full";
}) {
  const router = useRouter();
  const open = useOpenSessionHref();
  const full = variant === "full";
  const drawable = React.useMemo(() => items.filter((it) => it.thumb.length >= 2), [items]);
  const colorById = React.useMemo(() => new Map(drawable.map((it, i) => [it.id, routeColor(i)])), [drawable]);
  const ref = React.useRef<HTMLDivElement>(null);
  const start = drawable[0]?.thumb[0] ?? (hotspots[0] ? [hotspots[0].lat, hotspots[0].lng] : [45.07, 7.68]);
  const { handle, failed } = useRoadMap(ref, { center: start as [number, number], zoom: 13 });
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [tip, setTip] = React.useState<{ id: string; x: number; y: number } | null>(null);
  const markersRef = React.useRef<MlMarker[]>([]);

  // Riferimenti sempre aggiornati per i listener della mappa (registrati una volta).
  const byIdRef = React.useRef(new Map<string, RoadStudentItem>());
  byIdRef.current = new Map(drawable.map((it) => [it.id, it]));
  const openItem = (item: RoadStudentItem) => {
    const { href, onClick } = open(item, items);
    onClick();
    router.push(href);
  };
  const openRef = React.useRef(openItem);
  openRef.current = openItem;

  React.useEffect(() => {
    if (!handle) return;
    const { map } = handle;
    const n = drawable.length;
    const thin = full ? 1 : 0.62;
    // Dalla più vecchia alla più recente: l'ultima disegnata sta sopra.
    const features = drawable
      .map((it, i) => ({
        type: "Feature" as const,
        properties: { id: it.id, age: n > 1 ? i / (n - 1) : 0, color: routeColor(i) },
        // REG-801: uscita di gruppo = solo i suoi tratti, staccati.
        geometry: it.thumbParts?.length
          ? { type: "MultiLineString" as const, coordinates: it.thumbParts.map((g) => g.map((p) => toLngLat(p))) }
          : { type: "LineString" as const, coordinates: it.thumb.map((p) => toLngLat(p)) },
      }))
      .reverse();
    const data = { type: "FeatureCollection" as const, features };
    const src = map.getSource(ALL_ROUTES) as { setData?: (d: typeof data) => void } | undefined;
    if (src?.setData) src.setData(data);
    else {
      const fade = { duration: 220, delay: 0 };
      map.addSource(ALL_ROUTES, { type: "geojson", data });
      map.addLayer({
        id: `${ALL_ROUTES}-c`,
        type: "line",
        source: ALL_ROUTES,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#ffffff",
          "line-width": ["interpolate", ["linear"], ["get", "age"], 0, 8 * thin, 1, 5 * thin],
          "line-opacity": ["interpolate", ["linear"], ["get", "age"], 0, 0.95, 1, 0.5],
        },
      });
      map.addLayer({
        id: ALL_ROUTES,
        type: "line",
        source: ALL_ROUTES,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": ["interpolate", ["linear"], ["get", "age"], 0, 4.6 * thin, 1, 2.6 * thin],
          "line-opacity": ["interpolate", ["linear"], ["get", "age"], 0, 1, 1, 0.5],
        },
      });
      // Fascia invisibile più larga: le tracce sottili si prendono col mouse.
      map.addLayer({
        id: ALL_ROUTES_HIT,
        type: "line",
        source: ALL_ROUTES,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#000000", "line-width": 14, "line-opacity": 0 },
      });
      // Attenuare e riaccendere le tracce in dissolvenza, mai di botto.
      map.setPaintProperty(ALL_ROUTES, "line-opacity-transition", fade);
      map.setPaintProperty(`${ALL_ROUTES}-c`, "line-opacity-transition", fade);
    }

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = hotspots.map((h, i) =>
      addHtmlMarker(
        handle,
        toLngLat(h),
        htmlElement(`<div><div class="srh${full ? "" : " mini"}"><i></i><b>${i + 1}</b></div></div>`),
      ),
    );

    collapseAttribution(map);
    const pts = [
      ...framedTracks(drawable).flatMap((it) => it.thumb.map((p) => toLngLat(p))),
      ...(drawable.length ? [] : hotspots.map((h) => toLngLat(h))),
    ];
    const b = lineBounds(handle.lib, pts);
    if (b) map.fitBounds(b, { padding: full ? 36 : 16, duration: 0, maxZoom: 15 });
  }, [handle, drawable, hotspots, full]);
  React.useEffect(() => () => markersRef.current.forEach((m) => m.remove()), []);

  // Traccia attiva: sopra e piena, le altre attenuate.
  React.useEffect(() => {
    if (!handle || !full) return;
    const { map } = handle;
    if (!map.getLayer(ALL_ROUTES)) return;
    const item = activeId ? byIdRef.current.get(activeId) : undefined;
    if (!item) {
      map.setPaintProperty(ALL_ROUTES, "line-opacity", ["interpolate", ["linear"], ["get", "age"], 0, 1, 1, 0.5]);
      map.setPaintProperty(`${ALL_ROUTES}-c`, "line-opacity", ["interpolate", ["linear"], ["get", "age"], 0, 0.95, 1, 0.5]);
      removeRoute(map, ALL_ROUTES_HOVER);
      return;
    }
    map.setPaintProperty(ALL_ROUTES, "line-opacity", 0.16);
    map.setPaintProperty(`${ALL_ROUTES}-c`, "line-opacity", 0.12);
    upsertRoute(map, ALL_ROUTES_HOVER, hoverLine(item).map((p) => toLngLat(p)), {
      width: 5.5,
      color: colorById.get(item.id) ?? "#222222",
      opacity: 1,
    });
    raiseRoute(map, ALL_ROUTES_HOVER);
  }, [handle, activeId, colorById, full]);

  React.useEffect(() => {
    if (!handle || !full) return;
    const { map, lib } = handle;
    // La rotella resta allo scorrimento della scheda: zoom coi pulsanti o col doppio clic.
    map.scrollZoom.disable();
    const nav = new lib.NavigationControl({ showCompass: false });
    map.addControl(nav, "top-right");

    const clear = () => {
      map.getCanvas().style.cursor = "";
      setActiveId(null);
      setTip(null);
    };
    const onMove = (e: { point: { x: number; y: number }; features?: Array<{ properties?: Record<string, unknown> }> }) => {
      const id = e.features?.[0]?.properties?.id;
      if (typeof id !== "string" || !byIdRef.current.has(id)) return clear();
      map.getCanvas().style.cursor = "pointer";
      setActiveId(id);
      setTip({ id, x: e.point.x, y: e.point.y });
    };
    const onClick = (e: { features?: Array<{ properties?: Record<string, unknown> }> }) => {
      const id = e.features?.[0]?.properties?.id;
      const item = typeof id === "string" ? byIdRef.current.get(id) : undefined;
      if (item) openRef.current(item);
    };
    map.on("mousemove", ALL_ROUTES_HIT, onMove);
    map.on("mouseleave", ALL_ROUTES_HIT, clear);
    map.on("click", ALL_ROUTES_HIT, onClick);
    return () => {
      map.off("mousemove", ALL_ROUTES_HIT, onMove);
      map.off("mouseleave", ALL_ROUTES_HIT, clear);
      map.off("click", ALL_ROUTES_HIT, onClick);
      // REG-777: uscendo dalla pagina `useRoadMap` ha già fatto `map.remove()`,
      // che toglie i controlli: un secondo `removeControl` lancia (nav._map è sparito).
      if (map.hasControl(nav)) map.removeControl(nav);
    };
  }, [handle, full]);

  const tipItem = tip ? byIdRef.current.get(tip.id) : undefined;
  return (
    <div
      className={cn("absolute inset-0", !full && "pointer-events-none")}
      data-testid={full ? "student-road-all-routes" : "student-road-mini-map"}
    >
      <style>{HOTSPOT_MARKER_CSS}</style>
      <div
        className={cn(
          "absolute inset-0 transition-opacity duration-300 ease-out [&_.maplibregl-ctrl-bottom-right]:origin-bottom-right [&_.maplibregl-ctrl-group]:!overflow-hidden [&_.maplibregl-ctrl-group]:!rounded-xl [&_.maplibregl-ctrl-group]:!shadow-[0_2px_10px_rgba(0,0,0,0.12)]",
          full ? "[&_.maplibregl-ctrl-bottom-right]:scale-90" : "[&_.maplibregl-ctrl-bottom-right]:scale-[0.7]",
          handle ? "opacity-100" : "opacity-0",
        )}
      >
        <div ref={ref} className="h-full w-full" />
      </div>
      {!handle ? <RoadMapFallback failed={full && failed} /> : null}
      <AnimatePresence>
        {full && tip && tipItem ? (
          <div
            key="srt-tip"
            className="pointer-events-none absolute z-10"
            style={{
              left: tip.x,
              top: tip.y,
              transform: `translate(${tip.x > 260 ? "calc(-100% - 12px)" : "12px"}, -50%)`,
            }}
          >
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.18, ease: EASE }}
              className="whitespace-nowrap rounded-xl bg-white px-3 py-2 text-[12.5px] leading-[1.35] shadow-[0_6px_20px_rgba(0,0,0,0.14)]"
              data-testid="student-road-route-tip"
            >
              <b className="block font-semibold text-[#222222]">{longDay(tipItem.startedAt)}</b>
              <span className="tabular-nums text-[#6a6a6a]">
                {hhmm(tipItem.startedAt)} · {km(tipItem.distanceMeters)} km
                {tipItem.markerBad ? ` · ${tipItem.markerBad} da migliorare` : ""}
              </span>
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

const LESSON_ROUTE = "srl-route";

/**
 * Il percorso di UNA guida, dentro la riga aperta: mappa col tracciato (nel
 * colore che la guida ha sulla mappa d'insieme) e le segnalazioni, i numeri e
 * l'elenco delle segnalazioni. Il tracciato completo arriva all'apertura; nel
 * frattempo si disegna la miniatura che c'è già.
 */
export function LessonRoadSection({
  item,
  all,
  color,
  studentId,
}: {
  item: RoadStudentItem;
  all: RoadStudentItem[];
  color: string;
  studentId: string;
}) {
  const open = useOpenSessionHref();
  const { href, onClick } = open(item, all);
  const [detail, setDetail] = React.useState<RoadDetail | null>(null);
  React.useEffect(() => {
    setDetail(null);
    const ctrl = new AbortController();
    roadApi
      .session(item.id, ctrl.signal)
      .then(setDetail)
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [item.id]);

  const yard = item.surface === "yard";
  // In un'uscita di gruppo contano solo le segnalazioni di questo allievo.
  const markers = React.useMemo(
    () => (detail?.markers ?? []).filter((m) => !m.studentId || m.studentId === studentId),
    [detail, studentId],
  );
  const minutes = Math.round(item.durationSec / 60);

  return (
    <div data-testid="lesson-road">
      {!yard ? <LessonRouteMap item={item} detail={detail} markers={markers} color={color} /> : null}
      <div className="mb-1 mt-3 flex items-center gap-[18px] text-[14px] tabular-nums text-[#6a6a6a]">
        {!yard ? (
          <span>
            <b className="font-semibold text-[#222222]">{km(item.distanceMeters)}</b> km
          </span>
        ) : null}
        <span>
          <b className="font-semibold text-[#222222]">{minutes}</b> min
        </span>
        <span>
          <b className="font-semibold text-[#222222]">{item.markerBad ?? 0}</b> da migliorare
        </span>
        <Link
          href={href}
          onClick={onClick}
          data-testid="lesson-road-open"
          className="ml-auto inline-flex h-10 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-[12px] bg-[#f2f2f2] px-4 text-[14px] font-semibold text-[#222222] transition-colors duration-200 hover:bg-[#e8e8e8]"
        >
          Apri in Road
        </Link>
      </div>
      {markers.map((m) => (
        <div
          key={m.id}
          className="grid grid-cols-[34px_minmax(0,1fr)_auto] items-center gap-3 border-t border-[#ebebeb] py-3"
          data-testid="lesson-road-marker"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={roadMarkerSymbol(m.kind)} alt="" className="size-[34px] object-contain" />
          <span className="min-w-0">
            <b className="block truncate text-[16px] font-normal text-[#222222]">{m.label}</b>
            <span className="block truncate text-[14px] tabular-nums text-[#6a6a6a]">
              {[m.street, hhmm(m.recordedAt)].filter(Boolean).join(" · ")}
            </span>
          </span>
          {m.sentiment ? (
            <span
              className={cn(
                "text-right text-[14px]",
                m.sentiment === "bad" ? "font-medium text-[#222222]" : "text-[#6a6a6a]",
              )}
            >
              {m.sentiment === "bad" ? "Da migliorare" : "Fatto bene"}
            </span>
          ) : (
            <span />
          )}
        </div>
      ))}
    </div>
  );
}

function LessonRouteMap({
  item,
  detail,
  markers,
  color,
}: {
  item: RoadStudentItem;
  detail: RoadDetail | null;
  markers: RoadDetail["markers"];
  color: string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const start = item.thumb[0] ?? [45.07, 7.68];
  const { handle, failed } = useRoadMap(ref, { center: start, zoom: 14 });
  const markersRef = React.useRef<MlMarker[]>([]);
  const fittedRef = React.useRef<"thumb" | "track" | null>(null);

  // In gruppo il tracciato intero è di tutta l'uscita: restano i suoi tratti.
  const group = Boolean(item.thumbParts?.length);
  const coords = React.useMemo<Array<[number, number]>>(() => {
    if (!group && detail?.track && detail.track.length >= 2) {
      return detail.track.map((p) => toLngLat([p[0], p[1]]));
    }
    return hoverLine(item).map((p) => toLngLat(p));
  }, [detail, item, group]);
  const exact = !group && Boolean(detail?.track && detail.track.length >= 2);

  React.useEffect(() => {
    if (!handle || coords.length < 2) return;
    const { map } = handle;
    upsertRoute(map, LESSON_ROUTE, coords, { width: 4.6, color, opacity: 1 });
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [
      addHtmlMarker(handle, coords[0], htmlElement(`<div class="road-start"></div>`)),
      addHtmlMarker(handle, coords[coords.length - 1], htmlElement(`<div class="road-stop"></div>`)),
      ...markers.map((m) =>
        addHtmlMarker(
          handle,
          toLngLat(m),
          htmlElement(
            `<div><div class="road-sg" title="${escapeHtml(m.label)}"><img src="${roadMarkerSymbol(m.kind)}" alt=""></div></div>`,
          ),
        ),
      ),
    ];
    collapseAttribution(map);
    const kind = exact ? "track" : "thumb";
    if (fittedRef.current !== kind && (kind === "track" || fittedRef.current === null)) {
      fittedRef.current = kind;
      const b = lineBounds(handle.lib, coords);
      if (b) map.fitBounds(b, { padding: 34, duration: 0, maxZoom: 16 });
    }
  }, [handle, coords, markers, color, exact]);
  React.useEffect(() => () => markersRef.current.forEach((m) => m.remove()), []);

  React.useEffect(() => {
    if (!handle) return;
    const { map, lib } = handle;
    map.scrollZoom.disable();
    const nav = new lib.NavigationControl({ showCompass: false });
    map.addControl(nav, "top-right");
    return () => {
      if (map.hasControl(nav)) map.removeControl(nav);
    };
  }, [handle]);

  return (
    <div
      className="relative h-[200px] overflow-hidden rounded-card bg-[#f7f7f7]"
      data-testid="lesson-road-map"
    >
      <RoadMarkerStyles />
      <div
        className={cn(
          "absolute inset-0 transition-opacity duration-300 ease-out [&_.maplibregl-ctrl-bottom-right]:origin-bottom-right [&_.maplibregl-ctrl-bottom-right]:scale-90 [&_.maplibregl-ctrl-group]:!overflow-hidden [&_.maplibregl-ctrl-group]:!rounded-xl [&_.maplibregl-ctrl-group]:!shadow-[0_2px_10px_rgba(0,0,0,0.12)]",
          handle ? "opacity-100" : "opacity-0",
        )}
      >
        <div ref={ref} className="h-full w-full" />
      </div>
      {!handle ? <RoadMapFallback failed={failed} /> : null}
    </div>
  );
}

function Stat({ value, unit, label, divided }: { value: string; unit?: string; label: string; divided?: boolean }) {
  return (
    <span className={cn("block", divided && "border-l border-[#efefef] pl-3")}>
      <b className="block text-[22px] font-semibold leading-none tracking-[-0.6px] tabular-nums text-[#222222]">
        {value}
        {unit ? <small className="ml-0.5 text-[12px] font-medium tracking-normal text-[#6a6a6a]">{unit}</small> : null}
      </b>
      <span className="mt-[5px] block whitespace-nowrap text-[12px] text-[#6a6a6a]">{label}</span>
    </span>
  );
}

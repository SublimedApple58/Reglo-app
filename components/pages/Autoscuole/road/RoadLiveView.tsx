"use client";

import * as React from "react";
import type { Marker as MlMarker } from "maplibre-gl";
import { MapPin } from "lucide-react";

import { roadApi, type RoadLive, type RoadLiveSession } from "@/lib/autoscuole/road/client";
import { RoadLiveReturn } from "./RoadLiveReturn";
import { LiveSnap } from "./live-snap";
import { roadCarImages, roadMarkerSymbol, ROAD_IMAGES } from "@/lib/autoscuole/road/symbols";
import { cn } from "@/lib/utils";
import {
  addHtmlMarker,
  escapeHtml,
  htmlElement,
  lineBounds,
  placeMarkerElement,
  raiseRoute,
  removeRoute,
  toLngLat,
  upsertRoute,
  useRoadMap,
} from "./road-map";
import {
  carLabel,
  formatPlate,
  groupLine,
  hhmm,
  initials,
  instructorTint,
  km,
  LiveDot,
  minutesBetween,
  ROAD_MAP_BOX_CLASS,
  RoadMapFallback,
  RoadMarkerStyles,
  shortDay,
  signalLostLabel,
  SymbolTile,
  ZoomControls,
  roadSessionName,
  RoadCarThumb,
} from "./road-ui";
import { Btn, IcoClose, IconBtn } from "@/components/agenda-v3/kit";
import { SkBar } from "@/components/ui/skeleton-v2";
import { FADE, markerSummary, ROAD_FLOAT, RoadError, RoadSectionTitle, RowsSkeleton } from "./road-v2";
import { SideCard } from "@/components/ui/v2";

const POLL_MS = 5000;
const MOVE_MS = 1000;
/** Senza sede né auto: l'Italia intera. */
const ITALY: [number, number] = [42.5, 12.5];

type LngLat = [number, number];
type Track = { lastSeq: number; coords: LngLat[] };
type CarEntry = {
  marker: MlMarker;
  el: HTMLElement;
  pos: LngLat;
  heading: number;
  raf: number | null;
};

function bearing(a: LngLat, b: LngLat) {
  const r = (x: number) => (x * Math.PI) / 180;
  const y = Math.sin(r(b[0] - a[0])) * Math.cos(r(b[1]));
  const x = Math.cos(r(a[1])) * Math.sin(r(b[1])) - Math.sin(r(a[1])) * Math.cos(r(b[1])) * Math.cos(r(b[0] - a[0]));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** La linea da disegnare: agganciata alle strade (REG-722) se possibile, altrimenti il GPS. */
function displayCoords(snap: LiveSnap, id: string, track: Track | undefined): LngLat[] {
  return snap.line(id) ?? track?.coords ?? [];
}

function carPosition(
  s: RoadLiveSession,
  track: Track | undefined,
  snapped?: LngLat[] | null,
): { pos: LngLat; heading: number } | null {
  const coords = track?.coords ?? [];
  const tail = coords.at(-1);
  // con la linea agganciata l'auto sta in fondo alla linea, sulla strada
  const pos: LngLat | null = snapped?.length ? snapped[snapped.length - 1] : s.last ? toLngLat(s.last) : (tail ?? null);
  if (!pos) return null;
  let heading = s.last?.heading ?? null;
  if (heading == null && coords.length > 1) heading = bearing(coords[Math.max(0, coords.length - 4)], coords[coords.length - 1]);
  return { pos, heading: heading ?? 0 };
}

/** Avanzamento sulla durata della guida (0–1). */
function progress(s: RoadLiveSession, now: number) {
  const start = new Date(s.lesson.startsAt).getTime();
  const end = new Date(s.lesson.endsAt).getTime();
  if (end <= start) return 0;
  return Math.min(1, Math.max(0, (now - start) / (end - start)));
}

export function RoadLiveView({ onOpen, active = true }: { onOpen: (sessionId: string) => void; active?: boolean }) {
  const [live, setLive] = React.useState<RoadLive | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [trackVersion, setTrackVersion] = React.useState(0);
  const tracksRef = React.useRef(new Map<string, Track>());
  const snapRef = React.useRef(new LiveSnap());
  const inFlight = React.useRef(false);
  const trackLoadedOnce = React.useRef(false);

  // ── polling: ogni 5 s, solo a scheda visibile ─────────────────────────────
  const tick = React.useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const data = await roadApi.live();
      setLive(data);
      setLoadError(null);
      const tracks = tracksRef.current;
      let changed = false;
      await Promise.all(
        data.sessions.map(async (s) => {
          const t = tracks.get(s.id);
          if (t && s.lastSeq <= t.lastSeq) return;
          // Primo giro: tutto il percorso; poi solo i lotti nuovi.
          const res = await roadApi.track(s.id, t ? t.lastSeq : -1);
          const cur = tracks.get(s.id) ?? { lastSeq: -1, coords: [] };
          for (const p of res.points) cur.coords.push([p[1], p[0]]);
          await snapRef.current.feed(s.id, res.points);
          cur.lastSeq = Math.max(cur.lastSeq, res.lastSeq);
          tracks.set(s.id, cur);
          changed = true;
        }),
      );
      const ids = new Set(data.sessions.map((s) => s.id));
      for (const id of [...tracks.keys()]) {
        if (!ids.has(id)) {
          tracks.delete(id);
          snapRef.current.drop(id);
          changed = true;
        }
      }
      setSelectedId((cur) => (cur && !ids.has(cur) ? null : cur));
      if (changed || !trackLoadedOnce.current) {
        trackLoadedOnce.current = true;
        setTrackVersion((v) => v + 1);
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Impossibile caricare le guide in corso.");
    } finally {
      inFlight.current = false;
    }
  }, []);

  React.useEffect(() => {
    // scheda nascosta (Road v2 tiene montate le viste): niente polling
    if (!active) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      if (!alive || document.visibilityState !== "visible") return;
      timer = setTimeout(() => void tick().then(schedule), POLL_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void tick().then(schedule);
      else clearTimeout(timer);
    };
    void tick().then(schedule);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [tick, active]);

  // ── mappa ─────────────────────────────────────────────────────────────────
  const containerRef = React.useRef<HTMLDivElement>(null);
  const { handle, failed } = useRoadMap(containerRef, { center: ITALY, zoom: 5 });
  const carsRef = React.useRef(new Map<string, CarEntry>());
  const symbolsRef = React.useRef(new Map<string, MlMarker>());
  const baseRef = React.useRef<MlMarker | null>(null);
  // REG-657: gli altri luoghi dell'autoscuola, col loro segnaposto.
  const placesRef = React.useRef(new Map<string, MlMarker>());
  const fittedRef = React.useRef(false);

  const sessions = React.useMemo(() => live?.sessions ?? [], [live]);

  // Tornando sulla scheda la mappa riprende la misura del riquadro (era nascosta).
  React.useEffect(() => {
    if (active && handle) handle.map.resize();
  }, [active, handle]);

  React.useEffect(() => {
    if (!handle || !live) return;
    const { map } = handle;
    const tracks = tracksRef.current;
    const ids = new Set(sessions.map((s) => s.id));

    // percorsi
    for (const s of sessions) {
      const snapped = snapRef.current.line(s.id);
      const coords = displayCoords(snapRef.current, s.id, tracks.get(s.id));
      const pos = carPosition(s, tracks.get(s.id), snapped);
      // la linea arriva fino all'auto (anche se l'ultimo lotto non è ancora arrivato)
      const line = pos && coords.length && !snapped ? [...coords, pos.pos] : coords;
      if (line.length < 2) continue;
      const selected = s.id === selectedId;
      upsertRoute(
        map,
        `road-s-${s.id}`,
        line,
        selected
          ? { width: 6.5, color: "#222222", opacity: 1 }
          : { width: 4.5, color: instructorTint(s.lesson.instructor), opacity: 0.55 },
      );
    }
    if (selectedId) raiseRoute(map, `road-s-${selectedId}`);
    for (const layer of map.getStyle().layers ?? []) {
      const m = /^road-s-(.+)$/.exec(layer.id);
      if (m && !m[1].endsWith("-c") && !ids.has(m[1])) removeRoute(map, layer.id);
    }

    // sede
    if (live.base && !baseRef.current) {
      const el = htmlElement(
        `<div class="road-sede"><img src="${ROAD_IMAGES.base}" alt=""><span>${escapeHtml(live.base.name)}</span></div>`,
      );
      baseRef.current = addHtmlMarker(handle, toLngLat(live.base), el, "bottom");
    }

    // luoghi (REG-657): un segnaposto diverso dalla sede
    const placeIds = new Set((live.places ?? []).map((p) => p.id));
    for (const p of live.places ?? []) {
      if (placesRef.current.has(p.id)) continue;
      placesRef.current.set(p.id, addHtmlMarker(handle, toLngLat(p), placeMarkerElement(p.name)));
    }
    for (const [id, mk] of placesRef.current) {
      if (!placeIds.has(id)) {
        mk.remove();
        placesRef.current.delete(id);
      }
    }

    // segnalazioni (le ultime di ogni guida)
    const wanted = new Set<string>();
    for (const s of sessions) {
      for (const m of s.recentMarkers) {
        wanted.add(m.id);
        if (symbolsRef.current.has(m.id)) continue;
        const el = htmlElement(
          `<div class="road-sg ${m.sentiment ?? ""}" title="${escapeHtml(m.label)}"><img src="${roadMarkerSymbol(m.kind)}" alt=""></div>`,
        );
        symbolsRef.current.set(m.id, addHtmlMarker(handle, toLngLat(m), el));
      }
    }
    for (const [id, mk] of symbolsRef.current) {
      if (!wanted.has(id)) {
        mk.remove();
        symbolsRef.current.delete(id);
      }
    }

    // auto (dopo i simboli: stanno sopra)
    for (const s of sessions) {
      const at = carPosition(s, tracks.get(s.id), snapRef.current.line(s.id));
      if (!at) continue;
      const tint = instructorTint(s.lesson.instructor);
      // REG-801: un mezzo per gruppo, «Chiara · Gruppo 3» (in auto col nome di chi guida).
      const label = s.lesson.group
        ? carLabel(s.lesson.instructor?.name, s.lesson.group.driver?.name ?? `Gruppo ${s.lesson.group.participantCount}`)
        : carLabel(s.lesson.instructor?.name, s.lesson.student?.name);
      const selected = s.id === selectedId;
      let car = carsRef.current.get(s.id);
      if (!car) {
        const el = htmlElement(
          `<div class="road-car"><div class="halo"></div><div class="body"><img src="${roadCarImages(s.lesson.carColor).top}" alt=""></div><div class="lab"><i></i><span></span></div></div>`,
        );
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          setSelectedId((cur) => (cur === s.id ? null : s.id));
        });
        const marker = addHtmlMarker(handle, at.pos, el);
        car = { marker, el, pos: at.pos, heading: at.heading, raf: null };
        carsRef.current.set(s.id, car);
        setCarHeading(car, at.heading);
      } else if (car.pos[0] !== at.pos[0] || car.pos[1] !== at.pos[1]) {
        animateCar(car, at.pos, at.heading);
      }
      // il veicolo della guida può cambiare: tieni l'auto nel colore giusto
      const carImg = car.el.querySelector(".body img") as HTMLImageElement;
      const carSrc = roadCarImages(s.lesson.carColor).top;
      if (carImg.getAttribute("src") !== carSrc) carImg.setAttribute("src", carSrc);
      const lab = car.el.querySelector(".lab") as HTMLElement;
      (lab.querySelector("i") as HTMLElement).style.background = tint;
      (lab.querySelector("i") as HTMLElement).textContent = initials(s.lesson.instructor?.name);
      (lab.querySelector("span") as HTMLElement).textContent = label;
      car.el.classList.toggle("sel", selected);
      // REG-695: segnale perso → auto grigia, senza alone.
      car.el.classList.toggle("stale", signalLostLabel(s, live.now) != null);
      // la selezionata sopra le altre
      car.marker.getElement().style.zIndex = selected ? "3" : "2";
    }
    for (const [id, car] of carsRef.current) {
      if (!ids.has(id)) {
        if (car.raf) cancelAnimationFrame(car.raf);
        car.marker.remove();
        carsRef.current.delete(id);
      }
    }

    // inquadratura: una volta sola, appena ci sono i percorsi
    if (!fittedRef.current && trackVersion > 0 && active && map.getContainer().clientWidth > 0) {
      fittedRef.current = true;
      const pts: LngLat[] = [];
      for (const s of sessions) {
        pts.push(...(tracks.get(s.id)?.coords ?? []));
        const at = carPosition(s, tracks.get(s.id), snapRef.current.line(s.id));
        if (at) pts.push(at.pos);
      }
      if (live.base) pts.push(toLngLat(live.base));
      const b = pts.length > 1 ? lineBounds(handle.lib, pts) : null;
      // a destra resta lo spazio della card della guida selezionata
      if (b) map.fitBounds(b, { padding: { top: 80, bottom: 70, left: 60, right: 400 }, duration: 0, maxZoom: 15 });
      else if (pts.length === 1) map.jumpTo({ center: pts[0], zoom: 14 });
    }
  }, [handle, live, sessions, selectedId, trackVersion, active]);

  // pulizia marker allo smontaggio
  React.useEffect(() => {
    const cars = carsRef.current;
    const symbols = symbolsRef.current;
    const places = placesRef.current;
    return () => {
      for (const c of cars.values()) if (c.raf) cancelAnimationFrame(c.raf);
      cars.clear();
      symbols.clear();
      places.clear();
      baseRef.current = null;
    };
  }, []);

  // Selezione: se l'auto è fuori vista (o sotto la card), la mappa la raggiunge.
  React.useEffect(() => {
    if (!handle || !selectedId) return;
    const car = carsRef.current.get(selectedId);
    if (!car) return;
    const { map } = handle;
    const p = map.project(car.pos);
    const w = map.getContainer().clientWidth;
    const h = map.getContainer().clientHeight;
    const outside = p.x < 40 || p.x > w - 40 || p.y < 40 || p.y > h - 40;
    // La card (330×~400 in alto a destra) coprirebbe l'auto o la sua etichetta:
    // l'etichetta è centrata sull'auto e larga fino a ~240 px («Chiara · Bruno N.»),
    // quindi conta mezza etichetta oltre il bordo sinistro della card (REG-801).
    const CARD_LEFT = 18 + 330;
    const LABEL_HALF = 120;
    const underCard = p.x + LABEL_HALF > w - CARD_LEFT - 12 && p.y < 440;
    if (outside || underCard) {
      map.easeTo({ center: car.pos, offset: [-170, 60], duration: 600, essential: true });
    }
  }, [handle, selectedId]);

  const now = live ? Date.now() : 0;
  const selected = sessions.find((s) => s.id === selectedId) ?? null;
  const markerTotal = sessions.reduce((sum, s) => sum + s.markerCount, 0);

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
      <RoadMarkerStyles />
      {/* ── colonna sinistra ── */}
      <div className="flex h-auto flex-col lg:h-[calc(100vh-300px)] lg:min-h-[520px]" data-testid="road-live-panel">
        {/* Gerarchia del mobile (piano ui/008): protagonista «in giro adesso», due secondarie, poi righe */}
        <div
          className="flex min-h-[132px] items-center gap-5 rounded-hero bg-white px-6 py-5 shadow-[var(--shadow-v2-card)]"
          data-testid="road-live-lead"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- icona 3D statica, stesso file del mobile */}
          <img src="/images/nav/road-3d.png" alt="" draggable={false} className="size-[72px] shrink-0 object-contain" />
          <span className="min-w-0">
            <span className="block text-[22px] font-semibold leading-[28px] tracking-[-0.3px] text-ink">
              {!live ? <SkBar w={170} h={22} /> : sessions.length === 0 ? "Nessuna guida in corso" : sessions.length === 1 ? "1 auto in giro adesso" : `${sessions.length} auto in giro adesso`}
            </span>
            <span className="mt-1 block text-[14px] leading-[1.4] text-ink-2">
              {live ? `${shortDay(live.now)} · ${hhmm(live.now)}` : <SkBar w={96} h={12} />}
              {live && sessions.length === 0 ? " · le auto in Road compaiono qui e sulla mappa" : null}
            </span>
          </span>
        </div>
        <div className="mt-3 mb-2 grid grid-cols-2 gap-3">
          <SideCard className="min-h-[112px]" art="/images/v2/3d/auto@3x.png" n={live ? live.atBase.length : null} label="Auto in sede" />
          <SideCard className="min-h-[112px]" art="/images/v2/3d/pin@3x.png" n={live ? markerTotal : null} label="Segnalazioni" />
        </div>

        <div className="-mx-3 min-h-0 flex-1 overflow-y-auto px-3 [scrollbar-width:thin]">
          {!live && !loadError ? <RowsSkeleton rows={4} lead={false} height={88} car /> : null}
          {loadError && !live ? <RoadError message={loadError} onRetry={() => void tick()} /> : null}

          {live && sessions.length === 0 ? <span data-testid="road-live-empty" hidden /> : null}

          {sessions.length ? (
            <div className={cn("pt-2", FADE)}>
              {sessions.map((s) => {
                const isSel = s.id === selectedId;
                const lost = live ? signalLostLabel(s, live.now) : null;
                const name = s.lesson.instructor?.name ?? "Istruttore";
                return (
                  <button
                    key={s.id}
                    type="button"
                    data-testid="road-live-row"
                    aria-pressed={isSel}
                    onClick={() => setSelectedId((cur) => (cur === s.id ? null : s.id))}
                    className={cn(
                      "relative -mx-3 grid w-[calc(100%+24px)] cursor-pointer grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-3 rounded-[var(--radius)] px-3 pb-5 pt-3 text-left transition-[background-color,box-shadow] duration-200",
                      isSel ? "bg-white shadow-[inset_0_0_0_2px_#222222]" : "hover:bg-[#f7f7f7]",
                    )}
                  >
                    <RoadCarThumb color={s.lesson.carColor} stale={!!lost} />
                    <span className="min-w-0">
                      <span className="block truncate text-[16px] text-[#222222]">{name}</span>
                      <span className="block truncate text-[14px] text-[#6a6a6a]" data-testid="road-live-who">
                        {s.lesson.group ? groupLine(s.lesson.group) : `con ${s.lesson.student?.name ?? "allievo"}`}
                      </span>
                      {lost ? (
                        // al posto della via e mai troncato: è l'informazione che conta
                        <span className="mt-0.5 block text-[14px] font-medium leading-[1.35] text-[#222222]" data-testid="road-live-signal">
                          {lost}
                        </span>
                      ) : s.last?.street ? (
                        <span className="mt-0.5 block truncate text-[14px] text-[#6a6a6a]">{s.last.street}</span>
                      ) : null}
                    </span>
                    <span className="grid justify-items-end gap-0.5 text-right">
                      <span className="text-[16px] tabular-nums text-[#222222]">{minutesBetween(s.startedAt, now)} min</span>
                      <RoadLiveReturn s={s} now={now} className="text-[14px]" />
                      <span className="whitespace-nowrap text-[14px] text-[#6a6a6a]">{markerSummary(s.markerCount)}</span>
                    </span>
                    <span className="absolute bottom-2 left-3 right-3 h-[3px] overflow-hidden rounded-sm bg-[#ebebeb]">
                      <i
                        className="block h-[3px] origin-left rounded-sm bg-[#222222] transition-transform duration-700 ease-out"
                        style={{ transform: `scaleX(${progress(s, now)})` }}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {live && live.atBase.length ? (
            <div className={FADE}>
              <RoadSectionTitle title="In sede" className="mt-6" />
              <div className="mt-2">
                {live.atBase.map((v) => (
                  <div key={v.id} className="flex min-h-[76px] items-center gap-4 py-3">
                    <RoadCarThumb color={v.carColor} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] text-[#222222]">{v.name}</span>
                      {v.plate ? <span className="block truncate text-[14px] text-[#6a6a6a]">{formatPlate(v.plate)}</span> : null}
                    </span>
                    <span className="shrink-0 text-[14px] text-[#6a6a6a]">
                      {v.freeUntil ? `Libera fino alle ${hhmm(v.freeUntil)}` : "Libera"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* ── mappa ── */}
      <div className={cn(ROAD_MAP_BOX_CLASS, "h-[460px] lg:h-[calc(100vh-300px)] lg:min-h-[520px]")} data-testid="road-live-map">
        <div className="absolute inset-0">
          {/* MapLibre mette position:relative sul contenitore: niente absolute qui */}
          <div ref={containerRef} className="h-full w-full" />
        </div>
        {!handle ? <RoadMapFallback failed={failed} /> : null}

        <div className="absolute bottom-4 left-4 z-[3] flex max-w-[calc(100%-96px)] flex-wrap gap-1.5">
          <LegendChip>
            <i className="size-[9px] rounded-full bg-[#222222]" />
            Percorso fatto
          </LegendChip>
          <LegendChip>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={roadMarkerSymbol("stop")} alt="" width={16} />
            Segnalazione
          </LegendChip>
          {live?.places?.length ? (
            <LegendChip>
              <MapPin className="size-3.5 text-[#3a3a3a]" strokeWidth={2} />
              Luogo
            </LegendChip>
          ) : null}
        </div>

        {selected && live ? (
          <SelectedCard
            key={selected.id}
            s={selected}
            now={now}
            lost={signalLostLabel(selected, live.now)}
            onOpen={() => onOpen(selected.id)}
            onClose={() => setSelectedId(null)}
          />
        ) : null}

        {handle ? <ZoomControls onIn={() => handle.map.zoomIn()} onOut={() => handle.map.zoomOut()} /> : null}
      </div>
    </div>
  );
}

function LegendChip({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-8 items-center gap-[7px] rounded-[var(--radius)] bg-white px-3 text-[13px] text-[#222222] shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.1)]">
      {children}
    </div>
  );
}


function SelectedCard({
  s,
  now,
  lost,
  onOpen,
  onClose,
}: {
  s: RoadLiveSession;
  now: number;
  /** REG-695: «Ultimo segnale 4 min fa», null se il segnale c'è. */
  lost: string | null;
  onOpen: () => void;
  onClose: () => void;
}) {
  // senza segnale la velocità è vecchia: non la si mostra come «adesso»
  const speed = !lost && s.last?.speed != null ? Math.round(s.last.speed * 3.6) : null;
  const vehicle = s.lesson.vehicle?.name;
  const phone = s.lesson.instructor?.phone;
  return (
    <div
      className={cn(
        ROAD_FLOAT,
        FADE,
        "absolute inset-x-3 bottom-3 z-[5] max-h-[calc(100%-24px)] overflow-y-auto p-5 sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-4 sm:w-[340px]",
      )}
      data-testid="road-live-card"
    >
      <div className="flex items-center justify-between gap-3 text-[14px] text-[#222222]">
        {lost ? (
          <span className="font-medium" data-testid="road-live-card-signal">
            {lost}
          </span>
        ) : (
          <span className="flex items-center gap-[7px] font-medium">
            <LiveDot />
            Guida in corso
          </span>
        )}
        <span className="flex items-center gap-1">
          <span className="tabular-nums text-[#6a6a6a]">{minutesBetween(s.startedAt, now)} min</span>
          <IconBtn label="Chiudi" onClick={onClose} className="-mr-3">
            <IcoClose size={18} />
          </IconBtn>
        </span>
      </div>
      <h3 className="mt-1 text-[22px] font-semibold leading-7 tracking-[-0.4px] text-[#222222]">{roadSessionName(s.lesson)}</h3>
      <p className="mt-0.5 text-[14px] text-[#6a6a6a]">
        {[`con ${s.lesson.instructor?.name ?? "istruttore"}`, vehicle, `${hhmm(s.lesson.startsAt)}–${hhmm(s.lesson.endsAt)}`]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {s.lesson.group ? (
        <p className="mt-0.5 text-[14px] text-[#222222]" data-testid="road-live-card-group">
          {groupLine(s.lesson.group)}
        </p>
      ) : null}
      <RoadLiveReturn s={s} now={now} className="mt-0.5 text-[14px]" />
      <div className="mt-4 grid grid-cols-3 border-y border-[#ebebeb] py-3">
        <Stat value={`${km(s.distanceMeters)} km`} label="percorsi" />
        <Stat value={speed != null ? `${speed} km/h` : "–"} label="adesso" divided />
        <Stat value={String(s.markerCount)} label="segnalazioni" divided />
      </div>
      {s.recentMarkers.slice(0, 2).map((m) => (
        <div key={m.id} className="flex items-center gap-4 py-3">
          <SymbolTile kind={m.kind} sentiment={m.sentiment} />
          <div className="min-w-0 flex-1">
            <span className="block truncate text-[16px] text-[#222222]">{m.label}</span>
            {m.street ? <span className="block truncate text-[14px] text-[#6a6a6a]">{m.street}</span> : null}
          </div>
          <time className="text-[14px] tabular-nums text-[#6a6a6a]">{hhmm(m.recordedAt)}</time>
        </div>
      ))}
      <div className={cn("mt-4 grid gap-2", phone ? "grid-cols-[1fr_auto]" : "grid-cols-1")}>
        <Btn variant="primary" onClick={onOpen}>
          Apri la guida
        </Btn>
        {phone ? (
          <a
            href={`tel:${phone.replace(/\s+/g, "")}`}
            className="grid h-11 place-items-center rounded-[var(--radius)] bg-[#f2f2f2] px-5 text-[15px] font-semibold text-[#222222] transition-colors duration-200 hover:bg-[#e8e8e8]"
          >
            Chiama
          </a>
        ) : null}
      </div>
    </div>
  );
}

function Stat({ value, label, divided }: { value: string; label: string; divided?: boolean }) {
  return (
    <div className={cn(divided && "border-l border-[#ebebeb] pl-3")}>
      <b className="block text-[18px] font-semibold tabular-nums text-[#222222]">{value}</b>
      <span className="text-[13px] text-[#6a6a6a]">{label}</span>
    </div>
  );
}


// ─── animazione auto ────────────────────────────────────────────────────────

function setCarHeading(car: CarEntry, deg: number) {
  car.heading = deg;
  const body = car.el.querySelector(".body") as HTMLElement | null;
  if (body) body.style.transform = `rotate(${deg}deg)`;
}

/** Sposta l'auto verso la nuova posizione in ~1 s (interpolazione lineare). */
function animateCar(car: CarEntry, to: LngLat, toHeading: number) {
  if (car.raf) cancelAnimationFrame(car.raf);
  const from = car.pos;
  const fromHeading = car.heading;
  const dh = ((toHeading - fromHeading + 540) % 360) - 180; // giro più corto
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / MOVE_MS);
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    const p: LngLat = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e];
    car.marker.setLngLat(p);
    car.pos = p;
    setCarHeading(car, fromHeading + dh * e);
    car.raf = k < 1 ? requestAnimationFrame(step) : null;
  };
  car.pos = from;
  car.raf = requestAnimationFrame(step);
  // a fine corsa la posizione è esattamente quella nuova
  setTimeout(() => {
    if (!car.raf) car.pos = to;
  }, MOVE_MS + 50);
}


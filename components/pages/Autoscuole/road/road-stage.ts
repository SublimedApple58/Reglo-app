"use client";

import * as React from "react";
import type { GeoJSONSource, LayerSpecification, Map as MlMap, Marker as MlMarker } from "maplibre-gl";

import {
  escapeHtml,
  htmlElement,
  ROAD_BEARING,
  ROAD_PITCH,
  ROUTE_HALO,
  ROUTE_INK,
  ROUTE_SOFT,
  routeWidth,
  type RoadMapHandle,
} from "./road-map";

/**
 * Il palco di Road (piano road/012): la mappa è UNA e non si smonta mai. Ogni
 * vista, quando è in scena, dice che cosa si vede; qui si decide come si passa
 * da una scena all'altra.
 *
 * - `RoadLines`: le linee stanno in due strati gemelli. Una scena nuova si
 *   disegna in quello libero e i due si scambiano in dissolvenza; la stessa
 *   scena che si aggiorna (guida dal vivo) cambia sul posto.
 * - `RoadCamera`: si muove solo quando cambia ciò che si guarda. Se l'utente ha
 *   spostato la mappa, un aggiornamento della stessa scena non gliela riporta via.
 * - `useRoadMarkers`: segnaposti per chiave, entrano ed escono in dissolvenza.
 */

export type LngLat = [number, number];

export const STAGE_FADE_MS = 220;
const STAGE_EASE = "cubic-bezier(0.2, 0, 0, 1)";

/* ── linee ───────────────────────────────────────────────────────────────── */

export type RoadSceneLines = {
  /** Il percorso di cui si parla: grafite. */
  ink?: LngLat[][];
  /** Quelli che fanno da sfondo. */
  soft?: LngLat[][];
  /** Percorsi d'esame: tratteggio neutro. */
  dash?: LngLat[][];
  /** Tratti delle segnalazioni «zona». */
  extent?: LngLat[][];
};

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

function toCollection(lines: RoadSceneLines): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const k of ["soft", "dash", "ink", "extent"] as const)
    for (const coordinates of lines[k] ?? [])
      if (coordinates.length >= 2) features.push({ type: "Feature", properties: { k }, geometry: { type: "LineString", coordinates } });
  return { type: "FeatureCollection", features };
}

/** Gli strati di uno dei due gemelli, dal basso: [nome, tipo di linea, stile, opacità piena]. */
const LAYERS: Array<[string, keyof RoadSceneLines, Record<string, unknown>, number, "round" | "butt"]> = [
  ["soft-c", "soft", { "line-color": ROUTE_HALO, "line-width": routeWidth(6) }, 0.9, "round"],
  ["soft", "soft", { "line-color": ROUTE_SOFT, "line-width": routeWidth(2.8) }, 1, "round"],
  ["dash-c", "dash", { "line-color": ROUTE_HALO, "line-width": routeWidth(6.5) }, 0.9, "round"],
  ["dash", "dash", { "line-color": "#8A857B", "line-width": routeWidth(2.8), "line-dasharray": [2.2, 1.5] }, 1, "butt"],
  ["ink-c", "ink", { "line-color": ROUTE_HALO, "line-width": routeWidth(9) }, 1, "round"],
  ["ink", "ink", { "line-color": ROUTE_INK, "line-width": routeWidth(4) }, 1, "round"],
  ["extent-h", "extent", { "line-color": "#C13515", "line-width": 14 }, 0.2, "round"],
  ["extent", "extent", { "line-color": "#C13515", "line-width": 4.5 }, 1, "round"],
];

export class RoadLines {
  private cur = 0;
  private key: string | null = null;
  private wipe: number | undefined;

  constructor(private map: MlMap) {
    for (const b of [0, 1]) {
      map.addSource(`rd${b}`, { type: "geojson", data: EMPTY });
      for (const [name, kind, paint, , cap] of LAYERS)
        map.addLayer({
          id: `rd${b}-${name}`,
          type: "line",
          source: `rd${b}`,
          filter: ["==", ["get", "k"], kind],
          layout: { "line-cap": cap, "line-join": "round" },
          paint: { ...paint, "line-opacity": 0, "line-opacity-transition": { duration: STAGE_FADE_MS, delay: 0 } },
        } as LayerSpecification);
    }
  }

  private data(b: number, d: GeoJSON.FeatureCollection) {
    (this.map.getSource(`rd${b}`) as GeoJSONSource | undefined)?.setData(d);
  }

  private fade(b: number, on: boolean) {
    for (const [name, , , full] of LAYERS) this.map.setPaintProperty(`rd${b}-${name}`, "line-opacity", on ? full : 0);
  }

  show(key: string, lines: RoadSceneLines) {
    if (key === this.key) return this.data(this.cur, toCollection(lines));
    this.key = key;
    const old = this.cur;
    this.cur = 1 - old;
    window.clearTimeout(this.wipe);
    this.data(this.cur, toCollection(lines));
    this.fade(this.cur, true);
    this.fade(old, false);
    this.wipe = window.setTimeout(() => this.data(old, EMPTY), STAGE_FADE_MS + 80);
  }

  destroy() {
    window.clearTimeout(this.wipe);
  }
}

/* ── inquadratura ────────────────────────────────────────────────────────── */

type Pad = { top: number; right: number; bottom: number; left: number };

export type RoadLook = {
  /** Che cosa si guarda: se cambia, la mappa si muove sempre. */
  scene: string;
  /** Una versione della stessa scena (altre guide caricate, un'auto che parte): si muove solo se l'utente non ha spostato la mappa. */
  rev?: string;
  points: LngLat[];
  /** Zoom di un punto solo. */
  zoom?: number;
  /** Limite quando i punti sono più d'uno. */
  maxZoom?: number;
  pitch?: number;
  bearing?: number;
  pad?: Partial<Pad>;
};

const PAD: Pad = { top: 90, right: 80, bottom: 80, left: 70 };
const LOOK_MS = 620;
const lookEase = (t: number) => 1 - Math.pow(1 - t, 3.2);

export class RoadCamera {
  private scene: string | null = null;
  private rev: string | undefined;
  private moved = false;
  private framed = false;

  constructor(
    private handle: RoadMapHandle,
    private onFramed: () => void,
  ) {
    const mark = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) this.moved = true;
    };
    handle.map.on("dragstart", mark);
    handle.map.on("zoomstart", mark);
  }

  /** Zoom dai bottoni: è una scelta dell'utente come la rotella. */
  zoomBy(delta: number) {
    this.moved = true;
    const { map } = this.handle;
    map.easeTo({ zoom: map.getZoom() + delta, duration: 300, easing: lookEase, essential: true });
  }

  look({ scene, rev, points, zoom = 15.7, maxZoom = 15.4, pitch = ROAD_PITCH, bearing = ROAD_BEARING, pad }: RoadLook) {
    if (!points.length || (scene === this.scene && rev === this.rev)) return;
    const again = scene === this.scene;
    this.rev = rev;
    if (again && this.moved) return;
    this.scene = scene;
    this.moved = false;

    const { map, lib } = this.handle;
    const box = map.getContainer();
    // riquadri piccoli (telefono): margini a metà, altrimenti non resta mappa
    const k = box.clientHeight < 420 || box.clientWidth < 520 ? 0.5 : 1;
    const p = { ...PAD, ...pad };
    const padding = { top: p.top * k, right: p.right * k, bottom: p.bottom * k, left: p.left * k };
    const bounds = new lib.LngLatBounds();
    points.forEach((c) => bounds.extend(c));
    const single = Math.abs(bounds.getEast() - bounds.getWest()) < 1e-5 && Math.abs(bounds.getNorth() - bounds.getSouth()) < 1e-5;
    const fit = single ? undefined : map.cameraForBounds(bounds, { padding, maxZoom, bearing });
    const to = fit ? { center: fit.center, zoom: fit.zoom } : { center: bounds.getCenter(), zoom, offset: [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2] as [number, number] };
    const first = !this.framed;
    map.easeTo({ ...to, pitch, bearing, duration: first ? 0 : LOOK_MS, easing: lookEase, essential: true });
    if (first) {
      this.framed = true;
      this.onFramed();
    }
  }

  /** L'auto seguita non esce dal riquadro, se la mappa la sta guidando Road e non l'utente. */
  follow(scene: string, at: LngLat) {
    if (scene !== this.scene || this.moved) return;
    const { map } = this.handle;
    const p = map.project(at);
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    if (p.x > 90 && p.x < w - 90 && p.y > 90 && p.y < h - 90) return;
    map.easeTo({ center: at, duration: 900, easing: lookEase, essential: true });
  }

  /** Chi muove la mappa per conto suo (mirino, editor) lascia libera la scena: la prossima si inquadra di sicuro. */
  release() {
    this.scene = null;
    this.rev = undefined;
    this.moved = false;
    if (!this.framed) {
      this.framed = true;
      this.onFramed();
    }
  }
}

export type RoadStage = RoadMapHandle & { lines: RoadLines; camera: RoadCamera };

export function createRoadStage(handle: RoadMapHandle, onFramed: () => void): RoadStage {
  return { ...handle, lines: new RoadLines(handle.map), camera: new RoadCamera(handle, onFramed) };
}

/* ── segnaposti ──────────────────────────────────────────────────────────── */

export type RoadMarkerItem = {
  key: string;
  at: LngLat;
  html: string;
  anchor?: "center" | "bottom";
  /** Classi accese o spente sul segnaposto (`sel`, `stale`, `hov`). */
  cls?: Record<string, boolean>;
  z?: number;
  /** Mezzi: si spostano e girano in un secondo, invece di saltare. */
  heading?: number;
  onClick?: () => void;
};

type Entry = { marker: MlMarker; root: HTMLElement; item: RoadMarkerItem; pos: LngLat; heading: number; raf: number; gone: number | undefined };

const GLIDE_MS = 1000;

class MarkerSet {
  private live = new Map<string, Entry>();
  constructor(private handle: RoadMapHandle) {}

  sync(items: RoadMarkerItem[]) {
    const wanted = new Set(items.map((i) => i.key));
    for (const [key, e] of this.live) {
      if (wanted.has(key) || e.gone) continue;
      e.root.classList.add("off");
      e.gone = window.setTimeout(() => this.drop(key), STAGE_FADE_MS + 40);
    }
    for (const item of items) {
      let e = this.live.get(item.key);
      if (!e) {
        const root = htmlElement(`<div class="rd-m off"></div>`);
        root.innerHTML = item.html;
        const marker = new this.handle.lib.Marker({ element: root, anchor: item.anchor ?? "center" }).setLngLat(item.at).addTo(this.handle.map);
        e = { marker, root, item, pos: item.at, heading: item.heading ?? 0, raf: 0, gone: undefined };
        const entry = e;
        root.addEventListener("click", (ev) => {
          if (!entry.item.onClick) return;
          ev.stopPropagation();
          entry.item.onClick();
        });
        this.live.set(item.key, e);
        // il browser vede prima lo stato spento, poi l'acceso: entra in dissolvenza
        void root.offsetWidth;
      } else {
        if (e.gone) {
          window.clearTimeout(e.gone);
          e.gone = undefined;
        }
        if (e.item.html !== item.html) e.root.innerHTML = item.html;
        if (item.at[0] !== e.item.at[0] || item.at[1] !== e.item.at[1] || (item.heading ?? 0) !== (e.item.heading ?? 0)) this.move(e, item);
      }
      e.item = item;
      e.root.classList.remove("off");
      e.root.style.zIndex = String(item.z ?? 1);
      const el = e.root.firstElementChild;
      for (const [c, on] of Object.entries(item.cls ?? {})) el?.classList.toggle(c, on);
      if (item.heading != null) this.turn(e, e.raf ? e.heading : item.heading);
    }
  }

  private turn(e: Entry, deg: number) {
    e.heading = deg;
    const body = e.root.querySelector<HTMLElement>(".body");
    if (body) body.style.transform = `rotate(${deg}deg)`;
  }

  private move(e: Entry, item: RoadMarkerItem) {
    cancelAnimationFrame(e.raf);
    e.raf = 0;
    if (item.heading == null) {
      e.pos = item.at;
      e.marker.setLngLat(item.at);
      return;
    }
    const from = e.pos;
    const h0 = e.heading;
    const dh = ((item.heading - h0 + 540) % 360) - 180; // il giro più corto
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / GLIDE_MS));
      const s = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      e.pos = [from[0] + (item.at[0] - from[0]) * s, from[1] + (item.at[1] - from[1]) * s];
      e.marker.setLngLat(e.pos);
      this.turn(e, h0 + dh * s);
      e.raf = k < 1 ? requestAnimationFrame(step) : 0;
    };
    e.raf = requestAnimationFrame(step);
  }

  private drop(key: string) {
    const e = this.live.get(key);
    if (!e) return;
    window.clearTimeout(e.gone);
    cancelAnimationFrame(e.raf);
    e.marker.remove();
    this.live.delete(key);
  }

  destroy() {
    for (const key of [...this.live.keys()]) this.drop(key);
  }
}

const NONE: RoadMarkerItem[] = [];

/** I segnaposti di una vista: `items` va memorizzato; fuori scena si passa `null` e sfumano via. */
export function useRoadMarkers(stage: RoadStage | null, items: RoadMarkerItem[] | null) {
  const set = React.useRef<MarkerSet | null>(null);
  React.useEffect(() => {
    if (!stage) return;
    const s = new MarkerSet(stage);
    set.current = s;
    return () => {
      s.destroy();
      set.current = null;
    };
  }, [stage]);
  React.useEffect(() => {
    set.current?.sync(items ?? NONE);
  }, [stage, items]);
}

/** Le linee di una vista, quando è in scena. */
export function useRoadLines(stage: RoadStage | null, active: boolean, key: string, lines: RoadSceneLines) {
  React.useEffect(() => {
    if (stage && active) stage.lines.show(key, lines);
  }, [stage, active, key, lines]);
}

/** L'inquadratura di una vista, quando è in scena. */
export function useRoadLook(stage: RoadStage | null, active: boolean, look: RoadLook | null) {
  React.useEffect(() => {
    if (stage && active && look) stage.camera.look(look);
  }, [stage, active, look]);
}

/* ── i segnaposti di Road, uno per tipo ──────────────────────────────────── */

const img = (src: string) => `<img src="${escapeHtml(src)}" alt="" draggable="false">`;

export const markerHtml = {
  car: (src: string, label: string | null) =>
    `<div class="road-car"><div class="halo"></div><div class="body">${img(src)}</div>${label ? `<div class="lab">${escapeHtml(label)}</div>` : ""}</div>`,
  sede: (src: string) => `<div class="road-sede">${img(src)}</div>`,
  sign: (src: string, sentiment: "good" | "bad" | null | undefined, label: string) =>
    `<div class="road-sg ${sentiment ?? ""}" title="${escapeHtml(label)}">${img(src)}</div>`,
  /** Punto critico: il cartello dell'errore piantato in strada, col numero di errori. */
  hotspot: (src: string, errors: number, title: string, sub: string) =>
    `<button type="button" class="road-hs" aria-label="${escapeHtml(`${title}, ${sub}`)}"><i class="g"></i><span class="i">${img(src)}<b>${errors}</b></span><span class="lab">${escapeHtml(title)}<small>${escapeHtml(sub)}</small></span></button>`,
  start: () => `<div class="road-start"></div>`,
  end: () => `<div class="road-end"></div>`,
  stop: (minutes: number) => `<div class="road-stop" title="Sosta di ${minutes} minuti"><span>Sosta ${minutes} min</span></div>`,
};

/** Partenza e arrivo di un percorso. */
export const routeEnds = (key: string, line: LngLat[]): RoadMarkerItem[] =>
  line.length < 2
    ? []
    : [
        { key: `${key}:a`, at: line[0], html: markerHtml.start(), z: 3 },
        { key: `${key}:b`, at: line[line.length - 1], html: markerHtml.end(), z: 4 },
      ];

/**
 * Le linee della zona dove l'autoscuola guida di solito: una guida fatta
 * altrove resta sulla mappa ma non allarga l'inquadratura a mezza Italia.
 */
export function mainArea(lines: LngLat[][]): LngLat[][] {
  const mid = (l: LngLat[]) => l[Math.floor(l.length / 2)];
  const near = (a: LngLat[], b: LngLat[]) => Math.hypot((mid(a)[1] - mid(b)[1]) * 111, (mid(a)[0] - mid(b)[0]) * 78) < 25;
  // attorno alla linea che ne ha di più vicine; a pari merito la prima dell'elenco
  const full = lines.filter((l) => l.length);
  let best: LngLat[][] = [];
  for (const l of full) {
    const zone = full.filter((x) => near(l, x));
    if (zone.length > best.length) best = zone;
  }
  return best;
}

/** Gli stili dei segnaposti del palco (gli altri `.road-*` stanno in `RoadMarkerStyles`). */
export const STAGE_CSS = `
.rd-m>*{transition:opacity ${STAGE_FADE_MS}ms ${STAGE_EASE}}
.rd-m.off{pointer-events:none}
.rd-m.off>*{opacity:0}
.road-car .lab{transition:box-shadow 180ms ${STAGE_EASE}}
.road-car.hov .lab{box-shadow:0 0 0 2px #fff,0 0 0 4px #c8f169,0 6px 24px rgba(60,44,12,.18)}
.road-sg{transition:opacity ${STAGE_FADE_MS}ms ${STAGE_EASE},transform 220ms ${STAGE_EASE};cursor:pointer}
.road-sg.hov{transform:scale(1.12)}
.road-sg.sel{transform:scale(1.3);box-shadow:0 0 0 4px #c8f169,0 4px 14px rgba(60,44,12,.3)}
.road-stop span{position:absolute;left:50%;bottom:calc(100% + 6px);transform:translateX(-50%);white-space:nowrap;padding:4px 9px;border-radius:9px;background:#fff;color:#222;font-size:12px;line-height:16px;font-weight:500;box-shadow:0 1px 5px rgba(60,44,12,.25)}
.road-hs{display:block;position:relative;width:0;height:0;padding:0;border:0;background:none;cursor:pointer;color:#222;font-family:inherit;text-align:left}
.road-hs .g{position:absolute;left:-23px;top:-11px;width:46px;height:20px;border-radius:50%;background:radial-gradient(closest-side,rgba(84,58,20,.34),rgba(84,58,20,0));transition:left 220ms ${STAGE_EASE},top 220ms ${STAGE_EASE},width 220ms ${STAGE_EASE},height 220ms ${STAGE_EASE},box-shadow 220ms ${STAGE_EASE}}
.road-hs .i{position:absolute;left:-29px;top:-54px;width:58px;height:58px;transform-origin:50% 100%;transition:transform 220ms ${STAGE_EASE}}
.road-hs .i img{width:58px;height:58px;object-fit:contain;filter:drop-shadow(0 5px 4px rgba(84,58,20,.28))}
.road-hs b{position:absolute;right:-7px;top:-3px;min-width:22px;height:22px;padding:0 6px;border-radius:11px;background:#fff;font-size:13px;line-height:22px;font-weight:600;text-align:center;box-shadow:0 1px 4px rgba(84,58,20,.3);transition:opacity 160ms ${STAGE_EASE}}
.road-hs .lab{position:absolute;left:0;top:28px;transform:translateX(-50%);white-space:nowrap;background:#fff;border-radius:12px;padding:8px 12px;font-weight:600;font-size:14px;line-height:18px;box-shadow:0 0 0 1px rgba(0,0,0,.035),0 6px 24px rgba(60,44,12,.18);opacity:0;transition:opacity 200ms ${STAGE_EASE};pointer-events:none}
.road-hs .lab small{display:block;font-weight:400;font-size:13px;color:#6a6a6a}
.road-hs:focus-visible{outline:none}
.road-hs:hover .i,.road-hs.hov .i,.road-hs:focus-visible .i{transform:scale(1.14)}
.road-hs.sel .i{transform:scale(1.42)}
.road-hs.sel .g{left:-40px;top:-19px;width:80px;height:36px;background:#c8f169;box-shadow:0 0 0 4px #fff,0 5px 14px rgba(84,58,20,.26)}
.road-hs.sel b{opacity:0}
.road-hs.sel .lab{opacity:1}
.road-luogo span{opacity:0;transition:opacity 200ms ${STAGE_EASE}}
.rd-near .road-luogo span,.road-luogo:hover span{opacity:1}
.road-luogo{pointer-events:auto!important}
`;

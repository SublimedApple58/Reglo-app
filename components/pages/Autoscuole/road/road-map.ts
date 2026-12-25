"use client";

import * as React from "react";
import type {
  ExpressionSpecification,
  LngLatBoundsLike,
  Map as MlMap,
  Marker as MlMarker,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { addRelief, roadStyle } from "./road-map-style";

/**
 * Mappa di Reglo Road (web): MapLibre + tiles vettoriali OpenFreeMap (gratis e
 * senza chiave) con lo stile nostro in `road-map-style.ts`, «il plastico»
 * (piano road/012, direzione A). MapLibre si carica solo nel browser (import
 * dinamico): niente SSR.
 *
 * `relief: true` = le pagine di Road: edifici in rilievo e alberelli, mappa
 * inclinata. Senza, la stessa città vista dall'alto e piatta: scheda allievo e
 * copertine, dove la mappa è piccola e deve costare poco.
 *
 * Gotcha MapLibre: l'elemento radice di un `Marker` non deve avere `position`
 * o `transform` propri, li sovrascrive lui. Stili e traslazioni vanno su un
 * figlio.
 */

type MapLibre = typeof import("maplibre-gl");

let libPromise: Promise<MapLibre> | null = null;
function loadMapLibre() {
  libPromise ??= import("maplibre-gl").then((m) => (m.default ?? m) as unknown as MapLibre);
  return libPromise;
}

export type RoadMapHandle = { map: MlMap; lib: MapLibre };

/** Crea la mappa nel contenitore; `null` finché stile e tiles non sono pronti. */
export function useRoadMap(
  containerRef: React.RefObject<HTMLDivElement | null>,
  initial: {
    center: [number, number];
    zoom: number;
    /** Edifici in rilievo, alberelli e inclinazione: solo le pagine di Road. */
    relief?: boolean;
  },
) {
  const [handle, setHandle] = React.useState<RoadMapHandle | null>(null);
  const [failed, setFailed] = React.useState(false);
  const initialRef = React.useRef(initial);

  React.useEffect(() => {
    let disposed = false;
    let map: MlMap | null = null;
    void (async () => {
      try {
        const lib = await loadMapLibre();
        if (disposed || !containerRef.current) return;
        const { center, zoom, relief = false } = initialRef.current;
        map = new lib.Map({
          container: containerRef.current,
          style: roadStyle({ relief }),
          center: [center[1], center[0]],
          zoom,
          ...(relief ? { pitch: ROAD_PITCH, bearing: ROAD_BEARING, maxPitch: 60, antialias: true } : {}),
          // Attribuzione OpenFreeMap/OpenStreetMap: obbligatoria e visibile.
          attributionControl: { compact: true },
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          fadeDuration: relief ? 200 : 0,
        });
        map.touchZoomRotate.disableRotation();
        map.on("load", () => {
          if (disposed || !map) return;
          if (relief) addRelief(map);
          setHandle({ map, lib });
        });
      } catch {
        if (!disposed) setFailed(true);
      }
    })();
    return () => {
      disposed = true;
      map?.remove();
      setHandle(null);
    };
  }, [containerRef]);

  return { handle, failed };
}

// ─── helper di disegno ──────────────────────────────────────────────────────

export const toLngLat = (p: { lat: number; lng: number } | [number, number]): [number, number] =>
  Array.isArray(p) ? [p[1], p[0]] : [p.lng, p.lat];

export function lineBounds(lib: MapLibre, coords: Array<[number, number]>): LngLatBoundsLike | null {
  if (!coords.length) return null;
  const b = new lib.LngLatBounds();
  coords.forEach((c) => b.extend(c));
  return b;
}

/**
 * I colori dei tracciati (Tiziano, 25/12/2026): il percorso è neutro e sottile,
 * grafite morbida con un alone bianco che lo stacca dalla mappa. Il lime sta
 * solo negli accenti piccoli (arrivo, posizione attuale, scelta), sempre
 * separato dalla grafite da un bordo bianco.
 */
export const ROUTE_INK = "#5B5A57";
/** Un percorso che fa da sfondo: gli altri dell'elenco, il resto dell'uscita. */
export const ROUTE_SOFT = "#ABA69B";
export const ROUTE_HALO = "#FFFFFF";
/** Inquadratura del plastico. */
export const ROAD_PITCH = 42;
export const ROAD_BEARING = -14;

/** Spessore che segue lo zoom: `w` è quello allo zoom 14. */
export const routeWidth = (w: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 11, w * 0.68, 14, w, 17, w * 1.75];

export type RouteStyle = { width: number; color: string; opacity: number };

/** Percorso con bordo bianco (casing). Crea sorgente e layer o li aggiorna. */
export function upsertRoute(map: MlMap, id: string, coords: Array<[number, number]>, style: RouteStyle) {
  const data = {
    type: "Feature" as const,
    properties: {},
    geometry: { type: "LineString" as const, coordinates: coords },
  };
  const src = map.getSource(id) as { setData?: (d: typeof data) => void } | undefined;
  if (src?.setData) src.setData(data);
  else map.addSource(id, { type: "geojson", data });
  if (!map.getLayer(`${id}-c`)) {
    map.addLayer({
      id: `${id}-c`,
      type: "line",
      source: id,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": ROUTE_HALO },
    });
    map.addLayer({
      id,
      type: "line",
      source: id,
      layout: { "line-cap": "round", "line-join": "round" },
    });
  }
  map.setPaintProperty(`${id}-c`, "line-width", routeWidth(style.width + 5));
  map.setPaintProperty(`${id}-c`, "line-opacity", style.opacity);
  map.setPaintProperty(id, "line-color", style.color);
  map.setPaintProperty(id, "line-width", routeWidth(style.width));
  map.setPaintProperty(id, "line-opacity", style.opacity);
}

export function removeRoute(map: MlMap, id: string) {
  if (map.getLayer(id)) map.removeLayer(id);
  if (map.getLayer(`${id}-c`)) map.removeLayer(`${id}-c`);
  if (map.getSource(id)) map.removeSource(id);
}

/**
 * Road novembre R7: i tratti delle segnalazioni «zona» sopra la linea della
 * guida — alone rosso leggero e linea piena. `lines` in [lng, lat]; vuoto = via.
 */
export function upsertExtents(map: MlMap, id: string, lines: Array<Array<[number, number]>>) {
  const data = {
    type: "Feature" as const,
    properties: {},
    geometry: { type: "MultiLineString" as const, coordinates: lines },
  };
  const src = map.getSource(id) as { setData?: (d: typeof data) => void } | undefined;
  if (src?.setData) src.setData(data);
  else map.addSource(id, { type: "geojson", data });
  if (!map.getLayer(`${id}-h`)) {
    map.addLayer({
      id: `${id}-h`,
      type: "line",
      source: id,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#DC2626", "line-opacity": 0.22, "line-width": 14 },
    });
    map.addLayer({
      id,
      type: "line",
      source: id,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#DC2626", "line-width": 4.5 },
    });
  }
}

/** Porta il percorso sopra gli altri (il selezionato). */
export function raiseRoute(map: MlMap, id: string) {
  if (map.getLayer(`${id}-c`)) map.moveLayer(`${id}-c`);
  if (map.getLayer(id)) map.moveLayer(id);
}

export function htmlElement(html: string): HTMLElement {
  const d = document.createElement("div");
  d.innerHTML = html.trim();
  return d.firstElementChild as HTMLElement;
}

/** Glifo monocromatico del segnaposto di un luogo (lucide «map-pin», 16 px). */
const PIN_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>';

/**
 * REG-657: segnaposto di un luogo dell'autoscuola (non la sede): tondo bianco
 * col glifo e il nome sotto su fondo chiaro. La sede resta l'edificio 3D con
 * l'etichetta nera (`.road-sede`), così le due cose non si confondono.
 */
export function placeMarkerElement(name: string): HTMLElement {
  return htmlElement(
    // Il wrapper esterno lo trasla MapLibre: lo spostamento sta sul figlio.
    `<div><div class="road-luogo" title="${escapeHtml(name)}"><div class="pin">${PIN_SVG}</div><span>${escapeHtml(name)}</span></div></div>`,
  );
}

export function addHtmlMarker(
  handle: RoadMapHandle,
  at: [number, number],
  element: HTMLElement,
  anchor: "center" | "bottom" = "center",
): MlMarker {
  return new handle.lib.Marker({ element, anchor }).setLngLat(at).addTo(handle.map);
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

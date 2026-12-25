"use client";

/**
 * La copertina di una guida con Road: la MAPPA VERA (stesso stile di Road), ferma,
 * col percorso della guida (Tiziano, 23/12/2026). Finché le tile non ci sono si
 * vede lo skeleton, poi entra in dissolvenza. La prima volta la mappa resta
 * viva; il suo fotogramma va in memoria, così riaprendo la guida (o tornando da
 * una sotto-vista) la copertina c'è già, senza un'altra mappa.
 */

import * as React from "react";
import type { GeoJSONSource } from "maplibre-gl";

import { SkBlock } from "@/components/ui/skeleton-v2";
import { roadApi, type RoadStudentItem } from "@/lib/autoscuole/road/client";
import { cn } from "@/lib/utils";
import { lineBounds, ROUTE_HALO, ROUTE_INK, toLngLat, useRoadMap } from "./road-map";

const shots = new Map<string, string>();
const MAX_SHOTS = 24;
const FADE = "transition-opacity duration-[240ms] ease-out";

export function RouteCover({ item, children, className }: { item: RoadStudentItem; children?: React.ReactNode; className?: string }) {
  const [shot] = React.useState(() => shots.get(item.id) ?? null);
  // la mappa parte a pannello fermo: aprirsi e disegnare insieme farebbe scattare lo scorrimento
  const [go, setGo] = React.useState(false);
  React.useEffect(() => {
    if (shot) return;
    const t = window.setTimeout(() => setGo(true), 320);
    return () => window.clearTimeout(t);
  }, [shot]);
  return (
    <div className={cn("relative aspect-[5/3] overflow-hidden rounded-card bg-[#f7f7f7]", className)} data-testid="route-cover">
      {shot ? (
        // eslint-disable-next-line @next/next/no-img-element -- fotogramma della mappa, in memoria
        <img src={shot} alt="" className="absolute inset-0 size-full object-cover" draggable={false} />
      ) : (
        <>
          <SkBlock className="absolute inset-0" />
          {go ? <LiveMap item={item} /> : null}
        </>
      )}
      <span className="absolute bottom-3 left-3 max-w-[186px] rounded-[8px] bg-white/80 px-2 py-1 text-[10px] leading-[13px] text-[#6a6a6a]">
        OpenFreeMap © OpenMapTiles Data from OpenStreetMap
      </span>
      {children}
    </div>
  );
}

type Line = Array<[number, number]>;

function LiveMap({ item }: { item: RoadStudentItem }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const { handle, failed } = useRoadMap(ref, { center: item.thumb[0] ?? [45.07, 7.68], zoom: 14 });
  const [shown, setShown] = React.useState(false);
  // in un'uscita di gruppo restano i tratti dell'allievo; altrimenti il tracciato completo appena arriva
  const group = Boolean(item.thumbParts?.length);
  const [track, setTrack] = React.useState<Line | null>(null);
  const [settled, setSettled] = React.useState(group);
  React.useEffect(() => {
    if (group) return;
    const ctrl = new AbortController();
    roadApi
      .session(item.id, ctrl.signal)
      .then((d) => {
        if (d.track && d.track.length >= 2) setTrack(d.track.map((p) => [p[0], p[1]]));
      })
      .catch(() => undefined)
      .finally(() => !ctrl.signal.aborted && setSettled(true));
    return () => ctrl.abort();
  }, [item.id, group]);

  React.useEffect(() => {
    if (!handle || !settled) return;
    const { map, lib } = handle;
    const lines = (track ? [track] : item.thumbParts?.length ? item.thumbParts : [item.thumb]).map((l) => l.map((p) => toLngLat(p)));
    const first = lines[0][0];
    const last = lines[lines.length - 1].at(-1)!;
    const route = { type: "Feature" as const, properties: {}, geometry: { type: "MultiLineString" as const, coordinates: lines } };
    const ends = {
      type: "FeatureCollection" as const,
      features: [first, last].map((c, i) => ({ type: "Feature" as const, properties: { end: i }, geometry: { type: "Point" as const, coordinates: c } })),
    };
    const src = map.getSource("cover") as GeoJSONSource | undefined;
    if (src) {
      src.setData(route);
      (map.getSource("cover-ends") as GeoJSONSource).setData(ends);
    } else {
      map.addSource("cover", { type: "geojson", data: route });
      map.addSource("cover-ends", { type: "geojson", data: ends });
      const layout = { "line-cap": "round" as const, "line-join": "round" as const };
      map.addLayer({ id: "cover-c", type: "line", source: "cover", layout, paint: { "line-color": ROUTE_HALO, "line-width": 7 } });
      map.addLayer({ id: "cover-l", type: "line", source: "cover", layout, paint: { "line-color": ROUTE_INK, "line-width": 3.4 } });
      // partenza vuota, arrivo lime col bordo bianco: come sulle mappe di Road
      map.addLayer({
        id: "cover-e",
        type: "circle",
        source: "cover-ends",
        paint: {
          "circle-radius": 5,
          "circle-color": ["case", ["==", ["get", "end"], 0], "#ffffff", "#C8F169"],
          "circle-stroke-width": 2.5,
          "circle-stroke-color": ["case", ["==", ["get", "end"], 0], ROUTE_INK, "#ffffff"],
        },
      });
    }
    const b = lineBounds(lib, lines.flat());
    // in basso resta lo spazio della CTA
    if (b) map.fitBounds(b, { padding: { top: 28, left: 28, right: 28, bottom: 76 }, duration: 0, maxZoom: 16 });
    let live = true;
    void map.once("idle", () => {
      if (!live) return;
      setShown(true);
      void map.once("render", () => {
        try {
          if (shots.size >= MAX_SHOTS) shots.delete(shots.keys().next().value!);
          shots.set(item.id, map.getCanvas().toDataURL("image/webp", 0.85));
        } catch {
          // senza fotogramma la prossima volta si ridisegna la mappa
        }
      });
      map.triggerRepaint();
    });
    return () => {
      live = false;
    };
  }, [handle, settled, track, item]);

  return (
    <>
      <div className={cn("pointer-events-none absolute inset-0 [&_.maplibregl-ctrl-attrib]:!hidden", FADE, shown ? "opacity-100" : "opacity-0")}>
        <div ref={ref} className="h-full w-full" />
      </div>
      {failed ? <span className="absolute inset-0 grid place-items-center bg-[#f7f7f7] text-[14px] text-[#6a6a6a]">Mappa non disponibile</span> : null}
    </>
  );
}

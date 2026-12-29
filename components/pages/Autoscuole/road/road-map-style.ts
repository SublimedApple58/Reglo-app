import type {
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSource,
  LayerSpecification,
  Map as MlMap,
  StyleSpecification,
} from "maplibre-gl";

/**
 * Lo stile delle mappe di Road, «il plastico» (piano road/012, direzione A,
 * scelta da Tiziano il 25/12/2026): una città in miniatura color panna, con gli
 * edifici in rilievo e gli alberelli nei parchi. Niente quartieri, niente
 * negozi, niente blu. I nomi delle vie compaiono solo da vicino
 * (`setStreetNames(map, "always")` li tiene sempre: serve nell'editor).
 *
 * I valori sono quelli dell'anteprima approvata (`proto/app.js`).
 */

const C = {
  bg: "#F4EBDC",
  grass: "#CBE2A8",
  wood: "#B2D48E",
  water: "#A9DAD5",
  shore: "#93CBC5",
  road: "#FFFFFF",
  casing: "#E2D2B8",
  major: "#FFFDF8",
  majorCasing: "#DCC8A6",
  building: "#FBF5EA",
  shade: "#7A5A28",
  rail: "#D9CBB2",
  label: "#8B7750",
};
/** Il fondo della mappa, per il riquadro prima che arrivino le tile. */
export const MAP_GROUND = C.bg;

/** Attribuzione obbligatoria (licenza), sempre visibile. */
const ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> ' +
  '<a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">&copy; OpenMapTiles</a> ' +
  'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

const SRC = "osm";
const TREES = "road-trees";

const cls = (...c: string[]): FilterSpecification => ["match", ["get", "class"], c, true, false];
const roadWidth = (k: number): ExpressionSpecification => [
  "interpolate",
  ["exponential", 1.5],
  ["zoom"],
  10,
  0.7 * k,
  13,
  2.6 * k,
  15,
  8 * k,
  17,
  24 * k,
];
const ramp = (...stops: number[]): ExpressionSpecification =>
  ["interpolate", ["linear"], ["zoom"], ...stops] as unknown as ExpressionSpecification;

function fill(id: string, layer: string, color: string, filter?: FilterSpecification, opacity?: number): LayerSpecification {
  return {
    id,
    type: "fill",
    source: SRC,
    "source-layer": layer,
    ...(filter ? { filter } : {}),
    paint: { "fill-color": color, ...(opacity != null ? { "fill-opacity": opacity } : {}) },
  };
}

function line(
  id: string,
  layer: string,
  filter: FilterSpecification,
  color: string,
  width: number | ExpressionSpecification,
  extra: { minzoom?: number; dash?: number[] } = {},
): LayerSpecification {
  return {
    id,
    type: "line",
    source: SRC,
    "source-layer": layer,
    filter,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": color, "line-width": width, ...(extra.dash ? { "line-dasharray": extra.dash } : {}) },
    ...(extra.minzoom ? { minzoom: extra.minzoom } : {}),
  };
}

const NAMES = [
  { id: "road-names-major", filter: cls("primary", "secondary", "tertiary", "trunk"), near: 14.2, always: 12.4 },
  { id: "road-names-minor", filter: cls("minor"), near: 15.6, always: 14 },
];

function nameLayer({ id, filter, near }: (typeof NAMES)[number]): LayerSpecification {
  return {
    id,
    type: "symbol",
    source: SRC,
    "source-layer": "transportation_name",
    minzoom: near,
    filter,
    layout: {
      "symbol-placement": "line",
      "text-field": ["coalesce", ["get", "name:it"], ["get", "name"]],
      "text-font": ["Noto Sans Regular"],
      "text-size": ramp(14, 11, 17, 14),
      "symbol-spacing": 420,
      "text-padding": 18,
    },
    paint: { "text-color": C.label, "text-halo-color": C.major, "text-halo-width": 1.6 },
  };
}

/** Edifici in rilievo: bassi (il 62% del vero, al massimo 43 m) per non coprire le vie strette. */
const BUILDINGS_3D: LayerSpecification = {
  id: "road-buildings",
  type: "fill-extrusion",
  source: SRC,
  "source-layer": "building",
  minzoom: 13.6,
  paint: {
    "fill-extrusion-color": [
      "interpolate",
      ["linear"],
      ["coalesce", ["get", "render_height"], 10],
      0,
      "#FDF8EF",
      25,
      "#F9EFDD",
      80,
      "#F2DFC2",
    ],
    "fill-extrusion-height": [
      "interpolate",
      ["linear"],
      ["zoom"],
      13.6,
      0,
      14.6,
      ["*", 0.62, ["min", 70, ["coalesce", ["get", "render_height"], 10]]],
    ],
    "fill-extrusion-opacity": 0.96,
    "fill-extrusion-vertical-gradient": true,
  },
};

export function roadStyle({ relief }: { relief: boolean }): StyleSpecification {
  const MAJOR = cls("motorway", "trunk", "primary");
  const SECOND = cls("secondary", "tertiary");
  const MINOR = cls("minor", "service");
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: { [SRC]: { type: "vector", url: "https://tiles.openfreemap.org/planet", attribution: ATTRIBUTION } },
    light: { anchor: "map", position: [1.3, 215, 42], color: "#fff3df", intensity: 0.3 },
    layers: [
      { id: "background", type: "background", paint: { "background-color": C.bg } },
      fill("park", "park", C.grass),
      fill("grass", "landcover", C.grass, cls("grass")),
      fill("wood", "landcover", C.wood, cls("wood")),
      fill("pitch", "landuse", C.wood, cls("pitch", "cemetery"), 0.55),
      { ...fill("water", "water", C.water), paint: { "fill-color": C.water, "fill-outline-color": C.shore } } as LayerSpecification,
      line("waterway", "waterway", cls("river", "canal"), C.water, ramp(11, 2, 16, 14)),
      line("road-minor-c", "transportation", MINOR, C.casing, roadWidth(0.62), { minzoom: 13.2 }),
      line("road-second-c", "transportation", SECOND, C.casing, roadWidth(1.22)),
      line("road-major-c", "transportation", MAJOR, C.majorCasing, roadWidth(1.62)),
      line("road-minor", "transportation", MINOR, C.road, roadWidth(0.46), { minzoom: 12 }),
      line("road-second", "transportation", SECOND, C.road, roadWidth(1)),
      line("road-major", "transportation", MAJOR, C.major, roadWidth(1.36)),
      line("rail", "transportation", cls("rail", "transit"), C.rail, 1.6, { minzoom: 12, dash: [3, 2] }),
      // l'ombra degli edifici: una copia spostata, che cresce avvicinandosi
      {
        id: "road-buildings-shade",
        type: "fill",
        source: SRC,
        "source-layer": "building",
        minzoom: 13.6,
        paint: {
          "fill-color": C.shade,
          "fill-opacity": ramp(13.6, 0, 14.6, relief ? 0.17 : 0.1),
          "fill-translate": relief
            ? ["interpolate", ["linear"], ["zoom"], 14, ["literal", [2, 2]], 17, ["literal", [13, 11]]]
            : [1.5, 2],
        },
      },
      relief
        ? BUILDINGS_3D
        : ({
            ...fill("road-buildings", "building", C.building),
            minzoom: 13.4,
            paint: { "fill-color": C.building, "fill-opacity": ramp(13.4, 0, 14.6, 1) },
          } as LayerSpecification),
      ...NAMES.map(nameLayer),
    ],
  };
}

/** Nomi delle vie: solo da vicino, oppure sempre (nell'editor si sceglie la strada). */
export function setStreetNames(map: MlMap, mode: "near" | "always") {
  for (const n of NAMES) if (map.getLayer(n.id)) map.setLayerZoomRange(n.id, n[mode], 24);
}

/* ── alberelli ─────────────────────────────────────────────────────────── */

function treeImage(): ImageData | null {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 72;
  const x = c.getContext("2d");
  if (!x) return null;
  x.fillStyle = "rgba(84,70,24,.22)";
  x.beginPath();
  x.ellipse(37, 62, 19, 7, 0, 0, 7);
  x.fill();
  x.fillStyle = "#A98253";
  x.fillRect(29, 46, 6, 16);
  const g = x.createRadialGradient(24, 18, 3, 32, 28, 27);
  g.addColorStop(0, "#C3E48F");
  g.addColorStop(0.55, "#8CC461");
  g.addColorStop(1, "#639E43");
  x.fillStyle = g;
  x.beginPath();
  x.arc(32, 28, 22, 0, 7);
  x.fill();
  return x.getImageData(0, 0, 64, 72);
}

const inside = (p: [number, number], poly: number[][][]) => {
  let r = false;
  for (const ring of poly)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i];
      const b = ring[j];
      if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) r = !r;
    }
  return r;
};
/** Caso ripetibile: lo stesso albero sta sempre nello stesso posto. */
const rnd = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5;
  return s - Math.floor(s);
};
const MAX_TREES = 700;

type Trees = GeoJSON.FeatureCollection<GeoJSON.Point, { s: number }>;

function plantTrees(map: MlMap): Trees {
  const out: Trees["features"] = [];
  const z = map.getZoom();
  if (z < 11.6) return { type: "FeatureCollection", features: out };
  const step = z > 15.4 ? 0.00042 : z > 14 ? 0.0009 : z > 13 ? 0.0022 : 0.0042;
  const b = map.getBounds();
  const seen = new Set<string>();
  for (const layer of ["park", "landcover"]) {
    const found = map.querySourceFeatures(SRC, { sourceLayer: layer, ...(layer === "park" ? {} : { filter: cls("grass", "wood") }) });
    for (const f of found) {
      const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [];
      for (const poly of polys) {
        if (!poly[0]?.[0]) continue;
        let [x0, x1, y0, y1] = [180, -180, 90, -90];
        for (const p of poly[0]) {
          x0 = Math.min(x0, p[0]);
          x1 = Math.max(x1, p[0]);
          y0 = Math.min(y0, p[1]);
          y1 = Math.max(y1, p[1]);
        }
        x0 = Math.max(x0, b.getWest());
        x1 = Math.min(x1, b.getEast());
        y0 = Math.max(y0, b.getSouth());
        y1 = Math.min(y1, b.getNorth());
        for (let i = Math.floor(x0 / step); i * step < x1; i++)
          for (let j = Math.floor(y0 / step / 0.7); j * step * 0.7 < y1; j++) {
            const k = `${i}_${j}`;
            if (seen.has(k) || rnd(i, j) > 0.5) continue;
            const at: [number, number] = [(i + rnd(j, i)) * step, (j + rnd(i + 9, j)) * step * 0.7];
            if (!inside(at, poly)) continue;
            seen.add(k);
            out.push({ type: "Feature", properties: { s: 0.7 + rnd(i, j + 3) * 0.6 }, geometry: { type: "Point", coordinates: at } });
            if (out.length >= MAX_TREES) return { type: "FeatureCollection", features: out };
          }
      }
    }
  }
  return { type: "FeatureCollection", features: out };
}

/** Alberelli nei parchi in vista: si ripiantano a mappa ferma, mai durante un movimento. */
export function addRelief(map: MlMap) {
  const img = treeImage();
  if (!img) return;
  map.addImage("road-tree", img, { pixelRatio: 2 });
  map.addSource(TREES, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer({
    id: TREES,
    type: "symbol",
    source: TREES,
    layout: {
      "icon-image": "road-tree",
      "icon-anchor": "bottom",
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "symbol-z-order": "viewport-y",
      "icon-size": [
        "interpolate",
        ["linear"],
        ["zoom"],
        11.6,
        ["*", 0.26, ["get", "s"]],
        14,
        ["*", 0.42, ["get", "s"]],
        16.5,
        ["*", 0.95, ["get", "s"]],
      ],
    },
  });
  let last = "";
  map.on("idle", () => {
    const c = map.getCenter();
    const key = [map.getZoom().toFixed(1), c.lng.toFixed(3), c.lat.toFixed(3), map.getContainer().clientWidth].join();
    if (key === last) return;
    last = key;
    (map.getSource(TREES) as GeoJSONSource | undefined)?.setData(plantTrees(map));
  });
}

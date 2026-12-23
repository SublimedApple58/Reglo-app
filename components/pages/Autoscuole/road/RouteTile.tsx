import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * La miniatura di un percorso Road, IDENTICA a quella dell'app dell'allievo
 * (`RouteTile` + `MiniMapBackdrop` di reglo-mobile, Tiziano 13/12/2026): una
 * mappa minimale inventata, chiarissima, e sopra il tracciato nero col bordo
 * bianco e i due capi lime. Mai mappe vere né snapshot nelle liste: è un SVG,
 * si disegna subito. Le misure sono quelle del mobile su un lato di 64 e
 * crescono in proporzione (`k`).
 */

const MAP = { bg: "#F7F7F4", casing: "#E7E6E0", road: "#FFFFFF", park: "#E2F0D6", water: "#DCEFEC" };
const MAJOR = "M-6 48C18 42 40 30 70 20";
const MINORS = "M20 -6C22 20 25 44 28 70M-6 14C20 12 44 8 70 4";
const FLIP = [undefined, "translate(64 0) scale(-1 1)", "translate(0 64) scale(1 -1)"];

type Track = Array<[number, number]>;

/** Proiezione piana dentro `w × h`; ogni tratto (uscita di gruppo) riparte staccato. */
function project(parts: Track[], w: number, h: number, pad: number) {
  const lat0 = (parts[0][0][0] * Math.PI) / 180;
  const xy = parts.map((pts) => {
    const step = Math.max(1, Math.floor(pts.length / 80));
    return pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map(([lat, lng]) => [lng * Math.cos(lat0), -lat] as const);
  });
  const all = xy.flat();
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const rw = Math.max(...xs) - minX || 1e-6;
  const rh = Math.max(...ys) - minY || 1e-6;
  const k = Math.min((w - pad * 2) / rw, (h - pad * 2) / rh);
  const ox = (w - rw * k) / 2;
  const oy = (h - rh * k) / 2;
  const out = xy.map((pts) => pts.map(([x, y]) => [ox + (x - minX) * k, oy + (y - minY) * k] as const));
  const last = out[out.length - 1];
  return {
    d: out.map((pts) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("")).join(""),
    start: out[0][0],
    end: last[last.length - 1],
  };
}

export const hasRoute = (track?: Track | null) => Boolean(track && track.length >= 2);

export const RouteTile = React.memo(function RouteTile({
  track,
  parts,
  width = 64,
  height = width,
  fluid,
  foot = 0,
  className,
}: {
  track: Track;
  /** Uscita di gruppo: i tratti dell'allievo, staccati. */
  parts?: Track[];
  width?: number;
  height?: number;
  /** Riempie la cornice che la contiene (copertina della guida aperta). */
  fluid?: boolean;
  /** Spazio libero in basso (la CTA della copertina non copre mai il percorso). */
  foot?: number;
  className?: string;
}) {
  // nella copertina i tratti crescono meno del riquadro, come sul mobile
  const k = fluid ? 1.7 : width / 64;
  const segs = React.useMemo(() => {
    const good = (parts ?? []).filter((p) => p.length >= 2);
    return good.length ? good : [track];
  }, [parts, track]);
  const r = React.useMemo(() => (hasRoute(track) ? project(segs, width, height - foot, 12 * k) : null), [segs, track, width, height, foot, k]);
  if (!r) return null;
  const seed = Math.abs(Math.round(track[0][0] * 1e4) + Math.round(track[0][1] * 1e4)) % 3;
  const side = Math.max(width, height);
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={fluid ? "100%" : width}
      height={fluid ? "100%" : height}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
      data-testid="route-tile"
      className={cn("block shrink-0 overflow-hidden rounded-[12px]", className)}
    >
      <rect width={width} height={height} fill={MAP.bg} />
      <g transform={`translate(${(width - side) / 2} ${(height - side) / 2}) scale(${side / 64})`}>
        <g transform={FLIP[seed]}>
          <ellipse cx={50} cy={34} rx={11} ry={8} fill={MAP.park} />
          <path d="M-2 66C6 58 16 57 24 66Z" fill={MAP.water} />
          <path d={MINORS} stroke={MAP.casing} strokeWidth={2.6} fill="none" strokeLinecap="round" />
          <path d={MINORS} stroke={MAP.road} strokeWidth={1.4} fill="none" strokeLinecap="round" />
          <path d={MAJOR} stroke={MAP.casing} strokeWidth={6.4} fill="none" strokeLinecap="round" />
          <path d={MAJOR} stroke={MAP.road} strokeWidth={5} fill="none" strokeLinecap="round" />
        </g>
      </g>
      <path d={r.d} stroke="#FFFFFF" strokeWidth={7 * k} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d={r.d} stroke="#222222" strokeWidth={3 * k} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {/* capi lime con l'anello bianco: il lime non tocca mai il nero */}
      <circle cx={r.start[0]} cy={r.start[1]} r={5 * k} fill="var(--brand-edge)" stroke="#FFFFFF" strokeWidth={2 * k} />
      <circle cx={r.end[0]} cy={r.end[1]} r={5.5 * k} fill="var(--brand)" stroke="#FFFFFF" strokeWidth={2 * k} />
    </svg>
  );
});

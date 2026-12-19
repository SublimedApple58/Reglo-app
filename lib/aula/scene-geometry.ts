/**
 * REG-978 piano 006, fase 4 — geometria delle scene degli incroci.
 *
 * Un incrocio è fatto di bracci (angolo in gradi, 0 = destra, 90 = alto) che
 * partono dal centro del quadro 1000×1000. Da braccio di arrivo e braccio di
 * uscita si calcola il tracciato di ogni veicolo, sulla corsia di destra
 * (guida a destra): tratto diritto fino alla linea d'arresto, curva dentro
 * l'incrocio, tratto diritto fino fuori dal quadro. Funzioni pure: niente DOM.
 */

export type Pt = { x: number; y: number };

export type Arm = {
  /** Direzione del braccio dal centro, in gradi (0 = destra, 90 = alto). */
  at: number;
  /** Mezza larghezza della carreggiata. */
  half?: number;
  /** Dare precedenza per chi arriva da questo braccio (triangoli a terra e segnale). */
  give?: boolean;
  /** Spartitraffico al centro della carreggiata. */
  median?: boolean;
};

export const C: Pt = { x: 500, y: 500 };
export const HALF = 120;
/** Mezza larghezza dello spartitraffico. */
export const MEDIAN = 14;
/** Fin dove arrivano i bracci (oltre il bordo del quadro anche in diagonale). */
export const FAR = 760;

const rad = (deg: number) => (deg * Math.PI) / 180;
/** Versore del braccio in coordinate dello schermo (y verso il basso). */
export const unit = (deg: number): Pt => ({ x: Math.cos(rad(deg)), y: -Math.sin(rad(deg)) });
const add = (a: Pt, b: Pt, k = 1): Pt => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
/** La destra di chi va in direzione h (schermo, y in basso). */
const rightOf = (h: Pt): Pt => ({ x: -h.y, y: h.x });
const norm = (deg: number) => ((deg % 360) + 360) % 360;

export const armHalf = (a: Arm) => a.half ?? HALF;
/** Corsia di default: a metà della mezza carreggiata (oltre lo spartitraffico se c'è). */
export const laneOf = (a: Arm) => {
  const h = armHalf(a);
  const m = a.median ? MEDIAN : 0;
  return m + (h - m) / 2;
};

/** Bracci ordinati per angolo, con i vicini. */
function neighbours(arms: Arm[], i: number) {
  const sorted = [...arms].sort((p, q) => norm(p.at) - norm(q.at));
  const k = sorted.indexOf(arms[i]);
  return { prev: sorted[(k - 1 + sorted.length) % sorted.length], next: sorted[(k + 1) % sorted.length] };
}

/**
 * Distanza dal centro a cui il braccio esce dall'incrocio: dove il suo bordo
 * incontra quello del braccio vicino. Con bracci a 90° è la mezza larghezza.
 */
export function armCore(arms: Arm[], i: number, min = 0): number {
  const a = arms[i];
  const hi = armHalf(a);
  let core = Math.max(min, hi);
  if (arms.length < 2) return core;
  const { prev, next } = neighbours(arms, i);
  for (const b of [prev, next]) {
    if (b === a) continue;
    const delta = rad(Math.min(norm(b.at - a.at), norm(a.at - b.at)));
    if (delta >= rad(150) || delta <= 0) continue;
    const d = (armHalf(b) + hi * Math.cos(delta)) / Math.sin(delta);
    core = Math.max(core, d);
  }
  return core;
}

/** Il poligono dell'area dell'incrocio (unisce i bordi dei bracci). */
export function corePolygon(arms: Arm[], min = 0): Pt[] {
  const order = arms.map((a, i) => ({ a, i })).sort((p, q) => norm(p.a.at) - norm(q.a.at));
  const pts: Pt[] = [];
  for (const { a, i } of order) {
    const u = unit(a.at);
    const r = armCore(arms, i, min);
    const left = rightOf(u); // in senso antiorario si incontra prima il bordo in senso orario
    pts.push(add(add(C, u, r), left, armHalf(a)));
    pts.push(add(add(C, u, r), left, -armHalf(a)));
  }
  return pts;
}

/** Il rettangolo di un braccio, dal suo bordo d'incrocio fino fuori dal quadro. */
export function armRect(arms: Arm[], i: number, min = 0): Pt[] {
  const a = arms[i];
  const u = unit(a.at);
  const n = rightOf(u);
  const h = armHalf(a);
  const r0 = Math.max(0, armCore(arms, i, min) - 2);
  const p0 = add(C, u, r0);
  const p1 = add(C, u, FAR);
  return [add(p0, n, h), add(p1, n, h), add(p1, n, -h), add(p0, n, -h)];
}

export const polyD = (pts: Pt[]) => `M${pts.map((p) => `${r1(p.x)} ${r1(p.y)}`).join(" L")} Z`;
const r1 = (v: number) => Math.round(v * 10) / 10;
const ptS = (p: Pt) => `${r1(p.x)} ${r1(p.y)}`;

export type RouteInput = {
  arms: Arm[];
  from: number;
  to: number;
  /** Corsia d'ingresso (distanza dall'asse); assente = quella del braccio. */
  lane?: number;
  /** Corsia d'uscita; assente = stessa corsia se va diritto, altrimenti quella del braccio. */
  laneOut?: number;
  /** Mezza lunghezza del veicolo: chi è lungo aspetta più indietro. */
  halfLen?: number;
  /** Distanza in più dalla linea d'arresto (secondo della fila). */
  back?: number;
  /** Area minima dell'incrocio. */
  min?: number;
  /** Dove si ferma «al centro», in frazione della curva (0,5 = a metà). */
  waitAt?: number;
};

export type Route = {
  d: string;
  /** Lunghezza lungo il tracciato fino al centro della curva (dove si ferma chi svolta a sinistra). */
  center: number;
  /** Lunghezza fino alla linea d'arresto (il muso ci arriva). */
  stopLine: number;
  turn: "straight" | "right" | "left";
};

const findArm = (arms: Arm[], at: number) => {
  const i = arms.findIndex((a) => norm(a.at) === norm(at));
  if (i < 0) throw new Error(`SCENE_ARM_MISSING ${at}`);
  return i;
};

const cubicAt = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt => {
  const m = 1 - t;
  return {
    x: m * m * m * p0.x + 3 * m * m * t * p1.x + 3 * m * t * t * p2.x + t * t * t * p3.x,
    y: m * m * m * p0.y + 3 * m * m * t * p1.y + 3 * m * t * t * p2.y + t * t * t * p3.y,
  };
};
const cubicLen = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, t1: number) => {
  let len = 0;
  let prev = p0;
  const n = 60;
  for (let k = 1; k <= n; k++) {
    const q = cubicAt(p0, p1, p2, p3, (t1 * k) / n);
    len += dist(prev, q);
    prev = q;
  }
  return len;
};

/**
 * Il tracciato di un veicolo da un braccio all'altro: diritto fino alla linea
 * d'arresto, poi un arco di cerchio tangente alla corsia d'uscita (come una
 * curva vera), poi diritto fuori dal quadro. Chi svolta a destra resta
 * stretto sul margine; chi svolta a sinistra fa la curva larga e passa vicino
 * al centro (CdS art. 154 c. 3). Se ingresso e uscita sono paralleli (diritto
 * con cambio di corsia) si usa una curva morbida.
 */
export function route(r: RouteInput): Route {
  const ia = findArm(r.arms, r.from);
  const ib = findArm(r.arms, r.to);
  const A = r.arms[ia];
  const B = r.arms[ib];
  const hIn = { x: -unit(A.at).x, y: -unit(A.at).y };
  const hOut = unit(B.at);
  const cross = hIn.x * hOut.y - hIn.y * hOut.x; // > 0 = a destra (y in basso)
  const dot = hIn.x * hOut.x + hIn.y * hOut.y;
  const turn: Route["turn"] = dot > Math.cos(rad(35)) ? "straight" : cross > 0 ? "right" : "left";
  const laneIn = r.lane ?? laneOf(A);
  const laneOut = r.laneOut ?? (turn === "straight" && r.lane !== undefined ? r.lane : laneOf(B));
  const coreA = armCore(r.arms, ia, r.min);
  const coreB = armCore(r.arms, ib, r.min);
  const halfLen = r.halfLen ?? 40;
  const wait = coreA + 26 + halfLen + (r.back ?? 0);

  const start = add(add(C, unit(A.at), wait), rightOf(hIn), laneIn);
  const p0 = add(add(C, unit(A.at), coreA), rightOf(hIn), laneIn);
  const p3 = add(add(C, unit(B.at), coreB), rightOf(hOut), laneOut);
  const end = add(add(C, unit(B.at), FAR), rightOf(hOut), laneOut);
  const lead = dist(start, p0);
  const frac = r.waitAt ?? 0.5;

  // Incrocio delle due rette: p0 + s·hIn = p3 − t·hOut, cioè s·hIn + t·hOut = p3 − p0.
  const det = hIn.x * hOut.y - hIn.y * hOut.x;
  const dx = p3.x - p0.x;
  const dy = p3.y - p0.y;
  const s = det ? (dx * hOut.y - dy * hOut.x) / det : -1;
  const t = det ? (hIn.x * dy - hIn.y * dx) / det : -1;
  if (Math.abs(cross) > 0.05 && s > 0 && t > 0) {
    const theta = Math.acos(Math.max(-1, Math.min(1, dot)));
    const legs = Math.min(s, t);
    const radius = legs / Math.tan(theta / 2);
    const x = add(p0, hIn, s);
    const t1 = add(x, hIn, -legs);
    const t2 = add(x, hOut, legs);
    const sweep = cross > 0 ? 1 : 0;
    const R = r1(radius);
    const d = `M${ptS(start)} L${ptS(p0)} L${ptS(t1)} A${R} ${R} 0 0 ${sweep} ${ptS(t2)} L${ptS(p3)} L${ptS(end)}`;
    const toArc = lead + dist(p0, t1);
    return { d, center: toArc + radius * theta * frac, stopLine: Math.max(0, lead - halfLen - 4), turn };
  }
  const span = dist(p0, p3);
  const k = span * 0.5;
  const p1 = add(p0, hIn, k);
  const p2 = add(p3, hOut, -k);
  const d = `M${ptS(start)} L${ptS(p0)} C${ptS(p1)} ${ptS(p2)} ${ptS(p3)} L${ptS(end)}`;
  return {
    d,
    center: lead + cubicLen(p0, p1, p2, p3, frac),
    stopLine: Math.max(0, lead - halfLen - 4),
    turn,
  };
}

/** Il tracciato completo dei binari di un tram (da fuori quadro a fuori quadro). */
export function rails(r: RouteInput): string {
  const ia = findArm(r.arms, r.from);
  const A = r.arms[ia];
  const hIn = { x: -unit(A.at).x, y: -unit(A.at).y };
  const laneIn = r.lane ?? laneOf(A);
  const far = add(add(C, unit(A.at), FAR), rightOf(hIn), laneIn);
  const full = route(r).d;
  return full.replace(/^M[^L]+L/, `M${ptS(far)} L`);
}

/** Il punto e la direzione a una certa distanza lungo il braccio (per segnali e linee d'arresto). */
export function armFrame(arms: Arm[], i: number, min = 0) {
  const a = arms[i];
  const u = unit(a.at);
  const hIn = { x: -u.x, y: -u.y };
  return { u, side: rightOf(hIn), core: armCore(arms, i, min), half: armHalf(a), median: a.median ? MEDIAN : 0 };
}

/**
 * Segnali «Dare precedenza» accanto ai bracci con `give`: dove stanno e come
 * sono girati. Il triangolo rovesciato ha la punta verso chi arriva (fuori
 * dall'incrocio), come nelle figure del ministero (piano 009, fase 3).
 */
export function giveSigns(arms: Arm[], min = 0): Array<{ i: number; pt: Pt; deg: number }> {
  return arms.flatMap((arm, i) => {
    if (!arm.give) return [];
    const f = armFrame(arms, i, min);
    const r = f.core + 10 + 54;
    const s = f.half + 36;
    const pt = { x: C.x + f.u.x * r + f.side.x * s, y: C.y + f.u.y * r + f.side.y * s };
    // La punta del disegno (asse +y) va lungo il braccio, verso l'esterno.
    const deg = (Math.atan2(f.u.y, f.u.x) * 180) / Math.PI - 90;
    return [{ i, pt, deg }];
  });
}

export type FigureSpot = "tl" | "tr" | "bl" | "br" | "t" | "b" | "l" | "r";

/** Il riquadro della figura nel quadro 1000×1000 (30% del lato, a 3,5% dal bordo). */
const SPOT_BOX: Record<FigureSpot, [number, number, number, number]> = {
  tl: [35, 35, 335, 335],
  tr: [665, 35, 965, 335],
  bl: [35, 665, 335, 965],
  br: [665, 665, 965, 965],
  t: [350, 35, 650, 335],
  b: [350, 665, 650, 965],
  l: [35, 350, 335, 650],
  r: [665, 350, 965, 650],
};
/** Il riquadro della figura coprirebbe uno di questi punti (con un margine)? */
const covers = (spot: FigureSpot, pts: Pt[], m = 34) => {
  const [x0, y0, x1, y1] = SPOT_BOX[spot];
  return pts.some((p) => p.x > x0 - m && p.x < x1 + m && p.y > y0 - m && p.y < y1 + m);
};

/**
 * Dove mettere la figura del quiz: l'angolo del quadro più lontano dai bracci;
 * se tutti gli angoli sono occupati da una strada, il centro di un lato.
 */
export function emptyCorner(arms: Arm[], avoid: Pt[] = []): FigureSpot {
  const free = emptyCornerAmong(arms, avoid);
  return free ?? emptyCornerAmong(arms, []) ?? "br";
}
/** Come `emptyCorner`, scartando i posti dove la figura coprirebbe un punto da lasciare in vista (i segnali). */
function emptyCornerAmong(arms: Arm[], avoid: Pt[]): FigureSpot | null {
  const gapAt = (at: number) => Math.min(...arms.map((a) => Math.min(norm(a.at - at), norm(at - a.at))));
  const corners: Array<[FigureSpot, number]> = [
    ["br", 315],
    ["tr", 45],
    ["tl", 135],
    ["bl", 225],
  ];
  const okCorners = corners.filter((k) => !covers(k[0], avoid));
  let best = okCorners[0] ?? null;
  for (const k of okCorners) if (gapAt(k[1]) > gapAt(best![1]) + 0.5) best = k;
  if (best && gapAt(best[1]) >= 40) return best[0];
  const sides: Array<[FigureSpot, number]> = (
    [
      ["b", 270],
      ["r", 0],
      ["t", 90],
      ["l", 180],
    ] as Array<[FigureSpot, number]>
  ).filter((k) => !covers(k[0], avoid));
  let side = sides[0] ?? null;
  for (const k of sides) if (gapAt(k[1]) > gapAt(side![1]) + 0.5) side = k;
  if (!best) return side ? side[0] : null;
  if (!side) return best[0];
  return gapAt(side[1]) > gapAt(best[1]) ? side[0] : best[0];
}

/**
 * Campiona un tracciato SVG (M, L, A, C, Q assoluti, come quelli delle scene)
 * in punti con la lunghezza percorsa. Serve ai test (nessuno scontro).
 */
export function samplePath(d: string, step = 4): Array<Pt & { len: number }> {
  const tokens = d.match(/[MLACQ]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const out: Array<Pt & { len: number }> = [];
  let i = 0;
  let cur: Pt = { x: 0, y: 0 };
  let len = 0;
  const num = () => Number(tokens[i++]);
  const push = (p: Pt) => {
    if (out.length) len += dist(out[out.length - 1], p);
    out.push({ ...p, len });
  };
  const seg = (f: (t: number) => Pt, approx: number) => {
    const n = Math.max(2, Math.ceil(approx / step));
    for (let k = 1; k <= n; k++) push(f(k / n));
  };
  while (i < tokens.length) {
    const cmd = tokens[i++];
    if (cmd === "M") {
      cur = { x: num(), y: num() };
      push(cur);
    } else if (cmd === "L") {
      const p = { x: num(), y: num() };
      const a0 = cur;
      seg((t) => ({ x: a0.x + (p.x - a0.x) * t, y: a0.y + (p.y - a0.y) * t }), dist(a0, p));
      cur = p;
    } else if (cmd === "C") {
      const p1 = { x: num(), y: num() };
      const p2 = { x: num(), y: num() };
      const p3 = { x: num(), y: num() };
      const a0 = cur;
      seg((t) => cubicAt(a0, p1, p2, p3, t), dist(a0, p1) + dist(p1, p2) + dist(p2, p3));
      cur = p3;
    } else if (cmd === "Q") {
      const q = { x: num(), y: num() };
      const p = { x: num(), y: num() };
      const a0 = cur;
      seg(
        (t) => ({
          x: (1 - t) * (1 - t) * a0.x + 2 * (1 - t) * t * q.x + t * t * p.x,
          y: (1 - t) * (1 - t) * a0.y + 2 * (1 - t) * t * q.y + t * t * p.y,
        }),
        dist(a0, q) + dist(q, p),
      );
      cur = p;
    } else if (cmd === "A") {
      const rx = num();
      num(); // ry uguale a rx nelle scene
      num(); // rotazione
      const large = num();
      const sweep = num();
      const p = { x: num(), y: num() };
      // Centro dall'arco per estremi (SVG 1.1, F.6.5), cerchio.
      const a0 = cur;
      const mx = (a0.x - p.x) / 2;
      const my = (a0.y - p.y) / 2;
      const r = Math.max(rx, Math.hypot(mx, my));
      const k = Math.sqrt(Math.max(0, (r * r - mx * mx - my * my) / (mx * mx + my * my))) * (large === sweep ? -1 : 1);
      const cx = k * my + (a0.x + p.x) / 2;
      const cy = -k * mx + (a0.y + p.y) / 2;
      const t0 = Math.atan2(a0.y - cy, a0.x - cx);
      let dt = Math.atan2(p.y - cy, p.x - cx) - t0;
      if (sweep && dt < 0) dt += 2 * Math.PI;
      if (!sweep && dt > 0) dt -= 2 * Math.PI;
      seg((t) => ({ x: cx + r * Math.cos(t0 + dt * t), y: cy + r * Math.sin(t0 + dt * t) }), Math.abs(dt) * r);
      cur = p;
    }
  }
  return out;
}

/** Il punto a una certa lunghezza lungo un tracciato campionato. */
export function pointAt(samples: Array<Pt & { len: number }>, l: number): Pt {
  if (l <= 0) return samples[0];
  for (let k = 1; k < samples.length; k++) {
    if (samples[k].len >= l) {
      const a = samples[k - 1];
      const b = samples[k];
      const f = (l - a.len) / (b.len - a.len || 1);
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
  }
  return samples[samples.length - 1];
}

/**
 * Piano 009, fase 1 — dove sta ogni veicolo di una scena, passo per passo.
 *
 * I tracciati delle scene partono e finiscono fuori dal quadro (il veicolo
 * arriva da lontano e se ne va). Prima i veicoli stavano ai due capi: prima di
 * «Avanti» la tavola era vuota e alla fine dei passi tutti erano usciti. Qui
 * ogni posizione viene tenuta nel tratto in cui il veicolo sta TUTTO dentro la
 * tavola: fermo al bordo d'ingresso prima di partire, fermo al bordo d'uscita
 * alla fine. Due regole evitano le sovrapposizioni:
 *  - chi aspetta all'ingresso sullo stesso punto di un altro si mette in coda
 *    dietro di lui; se in coda non starebbe tutto dentro, resta fuori quadro
 *    ed entra al suo passo;
 *  - chi è fermo all'uscita e viene raggiunto da un altro veicolo esce dal
 *    quadro in quel passo, insieme a chi arriva (movimento morbido).
 * Il treno resta come prima: fermo a metà tavola coprirebbe il passaggio a
 * livello.
 *
 * Funzioni pure: la geometria arriva da fuori (`pointAt`), così si testano
 * senza DOM.
 */

import { stepCars, VEHICLE, type Scene, type SceneCar } from "@/lib/aula/scenes";

export type Pt = { x: number; y: number };
export type Geometry = {
  /** Lunghezza del tracciato. */
  length: (id: string) => number;
  /** Punto del tracciato a quella lunghezza. */
  pointAt: (id: string, l: number) => Pt;
};

/** Margine dal bordo del quadro (unità SVG su 1000). */
const EDGE = 10;
/** Passo di campionamento dei tracciati. */
const SAMPLE = 4;

/** Veicoli che non si tengono dentro la tavola. */
const FREE = new Set(["train"]);

export type Span = { from: number; to: number };

const inside = (p: Pt, m: number) => p.x >= m && p.x <= 1000 - m && p.y >= m && p.y <= 1000 - m;

/**
 * Il tratto del tracciato in cui il veicolo sta tutto dentro il quadro. Se il
 * tracciato comincia (o finisce) già dentro, quel capo resta com'è. Senza un
 * tratto interno: tutto il tracciato (come prima).
 */
export function insideSpan(car: SceneCar, g: Geometry): Span {
  const L = g.length(car.id);
  if (!L || FREE.has(car.kind)) return { from: 0, to: L };
  const m = VEHICLE[car.kind].len / 2 + EDGE;
  const inAt = (l: number) => inside(g.pointAt(car.id, l), m);
  let from = -1;
  let to = -1;
  for (let l = 0; l <= L; l += SAMPLE) {
    if (inAt(l)) {
      if (from < 0) from = l;
      to = l;
    }
  }
  if (inAt(L)) to = L;
  if (from < 0) return { from: 0, to: L };
  return { from: inAt(0) ? 0 : from, to: inAt(L) ? L : to };
}

/** Rettangolo del veicolo (centro, direzione, mezze misure) per le sovrapposizioni. */
type Box = { c: Pt; ux: number; uy: number; hl: number; hw: number };
function boxAt(car: SceneCar, l: number, g: Geometry): Box {
  const L = g.length(car.id);
  const p = g.pointAt(car.id, l);
  const q = l + 1 <= L ? g.pointAt(car.id, l + 1) : p;
  const b = l + 1 <= L ? p : g.pointAt(car.id, Math.max(0, l - 1));
  let dx = q.x - b.x;
  let dy = q.y - b.y;
  const n = Math.hypot(dx, dy) || 1;
  dx /= n;
  dy /= n;
  // Un filo più piccoli del disegno: due veicoli che si sfiorano non contano.
  return { c: p, ux: dx, uy: dy, hl: (VEHICLE[car.kind].len / 2) * 0.92, hw: (VEHICLE[car.kind].wid / 2) * 0.92 };
}
/** Due rettangoli orientati si toccano? (assi separatori) */
function overlap(a: Box, b: Box): boolean {
  const axes = [
    [a.ux, a.uy],
    [-a.uy, a.ux],
    [b.ux, b.uy],
    [-b.uy, b.ux],
  ];
  const dx = b.c.x - a.c.x;
  const dy = b.c.y - a.c.y;
  for (const [x, y] of axes) {
    const ra = a.hl * Math.abs(a.ux * x + a.uy * y) + a.hw * Math.abs(-a.uy * x + a.ux * y);
    const rb = b.hl * Math.abs(b.ux * x + b.uy * y) + b.hw * Math.abs(-b.uy * x + b.ux * y);
    if (Math.abs(dx * x + dy * y) > ra + rb) return false;
  }
  return true;
}

/** Dove si ferma un veicolo in un passo, sul tracciato intero (come lo scrive la scena). */
function rawStop(car: SceneCar, stop: number | "center" | "stop" | undefined, L: number) {
  if (stop === undefined) return L;
  if (stop === "center") return car.center ?? L / 2;
  if (stop === "stop") return car.stopLine ?? 0;
  return stop;
}

/**
 * Le posizioni di tutti i veicoli dopo 0, 1, … n passi (lunghezza lungo il
 * tracciato). `goals[n][id]` è dove sta il veicolo a scena ferma dopo n passi.
 */
export function sceneGoals(scene: Scene, g: Geometry): Record<string, number>[] {
  const spans: Record<string, Span> = {};
  for (const c of scene.cars) spans[c.id] = insideSpan(c, g);
  const clamp = (id: string, l: number) => Math.min(spans[id].to, Math.max(spans[id].from, l));
  const byId = new Map(scene.cars.map((c) => [c.id, c]));

  // Passo 0: tutti al bordo d'ingresso; chi tocca uno già messo si mette in coda.
  const start: Record<string, number> = {};
  const placed: string[] = [];
  for (const c of scene.cars) {
    let l = clamp(c.id, 0);
    if (!FREE.has(c.kind) && spans[c.id].from > 0) {
      const hits = () => placed.some((o) => overlap(boxAt(c, l, g), boxAt(byId.get(o)!, start[o], g)));
      while (l > 0 && hits()) l = Math.max(0, l - SAMPLE);
      // In coda ma non tutto dentro: resta fuori quadro ed entra al suo passo (mai mezzo tagliato dal bordo).
      if (l < spans[c.id].from) l = 0;
    }
    start[c.id] = l;
    placed.push(c.id);
  }

  const goals: Record<string, number>[] = [start];
  /** Chi è stato spinto fuori dal quadro: non rientra più. */
  const out = new Set<string>();
  let prev = start;
  scene.steps.forEach((s) => {
    const next = { ...prev };
    const movers = stepCars(s);
    for (const id of movers) {
      const car = byId.get(id);
      if (!car) continue;
      const stop = typeof s.stopAt === "object" ? s.stopAt[id] : s.stopAt;
      next[id] = clamp(id, rawStop(car, stop, g.length(id)));
      out.delete(id);
    }
    // Chi è fermo all'uscita e viene raggiunto da chi si è appena fermato lì esce dal quadro.
    for (const c of scene.cars) {
      if (movers.includes(c.id) || out.has(c.id) || FREE.has(c.kind)) continue;
      const atExit = next[c.id] >= spans[c.id].to - 0.5 && spans[c.id].to < g.length(c.id);
      if (!atExit) continue;
      const hit = movers.some((id) => {
        const m = byId.get(id);
        return m && !FREE.has(m.kind) && overlap(boxAt(c, next[c.id], g), boxAt(m, next[id], g));
      });
      if (hit) {
        next[c.id] = g.length(c.id);
        out.add(c.id);
      }
    }
    goals.push(next);
    prev = next;
  });
  return goals;
}

/** I veicoli che si muovono andando dal passo n-1 al passo n (chi parte e chi viene spinto fuori). */
export function moversAt(goals: Record<string, number>[], n: number): string[] {
  const a = goals[n - 1];
  const b = goals[n];
  if (!a || !b) return [];
  return Object.keys(b).filter((id) => Math.abs(b[id] - a[id]) > 0.5);
}

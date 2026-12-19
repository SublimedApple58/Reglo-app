"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  coverStep,
  sceneFor,
  stateAt,
  stepCars,
  VEHICLE,
  type Board,
  type PlanShape,
  type PlanZone,
  type RoadSign,
  type Scene,
  type SceneBeam,
  type SceneBlink,
  type SceneCar,
  type SceneColor,
  type SceneLabel,
  type SceneState,
  type SceneSmoke,
  type SceneWeather,
} from "@/lib/aula/scenes";
import { spreadPills } from "@/lib/aula/scene-pills";
import { armFrame, armRect, corePolygon, giveSigns, polyD, C, FAR, type Arm } from "@/lib/aula/scene-geometry";
import { sceneGoals, moversAt } from "@/lib/aula/scene-motion";
import { QuizFigure } from "@/components/sala-quiz/QuizFigure";
import { cx } from "@/components/sala-quiz/ui";
import a from "./aula.module.css";

/**
 * Animazione didattica (piano 006, aggiunta 6 e fase 4). I veicoli aspettano
 * con il loro tracciato tratteggiato; a ogni passo (clicker, freccia o clic)
 * parte solo il veicolo di turno, con un alone nella sua tinta, e accanto
 * compare il perché. Nessun rimbalzo: curva morbida, lenta apposta.
 */

/** Velocità in unità del disegno al ms, e limiti della durata di un passo. */
// Lente apposta (Tiziano, 17/12): l'insegnante commenta mentre la macchina attraversa.
const SPEED = 0.28;
const MIN_MS = 2500;
const MAX_MS = 3500;
/** Passo senza veicoli (barriere che si muovono): quanto dura. */
const STATE_MS = 2600;
/** Pausa tra l'arrivo di un veicolo e la partenza del successivo. */
const PAUSE_MS = 900;

const CAR_COLOR: Record<SceneColor, string> = {
  red: "var(--car-red)",
  blue: "var(--car-blue)",
  yellow: "var(--car-yellow)",
  green: "var(--car-green)",
  black: "var(--car-black)",
  white: "var(--car-white)",
};

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Inquadratura della miniatura quando la scena non ne sceglie una (piano 009):
 * un quadrato attorno al soggetto (chi si muove nel passo della miniatura,
 * altrimenti tutti i veicoli fermi), con aria intorno, mai più piccolo di 300
 * su 1000 e sempre dentro il quadro. Senza veicoli: la tavola intera.
 */
const AUTO_PAD = 100;
const AUTO_MIN = 300;
function autoCoverView(scene: Scene, step: number, at: Record<string, number>, els: Record<string, SVGPathElement | null>): string | null {
  // Il soggetto è chi si muove nel passo della miniatura; se è uscito o non c'è, tutti i veicoli in vista.
  const subject = step > 0 ? stepCars(scene.steps[step - 1]) : [];
  return framing(scene.cars.filter((c) => subject.includes(c.id)), at, els) ?? framing(scene.cars, at, els);
}
function framing(cars: SceneCar[], at: Record<string, number>, els: Record<string, SVGPathElement | null>): string | null {
  const pts: { x: number; y: number }[] = [];
  for (const c of cars) {
    const el = els[c.id];
    if (!el || c.kind === "train") continue;
    const L = el.getTotalLength();
    const l = Math.min(L, Math.max(0, at[c.id] ?? 0));
    const p = el.getPointAtLength(l);
    if (p.x < 0 || p.x > 1000 || p.y < 0 || p.y > 1000) continue;
    pts.push({ x: p.x, y: p.y });
  }
  if (!pts.length) return null;
  const x0 = Math.min(...pts.map((p) => p.x)) - AUTO_PAD;
  const x1 = Math.max(...pts.map((p) => p.x)) + AUTO_PAD;
  const y0 = Math.min(...pts.map((p) => p.y)) - AUTO_PAD;
  const y1 = Math.max(...pts.map((p) => p.y)) + AUTO_PAD;
  const side = Math.min(1000, Math.max(AUTO_MIN, x1 - x0, y1 - y0));
  const cx0 = Math.min(1000 - side, Math.max(0, (x0 + x1) / 2 - side / 2));
  const cy0 = Math.min(1000 - side, Math.max(0, (y0 + y1) / 2 - side / 2));
  return `${Math.round(cx0)} ${Math.round(cy0)} ${Math.round(side)} ${Math.round(side)}`;
}

// ── Il fondo ─────────────────────────────────────────────────────────────────

function Junction({ arms, min }: { arms: Arm[]; min?: number }) {
  const marks: ReactNode[] = [];
  arms.forEach((arm, i) => {
    const f = armFrame(arms, i, min);
    const at = (r: number, s: number) => ({ x: C.x + f.u.x * r + f.side.x * s, y: C.y + f.u.y * r + f.side.y * s });
    const seg = (p: { x: number; y: number }, q: { x: number; y: number }) => `M${p.x.toFixed(1)} ${p.y.toFixed(1)} L${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
    const r0 = f.core + 10;
    if (arm.median) {
      marks.push(<path key={`m${i}`} d={seg(at(r0 + 8, 0), at(FAR, 0))} className={a.sceneMedian} />);
    } else {
      marks.push(<path key={`d${i}`} d={seg(at(r0 + 30, 0), at(FAR, 0))} className={a.sceneDash} />);
    }
    if (arm.give) {
      // Triangoli bianchi a terra sulla metà di chi arriva, e il segnale accanto.
      const teeth: string[] = [];
      const from = f.median + 6;
      const n = Math.max(3, Math.round((f.half - from) / 26));
      const w = (f.half - from) / n;
      for (let k = 0; k < n; k++) {
        const s0 = from + k * w + 3;
        const s1 = from + (k + 1) * w - 3;
        const p = at(r0, s0);
        const q = at(r0, s1);
        const tip = at(r0 + 20, (s0 + s1) / 2);
        teeth.push(`M${p.x.toFixed(1)} ${p.y.toFixed(1)} L${q.x.toFixed(1)} ${q.y.toFixed(1)} L${tip.x.toFixed(1)} ${tip.y.toFixed(1)} Z`);
      }
      marks.push(<path key={`g${i}`} d={teeth.join(" ")} className={a.sceneTeeth} />);
      // Il triangolo rovesciato, con la punta verso chi arriva (piano 009: prima puntava verso l'incrocio).
      const { pt: sign, deg } = giveSigns(arms, min).find((g) => g.i === i)!;
      marks.push(
        <g key={`s${i}`} transform={`translate(${sign.x.toFixed(1)} ${sign.y.toFixed(1)}) rotate(${deg.toFixed(1)})`}>
          <path d="M-22 -14 L22 -14 L0 24 Z" className={a.sceneGive} />
        </g>,
      );
    } else {
      marks.push(<path key={`l${i}`} d={seg(at(r0, f.median + 4), at(r0, f.half - 6))} className={a.sceneStop} />);
    }
  });
  return (
    <>
      {arms.map((_, i) => (
        <path key={`r${i}`} d={polyD(armRect(arms, i, min))} className={a.sceneRoad} />
      ))}
      <path d={polyD(corePolygon(arms, min))} className={a.sceneRoad} />
      {marks}
    </>
  );
}

function LevelCrossing({ lights, barriers }: { lights: boolean; barriers: boolean }) {
  const sleepers = Array.from({ length: 26 }, (_, k) => 20 + k * 40);
  return (
    <>
      <rect x="380" y="0" width="240" height="1000" className={a.sceneRoad} />
      <path d="M500 0 V360 M500 540 V1000" className={a.sceneDash} />
      {sleepers.map((x) => (
        <rect key={x} x={x - 7} y="404" width="14" height="84" rx="2" className={a.sceneSleeper} />
      ))}
      <path d="M0 420 H1000 M0 472 H1000" className={a.sceneRail} />
      <path d="M504 600 H614 M386 300 H496" className={a.sceneStop} />
      {/* Barriere: perno sul bordo destro di ogni senso, si abbassano verso il centro. */}
      <g transform="translate(634 568)">
        <g className={cx(a.sceneBarrier, barriers && a.sceneBarrierDown)} style={{ ["--up" as string]: "90deg" }}>
          <rect x="-136" y="-7" width="136" height="14" rx="7" className={a.sceneBarrierBar} />
        </g>
        <circle r="10" className={a.scenePost} />
      </g>
      <g transform="translate(366 332) rotate(180)">
        <g className={cx(a.sceneBarrier, barriers && a.sceneBarrierDown)} style={{ ["--up" as string]: "90deg" }}>
          <rect x="-136" y="-7" width="136" height="14" rx="7" className={a.sceneBarrierBar} />
        </g>
        <circle r="10" className={a.scenePost} />
      </g>
      {/* La luce rossa fissa, a destra della strada prima dei binari. */}
      <g transform="translate(690 640)">
        <rect x="-24" y="-30" width="48" height="60" rx="10" className={a.sceneLightBox} />
        <circle r="15" className={cx(a.sceneLight, lights && a.sceneLightOn)} />
      </g>
    </>
  );
}

function Narrowing() {
  // Carreggiata di 240 che si stringe a 120 tra y = 380 e y = 620.
  const road = "M380 1000 L380 700 L440 620 L440 380 L380 300 L380 0 L620 0 L620 300 L560 380 L560 620 L620 700 L620 1000 Z";
  return (
    <>
      <path d={road} className={a.sceneRoad} />
      <path d="M500 0 V280 M500 720 V1000" className={a.sceneDash} />
      <path d="M380 700 L440 620 L440 380 L380 300 M620 700 L560 620 L560 380 L620 300" className={a.sceneEdge} />
    </>
  );
}

/** Strada urbana diritta con i marciapiedi (argomento 11). */
function Street() {
  return (
    <>
      <rect x="300" y="0" width="80" height="1000" className={a.sceneWalk} />
      <rect x="620" y="0" width="80" height="1000" className={a.sceneWalk} />
      <rect x="380" y="0" width="240" height="1000" className={a.sceneRoad} />
      <path d="M500 0 V1000" className={a.sceneDash} />
      <path d="M380 0 V1000 M620 0 V1000" className={a.sceneCurb} />
    </>
  );
}

function Roundabout() {
  return (
    <>
      <rect x="380" y="0" width="240" height="1000" className={a.sceneRoad} />
      <rect x="0" y="380" width="1000" height="240" className={a.sceneRoad} />
      <circle cx="500" cy="500" r="262" className={a.sceneRoad} />
      <circle cx="500" cy="500" r="122" className={a.sceneIsland} />
      <path d="M500 0 V230 M500 770 V1000 M0 500 H230 M770 500 H1000" className={a.sceneDash} />
    </>
  );
}

/** Auto vista di fronte, per i segnali (larga 24, centrata in cx). */
function SignCar({ cx, cls }: { cx: number; cls: string }) {
  return (
    <g transform={`translate(${cx} 0)`}>
      <path d="M-7 -14 H7 L11 -4 H-11 Z" className={cls} />
      <path d="M-5.2 -11.8 H5.2 L8 -5.6 H-8 Z" className={a.sceneSignWhite} />
      <rect x={-12} y={-4.5} width={24} height={11} rx={1.5} className={cls} />
      <rect x={-10.5} y={-2.2} width={4.5} height={3} className={a.sceneSignWhite} />
      <rect x={6} y={-2.2} width={4.5} height={3} className={a.sceneSignWhite} />
      <rect x={-4.5} y={-2.4} width={9} height={1.3} className={a.sceneSignWhite} />
      <rect x={-4.5} y={0} width={9} height={1.3} className={a.sceneSignWhite} />
      <rect x={-4.5} y={2.4} width={9} height={1.3} className={a.sceneSignWhite} />
      <rect x={-12} y={7.5} width={24} height={2.4} rx={1} className={cls} />
      <rect x={-11.5} y={9.9} width={5} height={5} rx={1} className={cls} />
      <rect x={6.5} y={9.9} width={5} height={5} rx={1} className={cls} />
    </g>
  );
}

/** Il segnale a bordo strada, disegnato come nella figura (larghezza ~96). */
function SignGlyph({ icon }: { icon: RoadSign["icon"] }) {
  if (icon === "triangolo") {
    // Segnale mobile di pericolo: triangolo rosso col bordo, vuoto dentro, sul suo piedino.
    return (
      <g>
        <path d="M0 -40 L38 26 L-38 26 Z" className={a.sceneTriangle} />
        <path d="M0 -18 L18 14 L-18 14 Z" className={a.sceneTriangleIn} />
        <path d="M-14 26 L-22 40 M14 26 L22 40" className={a.sceneTriangleFoot} />
      </g>
    );
  }
  if (icon === "croce") {
    // Croce di Sant'Andrea: due bracci bianchi bordati di rosso.
    return (
      <g>
        {[35, -35].map((r) => (
          <rect key={r} x={-62} y={-11} width={124} height={22} rx={3} transform={`rotate(${r})`} className={a.sceneSignArm} />
        ))}
      </g>
    );
  }
  if (icon === "bars3" || icon === "bars2" || icon === "bars1") {
    const n = icon === "bars3" ? 3 : icon === "bars2" ? 2 : 1;
    // Pannello distanziometrico: bianco, barre rosse oblique dal basso.
    return (
      <g>
        <rect x={-20} y={-66} width={40} height={132} rx={4} className={a.sceneSignPanel} />
        {Array.from({ length: n }, (_, k) => {
          const y = 46 - k * 40;
          return <path key={k} d={`M-20 ${y + 10} L20 ${y - 12} L20 ${y + 2} L-20 ${y + 24} Z`} className={a.sceneSignRedFill} />;
        })}
      </g>
    );
  }
  if (icon === "senso-vietato") {
    // Senso vietato (fig. II.47): disco rosso, barra bianca orizzontale.
    return (
      <g>
        <circle r={46} className={a.sceneSignRedFill} />
        <rect x={-32} y={-9} width={64} height={18} className={a.sceneSignWhite} />
      </g>
    );
  }
  if (icon === "limite-50" || icon === "fine-limite-50") {
    // Limite massimo di velocità 50 (fig. II.50): corona rossa, cifre nere. Fine limite (fig. II.71): cifre grigie e fasce nere oblique.
    const fine = icon === "fine-limite-50";
    return (
      <g>
        <circle r={44} className={fine ? a.sceneSignWhite : a.sceneSignRing} stroke={fine ? "#222" : undefined} strokeWidth={fine ? 2 : undefined} />
        <text y={13} textAnchor="middle" fontSize={38} fontWeight={700} fill={fine ? "#9a9a9a" : "#222"}>50</text>
        {fine ? [-12, -4, 4, 12].map((o) => <path key={o} d={`M${-30 + o} ${30 + o} L${30 + o} ${-30 + o}`} stroke="#222" strokeWidth={2.5} />) : null}
      </g>
    );
  }
  if (icon === "direzione-destra") {
    // Direzione obbligatoria a destra (fig. II.80/a): disco blu, freccia bianca orizzontale verso destra.
    return (
      <g>
        <circle r={46} className={a.sceneSignBlue} />
        <path d="M-30 -7 H8 V-20 L30 0 L8 20 V7 H-30 Z" className={a.sceneSignWhite} />
      </g>
    );
  }
  if (icon === "sosta-inizio" || icon === "sosta-fine") {
    // Divieto di sosta (fondo blu, bordo e barra rossi) con il pannello integrativo
    // modello II.5 come nelle figure del ministero (quiz 128 e 130): inizio = una
    // freccia in su per tutto il pannello, fine = freccia in giù in basso.
    const start = icon === "sosta-inizio";
    return (
      <g transform="scale(1.35)">
        <circle cy={-34} r={26} fill="#d8382b" />
        <circle cy={-34} r={19} fill="#1f5aa6" />
        <path d="M-13 -47 L13 -21" stroke="#d8382b" strokeWidth={6} />
        <rect x={-13} y={-4} width={26} height={52} rx={4} fill="#fff" stroke="#2b2b2b" strokeWidth={2} />
        {start ? (
          <path d="M0 42 V3 M-7 11 L0 2 L7 11" fill="none" stroke="#111" strokeWidth={3} />
        ) : (
          <path d="M0 25 V44 M-6 37 L0 45 L6 37" fill="none" stroke="#111" strokeWidth={3} />
        )}
      </g>
    );
  }
  if (icon === "corsia-chiusa") {
    // Segnale temporaneo di corsia chiusa (fondo giallo, quiz 285): corsia di sinistra diritta, quella di destra rientra; la barra rossa è la corsia chiusa.
    return (
      <g>
        <rect x={-40} y={-52} width={80} height={104} rx={6} fill="#f5d90a" stroke="#2b2b2b" strokeWidth={2} />
        <path d="M-18 40 V-30 M-27 -20 L-18 -36 L-9 -20" fill="none" stroke="#2b2b2b" strokeWidth={6} />
        <path d="M6 40 V18 L-2 6 M-6 16 L-4 0 L10 4" fill="none" stroke="#2b2b2b" strokeWidth={6} />
        <path d="M14 -42 V-22 L26 -2 V42" fill="none" stroke="#d8382b" strokeWidth={7} />
      </g>
    );
  }
  if (icon === "cono") {
    // Cono visto dall'alto: base arancione, fascia bianca, punta.
    return (
      <g>
        <circle r={13} fill="#f26a1b" />
        <circle r={8} fill="#fff" />
        <circle r={4} fill="#f26a1b" />
      </g>
    );
  }
  if (icon === "barriera") {
    // Barriera di cantiere vista dall'alto: strisce bianche e rosse.
    return (
      <g>
        <rect x={-54} y={-7} width={108} height={14} fill="#fff" stroke="#d8382b" strokeWidth={2} />
        {[-42, -18, 6, 30].map((x) => (
          <rect key={x} x={x} y={-7} width={12} height={14} fill="#d8382b" />
        ))}
      </g>
    );
  }
  if (icon === "preavviso-t") {
    // Preavviso di intersezione extraurbano (fondo blu): lo schema dell'incrocio a T con le due direzioni.
    return (
      <g>
        <rect x={-54} y={-40} width={108} height={80} rx={6} className={a.sceneSignBlue} />
        <rect x={-48} y={-34} width={96} height={68} rx={4} fill="none" stroke="#fff" strokeWidth={2.5} />
        <path d="M-5 28 V-2 H-30 V-9 L-42 1 L-30 11 V4 H5 V28 Z" className={a.sceneSignWhite} />
        <path d="M5 -2 H30 V-9 L42 1 L30 11 V4 H5 Z" className={a.sceneSignWhite} />
      </g>
    );
  }
  if (icon === "semaforo-rosso" || icon === "semaforo-giallo" || icon === "semaforo-verde") {
    // Lanterna semaforica veicolare vista di fronte: rosso in alto, giallo, verde in basso; accesa solo la luce del passo.
    const lit = icon === "semaforo-rosso" ? 0 : icon === "semaforo-giallo" ? 1 : 2;
    const on = ["#e03a2c", "#f2b705", "#2fa65a"];
    return (
      <g>
        <rect x={-17} y={-44} width={34} height={88} rx={9} fill="#2b2b2b" />
        {[-26, 0, 26].map((cy, i) => (
          <circle key={i} cy={cy} r={10} fill={i === lit ? on[i] : "#575757"} />
        ))}
      </g>
    );
  }
  if (icon === "sua-dare") {
    // Dare precedenza nel senso unico alternato (fig. II.41, quiz 045): corona rossa, freccia nera in giù a sinistra, rossa in su a destra.
    return (
      <g>
        <circle r={44} className={a.sceneSignRing} />
        <path d="M-15 -24 H-7 V8 H-1 L-11 24 L-21 8 H-15 Z" className={a.sceneSignInk} />
        <path d="M7 24 H15 V-8 H21 L11 -24 L1 -8 H7 Z" className={a.sceneSignRedFill} />
      </g>
    );
  }
  if (icon === "sua-precedenza") {
    // Diritto di precedenza nel senso unico alternato (fig. II.45, quiz 053): quadrato blu, freccia rossa in giù a sinistra, bianca in su a destra.
    return (
      <g>
        <rect x={-46} y={-46} width={92} height={92} rx={6} className={a.sceneSignBlue} />
        <rect x={-40} y={-40} width={80} height={80} rx={4} fill="none" stroke="#fff" strokeWidth={2.5} />
        <path d="M-19 -28 H-9 V6 H-1 L-14 28 L-27 6 H-19 Z" className={a.sceneSignRedFill} />
        <path d="M9 28 H19 V-6 H27 L14 -28 L1 -6 H9 Z" className={a.sceneSignWhite} />
      </g>
    );
  }
  if (icon === "obbligo-destra" || icon === "obbligo-sinistra") {
    // Passaggio obbligatorio come nella figura ministeriale: disco blu, freccia bianca obliqua verso il basso.
    return (
      <g>
        <circle r={48} className={a.sceneSignBlue} />
        <path
          d="M-6 -32 H6 V10 H17 L0 33 L-17 10 H-6 Z"
          transform={`rotate(${icon === "obbligo-destra" ? -45 : 45})`}
          className={a.sceneSignWhite}
        />
      </g>
    );
  }
  if (icon === "sorpasso") {
    // Divieto di sorpasso come nella figura ministeriale: corona rossa, due auto viste di fronte, rossa a sinistra e nera a destra.
    return (
      <g>
        <circle r={44} className={a.sceneSignRing} />
        <g transform="translate(0 1) scale(1.2)">
          <SignCar cx={-14} cls={a.sceneSignRedFill} />
          <SignCar cx={14} cls={a.sceneSignInk} />
        </g>
      </g>
    );
  }
  return (
    <g>
      <path d="M0 -50 L52 40 L-52 40 Z" className={a.sceneSignTri} />
      {icon === "dosso" ? <path d="M-24 24 L-14 24 C-10 10 10 10 14 24 L24 24 L24 30 L-24 30 Z" className={a.sceneSignInk} /> : null}
      {icon === "deformata" ? (
        <path d="M-26 24 C-20 12 -12 12 -6 24 C0 12 8 12 14 24 C18 16 22 16 26 24 L26 30 L-26 30 Z" className={a.sceneSignInk} />
      ) : null}
      {icon === "pl-senza" ? (
        // Locomotiva a vapore, di profilo.
        <g className={a.sceneSignInk}>
          <rect x={-26} y={6} width={32} height={16} rx={2} />
          <rect x={-22} y={-4} width={7} height={11} />
          <rect x={4} y={-6} width={20} height={28} rx={2} />
          <circle cx={-18} cy={26} r={5} />
          <circle cx={-4} cy={26} r={5} />
          <circle cx={14} cy={26} r={5} />
        </g>
      ) : null}
    </g>
  );
}

/** Strada extraurbana diritta con i segnali a bordo (piano 008, fase 4). */
function Road({ board, shown }: { board: Extract<Board, { kind: "road" }>; shown: number }) {
  // Segnali sulla stessa altezza (triangolo e pannello sotto) si affiancano.
  const xs = new Map<number, number>();
  const sleepers = Array.from({ length: 26 }, (_, k) => 20 + k * 40);
  return (
    <>
      <rect x="380" y="0" width="240" height="1000" className={a.sceneRoad} />
      <path d="M380 0 V1000 M620 0 V1000" className={a.sceneEdgeThin} />
      {board.rough ? (
        <g>
          <rect x="384" y={board.rough[0]} width="232" height={board.rough[1] - board.rough[0]} className={a.sceneRough} />
          {Array.from({ length: 18 }, (_, k) => {
            const y = board.rough![0] + 14 + ((k * 53) % (board.rough![1] - board.rough![0] - 28));
            const x = 400 + ((k * 97) % 200);
            return <ellipse key={k} cx={x} cy={y} rx={14 + (k % 3) * 6} ry={7 + (k % 2) * 3} className={a.scenePothole} />;
          })}
        </g>
      ) : null}
      <path
        d={board.rails !== undefined ? `M500 0 V${board.rails - 60} M500 ${board.rails + 60} V1000` : "M500 0 V1000"}
        className={a.sceneDash}
      />
      {(board.bumps ?? []).map((y) => (
        <g key={y}>
          <rect x="380" y={y - 14} width="240" height="28" rx="4" className={a.sceneBump} />
          <path d={`M392 ${y} H608`} className={a.sceneBumpLine} />
        </g>
      ))}
      {board.rails !== undefined ? (
        <g>
          {sleepers.map((x) => (
            <rect key={x} x={x - 7} y={board.rails! - 42} width="14" height="84" rx="2" className={a.sceneSleeper} />
          ))}
          <path d={`M0 ${board.rails - 26} H1000 M0 ${board.rails + 26} H1000`} className={a.sceneRail} />
        </g>
      ) : null}
      {board.stopLine !== undefined ? <path d={`M504 ${board.stopLine} H614`} className={a.sceneStop} /> : null}
      {board.signs.map((sg, i) => {
        const n = xs.get(sg.y) ?? 0;
        xs.set(sg.y, n + 1);
        // Il terzo segnale sulla stessa altezza resta dentro il quadro (pannello largo 140).
        const x = Math.min(1000 - 82, 720 + n * 120);
        const narrow = sg.icon.startsWith("bars");
        return (
          <g key={i} transform={`translate(${x} ${sg.y})`}>
            <path d={`M0 ${narrow ? 66 : 40} V${sg.panel ? 150 : 110}`} className={a.sceneSignPole} />
            <SignGlyph icon={sg.icon} />
            {sg.panel ? (
              <g transform="translate(0 72)">
                <rect x={-70} y={-20} width={140} height={40} rx={5} className={a.sceneSignPanel} />
                <text className={a.sceneSignText} textAnchor="middle" dominantBaseline="central">
                  {sg.panel}
                </text>
              </g>
            ) : null}
          </g>
        );
      })}
      {(board.measures ?? []).map((m, i) => {
        const on = shown >= m.step;
        const mid = (m.from + m.to) / 2;
        return (
          <g key={i} className={cx(a.sceneMeasure, on && a.sceneMeasureOn)}>
            <path d={`M300 ${m.from} H340 M320 ${m.from} V${m.to} M300 ${m.to} H340`} className={a.sceneMeasureLine} />
            <g transform={`translate(196 ${mid})`}>
              <rect x={-74} y={-28} width={148} height={56} rx={28} className={a.sceneMeasurePill} />
              <text className={a.sceneMeasureText} textAnchor="middle" dominantBaseline="central">
                {m.label}
              </text>
            </g>
          </g>
        );
      })}
    </>
  );
}

/** Pianta vista dall'alto (piano 008, fase 5): le parti della strada si accendono una per passo. */
const PLAN_TONE: Record<PlanShape["tone"], string> = {
  road: a.sceneRoad,
  walk: a.sceneWalk,
  island: a.sceneIsland,
  verge: a.scenePlanVerge,
  dash: a.sceneDash,
  line: a.scenePlanLine,
  curb: a.sceneCurb,
  zebra: a.scenePlanZebra,
  rails: a.sceneRail,
  stop: a.sceneStop,
  puddle: a.scenePuddle,
  ice: a.sceneIce,
};
const MARKING = new Set<PlanShape["tone"]>(["line", "dash", "zebra", "stop"]);
function Plan({ board, shown }: { board: Extract<Board, { kind: "plan" }>; shown: number }) {
  const visible = (z: PlanZone) => shown >= z.step && (z.until === undefined || shown < z.until);
  return (
    <>
      {board.shapes.map((sh, i) =>
        MARKING.has(sh.tone) ? null : (
          <path key={i} d={sh.d} className={PLAN_TONE[sh.tone]} style={sh.w ? { strokeWidth: sh.w } : undefined} />
        ),
      )}
      {board.zones.map((z, i) => (
        <path key={`z${i}`} d={z.d} className={cx(a.scenePlanZone, visible(z) && a.scenePlanZoneOn, z.step === shown && a.scenePlanZoneNow)} />
      ))}
      {/* La segnaletica a terra resta sopra la zona accesa: la striscia continua si vede anche sul lime. */}
      {board.shapes.map((sh, i) =>
        MARKING.has(sh.tone) ? (
          <path key={`m${i}`} d={sh.d} className={PLAN_TONE[sh.tone]} style={sh.w ? { strokeWidth: sh.w } : undefined} />
        ) : null,
      )}
      {board.zones.map((z, i) => (
        <Pill key={`l${i}`} text={z.label} at={z.at} on={visible(z)} now={z.step === shown} />
      ))}
      {(board.signs ?? []).map((sg, i) => (
        <g key={`s${i}`} transform={`translate(${sg.at[0]} ${sg.at[1]}) scale(1.5)`}>
          <g className={cx(a.scenePlanSign, (sg.step === undefined || shown >= sg.step) && (sg.until === undefined || shown < sg.until) && a.scenePlanSignOn)}>
            <SignGlyph icon={sg.icon} />
          </g>
        </g>
      ))}
    </>
  );
}

/**
 * L'auto vista da dietro (argomento 18): carrozzeria bianca col filo di
 * contorno, luci di posizione e catadiottri rossi, targa con la sua luce.
 * Ogni luce si accende con lo stato della scena (dissolvenza, niente scatti);
 * per i catadiottri arriva da sotto la luce di chi segue, che li fa brillare.
 */
function Rear({ board, shown, state }: { board: Extract<Board, { kind: "rear" }>; shown: number; state: SceneState }) {
  const on = (x: boolean | undefined) => cx(a.rearLamp, x && a.rearLampOn);
  return (
    <>
      <rect x={0} y={770} width={1000} height={230} className={a.sceneRoad} />
      {/* Luce di chi ci segue: illumina i catadiottri da dietro. */}
      <g className={cx(a.rearWash, state.reflect && a.rearWashOn)}>
        <path d="M250 1000 L330 700 L390 700 L430 1000 Z" fill="url(#sceneRearWash)" />
        <path d="M570 1000 L610 700 L670 700 L750 1000 Z" fill="url(#sceneRearWash)" />
      </g>
      <rect x={318} y={746} width={84} height={58} rx={12} className={a.rearTyre} />
      <rect x={598} y={746} width={84} height={58} rx={12} className={a.rearTyre} />
      <g className={a.sceneCarWhite}>
        <path d="M365 300 Q372 268 404 268 H596 Q628 268 635 300 L672 470 H328 Z" className={a.sceneCar} style={{ ["--car" as string]: "var(--car-white)" }} />
        <rect x={290} y={455} width={420} height={310} rx={56} className={a.sceneCar} style={{ ["--car" as string]: "var(--car-white)" }} />
      </g>
      <path d="M388 312 Q392 294 410 294 H590 Q608 294 612 312 L640 440 H360 Z" className={a.rearGlass} />
      {/* Luci di posizione (gruppi ottici) */}
      <rect x={302} y={500} width={92} height={62} rx={16} className={a.rearOff} />
      <rect x={606} y={500} width={92} height={62} rx={16} className={a.rearOff} />
      <g className={on(state.tail)}>
        <rect x={302} y={500} width={92} height={62} rx={16} className={a.rearGlow} />
        <rect x={606} y={500} width={92} height={62} rx={16} className={a.rearGlow} />
        <rect x={302} y={500} width={92} height={62} rx={16} className={a.rearRed} />
        <rect x={606} y={500} width={92} height={62} rx={16} className={a.rearRed} />
      </g>
      {/* Paraurti e catadiottri */}
      <rect x={300} y={672} width={400} height={8} rx={4} className={a.rearLine} />
      <rect x={318} y={694} width={66} height={22} rx={8} className={a.rearOff} />
      <rect x={616} y={694} width={66} height={22} rx={8} className={a.rearOff} />
      <g className={on(state.reflect)}>
        <rect x={318} y={694} width={66} height={22} rx={8} className={a.rearGlow} />
        <rect x={616} y={694} width={66} height={22} rx={8} className={a.rearGlow} />
        <rect x={318} y={694} width={66} height={22} rx={8} className={a.rearRed} />
        <rect x={616} y={694} width={66} height={22} rx={8} className={a.rearRed} />
      </g>
      {/* Targa e la sua luce */}
      <rect x={436} y={600} width={128} height={46} rx={6} className={a.rearPlate} />
      <g className={on(state.plate)}>
        <path d="M486 592 L514 592 L556 646 L444 646 Z" className={a.rearPlateLight} />
      </g>
      <rect x={484} y={588} width={32} height={6} rx={3} className={a.rearLine} />
      <text x={500} y={624} textAnchor="middle" dominantBaseline="central" className={a.rearPlateText}>
        AB 123 CD
      </text>
      <Labels labels={board.labels} shown={shown} />
    </>
  );
}

/** Margine minimo tra la pillola e il bordo del quadro. */
const PILL_EDGE = 12;
/**
 * Etichetta a pillola (piano 009): larga quanto il suo testo misurato, e
 * spostata quanto serve per stare tutta dentro il quadro 1000×1000, così non
 * viene mai tagliata dal bordo della tavola. La misura avviene prima del
 * disegno (useLayoutEffect): niente scatti.
 */
function Pill({ text, at, on, now }: { text: string; at: [number, number]; on: boolean; now: boolean }) {
  const ref = useRef<SVGTextElement | null>(null);
  const [tw, setTw] = useState(text.length * 17);
  useLayoutEffect(() => {
    const t = ref.current;
    if (!t) return;
    try {
      const w = t.getComputedTextLength();
      if (w > 0) setTw(w);
    } catch {
      // Nessuna misura (ambiente senza layout): resta la stima.
    }
  }, [text]);
  const w = Math.max(120, tw + 44);
  const x = Math.min(1000 - PILL_EDGE - w / 2, Math.max(PILL_EDGE + w / 2, at[0]));
  const y = Math.min(1000 - PILL_EDGE - 26, Math.max(PILL_EDGE + 26, at[1]));
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={cx(a.scenePlanLabel, on && a.scenePlanLabelOn, now && a.scenePlanLabelNow)}>
        <rect x={-w / 2} y={-26} width={w} height={52} rx={26} className={a.scenePlanPill} />
        <text ref={ref} className={a.scenePlanText} textAnchor="middle" dominantBaseline="central">
          {text}
        </text>
      </g>
    </g>
  );
}

/** Etichette a pillola delle tavole disegnate (`rear`, `seat`, `rider`). */
function Labels({ labels, shown }: { labels: SceneLabel[]; shown: number }) {
  const spots = useMemo(() => spreadPills(labels), [labels]);
  return (
    <>
      {labels.map((l, i) => (
        <Pill key={i} text={l.text} at={spots[i]} on={shown >= l.step} now={l.step === shown} />
      ))}
    </>
  );
}


/**
 * Il posto in auto visto di fianco (argomento 19), muso a destra. Senza
 * `child`: chi guida, con cintura, poggiatesta e airbag del volante. Con
 * `child`: il sedile del passeggero col seggiolino rivolto all'indietro e
 * l'airbag frontale del cruscotto. Tutto entra in dissolvenza o si sposta
 * con lo stato, senza scatti.
 */
function Seat({ board, shown, state }: { board: Extract<Board, { kind: "seat" }>; shown: number; state: SceneState }) {
  const on = state.on ?? {};
  const headUp = !!on.headrest;
  return (
    <>
      <rect x={0} y={800} width={1000} height={200} className={a.sceneRoad} />
      {/* Abitacolo: parabrezza, cruscotto, pavimento */}
      <path d="M690 120 L930 520" className={a.seatPillar} />
      <path d="M700 520 H990 V610 H800 Q760 610 740 580 Z" className={a.seatDash} />
      <path d="M120 800 H990" className={a.seatPillar} />
      {/* Sedile */}
      <rect x={250} y={600} width={300} height={66} rx={30} className={a.seatShell} />
      <path d="M262 660 L196 330 Q190 300 222 298 L270 298 Q298 300 302 330 L346 660 Z" className={a.seatShell} />
      <g className={a.seatHeadrest} style={{ translate: headUp ? "0 -96px" : "0 0" }}>
        <rect x={176} y={312} width={100} height={60} rx={22} className={cx(a.seatShell, headUp && a.seatHeadrestOn)} />
      </g>
      <rect x={380} y={666} width={40} height={140} rx={10} className={a.seatShell} />
      {board.child ? (
        <>
          {/* Seggiolino rivolto all'indietro: schienale verso il cruscotto */}
          <g className={cx(a.riderGear, on.childSeat && a.riderGearOn)}>
          <path d="M560 380 Q600 380 598 430 L588 600 Q586 628 556 628 H360 Q330 628 336 598 L352 560 Q360 540 384 540 H470 Q500 540 506 510 L520 420 Q528 380 560 380 Z" className={a.seatChild} />
          <circle cx={505} cy={470} r={38} className={a.seatBody} />
          <path d="M470 520 Q430 560 400 556" className={a.seatLimb} style={{ strokeWidth: 34 }} />
          </g>
          {/* Airbag del cruscotto: quello attivo colpirebbe il seggiolino */}
          <g className={cx(a.seatAirbag, on.airbagRisk && !on.airbagOff && a.seatAirbagOn)}>
            <ellipse cx={660} cy={470} rx={80} ry={110} className={a.seatAirbagRisk} />
          </g>
          <g className={cx(a.seatAirbag, on.airbagOff && a.seatAirbagOn)}>
            <rect x={800} y={540} width={120} height={40} rx={20} className={a.seatOffPill} />
            <text x={860} y={560} textAnchor="middle" dominantBaseline="central" className={a.seatOffText}>
              OFF
            </text>
          </g>
        </>
      ) : (
        <>
          {/* Chi guida */}
          <path d="M330 610 L540 600 L610 790" className={a.seatLimb} style={{ strokeWidth: 70 }} />
          <path d="M262 330 L318 590" className={a.seatLimb} style={{ strokeWidth: 96 }} />
          <circle cx={262} cy={236} r={52} className={a.seatBody} />
          <path d="M282 352 L420 470 L660 452" className={a.seatLimb} style={{ strokeWidth: 36 }} />
          {/* Volante e piantone */}
          <path d="M800 580 L700 470" className={a.seatColumn} />
          <ellipse cx={690} cy={455} rx={20} ry={92} transform="rotate(-28 690 455)" className={a.seatWheel} />
          {/* Cintura: diagonale sul petto e addominale sui fianchi */}
          <path d="M248 296 L352 598 M300 600 L430 596" pathLength={1} className={cx(a.seatBelt, on.belt && a.seatBeltOn)} />
          <g className={cx(a.seatAirbag, on.airbag && a.seatAirbagOn)}>
            <ellipse cx={590} cy={410} rx={84} ry={118} className={a.seatAirbagFill} />
          </g>
        </>
      )}
      <Labels labels={board.labels} shown={shown} />
    </>
  );
}

/**
 * Il motociclista visto di fronte (argomento 19): casco, giacca, guanti e
 * stivali passano da sagoma tenue a indossati, uno per passo.
 */
function Rider({ board, shown, state }: { board: Extract<Board, { kind: "rider" }>; shown: number; state: SceneState }) {
  const on = state.on ?? {};
  const gear = (k: string) => cx(a.riderGear, on[k] && a.riderGearOn);
  return (
    <>
      <rect x={0} y={900} width={1000} height={100} className={a.sceneRoad} />
      {/* Corpo */}
      <circle cx={500} cy={200} r={62} className={a.seatBody} />
      <rect x={472} y={250} width={56} height={40} className={a.seatBody} />
      <path d="M440 590 L420 870 M560 590 L580 870" className={a.seatLimb} style={{ strokeWidth: 64 }} />
      <path d="M412 330 L350 600 M588 330 L650 600" className={a.seatLimb} style={{ strokeWidth: 46 }} />
      <rect x={402} y={284} width={196} height={320} rx={48} className={a.seatBody} />
      {/* Giacca con le protezioni su spalle e gomiti */}
      <g className={gear("jacket")}>
        <path d="M412 330 L350 600 M588 330 L650 600" className={a.riderJacketArm} />
        {/* Pantaloni protettivi: con la giacca le gambe non restano grigie (piano 009). */}
        <path d="M440 590 L420 800 M560 590 L580 800" className={a.riderJacketArm} style={{ strokeWidth: 66 }} />
        <rect x={398} y={280} width={204} height={330} rx={50} className={a.riderJacket} />
        <circle cx={410} cy={318} r={26} className={a.riderPad} />
        <circle cx={590} cy={318} r={26} className={a.riderPad} />
        <circle cx={381} cy={465} r={22} className={a.riderPad} />
        <circle cx={619} cy={465} r={22} className={a.riderPad} />
        <path d="M500 290 V600" className={a.riderSeam} />
      </g>
      {/* Guanti */}
      <g className={gear("gloves")}>
        <rect x={318} y={590} width={64} height={78} rx={24} className={a.riderDark} />
        <rect x={618} y={590} width={64} height={78} rx={24} className={a.riderDark} />
      </g>
      {/* Stivali */}
      <g className={gear("boots")}>
        <path d="M386 770 H452 V880 Q452 900 432 900 H370 Q350 900 352 880 L360 860 Q372 846 386 846 Z" className={a.riderDark} />
        <path d="M548 770 H614 V846 Q628 846 640 860 L648 880 Q650 900 630 900 H568 Q548 900 548 880 Z" className={a.riderDark} />
      </g>
      {/* Casco integrale con la visiera */}
      <g className={gear("helmet")}>
        <path d="M500 106 C580 106 616 160 616 222 C616 268 596 296 566 300 H434 C404 296 384 268 384 222 C384 160 420 106 500 106 Z" className={a.riderHelmet} />
        <path d="M410 196 Q500 172 590 196 L584 246 Q500 232 416 246 Z" className={a.riderVisor} />
      </g>
      <Labels labels={board.labels} shown={shown} />
    </>
  );
}

/** Cartello del limite di velocità: disco bianco, corona rossa, numero nero. */
/**
 * Il ferito disteso a terra, visto di lato, testa a sinistra (argomento 22).
 * Le posizioni cambiano ruotando busto e gambe attorno all'anca, senza
 * scatti: gambe sollevate su un appoggio (shock), busto sollevato contro uno
 * zaino (trauma al torace). Sopra, a seconda dello stato: coperta, ferita
 * col tampone e la mano che preme, la mano sul petto che sente il respiro.
 */
/**
 * Ruota e sospensione viste di lato (argomento 25). La molla si allunga e si
 * accorcia insieme alla carrozzeria, con la stessa curva di tempo: assestamento
 * breve con ammortizzatori efficienti, oscillazioni lunghe con quelli scarichi.
 */
function Suspension({ board, shown, state }: { board: Extract<Board, { kind: "suspension" }>; shown: number; state: SceneState }) {
  const on = state.on ?? {};
  const bounce = on.worn ? a.suspWorn : on.good ? a.suspGood : undefined;
  const WHEELS = [290, 710];
  const spring = (x: number) =>
    `M${x} 690 ` + Array.from({ length: 7 }, (_, i) => `L${x + (i % 2 ? -26 : 26)} ${690 - (i + 1) * 22}`).join(" ") + ` L${x} 520`;
  return (
    <>
      <rect x={0} y={760} width={1000} height={240} className={a.sceneRoad} />
      {/* Molle e ammortizzatori tra i mozzi e la carrozzeria: si allungano e si accorciano con lei. */}
      {WHEELS.map((x) => (
        <g key={x} className={cx(a.suspSpring, bounce)} style={{ transformOrigin: `${x}px 690px` }}>
          <path d={spring(x)} className={a.suspCoil} />
          <rect x={x + 40} y={540} width={24} height={140} rx={8} className={cx(a.suspDamper, on.worn && a.suspDamperWorn)} />
        </g>
      ))}
      <g className={cx(a.suspBody, bounce)}>
        <path d="M120 520 Q120 450 190 440 L310 430 L400 340 Q420 320 460 320 L640 320 Q680 320 710 350 L800 430 Q880 440 880 520 Z" className={a.seatBody} />
        <path d="M425 352 L460 340 L545 340 L545 420 L385 420 Z M575 340 L650 340 Q672 340 688 358 L745 420 L575 420 Z" className={a.sceneGlass} />
      </g>
      {WHEELS.map((x) => (
        <g key={x}>
          <circle cx={x} cy={690} r={70} className={a.suspTyre} />
          <circle cx={x} cy={690} r={28} className={a.suspHub} />
        </g>
      ))}
      <g className={cx(a.riderGear, on.check && a.riderGearOn)}>
        {WHEELS.map((x) => (
          <circle key={x} cx={x + 52} cy={610} r={46} className={a.suspCheck} />
        ))}
      </g>
      <Labels labels={board.labels} shown={shown} />
    </>
  );
}

function Patient({ board, shown, state }: { board: Extract<Board, { kind: "patient" }>; shown: number; state: SceneState }) {
  const on = state.on ?? {};
  const fade = (k: string) => cx(a.riderGear, on[k] && a.riderGearOn);
  return (
    <>
      <rect x={0} y={700} width={1000} height={300} className={a.sceneRoad} />
      {/* Appoggi: sotto i piedi (gambe sollevate) e dietro la schiena (semiseduto). */}
      <g className={fade("legsUp")}>
        <rect x={790} y={600} width={120} height={100} rx={18} className={a.patientProp} />
      </g>
      <g className={fade("seated")}>
        {/* Lo zaino sotto la schiena: il lato alto segue il busto sollevato di 34° (piano 009). */}
        <path d="M296 700 L552 700 L538 690 L316 540 Q296 532 292 556 Z" className={a.patientProp} />
      </g>
      {/* Chi soccorre, dietro al ferito: corpo inginocchiato (il braccio e la mano vanno sopra, più giù). */}
      <g className={fade("press")}>
        <Rescuer x={702} y={600} part="body" />
      </g>
      <g className={fade("check")}>
        <Rescuer x={500} y={590} part="body" />
      </g>
      {/* Gambe: ruotano attorno all'anca. */}
      <g className={a.patientPart} style={{ transform: `rotate(${on.legsUp ? -14 : 0}deg)`, transformOrigin: "560px 650px" }}>
        <path d="M560 650 L870 662" className={a.seatLimb} style={{ strokeWidth: 58 }} />
        <rect x={858} y={612} width={34} height={70} rx={14} className={a.seatBody} />
        <g className={fade("wound")}>
          <ellipse cx={700} cy={640} rx={30} ry={14} className={a.patientWound} />
        </g>
        <g className={fade("gauze")}>
          <rect x={662} y={620} width={78} height={34} rx={8} className={a.patientGauze} />
        </g>
        <g className={fade("blanket")}>
          <path d="M560 612 H880 Q900 640 880 694 H560 Z" className={a.patientBlanket} />
        </g>
      </g>
      {/* Busto, braccio e testa: si sollevano attorno all'anca. */}
      <g className={a.patientPart} style={{ transform: `rotate(${on.seated ? 34 : 0}deg)`, transformOrigin: "560px 650px" }}>
        <g className={cx(on.breath && a.patientBreath)} style={{ transformOrigin: "430px 694px" }}>
          <rect x={290} y={606} width={290} height={88} rx={42} className={a.seatBody} />
        </g>
        <path d="M330 640 L520 676" className={a.seatLimb} style={{ strokeWidth: 38 }} />
        {/* Il collo: la testa resta attaccata al busto anche sollevato (piano 009). */}
        <path d="M262 640 L318 646" className={a.seatLimb} style={{ strokeWidth: 44 }} />
        <circle cx={236} cy={636} r={54} className={a.seatBody} />
        <g className={fade("blanket")}>
          <path d="M300 606 H570 V694 H300 Q284 650 300 606 Z" className={a.patientBlanket} />
        </g>
      </g>
      {/* La mano di chi soccorre: preme sul tampone, o sente il respiro sul petto. */}
      {/* Braccio di chi soccorre, piegato al gomito, e la mano appoggiata piatta (piano 009). */}
      <g className={fade("press")}>
        <Rescuer x={702} y={600} part="arm" />
      </g>
      <g className={fade("check")}>
        <Rescuer x={500} y={590} part="arm" />
      </g>
      <Labels labels={board.labels} shown={shown} />
    </>
  );
}

/**
 * Chi soccorre, inginocchiato dietro al ferito e girato verso la sua testa,
 * in proporzione con lui (piano 009). `x`/`y` è il punto dove appoggia la mano.
 * `part="body"` va disegnato prima del ferito (ginocchia e gambe restano
 * dietro), `part="arm"` dopo (il braccio e la mano stanno sopra il ferito).
 */
function Rescuer({ x, y, part }: { x: number; y: number; part: "body" | "arm" }) {
  const hip = { x: x + 90, y: 540 };
  const knee = { x: x + 40, y: 688 };
  const foot = { x: x + 200, y: 690 };
  const shoulder = { x: x - 20, y: 320 };
  const elbow = { x: x - 62, y: 456 };
  const head = { x: x - 56, y: 246 };
  const P = (p: { x: number; y: number }) => `${p.x} ${p.y}`;
  if (part === "body") {
    return (
      <g>
        <path d={`M${P(knee)} L${P(foot)}`} className={a.rescuerLimb} style={{ strokeWidth: 50 }} />
        <path d={`M${P(hip)} L${P(knee)}`} className={a.rescuerLimb} style={{ strokeWidth: 62 }} />
        <path d={`M${P(hip)} L${P(shoulder)}`} className={a.rescuerLimb} style={{ strokeWidth: 92 }} />
        <circle cx={head.x} cy={head.y} r={50} className={a.rescuerHead} />
      </g>
    );
  }
  return (
    <g>
      <path d={`M${P(shoulder)} L${P(elbow)} L${x + 6} ${y - 14}`} className={a.rescuerLimb} style={{ strokeWidth: 36 }} />
      <g transform={`translate(${x} ${y})`}>
        <path d="M-44 -6 Q-46 -30 -20 -34 L40 -34 Q60 -32 60 -12 L58 4 Q56 14 44 14 L-34 14 Q-46 12 -44 -6 Z" className={a.patientHand} />
        <path d="M-22 -12 H34 M-20 2 H36" className={a.patientFinger} />
      </g>
    </g>
  );
}

function LimitSign({ x, y, r, n }: { x: number; y: number; r: number; n: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={r} className={a.limitDisc} />
      <circle r={r * 0.83} className={a.limitRing} style={{ strokeWidth: r * 0.2 }} />
      <text textAnchor="middle" dominantBaseline="central" className={a.limitText} style={{ fontSize: n >= 100 ? r * 0.72 : r * 0.9 }}>
        {n}
      </text>
    </g>
  );
}

const DIAL_MAX = 180;
const dialDeg = (v: number) => 150 + (240 * Math.min(Math.max(v, 0), DIAL_MAX)) / DIAL_MAX;

/**
 * Tachimetro e cartelli dei limiti (argomento 11). La lancetta ruota fino a
 * `value` quando `on.needle`; i cartelli entrano in dissolvenza.
 */
function Speedo({ board, shown, state }: { board: Extract<Board, { kind: "speedo" }>; shown: number; state: SceneState }) {
  const on = state.on ?? {};
  const dial = board.value !== undefined;
  const C0 = { x: dial ? 360 : 500, y: 520 };
  const R = 270;
  const signs = board.signs;
  const signAt = (i: number) =>
    dial
      ? { x: 800, y: signs.length === 1 ? 520 : 320 + (400 * i) / Math.max(1, signs.length - 1), r: signs.length > 2 ? 100 : 120 }
      : { x: 500 + (i - (signs.length - 1) / 2) * 290, y: 500, r: 125 };
  return (
    <>
      {dial ? (
        <g>
          <circle cx={C0.x} cy={C0.y} r={R + 26} className={a.dialFace} />
          {Array.from({ length: DIAL_MAX / 20 + 1 }, (_, i) => {
            const v = i * 20;
            const t = (dialDeg(v) * Math.PI) / 180;
            const c = Math.cos(t);
            const si = Math.sin(t);
            return (
              <g key={v}>
                <path d={`M${C0.x + c * (R - 6)} ${C0.y + si * (R - 6)} L${C0.x + c * (R - 40)} ${C0.y + si * (R - 40)}`} className={a.dialTick} />
                <text x={C0.x + c * (R - 82)} y={C0.y + si * (R - 82)} textAnchor="middle" dominantBaseline="central" className={a.dialNum}>
                  {v}
                </text>
              </g>
            );
          })}
          <g
            className={a.dialNeedle}
            style={{ transform: `translate(${C0.x}px, ${C0.y}px) rotate(${dialDeg(on.needle ? board.value! : 0)}deg)` }}
          >
            <path d={`M-30 0 L${R - 50} 0`} className={a.dialNeedleLine} />
          </g>
          <circle cx={C0.x} cy={C0.y} r={26} className={a.dialHub} />
        </g>
      ) : null}
      {signs.map((n, i) => {
        const p = signAt(i);
        return (
          <g key={n} className={cx(a.riderGear, on[`sign:${n}`] && a.riderGearOn)}>
            <LimitSign x={p.x} y={p.y} r={p.r} n={n} />
          </g>
        );
      })}
      <Labels labels={board.labels} shown={shown} />
    </>
  );
}

const LICENCE_CATS = ["AM", "A1", "A2", "A", "B1", "B", "BE"];

/**
 * La patente (argomento 20): la tessera rosa con foto e righe, le categorie in
 * basso (quelle accese passano a pieno), e sopra, a seconda dello stato, i
 * punti, la scadenza, l'auto col rimorchio o il timbro. Con `view:
 * "documents"` sono i documenti del veicolo: carta di circolazione,
 * assicurazione, patente e targa.
 */
function Licence({ board, shown, state }: { board: Extract<Board, { kind: "licence" }>; shown: number; state: SceneState }) {
  const on = state.on ?? {};
  const fade = (k: boolean | undefined) => cx(a.riderGear, k && a.riderGearOn);
  if (board.view === "documents") {
    // I documenti ci sono già, tenui: al loro passo si accendono (mai un riquadro vuoto).
    const fade = (k: boolean | undefined) => cx(a.docItem, k && a.docItemOn);
    const doc = (x: number, y: number, w: number, h: number, k: string, tone: string) => (
      <g className={fade(on[k])}>
        <rect x={x} y={y} width={w} height={h} rx={18} className={tone} />
        <rect x={x + 30} y={y + 34} width={w * 0.5} height={18} rx={9} className={a.docInk} />
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={x + 30} y={y + 82 + i * 38} width={w - 60 - (i % 2) * 60} height={12} rx={6} className={a.docLine} />
        ))}
      </g>
    );
    return (
      <>
        {doc(110, 160, 360, 420, "registration", a.docPaper)}
        {doc(530, 160, 360, 300, "insurance", a.docPaper)}
        <g className={fade(on.licence)}>
          <rect x={530} y={500} width={270} height={170} rx={20} className={a.licCard} />
          <rect x={555} y={530} width={70} height={90} rx={10} className={a.licPhoto} />
          <rect x={645} y={540} width={120} height={14} rx={7} className={a.licLine} />
          <rect x={645} y={570} width={90} height={14} rx={7} className={a.licLine} />
        </g>
        <g className={fade(on.plate)}>
          <rect x={250} y={700} width={500} height={130} rx={16} className={a.rearPlate} />
          <text x={500} y={766} textAnchor="middle" dominantBaseline="central" className={a.docPlate}>
            AB 123 CD
          </text>
        </g>
        <Labels labels={board.labels} shown={shown} />
      </>
    );
  }
  return (
    <>
      <g>
        <rect x={130} y={280} width={740} height={470} rx={40} className={a.licCard} />
        <text x={180} y={340} className={a.licTitle}>
          PATENTE DI GUIDA
        </text>
        <rect x={180} y={380} width={160} height={200} rx={16} className={a.licPhoto} />
        <circle cx={260} cy={455} r={38} className={a.licFace} />
        <path d="M195 580 Q260 500 325 580 Z" className={a.licFace} />
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={380} y={396 + i * 44} width={i % 2 ? 260 : 340} height={18} rx={9} className={a.licLine} />
        ))}
        {LICENCE_CATS.map((c, i) => {
          const lit = !!on[`cat:${c}`];
          return (
            <g key={c} transform={`translate(${180 + i * 92} 630)`}>
              <rect width={80} height={74} rx={16} className={cx(a.licCat, lit && a.licCatOn)} />
              <text x={40} y={38} textAnchor="middle" dominantBaseline="central" className={cx(a.licCatText, lit && a.licCatTextOn)}>
                {c}
              </text>
            </g>
          );
        })}
      </g>
      {board.points !== undefined ? (
        <g className={fade(on.points)}>
          <circle cx={790} cy={250} r={120} className={a.licBadge} />
          <text x={790} y={232} textAnchor="middle" dominantBaseline="central" className={a.licBadgeNum}>
            {board.points}
          </text>
          <text x={790} y={300} textAnchor="middle" dominantBaseline="central" className={a.licBadgeSub}>
            punti
          </text>
        </g>
      ) : null}
      {board.years !== undefined ? (
        <g className={fade(on.expiry)}>
          <rect x={660} y={110} width={240} height={240} rx={28} className={a.licBadge} />
          <path d="M660 138 Q660 110 688 110 H872 Q900 110 900 138 V180 H660 Z" className={a.licCalTop} />
          <text x={780} y={265} textAnchor="middle" dominantBaseline="central" className={a.licBadgeNum}>
            {board.years}
          </text>
          <text x={780} y={325} textAnchor="middle" dominantBaseline="central" className={a.licBadgeSub}>
            anni
          </text>
        </g>
      ) : null}
      <g className={fade(on.trailer)}>
        <rect x={520} y={140} width={230} height={90} rx={30} className={a.licVan} />
        <path d="M560 140 L600 92 H700 L730 140 Z" className={a.licVan} />
        <circle cx={575} cy={232} r={26} className={a.licWheel} />
        <circle cx={700} cy={232} r={26} className={a.licWheel} />
        <path d="M750 200 H800" className={a.licHitch} />
        <rect x={800} y={130} width={130} height={100} rx={14} className={a.licVan} />
        <circle cx={865} cy={232} r={24} className={a.licWheel} />
      </g>
      {board.stamp ? (
        <g className={cx(a.licStamp, on.stamp && a.licStampOn)}>
          <g transform="translate(560 470) rotate(-12)">
            <rect x={-230} y={-62} width={460} height={124} rx={20} className={a.licStampBox} />
            <text textAnchor="middle" dominantBaseline="central" className={a.licStampText}>
              {board.stamp}
            </text>
          </g>
        </g>
      ) : null}
      <Labels labels={board.labels} shown={shown} />
    </>
  );
}

// ── I veicoli ────────────────────────────────────────────────────────────────

/** Lunghezza del fascio lungo (abbaglianti); gli anabbaglianti ne illuminano circa un terzo. */
const BEAM_REACH = 430;
const BEAM_SCALE: Record<SceneBeam, number> = { off: 0, low: 0.36, high: 1 };

/**
 * Fascio dei fari (argomento 18): un cono di luce calda davanti al veicolo,
 * disegnato sotto tutti i veicoli. Passare da corto a lungo è una scala sul
 * compositore (niente ridisegno del tracciato), morbida come le zone delle piante.
 */
const RAIN = Array.from({ length: 70 }, (_, i) => ({ x: (i * 137) % 1040 - 20, y: (i * 251) % 1000, l: 26 + ((i * 7) % 18) }));
const FLAKES = Array.from({ length: 80 }, (_, i) => ({ x: (i * 173) % 1000, y: (i * 389) % 1000, r: 3 + ((i * 5) % 4) }));

/**
 * Il tempo sulla pianta (argomento 21). Gli strati sono sempre montati e si
 * accendono in dissolvenza: pioggia a righe che scendono, nebbia che copre il
 * lontano (in alto) e lascia vedere il vicino, neve sulla strada con i fiocchi.
 */
function Weather({ weather, layer }: { weather: SceneWeather; layer: "under" | "over" }) {
  // La nebbia copre anche i veicoli (il lontano non si vede); pioggia e neve stanno sotto.
  if (layer === "over")
    return (
      <g pointerEvents="none" className={cx(a.weather, weather === "fog" && a.weatherOn)}>
        <rect width="1000" height="1000" fill="url(#sceneFog)" />
      </g>
    );
  return (
    <g pointerEvents="none">
      <g className={cx(a.weather, weather === "snow" && a.weatherOn)}>
        <rect width="1000" height="1000" className={a.snowCover} />
        <g className={a.snowFall}>
          {FLAKES.map((f, i) => (
            <circle key={i} cx={f.x} cy={f.y} r={f.r} className={a.snowFlake} />
          ))}
        </g>
      </g>
      <g className={cx(a.weather, weather === "rain" && a.weatherOn)}>
        <rect width="1000" height="1000" className={a.rainWash} />
        <g className={a.rainFall}>
          {[0, 1000].map((dy) =>
            RAIN.map((r, i) => <path key={`${dy}-${i}`} d={`M${r.x} ${r.y - dy} l-8 ${r.l}`} className={a.rainDrop} />),
          )}
        </g>
      </g>
    </g>
  );
}

function Beam({ car, beam }: { car: SceneCar; beam: SceneBeam }) {
  const { len: L, wid: W } = VEHICLE[car.kind];
  const front = -L / 2 + 4;
  // Il cono parte da y=0 (il muso, spostato col translate) così la scala ha l'origine nel punto giusto.
  const d = `M${-W / 2 + 7} 0 L${-W / 2 - 70} ${-BEAM_REACH} L${W / 2 + 70} ${-BEAM_REACH} L${W / 2 - 7} 0 Z`;
  return (
    <g transform={`translate(0 ${front})`}>
      <g
        className={cx(a.sceneBeam, beam !== "off" && a.sceneBeamOn)}
        style={{ transform: `scaleY(${Math.max(0.001, BEAM_SCALE[beam])})`, transformOrigin: "0 0" }}
      >
        <path d={d} fill="url(#sceneBeamFill)" />
      </g>
    </g>
  );
}

/**
 * Fumo dallo scarico (argomento 24): sbuffi che escono dal retro e si
 * allargano svanendo. Restano montati: chiaro, scuro o spento in dissolvenza.
 */
function Exhaust({ car, smoke }: { car: SceneCar; smoke: SceneSmoke }) {
  const { len: L, wid: W } = VEHICLE[car.kind];
  return (
    <g
      transform={`translate(${W / 4} ${L / 2 + 6})`}
      className={cx(a.smoke, smoke !== "off" && a.smokeOn, smoke === "dark" && a.smokeDark)}
    >
      {[0, 1, 2].map((k) => (
        <circle key={k} r={17} className={a.smokePuff} style={{ animationDelay: `${k * -0.55}s` }} />
      ))}
    </g>
  );
}

/** Frecce (argomento 18): luci ambra agli angoli del lato che segnala, o tutte e quattro. */
function Blinkers({ car, blink }: { car: SceneCar; blink: SceneBlink }) {
  if (blink === "off") return null;
  const { len: L, wid: W } = VEHICLE[car.kind];
  const sides = blink === "hazard" ? [-1, 1] : blink === "left" ? [-1] : [1];
  return (
    <g className={a.sceneBlink}>
      {sides.flatMap((sx) =>
        // Pallino grande con l'alone ambra: la freccia accesa si vede anche da lontano (piano 009).
        [-1, 1].map((sy) => (
          <g key={`${sx}${sy}`} transform={`translate(${(sx * W) / 2} ${(sy * (L - 14)) / 2})`}>
            <circle r={24} className={a.sceneBlinkGlow} />
            <circle r={14} className={a.sceneBlinkDot} />
          </g>
        )),
      )}
    </g>
  );
}

/** Dove sta la lettera: al centro del veicolo, o di lato se il veicolo è più piccolo del cerchio. */
function tagOffset(car: SceneCar, deg: number): string | undefined {
  const { len, wid } = VEHICLE[car.kind];
  if (len >= 60 && wid >= 30) return undefined;
  // `deg` gira il disegno (muso verso -y): il lato sinistro di chi guida è -x nel disegno.
  const r = ((deg - 180) * Math.PI) / 180;
  const d = wid / 2 + 26;
  return `translate(${(Math.cos(r) * d).toFixed(1)} ${(Math.sin(r) * d).toFixed(1)})`;
}

function Vehicle({
  car,
  on,
  blink = "off",
  door,
}: {
  car: SceneCar;
  on: boolean;
  blink?: SceneBlink;
  door?: { side: 1 | -1; open: boolean };
}) {
  const { len: L, wid: W } = VEHICLE[car.kind];
  const body = (() => {
    switch (car.kind) {
      case "truck":
        return (
          <>
            <rect x={-W / 2} y={-L / 2} width={W} height={34} rx={9} className={a.sceneCar} />
            <rect x={-W / 2} y={-L / 2 + 38} width={W} height={L - 38} rx={6} className={a.sceneCar} />
            <rect x={-W / 2 + 6} y={-L / 2 + 8} width={W - 12} height={11} rx={3} className={a.sceneGlass} />
          </>
        );
      case "bus":
        return (
          <>
            <rect x={-W / 2} y={-L / 2} width={W} height={L} rx={10} className={a.sceneCar} />
            <rect x={-W / 2 + 6} y={-L / 2 + 8} width={W - 12} height={12} rx={3} className={a.sceneGlass} />
            <rect x={-W / 2 + 6} y={-L / 2 + 28} width={W - 12} height={L - 40} rx={4} className={a.sceneRoof} />
          </>
        );
      case "tram":
        return (
          <>
            <path
              d={`M0 ${-L / 2} L${W / 2} ${-L / 2 + 22} L${W / 2} ${L / 2 - 22} L0 ${L / 2} L${-W / 2} ${L / 2 - 22} L${-W / 2} ${-L / 2 + 22} Z`}
              className={a.sceneCar}
            />
            <rect x={-4} y={-L / 2 + 28} width={8} height={L - 56} rx={4} className={a.sceneRoof} />
          </>
        );
      case "moto":
        return (
          <>
            <rect x={-W / 2} y={-L / 2} width={W} height={L} rx={W / 2} className={a.sceneCar} />
            <rect x={-W / 2 - 8} y={-6} width={W + 16} height={6} rx={3} className={a.sceneCar} />
          </>
        );
      case "ball":
        return (
          <>
            <circle r={W / 2} className={a.sceneCar} />
            <path d={`M${-W / 2} 0 Q0 ${-W / 3} ${W / 2} 0 M0 ${-W / 2} Q${W / 3} 0 0 ${W / 2}`} className={a.sceneSeam} />
          </>
        );
      case "person":
        // Visto dall'alto: spalle e testa.
        return (
          <>
            <ellipse rx={W / 2} ry={L / 2 - 2} className={a.sceneCar} />
            <circle r={14} className={a.sceneHead} />
          </>
        );
      case "train":
        return (
          <>
            {[0, 1, 2].map((k) => (
              <rect key={k} x={-W / 2} y={-L / 2 + k * 142} width={W} height={136} rx={12} className={a.sceneCar} />
            ))}
            <rect x={-W / 2 + 8} y={-L / 2 + 10} width={W - 16} height={14} rx={4} className={a.sceneGlass} />
          </>
        );
      default:
        return (
          <>
            <rect x={-W / 2} y={-L / 2} width={W} height={L} rx={11} className={a.sceneCar} />
            <rect x={-W / 2 + 6} y={-L / 2 + 12} width={W - 12} height={14} rx={4} className={a.sceneGlass} />
          </>
        );
    }
  })();
  return (
    <>
      <rect
        x={-W / 2 - 14}
        y={-L / 2 - 14}
        width={W + 28}
        height={L + 28}
        rx={Math.min(30, W)}
        className={cx(a.sceneHalo, on && a.sceneHaloOn)}
      />
      <g className={cx(car.color === "white" && a.sceneCarWhite)}>
        {body}
        {door ? (
          // Portiera anteriore incernierata davanti: si apre verso fuori, di 60°, con una rotazione morbida.
          <g transform={`translate(${(door.side * W) / 2} ${-L / 2 + 24})`}>
            <g className={a.sceneDoor} style={{ transform: `rotate(${door.open ? -60 * door.side : 0}deg)` }}>
              <rect x={door.side > 0 ? -3 : -5} y={0} width={8} height={30} rx={3} className={a.sceneCar} />
            </g>
          </g>
        ) : null}
      </g>
      <Blinkers car={car} blink={blink} />
    </>
  );
}

const CORNER: Record<Scene["corner"], string> = {
  tl: a.sceneFigTL,
  tr: a.sceneFigTR,
  bl: a.sceneFigBL,
  br: a.sceneFigBR,
  t: a.sceneFigT,
  b: a.sceneFigB,
  l: a.sceneFigL,
  r: a.sceneFigR,
};

export function SceneView({
  scene,
  step: rawStep,
  figureUrl,
  onReplay,
  still = false,
  fullView = false,
}: {
  scene: Scene;
  /** Passi già fatti (0 = tutti fermi). */
  step: number;
  figureUrl: string | null;
  onReplay: () => void;
  /** Solo il disegno, fermo, senza etichette né pannello: la miniatura di un tema. */
  still?: boolean;
  /** Fermo ma con l'inquadratura intera della scena (accanto al testo di una slide), non quella stretta della miniatura. */
  fullView?: boolean;
}) {
  const step = Math.min(Math.max(0, rawStep), scene.steps.length);
  const paths = useRef<Record<string, SVGPathElement | null>>({});
  const [lengths, setLengths] = useState<Record<string, number> | null>(null);
  /** Posizioni a scena ferma dopo ogni passo, veicoli sempre dentro la tavola (piano 009). */
  const goalsRef = useRef<Record<string, number>[]>([]);
  /** Miniatura senza inquadratura scelta: stretta attorno ai veicoli fermi (piano 009). */
  const [autoView, setAutoView] = useState<string | null>(null);
  const [pos, setPos] = useState<Record<string, number>>({});
  const posRef = useRef<Record<string, number>>({});
  const raf = useRef(0);
  /** Chi si sta muovendo adesso: alone morbido nella sua tinta, solo durante il viaggio. */
  const [moving, setMoving] = useState<string[]>([]);

  useLayoutEffect(() => {
    const l: Record<string, number> = {};
    for (const c of scene.cars) l[c.id] = paths.current[c.id]?.getTotalLength() ?? 0;
    goalsRef.current = sceneGoals(scene, {
      length: (id) => l[id] ?? 0,
      pointAt: (id, at) => paths.current[id]?.getPointAtLength(at) ?? { x: -1, y: -1 },
    });
    setLengths(l);
    const t = goalsRef.current[step] ?? {};
    if (still && !fullView && !scene.coverView) setAutoView(autoCoverView(scene, step, t, paths.current));
    posRef.current = t;
    setPos(t);
    // Solo al montaggio: i passi successivi animano.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);

  // Passi in fila: un veicolo parte solo quando il precedente è arrivato, dopo
  // una pausa; il suo punto di testo entra quando parte (non al clic).
  const [shown, setShown] = useState(step);
  // Pannello dei passi (rifiniture): tutti i passi tengono il loro posto da subito, invisibili finché non
  // entrano, così l'impaginazione non salta. Se il testo non ci sta, `fitShortLines` (fit-text.ts) stringe i
  // passi col suo attributo `data-fit`, che React non tocca.
  const shownRef = useRef(step);
  const stepRef = useRef(step);
  const busy = useRef(false);
  const lastEnd = useRef(0);
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pump = () => {
    if (!lengths || busy.current || shownRef.current >= stepRef.current) return;
    const n = shownRef.current + 1;
    const startAt = Math.max(performance.now(), lastEnd.current + PAUSE_MS);
    busy.current = true;
    wait.current = setTimeout(() => {
      shownRef.current = n;
      setShown(n);
      const goal = goalsRef.current[n];
      // Chi parte in questo passo e chi, fermo all'uscita, viene raggiunto ed esce.
      const movers = moversAt(goalsRef.current, n);
      const start = { ...posRef.current };
      // Chi passa insieme parte e arriva insieme: stessa durata, la più lunga.
      const dist = movers.length ? Math.max(...movers.map((id) => Math.abs(goal[id] - start[id]))) : 0;
      const dur = movers.length ? Math.min(MAX_MS, Math.max(MIN_MS, dist / SPEED)) : STATE_MS;
      const t0 = performance.now();
      setMoving(stepCars(scene.steps[n - 1]).filter((id) => movers.includes(id)));
      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / dur);
        if (movers.length) {
          const next = { ...posRef.current };
          for (const id of movers) next[id] = start[id] + (goal[id] - start[id]) * ease(p);
          posRef.current = next;
          setPos(next);
        }
        if (p < 1) raf.current = requestAnimationFrame(tick);
        else {
          setMoving([]);
          busy.current = false;
          lastEnd.current = performance.now();
          pump();
        }
      };
      raf.current = requestAnimationFrame(tick);
    }, startAt - performance.now());
  };

  useEffect(() => {
    if (!lengths) return;
    stepRef.current = step;
    // Indietro o riguarda: si salta senza animare.
    if (step < shownRef.current || (step === shownRef.current && !busy.current)) {
      cancelAnimationFrame(raf.current);
      if (wait.current) clearTimeout(wait.current);
      busy.current = false;
      lastEnd.current = 0;
      const goal = goalsRef.current[step] ?? {};
      posRef.current = goal;
      setPos(goal);
      setMoving([]);
      shownRef.current = step;
      setShown(step);
      return;
    }
    pump();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, lengths, scene]);

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      if (wait.current) clearTimeout(wait.current);
    },
    [],
  );

  const active = shown > 0 ? stepCars(scene.steps[shown - 1]) : [];
  const done = shown >= scene.steps.length && moving.length === 0 && !busy.current;
  const state = stateAt(scene, shown);
  const usesWeather = !!scene.initial?.weather || scene.steps.some((s) => s.state?.weather);
  const usesSmoke = !!scene.initial?.smoke || scene.steps.some((s) => s.state?.smoke);

  /**
   * La portiera (piano 009): una persona che parte da dentro un'auto ne scende.
   * L'auto ha la portiera dal lato in cui la persona esce, e si apre quando
   * la persona si muove.
   */
  const doorOf = (car: SceneCar, at: { x: number; y: number; deg: number }): { side: 1 | -1; open: boolean } | undefined => {
    if (car.kind !== undefined && car.kind !== "car") return undefined;
    const { len: L, wid: W } = VEHICLE[car.kind ?? "car"];
    const r = (at.deg * Math.PI) / 180;
    const local = (p: { x: number; y: number }) => {
      const dx = p.x - at.x;
      const dy = p.y - at.y;
      return { x: dx * Math.cos(r) + dy * Math.sin(r), y: -dx * Math.sin(r) + dy * Math.cos(r) };
    };
    for (const p of scene.cars) {
      if (p.kind !== "person") continue;
      const el = paths.current[p.id];
      const len = lengths?.[p.id] ?? 0;
      if (!el || !len) continue;
      const s = local(el.getPointAtLength(0));
      if (Math.abs(s.x) > W / 2 + 6 || Math.abs(s.y) > L / 2) continue;
      const e = local(el.getPointAtLength(Math.min(len, 80)));
      return { side: e.x >= s.x ? 1 : -1, open: (pos[p.id] ?? 0) > 1 || moving.includes(p.id) };
    }
    return undefined;
  };

  const place = (id: string) => {
    const el = paths.current[id];
    const L = lengths?.[id] ?? 0;
    if (!el || !L) return null;
    const l = Math.min(L, Math.max(0, pos[id] ?? 0));
    const p = el.getPointAtLength(l);
    const q = el.getPointAtLength(Math.min(L, l + 1));
    const back = l >= L - 0.5 ? el.getPointAtLength(l - 1) : null;
    const dx = back ? p.x - back.x : q.x - p.x;
    const dy = back ? p.y - back.y : q.y - p.y;
    // A fine percorso il veicolo sparisce solo se il percorso lo porta fuori dal quadro; se finisce dentro (parcheggiato, fermo nella piazzola) resta lì.
    const outside = p.x < 0 || p.x > 1000 || p.y < 0 || p.y > 1000;
    return { x: p.x, y: p.y, deg: (Math.atan2(dy, dx) * 180) / Math.PI + 90, gone: l >= L - 0.5 && outside };
  };

  const board = scene.board;
  return (
    <div className={cx(a.sceneSlide, still && a.sceneStill)} aria-hidden={still || undefined}>
      <div className={cx(a.sceneBoard, !still && a.in)} style={{ ["--k" as string]: 0 }} data-scene={scene.id}>
        <svg viewBox={still && !fullView ? (scene.coverView ?? autoView ?? "0 0 1000 1000") : "0 0 1000 1000"} className={a.sceneSvg} aria-label={still ? undefined : scene.setup}>
          <defs>
            <linearGradient id="sceneBeamFill" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0" className={a.sceneBeamNear} />
              <stop offset="1" className={a.sceneBeamFar} />
            </linearGradient>
            <linearGradient id="sceneFog" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0" className={a.fogNear} />
              <stop offset="0.45" className={a.fogMid} />
              <stop offset="1" className={a.fogFar} />
            </linearGradient>
            <linearGradient id="sceneRearWash" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0" className={a.sceneBeamFar} />
              <stop offset="1" className={a.sceneBeamNear} />
            </linearGradient>
          </defs>
          <rect width="1000" height="1000" className={a.sceneGround} />
          {board.kind === "junction" ? <Junction arms={board.arms} min={board.min} /> : null}
          {board.kind === "level" ? <LevelCrossing lights={!!state.lights} barriers={!!state.barriers} /> : null}
          {board.kind === "narrow" ? <Narrowing /> : null}
          {board.kind === "round" ? <Roundabout /> : null}
          {board.kind === "street" ? <Street /> : null}
          {board.kind === "road" ? <Road board={board} shown={shown} /> : null}
          {board.kind === "plan" ? <Plan board={board} shown={shown} /> : null}
          {board.kind === "rear" ? <Rear board={board} shown={shown} state={state} /> : null}
          {board.kind === "seat" ? <Seat board={board} shown={shown} state={state} /> : null}
          {board.kind === "rider" ? <Rider board={board} shown={shown} state={state} /> : null}
          {board.kind === "patient" ? <Patient board={board} shown={shown} state={state} /> : null}
          {board.kind === "suspension" ? <Suspension board={board} shown={shown} state={state} /> : null}
          {board.kind === "licence" ? <Licence board={board} shown={shown} state={state} /> : null}
          {board.kind === "speedo" ? <Speedo board={board} shown={shown} state={state} /> : null}

          {usesWeather ? <Weather weather={state.weather ?? "clear"} layer="under" /> : null}

          {scene.cars.map((c) =>
            c.rails ? (
              <g key={`rails${c.id}`}>
                <path d={c.rails} className={a.sceneRailBed} />
                <path d={c.rails} className={a.sceneRailGap} />
              </g>
            ) : null,
          )}

          {scene.cars.map((c) => {
            const isActive = active.includes(c.id);
            // Il tracciato di chi è uscito sparisce al passo dopo, non mentre si muove.
            const passed = scene.steps
              .slice(0, Math.max(0, shown - 1))
              .some((s) => stepCars(s).includes(c.id) && s.stopAt === undefined);
            return (
              <path
                key={`p${c.id}`}
                ref={(el) => {
                  paths.current[c.id] = el;
                }}
                d={c.path}
                className={cx(
                  a.sceneTrack,
                  isActive && a.sceneTrackOn,
                  (passed || c.kind === "train") && a.sceneTrackOff,
                )}
              />
            );
          })}

          {Object.keys(state.beams ?? {}).length
            ? scene.cars.map((c) => {
                const beam = state.beams?.[c.id];
                const at = beam ? place(c.id) : null;
                if (!beam || !at || at.gone) return null;
                return (
                  <g key={`beam${c.id}`} transform={`translate(${at.x} ${at.y}) rotate(${at.deg})`}>
                    <Beam car={c} beam={beam} />
                  </g>
                );
              })
            : null}

          {scene.cars.map((c, n) => {
            const at = place(c.id);
            if (!at || at.gone) return null;
            const on = moving.includes(c.id);
            const door = doorOf(c, at);
            const tag = c.tag === undefined ? c.id : c.tag;
            return (
              <g key={c.id} transform={`translate(${at.x} ${at.y})`} style={{ ["--car" as string]: CAR_COLOR[c.color] }}>
                <g className={a.sceneCarIn} style={{ ["--k" as string]: n + 1 }}>
                  <g transform={`rotate(${at.deg})`}>
                    {usesSmoke ? <Exhaust car={c} smoke={state.smoke?.[c.id] ?? "off"} /> : null}
                    <Vehicle car={c} on={on} blink={state.blink?.[c.id]} door={door} />
                  </g>
                  {tag ? (
                    // Sui veicoli piccoli (moto, persona) la lettera sta accanto, non sopra: il cerchio li coprirebbe (piano 009).
                    <g transform={tagOffset(c, at.deg)}>
                      <circle r={20} className={a.sceneTag} />
                      <text className={a.sceneLetter} textAnchor="middle" dominantBaseline="central">
                        {tag}
                      </text>
                    </g>
                  ) : null}
                </g>
              </g>
            );
          })}
          {usesWeather ? <Weather weather={state.weather ?? "clear"} layer="over" /> : null}
        </svg>
        {figureUrl && !still ? (
          // La figura del quiz, nell'angolo vuoto del disegno, inquadrata sul disegno (piano 009).
          <QuizFigure
            src={figureUrl}
            alt="La figura del quiz"
            className={cx(a.sceneFigure, CORNER[scene.corner], board.kind === "round" && a.sceneFigCompact)}
          />
        ) : null}
      </div>

{still ? null : (
      <div className={a.scenePanel} data-fit-panel>
        <h1 className={a.in} style={{ ["--k" as string]: 2 }}>
          {scene.question}
        </h1>
        <p className={cx(a.sceneSetup, a.in)} style={{ ["--k" as string]: 3 }}>
          {scene.setup}
        </p>
        <ol className={a.sceneSteps}>
          {scene.steps.map((s, i) => (
            <li
              key={i}
              aria-hidden={i >= shown || undefined}
              className={cx(i < shown ? a.sceneStepIn : a.sceneStepWait, i === shown - 1 && a.sceneStepNow)}
            >
              <span className={a.sceneN}>{i + 1}</span>
              <span>{s.text}</span>
            </li>
          ))}
        </ol>
        <div className={cx(a.sceneFoot, a.in)} style={{ ["--k" as string]: 4 }}>
          {done ? (
            <button
              type="button"
              className={a.sceneReplay}
              onClick={(e) => {
                e.stopPropagation();
                onReplay();
              }}
            >
              Riguarda
            </button>
          ) : null}
        </div>
      </div>
      )}
    </div>
  );
}

/**
 * La miniatura di un tema fatta con una scena di Aula: il disegno fermo al
 * passo `coverStep`, senza etichette, sul fondo grigio tenue della scena.
 */
export function SceneStill({ sceneKey, step, fullView = false }: { sceneKey: string; step?: number; fullView?: boolean }) {
  const scene = sceneFor(sceneKey);
  if (!scene) return null;
  const at = step === undefined ? coverStep(scene) : Math.min(Math.max(0, step), scene.steps.length);
  // Le scene fatte solo per le miniature esistono solo nella loro inquadratura stretta.
  return <SceneView scene={scene} step={at} figureUrl={null} onReplay={noop} still fullView={fullView && !scene.coverOnly} />;
}
const noop = () => {};

"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { stepCars, type Scene, type SceneColor } from "@/lib/aula/scenes";
import { cx } from "@/components/sala-quiz/ui";
import a from "./aula.module.css";

/**
 * Animazione didattica di un incrocio (piano 006, aggiunta 6). Le macchinine
 * aspettano con il loro tracciato tratteggiato; a ogni passo (clicker, freccia
 * o clic) parte solo il veicolo di turno, in lime, e accanto compare il perché.
 * Nessun rimbalzo: curva morbida, velocità costante a metà tragitto.
 */

const CAR_W = 42;
const CAR_L = 80;
/** Velocità in unità del disegno al ms, e limiti della durata di un passo. */
// Lente apposta (Tiziano, 17/12): l'insegnante commenta mentre la macchina attraversa.
const SPEED = 0.28;
const MIN_MS = 2500;
const MAX_MS = 3500;
/** Pausa tra l'arrivo di un veicolo e la partenza del successivo. */
const PAUSE_MS = 900;

/** Tinte delle macchinine come nelle figure del quiz (token in aula.module.css). */
const CAR_COLOR: Record<SceneColor, string> = {
  red: "var(--car-red)",
  blue: "var(--car-blue)",
  yellow: "var(--car-yellow)",
  green: "var(--car-green)",
  black: "var(--car-black)",
};

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Dove sta ogni veicolo dopo `step` passi (lunghezza lungo il tracciato). */
function targets(scene: Scene, step: number, lengths: Record<string, number>) {
  const out: Record<string, number> = {};
  for (const c of scene.cars) out[c.id] = 0;
  scene.steps.slice(0, step).forEach((s) => {
    for (const id of stepCars(s)) out[id] = s.stopAt ?? lengths[id] ?? 0;
  });
  return out;
}

export function SceneView({
  scene,
  step,
  figureUrl,
  onReplay,
}: {
  scene: Scene;
  /** Passi già fatti (0 = tutti fermi). */
  step: number;
  figureUrl: string | null;
  onReplay: () => void;
}) {
  const paths = useRef<Record<string, SVGPathElement | null>>({});
  const [lengths, setLengths] = useState<Record<string, number> | null>(null);
  const [pos, setPos] = useState<Record<string, number>>({});
  const posRef = useRef<Record<string, number>>({});
  const raf = useRef(0);
  /** Chi si sta muovendo adesso: alone morbido nella sua tinta, solo durante il viaggio. */
  const [moving, setMoving] = useState<string[]>([]);

  useLayoutEffect(() => {
    const l: Record<string, number> = {};
    for (const c of scene.cars) l[c.id] = paths.current[c.id]?.getTotalLength() ?? 0;
    setLengths(l);
    const t = targets(scene, step, l);
    posRef.current = t;
    setPos(t);
    // Solo al montaggio: i passi successivi animano.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);

  // Passi in fila: un veicolo parte solo quando il precedente è arrivato, dopo
  // una pausa; il suo punto di testo entra quando parte (non al clic).
  const [shown, setShown] = useState(step);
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
      const goal = targets(scene, n, lengths);
      const movers = stepCars(scene.steps[n - 1]);
      const start = { ...posRef.current };
      // Chi passa insieme parte e arriva insieme: stessa durata, la più lunga.
      const dist = Math.max(...movers.map((id) => Math.abs(goal[id] - start[id])));
      const dur = Math.min(MAX_MS, Math.max(MIN_MS, dist / SPEED));
      const t0 = performance.now();
      setMoving(movers);
      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / dur);
        const next = { ...posRef.current };
        for (const id of movers) next[id] = start[id] + (goal[id] - start[id]) * ease(p);
        posRef.current = next;
        setPos(next);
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
      const goal = targets(scene, step, lengths);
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
  const done = shown >= scene.steps.length && moving.length === 0;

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
    return { x: p.x, y: p.y, deg: (Math.atan2(dy, dx) * 180) / Math.PI + 90, gone: l >= L - 0.5 };
  };

  return (
    <div className={a.sceneSlide}>
      <div className={cx(a.sceneBoard, a.in)} style={{ ["--k" as string]: 0 }}>
        <svg viewBox="0 0 1000 1000" className={a.sceneSvg} aria-label={scene.setup}>
          <rect width="1000" height="1000" className={a.sceneGround} />
          <rect x="380" y="0" width="240" height="1000" className={a.sceneRoad} />
          <rect x="0" y="380" width="1000" height="240" className={a.sceneRoad} />
          {/* mezzerie e linee d'arresto */}
          <path d="M500 0 V360 M500 640 V1000 M0 500 H360 M640 500 H1000" className={a.sceneDash} />
          <path d="M386 372 H500 M500 628 H614 M628 386 V500 M372 500 V614" className={a.sceneStop} />

          {scene.cars.map((c) => {
            const isActive = active.includes(c.id);
            // Il tracciato di chi è uscito sparisce al passo dopo, non mentre si muove.
            const passed = scene.steps
              .slice(0, shown - 1)
              .some((s) => stepCars(s).includes(c.id) && s.stopAt === undefined);
            return (
              <path
                key={`p${c.id}`}
                ref={(el) => {
                  paths.current[c.id] = el;
                }}
                d={c.path}
                className={cx(a.sceneTrack, isActive && a.sceneTrackOn, passed && a.sceneTrackOff)}
              />
            );
          })}

          {scene.cars.map((c, n) => {
            const at = place(c.id);
            if (!at || at.gone) return null;
            const on = moving.includes(c.id);
            return (
              <g key={c.id} transform={`translate(${at.x} ${at.y})`} style={{ ["--car" as string]: CAR_COLOR[c.color] }}>
                <g className={a.sceneCarIn} style={{ ["--k" as string]: n + 1 }}>
                  <g transform={`rotate(${at.deg})`}>
                    <rect
                      x={-CAR_W / 2 - 14}
                      y={-CAR_L / 2 - 14}
                      width={CAR_W + 28}
                      height={CAR_L + 28}
                      rx={30}
                      className={cx(a.sceneHalo, on && a.sceneHaloOn)}
                    />
                    <rect x={-CAR_W / 2} y={-CAR_L / 2} width={CAR_W} height={CAR_L} rx={11} className={a.sceneCar} />
                    <rect x={-CAR_W / 2 + 6} y={-CAR_L / 2 + 12} width={CAR_W - 12} height={14} rx={4} className={a.sceneGlass} />
                  </g>
                  <circle r={20} className={a.sceneTag} />
                  <text className={a.sceneLetter} textAnchor="middle" dominantBaseline="central">
                    {c.id}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>
        {figureUrl ? (
          // La figura del quiz, nell'angolo vuoto dell'incrocio.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={figureUrl} alt="La figura del quiz" className={a.sceneFigure} />
        ) : null}
      </div>

      <div className={a.scenePanel}>
        <h1 className={a.in} style={{ ["--k" as string]: 2 }}>
          {scene.question}
        </h1>
        <p className={cx(a.sceneSetup, a.in)} style={{ ["--k" as string]: 3 }}>
          {scene.setup}
        </p>
        <ol className={a.sceneSteps}>
          {scene.steps.slice(0, shown).map((s, i) => (
            <li key={i} className={cx(a.sceneStepIn, i === shown - 1 && a.sceneStepNow)}>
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
    </div>
  );
}

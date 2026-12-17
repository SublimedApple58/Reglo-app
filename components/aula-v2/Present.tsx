"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Sheet, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import type { LivePresentation } from "@/lib/aula/v2-preview";
import { SlideView } from "./SlideView";
import { QuizSheet } from "./QuizSheet";
import a from "./aula.module.css";

const svg = (d: string, size = 22) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);

/** Presentazione a schermo intero, generata dal vivo dalla lezione. */
export function AulaPresent({
  pres,
  initialSlide,
  backHref,
  vista,
}: {
  pres: LivePresentation;
  initialSlide: number;
  backHref: string;
  vista?: string;
}) {
  const router = useRouter();
  const total = pres.slides.length;
  const [i, setI] = useState(Math.min(Math.max(initialSlide, 0), total - 1));
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set(vista === "soluzione" ? [initialSlide] : []));
  const [awake, setAwake] = useState(true);
  const [index, setIndex] = useState(vista === "indice");
  const [quizFor, setQuizFor] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keepAwake = vista === "comandi" || vista === "indice";

  const wake = useCallback(() => {
    setAwake(true);
    if (timer.current) clearTimeout(timer.current);
    if (!keepAwake) timer.current = setTimeout(() => setAwake(false), 2000);
  }, [keepAwake]);

  useEffect(() => {
    if (vista === "pulita") setAwake(false);
    else wake();
  }, [wake, vista]);

  const go = useCallback((d: number) => setI((x) => Math.min(total - 1, Math.max(0, x + d))), [total]);
  const exit = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    router.push(backHref);
  }, [router, backHref]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (index || quizFor) return;
      if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key)) {
        e.preventDefault();
        go(1);
      } else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key)) {
        e.preventDefault();
        go(-1);
      } else if (e.key === "Escape") exit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, exit, index, quizFor]);

  const section = [...pres.sections].reverse().find((x) => i >= x.start) ?? null;
  const slide = pres.slides[i];

  return (
    <div className={s.root}>
      <div className={cx(a.show, awake && a.awake)} onPointerMove={wake}>
        <div className={a.progress}>
          <i style={{ width: `${((i + 1) / total) * 100}%` }} />
        </div>
        <div className={a.stage} onClick={(e) => {
            if (!(e.target as HTMLElement).closest("button")) go(1);
          }}>
          <SlideView
            key={i}
            slide={slide}
            assets={pres.assets}
            reveal={revealed.has(i)}
            onReveal={() => setRevealed((r) => new Set(r).add(i))}
            onQuiz={() => setQuizFor(section?.title ?? null)}
            onNext={() => go(1)}
          />
        </div>

        <div className={a.controls}>
          <div className={a.ctlWhere}>
            {pres.chapterTitle}
            {section ? ` · ${section.title}` : ""}
          </div>
          <div className={a.ctlNav}>
            <button type="button" className={a.ctlRound} aria-label="Slide precedente" disabled={i === 0} onClick={() => go(-1)}>
              {svg("M15 18l-6-6 6-6")}
            </button>
            <span className={cx(a.ctlCount, s.num)}>
              {i + 1} di {total}
            </span>
            <button type="button" className={a.ctlRound} aria-label="Slide successiva" disabled={i === total - 1} onClick={() => go(1)}>
              {svg("M9 18l6-6-6-6")}
            </button>
          </div>
          <div className={a.ctlRight}>
            {pres.sections.length > 1 ? (
              <button type="button" className={a.ctlPill} onClick={() => setIndex(true)}>
                Temi
              </button>
            ) : null}
            <button
              type="button"
              className={cx(a.ctlPill, a.ctlIcon)}
              aria-label="Schermo intero"
              onClick={() =>
                document.fullscreenElement ? void document.exitFullscreen() : void document.documentElement.requestFullscreen()
              }
            >
              {svg("M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5", 20)}
            </button>
            <button type="button" className={a.ctlPill} onClick={exit}>
              Esci
            </button>
          </div>
        </div>
      </div>

      <Sheet open={index} onClose={() => setIndex(false)} label="Temi">
        <h2 className={s.title}>Temi</h2>
        <p className={s.callout} style={{ marginTop: 8 }}>
          {pres.chapterTitle}
        </p>
        <div style={{ marginTop: 20 }}>
          {pres.sections.map((x, n) => {
            const on = section?.slug === x.slug;
            return (
              <button
                key={x.slug}
                type="button"
                className={cx(a.indexRow, on && a.indexOn)}
                onClick={() => {
                  setI(x.start);
                  setIndex(false);
                }}
              >
                <span className={cx(a.indexN, s.num)}>{n + 1}</span>
                <span className={a.indexT}>{x.title}</span>
                <span className={cx(a.indexV, s.num)}>{on ? `slide ${i - x.start + 1} di ${x.slides}` : `${x.slides} slide`}</span>
              </button>
            );
          })}
        </div>
      </Sheet>

      <QuizSheet
        open={quizFor !== null}
        onClose={() => setQuizFor(null)}
        source={{ chapterNumber: pres.chapterNumber, chapterTitle: pres.chapterTitle, topicTitle: quizFor }}
      />
    </div>
  );
}

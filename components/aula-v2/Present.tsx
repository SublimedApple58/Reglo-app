"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Sheet, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import type { LivePresentation } from "@/lib/aula/live-presentation";
import { SlideView, slideSteps } from "./SlideView";
import { QuizSheet } from "./QuizSheet";
import { LessonPill } from "./lesson/LessonPill";
import { useLessonMaybe } from "./lesson/LessonProvider";
import { saveResume } from "@/lib/aula/resume";
import { fitShortLines } from "./fit-text";
import a from "./aula.module.css";
import { BusyLabel } from "./BusyLabel";
import { useWait } from "./useWait";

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
  tema = null,
  initialStep = 0,
  remember = true,
}: {
  pres: LivePresentation;
  initialSlide: number;
  initialStep?: number;
  backHref: string;
  /** Tema presentato da solo (per «Riprendi»); null = tutto l'argomento. */
  tema?: string | null;
  /** «Riprendi» vale per le lezioni di Reglo; le presentazioni tue non lo salvano. */
  remember?: boolean;
}) {
  const wait = useWait();
  const waitGo = wait.go;
  const lessonCtx = useLessonMaybe();
  const inLesson = !!lessonCtx?.lesson;
  const busySheet = !!lessonCtx?.confirming;
  const total = pres.slides.length;
  const [i, setI] = useState(Math.min(Math.max(initialSlide, 0), total - 1));
  /** Slide che sta uscendo in dissolvenza (come nel deck). */
  const [out, setOut] = useState<number | null>(null);
  /** Passi fatti nell'animazione della slide corrente. */
  const [step, setStep] = useState(() =>
    Math.min(initialStep, slideSteps(pres.slides[Math.min(Math.max(initialSlide, 0), pres.slides.length - 1)])),
  );
  const outTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set());
  const [awake, setAwake] = useState(true);
  const [index, setIndex] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [quizFor, setQuizFor] = useState<{ topicTitle: string | null; topicSlug: string | null } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const wake = useCallback(() => {
    setAwake(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setAwake(false), 2000);
  }, []);

  useEffect(() => {
    wake();
  }, [wake]);

  const stepsHere = (n: number) => slideSteps(pres.slides[n]);
  const jump = useCallback(
    (n: number) => {
      const to = Math.min(total - 1, Math.max(0, n));
      if (to === i) return;
      setOut(i);
      setI(to);
      setStep(0);
      if (outTimer.current) clearTimeout(outTimer.current);
      outTimer.current = setTimeout(() => setOut(null), 320);
    },
    [i, total],
  );
  // Avanti: nelle animazioni prima i passi (un veicolo alla volta), poi la slide dopo.
  const go = useCallback(
    (d: number) => {
      if (d > 0 && step < stepsHere(i)) setStep(step + 1);
      else jump(i + d);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [i, step, jump],
  );
  const exit = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    waitGo("exit", backHref);
  }, [waitGo, backHref]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (index || quizFor || sourcesOpen || busySheet) return;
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
  }, [go, exit, index, quizFor, sourcesOpen, busySheet]);

  // «Riprendi»: a ogni cambio di slide la posizione resta su questo PC.
  useEffect(() => {
    if (!remember) return;
    saveResume({
      chapterNumber: pres.chapterNumber,
      chapterTitle: pres.chapterTitle,
      tema,
      title: (tema ? pres.sections.find((x) => x.slug === tema)?.title : null) ?? pres.chapterTitle,
      slide: i + 1,
      total,
      format: pres.format,
    });
  }, [i, total, tema, pres, remember]);

  // Lezioni v2: la slide sta nell'indirizzo (senza navigare), così un refresh torna alla stessa slide e la console
  // la manda come `view` della lezione.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("slide") === String(i + 1)) return;
    url.searchParams.set("slide", String(i + 1));
    url.searchParams.delete("passo");
    window.history.replaceState(null, "", url);
  }, [i]);

  const section = [...pres.sections].reverse().find((x) => i >= x.start) ?? null;
  // Il tema proiettato va all'argomento live della lezione (l'app mostra il tema, non solo il capitolo).
  const showTheme = lessonCtx?.showTheme;
  const sectionSlug = section?.slug ?? null;
  useEffect(() => {
    if (!showTheme || pres.chapterNumber <= 0) return;
    showTheme({ chapterNumber: pres.chapterNumber, slug: sectionSlug });
  }, [showTheme, pres.chapterNumber, sectionSlug]);
  useEffect(() => (showTheme ? () => showTheme(null) : undefined), [showTheme]);
  const slide = pres.slides[i];
  const slideSources = slide?.kind === "lesson" ? slide.sources : [];

  // Titoli e schede mai spezzati in righe da una o due parole (rifiniture): si misura prima del primo fotogramma.
  const stageRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    fitShortLines(el);
    // La prima misura può usare il font di riserva: si rifà a font caricato.
    let live = true;
    void document.fonts?.ready.then(() => live && fitShortLines(el));
    const ro = new ResizeObserver(() => fitShortLines(el));
    ro.observe(el);
    const watch = () => {
      for (const t of el.querySelectorAll("h1, [data-fit-text]")) ro.observe(t);
    };
    watch();
    // Parte della slide (la scena, le figure) entra dopo il primo render: si rimisura quando arriva.
    // Il callback arriva prima del disegno: il titolo grande non si vede mai.
    const sel = "h1, [data-fit-text]";
    const mo = new MutationObserver((list) => {
      const hit = list.some((m) =>
        [...m.addedNodes].some((n) => n instanceof HTMLElement && (n.matches(sel) || !!n.querySelector(sel))),
      );
      if (!hit) return;
      watch();
      fitShortLines(el);
    });
    mo.observe(el, { childList: true, subtree: true });
    return () => {
      live = false;
      mo.disconnect();
      ro.disconnect();
    };
  }, [i]);

  const sideButtons = (
    <>
      {slideSources.length ? (
        <button type="button" className={cx(a.ctlPill, s.fade)} onClick={() => setSourcesOpen(true)}>
          Fonti
        </button>
      ) : null}
      {pres.sections.length > 1 ? (
        <button type="button" className={a.ctlPill} onClick={() => setIndex(true)}>
          Temi
        </button>
      ) : null}
    </>
  );
  const fullscreen = (
    <button
      type="button"
      className={cx(a.ctlPill, a.ctlIcon)}
      aria-label="Schermo intero"
      onClick={() => (document.fullscreenElement ? void document.exitFullscreen() : void document.documentElement.requestFullscreen())}
    >
      {svg("M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5", 18)}
    </button>
  );

  return (
    <div className={s.root}>
      <div className={cx(a.show, awake && a.awake)} onPointerMove={wake}>
        <div className={a.progress}>
          <i style={{ width: `${((i + 1) / total) * 100}%` }} />
        </div>
        <div ref={stageRef} className={a.stage} onClick={(e) => {
            if (!(e.target as HTMLElement).closest("button")) go(1);
          }}>
          {out !== null && out !== i ? (
            <div key={`out${out}`} className={a.slideOut} style={{ position: "absolute", inset: 0 }}>
              <SlideView slide={pres.slides[out]} assets={pres.assets} animate={false} sceneStep={stepsHere(out)} />
            </div>
          ) : null}
          <SlideView
            key={i}
            slide={slide}
            assets={pres.assets}
            reveal={revealed.has(i)}
            onReveal={() => setRevealed((r) => new Set(r).add(i))}
            onQuiz={() => setQuizFor({ topicTitle: section?.title ?? null, topicSlug: section?.slug ?? null })}
            onNext={() => go(1)}
            sceneStep={step}
            onReplay={() => setStep(0)}
            topic={section?.title ?? null}
          />
        </div>

        <div className={a.controls}>
          <div className={a.ctlLeft}>
            <span className={a.ctlWhere}>
              {pres.chapterTitle}
              {section ? ` · ${section.title}` : ""}
            </span>
            {inLesson ? sideButtons : null}
            {pres.chapterNumber > 0 ? (
              <button type="button" className={a.ctlPill} onClick={() => setQuizFor({ topicTitle: null, topicSlug: null })}>
                {svg("M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4.5M12 18h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z", 18)}
                Quiz su questo argomento
              </button>
            ) : null}
            {fullscreen}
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
            {inLesson ? <LessonPill float /> : sideButtons}
            <button
              type="button"
              className={a.ctlPill}
              style={{ position: "relative" }}
              aria-busy={wait.busy === "exit" || undefined}
              onClick={exit}
            >
              <BusyLabel on={wait.busy === "exit"}>Esci</BusyLabel>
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
                  jump(x.start);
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

      <Sheet open={sourcesOpen} onClose={() => setSourcesOpen(false)} label="Fonti della slide">
        <h2 className={s.title}>Fonti della slide</h2>
        <p className={s.callout} style={{ marginTop: 8 }}>
          Quello che dice la slide viene da qui, parola per parola.
        </p>
        <div style={{ marginTop: 28 }}>
          {slideSources.map((x, n) => (
            <div key={n} className={a.srcRow}>
              <div className={a.srcTitle}>{x.title}</div>
              <p className={a.srcQuote}>
                <b>{x.ref}</b> · «{x.quote}»
              </p>
            </div>
          ))}
        </div>
        <p className={s.meta} style={{ marginTop: 28 }}>
          Testo non ufficiale, fonte Normattiva.
        </p>
      </Sheet>

      <QuizSheet
        open={quizFor !== null}
        onClose={() => setQuizFor(null)}
        source={{ chapterNumber: pres.chapterNumber, chapterTitle: pres.chapterTitle, ...quizFor }}
      />
    </div>
  );
}

"use client";

import { QuizFigure, isCompositeFigure } from "@/components/sala-quiz/QuizFigure";
import { useEffect, useState, type ReactNode } from "react";
import type { SlideBlock } from "@/lib/aula/slides";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import { cx } from "@/components/sala-quiz/ui";
import { sceneFor } from "@/lib/aula/scenes";
import { SceneStill, SceneView } from "./Scene";
import a from "./aula.module.css";

/** I numeri con l'unità (50 km/h, 100 metri) contano fino al loro valore, come nel deck. */
const COUNT_RE = /(\d{2,3})(\s?(?:km\/h|metri|m\b|%))/g;

function Count({ to, delay }: { to: number; delay: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now() + delay;
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / 400));
      setV(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, delay]);
  return <span className={a.count}>{v}</span>;
}

function withCounts(text: string, animate: boolean): ReactNode {
  if (!animate) return text;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(COUNT_RE)) {
    out.push(text.slice(last, m.index));
    out.push(<Count key={m.index} to={Number(m[1])} delay={220} />);
    out.push(m[2]);
    last = (m.index ?? 0) + m[0].length;
  }
  if (!out.length) return text;
  out.push(text.slice(last));
  return out;
}

/** Frasi di un paragrafo, se è lungo e ne ha almeno tre (non spezza «art. 145», «c. 2»). */
function splitSentences(text: string): string[] | null {
  if (text.length < 220) return null;
  const parts = text.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý«])/).map((x) => x.trim()).filter(Boolean);
  return parts.length >= 3 ? parts : null;
}

/** Ingresso sfalsato come nel deck: ogni elemento sale e compare, uno dopo l'altro. */
const k = (n: number) => ({ ["--k" as string]: n });

/** Fonte di una slide della lezione in aula: la frase della legge, parola per parola. */
export type LessonSource = { title: string; ref: string; quote: string };

/** Una slide della presentazione generata dal vivo dalla lezione. */
export type LiveSlide =
  /**
   * Slide della lezione in aula (piano 008): titolo, 2 righe o 3 punti, figure
   * in fila. Con una scena, «Avanti» la fa partire dentro la stessa slide.
   */
  | {
      kind: "lesson";
      role: "cover" | "concept" | "family" | "recap" | "quiz";
      title: string;
      text?: string;
      points?: string[];
      figures: Array<{ r2Key: string; name: string }>;
      scene?: string;
      /** Fotogramma fermo di una scena accanto a una slide di solo testo. */
      aside?: string;
      /** Passo della scena accanto (assente: il fotogramma della miniatura). */
      asideStep?: number;
      sources: LessonSource[];
    }
  | { kind: "cover"; chapterNumber: number; title: string; sub: string }
  | { kind: "topicTitle"; title: string; kicker: string }
  | { kind: "blocks"; blocks: SlideBlock[] }
  /** Figura del quiz con la sua animazione (lib/aula/scenes.ts). */
  | { kind: "scene"; r2Key: string; heading: string }
  | { kind: "end"; topicTitle: string; nextTitle: string | null };

/** Passi dentro una slide: i veicoli di una scena; nella lezione in aula +1 (prima la slide, poi la scena). */
export function slideSteps(slide: LiveSlide | undefined): number {
  if (!slide) return 0;
  if (slide.kind === "scene") return sceneFor(slide.r2Key)?.steps.length ?? 0;
  if (slide.kind === "lesson" && slide.scene) return (sceneFor(slide.scene)?.steps.length ?? 0) + 1;
  return 0;
}

export type SlideAssets = {
  images: Record<string, string | null>;
  questions: Record<string, { questionText: string; imageUrl: string | null; correctAnswer: boolean }>;
};

export function SlideView({
  slide,
  assets,
  reveal,
  onReveal,
  onQuiz,
  onNext,
  animate = true,
  sceneStep = 0,
  onReplay,
  topic = null,
}: {
  /** Tema presentato da solo (per la slide «Quiz in classe»). */
  topic?: string | null;
  slide: LiveSlide;
  assets: SlideAssets;
  reveal?: boolean;
  onReveal?: () => void;
  onQuiz?: () => void;
  onNext?: () => void;
  animate?: boolean;
  sceneStep?: number;
  onReplay?: () => void;
}) {
  const style = undefined;
  const still = !animate && a.still;
  if (slide.kind === "lesson") {
    return (
      <LessonSlide
        slide={slide}
        assets={assets}
        still={!animate}
        onQuiz={onQuiz}
        sceneStep={sceneStep}
        onReplay={onReplay}
        topic={topic}
      />
    );
  }
  if (slide.kind === "scene") {
    const scene = sceneFor(slide.r2Key);
    if (scene)
      return (
        <div className={cx(a.slide, still)}>
          <SceneView
            scene={scene}
            step={sceneStep}
            figureUrl={assets.images[slide.r2Key] ?? null}
            onReplay={() => onReplay?.()}
          />
        </div>
      );
  }
  if (slide.kind === "cover") {
    const icon = quizChapterIconSrc(slide.chapterNumber);
    return (
      <div className={cx(a.slide, a.slideCenter, still)} style={style}>
        {icon ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={cx(a.coverIcon, a.inPop)} style={k(0)} src={icon} alt="" />
        ) : null}
        <h1 className={a.in} style={k(1)}>{slide.title}</h1>
        <p className={cx(a.slideSub, a.in)} style={k(2)}>{slide.sub}</p>
      </div>
    );
  }
  if (slide.kind === "topicTitle") {
    return (
      <div className={cx(a.slide, a.slideCenter, still)} style={style}>
        <h1 className={a.in} style={k(0)}>{slide.title}</h1>
        <p className={cx(a.slideSub, a.in)} style={k(1)}>{slide.kicker}</p>
      </div>
    );
  }
  if (slide.kind === "end") {
    return (
      <div className={cx(a.slide, a.slideCenter, a.slideEnd, still)} style={style}>
        <h1 className={a.in} style={k(0)}>{slide.topicTitle}</h1>
        <p className={cx(a.slideSub, a.in)} style={k(1)}>Fine del tema</p>
        <div className={cx(a.endBtns, a.in)} style={k(2)}>
          <button type="button" className={cx(a.endBtn, a.endBtnPrimary)} onClick={onQuiz}>
            Quiz in classe su questo tema
          </button>
          {slide.nextTitle ? (
            <button type="button" className={cx(a.endBtn, a.endBtnSecondary)} onClick={onNext}>
              Avanti: {slide.nextTitle}
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  if (slide.kind === "scene") return <div className={a.slide} />;
  const blocks = slide.blocks;
  const heading = blocks.find((b) => b.type === "heading") as Extract<SlideBlock, { type: "heading" }> | undefined;
  const quiz = blocks.find((b) => b.type === "quizRef") as Extract<SlideBlock, { type: "quizRef" }> | undefined;
  if (quiz) {
    const q = assets.questions[quiz.questionId];
    if (!q) return <div className={a.slide} style={style} />;
    return (
      <div className={cx(a.slide, still)} style={style}>
        <div className={a.slideQ}>
          <div>
            <p className={cx(a.slideQText, a.in)} style={k(1)}>{q.questionText}</p>
            <div className={cx(a.slideAnswers, a.in)} style={k(2)}>
              {[true, false].map((v) => (
                <span
                  key={String(v)}
                  className={cx(
                    a.slideAns,
                    reveal && v === q.correctAnswer && a.slideAnsRight,
                    reveal && v !== q.correctAnswer && a.slideAnsOff,
                  )}
                >
                  {v ? "Vero" : "Falso"}
                </span>
              ))}
              {!reveal ? (
                <button
                  type="button"
                  className={cx(a.endBtn, a.endBtnPrimary)}
                  style={{ height: "9cqh" }}
                  onClick={onReveal}
                >
                  Vedi soluzione
                </button>
              ) : null}
            </div>
          </div>
          {q.imageUrl ? (
            <div className={cx(a.slideQImg, a.inPop)} style={k(2)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={q.imageUrl} alt="" />
            </div>
          ) : null}
        </div>
      </div>
    );
  }
  const images = blocks.filter((b) => b.type === "image") as Extract<SlideBlock, { type: "image" }>[];
  const texts = blocks.filter((b) => b.type === "text") as Extract<SlideBlock, { type: "text" }>[];
  const bullets = blocks.find((b) => b.type === "bullets") as Extract<SlideBlock, { type: "bullets" }> | undefined;
  const trap = heading?.text === "Attenzione nei quiz";
  // Un paragrafo lungo da solo è un muro di testo: in classe diventa una frase per riga, che entrano una alla volta.
  const points = texts.length === 1 && !texts[0].note && !bullets ? splitSentences(texts[0].text) : null;

  return (
    <div className={cx(a.slide, trap && a.slideTrap, still)} style={style}>
      {heading ? <h1 className={a.in} style={k(0)}>{heading.text}</h1> : null}
      {points ? (
        <ul className={a.slideBullets}>
          {points.map((it, i) => (
            <li key={i} className={a.in} style={k(1 + i)}>
              {withCounts(it, animate)}
            </li>
          ))}
        </ul>
      ) : texts.length ? (
        <div className={a.slideTexts}>
          {texts.map((t, i) => (
            <p key={i} className={cx(a.slideText, a.in)} style={k(1 + i)}>
              {withCounts(t.text, animate)}
              {t.note ? <span className={a.slideNote}>{t.note}</span> : null}
            </p>
          ))}
        </div>
      ) : null}
      {bullets ? (
        <ul className={a.slideBullets}>
          {bullets.items.map((it, i) => (
            <li key={i} className={a.in} style={k(1 + i)}>
              {withCounts(it, animate)}
            </li>
          ))}
        </ul>
      ) : null}
      {images.length ? (
        <div className={a.slideImgs}>
          {images.map((im, i) => (
            <figure key={i} className={cx(a.slideImg, a.inPop, isCompositeFigure(assets.images[im.r2Key]) && a.slideImgWide)} style={k(1 + texts.length + i)}>
              <div>
                {assets.images[im.r2Key] ? <QuizFigure src={assets.images[im.r2Key]!} alt={im.caption ?? ""} className={a.qfig} /> : null}
              </div>
              {im.caption ? <figcaption>{im.caption}</figcaption> : null}
            </figure>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Slide della lezione in aula (piano 008), 1:1 con le anteprime approvate:
 * titolo, al massimo 2 righe o 3 punti, figure in fila con il nome. Con una
 * scena: al primo «Avanti» la slide sfuma e la scena entra al suo posto
 * (stessa slide, solo opacity e transform).
 */
function LessonSlide({
  slide,
  assets,
  still,
  onQuiz,
  sceneStep,
  onReplay,
  topic,
}: {
  topic?: string | null;
  slide: Extract<LiveSlide, { kind: "lesson" }>;
  assets: SlideAssets;
  still: boolean;
  onQuiz?: () => void;
  sceneStep: number;
  onReplay?: () => void;
}) {
  const scene = slide.scene ? sceneFor(slide.scene) : null;
  const showScene = !!scene && sceneStep > 0;
  if (slide.role === "quiz") {
    return (
      <div className={cx(a.slide, a.slideCenter, still && a.still)}>
        <h1 className={a.in} style={k(0)}>{slide.title}</h1>
        <p className={cx(a.slideSub, a.in)} style={k(1)}>
          {slide.text ?? (topic ? `Domande d'esame su «${topic}»` : "Domande d'esame su tutto l'argomento")}
        </p>
        {onQuiz ? (
          <div className={cx(a.endBtns, a.in)} style={k(2)}>
            <button type="button" className={cx(a.endBtn, a.endBtnPrimary)} onClick={onQuiz}>
              Inizia
            </button>
          </div>
        ) : null}
      </div>
    );
  }
  const cover = slide.role === "cover";
  // Solo testo: mai un paragrafo in alto e il resto vuoto. Con una scena (la sua
  // o una del tema) il fotogramma fermo sta accanto; senza, testo grande al centro.
  const solo = !cover && !slide.points && !slide.figures.length;
  const asideKey = solo ? (slide.scene ?? slide.aside ?? null) : null;
  const head = (
    <>
      <h1 className={a.in} style={k(0)}>{slide.title}</h1>
      {slide.text ? (
        <div className={a.slideTexts}>
          <p className={cx(a.slideText, a.in)} style={k(1)}>{slide.text}</p>
        </div>
      ) : null}
    </>
  );
  const body = solo ? (
    <div
      className={cx(a.slide, asideKey ? a.lessonSide : a.lessonSolo, still && a.still, showScene && a.lessonAway)}
      aria-hidden={showScene || undefined}
    >
      {asideKey ? (
        <>
          <div className={a.lessonSideText}>{head}</div>
          <div className={cx(a.lessonSideArt, a.inPop)} style={k(2)}>
            {/* Con la sua scena: il quadro da cui parte l'animazione dopo «Avanti». */}
            <SceneStill sceneKey={asideKey} step={slide.scene ? 0 : slide.asideStep} fullView />
          </div>
        </>
      ) : (
        head
      )}
    </div>
  ) : (
    <div className={cx(a.slide, cover && a.lessonCover, still && a.still, showScene && a.lessonAway)} aria-hidden={showScene || undefined}>
      <h1 className={a.in} style={k(0)}>{slide.title}</h1>
      {slide.text ? (
        <div className={a.slideTexts}>
          <p className={cx(a.slideText, a.in)} style={k(1)}>{slide.text}</p>
        </div>
      ) : null}
      {slide.points && !slide.figures.length && !cover ? (
        // Senza figure i punti diventano schede affiancate (piano 008, fase 5): il termine in grande, il resto sotto.
        <ol className={a.lessonCards} style={{ ["--n" as string]: slide.points.length }}>
          {slide.points.map((p, i) => {
            const cut = p.indexOf(": ");
            return (
              <li key={i} className={cx(a.lessonCard, a.inPop)} style={k(1 + i)}>
                <span className={a.lessonCardN}>{i + 1}</span>
                {cut > 0 ? (
                  <span className={a.lessonCardBody}>
                    <strong>{p.slice(0, cut)}</strong>
                    <span data-fit-text>{p.slice(cut + 2)}</span>
                  </span>
                ) : (
                  <span className={a.lessonCardBody}>
                    <strong className={a.lessonCardSolo} data-fit-text>
                      {p}
                    </strong>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      ) : slide.points ? (
        <ul className={cx(a.slideBullets, a.lessonPoints)}>
          {slide.points.map((p, i) => (
            <li key={i} className={a.in} style={k(1 + i)}>
              {p}
            </li>
          ))}
        </ul>
      ) : null}
      {slide.figures.length ? (
        <div className={cx(a.slideImgs, a.lessonImgs)}>
          {slide.figures.map((f, i) => (
            <figure key={f.r2Key} className={cx(a.slideImg, a.inPop, isCompositeFigure(assets.images[f.r2Key]) && a.slideImgWide)} style={k(2 + i)}>
              <div>
                {assets.images[f.r2Key] ? <QuizFigure src={assets.images[f.r2Key]!} className={a.qfig} /> : null}
              </div>
              <figcaption>{f.name}</figcaption>
            </figure>
          ))}
        </div>
      ) : null}
    </div>
  );
  if (!scene) return body;
  return (
    <>
      {body}
      {showScene ? (
        <div className={cx(a.slide, a.lessonScene, still && a.still)}>
          <SceneView
            scene={scene}
            step={sceneStep - 1}
            figureUrl={assets.images[slide.scene!] ?? null}
            onReplay={() => onReplay?.()}
          />
        </div>
      ) : null}
    </>
  );
}

"use client";

import type { SlideBlock } from "@/lib/aula/slides";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import { cx } from "@/components/sala-quiz/ui";
import a from "./aula.module.css";

/** Una slide della presentazione generata dal vivo dalla lezione. */
export type LiveSlide =
  | { kind: "cover"; chapterNumber: number; title: string; sub: string }
  | { kind: "topicTitle"; title: string; kicker: string }
  | { kind: "blocks"; blocks: SlideBlock[] }
  | { kind: "end"; topicTitle: string; nextTitle: string | null };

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
}: {
  slide: LiveSlide;
  assets: SlideAssets;
  reveal?: boolean;
  onReveal?: () => void;
  onQuiz?: () => void;
  onNext?: () => void;
  animate?: boolean;
}) {
  const style = animate ? undefined : { animation: "none" };
  if (slide.kind === "cover") {
    const icon = quizChapterIconSrc(slide.chapterNumber);
    return (
      <div className={cx(a.slide, a.slideCenter)} style={style}>
        {icon ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={a.coverIcon} src={icon} alt="" />
        ) : null}
        <h1>{slide.title}</h1>
        <p className={a.slideSub}>{slide.sub}</p>
      </div>
    );
  }
  if (slide.kind === "topicTitle") {
    return (
      <div className={cx(a.slide, a.slideCenter)} style={style}>
        <p className={a.slideKicker}>{slide.kicker}</p>
        <h1>{slide.title}</h1>
      </div>
    );
  }
  if (slide.kind === "end") {
    return (
      <div className={cx(a.slide, a.slideCenter, a.slideEnd)} style={style}>
        <p className={a.slideKicker}>Fine del tema</p>
        <h1>{slide.topicTitle}</h1>
        <div className={a.endBtns}>
          <button type="button" className={cx(a.endBtn, a.endBtnPrimary)} onClick={onQuiz}>
            Quiz in classe su questo tema
          </button>
          {slide.nextTitle ? (
            <button type="button" className={cx(a.endBtn, a.endBtnOutline)} onClick={onNext}>
              Avanti: {slide.nextTitle}
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  const blocks = slide.blocks;
  const heading = blocks.find((b) => b.type === "heading") as Extract<SlideBlock, { type: "heading" }> | undefined;
  const quiz = blocks.find((b) => b.type === "quizRef") as Extract<SlideBlock, { type: "quizRef" }> | undefined;
  if (quiz) {
    const q = assets.questions[quiz.questionId];
    if (!q) return <div className={a.slide} style={style} />;
    return (
      <div className={a.slide} style={style}>
        <p className={a.slideKicker} style={{ margin: 0 }}>
          Vero o falso?
        </p>
        <div className={a.slideQ}>
          <div>
            <p className={a.slideQText}>{q.questionText}</p>
            <div className={a.slideAnswers}>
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
                  style={{ height: "9cqh", marginLeft: "1cqw" }}
                  onClick={onReveal}
                >
                  Vedi soluzione
                </button>
              ) : null}
            </div>
          </div>
          {q.imageUrl ? (
            <div className={a.slideQImg}>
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

  return (
    <div className={cx(a.slide, trap && a.slideTrap)} style={style}>
      {heading ? <h1>{heading.text}</h1> : null}
      {texts.length ? (
        <div className={a.slideTexts}>
          {texts.map((t, i) => (
            <p key={i} className={a.slideText}>
              {t.text}
              {t.note ? <span className={a.slideNote}>{t.note}</span> : null}
            </p>
          ))}
        </div>
      ) : null}
      {bullets ? (
        <ul className={a.slideBullets}>
          {bullets.items.map((it, i) => (
            <li key={i}>{it}</li>
          ))}
        </ul>
      ) : null}
      {images.length ? (
        <div className={a.slideImgs}>
          {images.map((im, i) => (
            <figure key={i} className={a.slideImg}>
              <div>
                {assets.images[im.r2Key] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={assets.images[im.r2Key]!} alt={im.caption ?? ""} />
                ) : null}
              </div>
              {im.caption ? <figcaption>{im.caption}</figcaption> : null}
            </figure>
          ))}
        </div>
      ) : null}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { hintParagraphs, salaApi, type QuizResult, type TheoryTopicLink } from "./api";
import { LessonSheet } from "./Theory";
import { minutesText, truthLabel } from "./format";
import type { QuizKind } from "./SalaQuizApp";
import { Bone, Button, ChapterIcon, ProgressBar, cascade, cx } from "./ui";
import s from "./sala.module.css";

const graded = (kind: QuizKind) => kind === "EXAM" || kind === "SCHEDA_ESAME" || kind === "SCHEDA";

function heading(kind: QuizKind, r: QuizResult) {
  // All'esame le domande senza risposta contano come errori (REG-977): si
  // dicono a parte, così l'esito torna con i numeri.
  const skipped = kind === "EXAM" || kind === "SCHEDA_ESAME" ? r.skippedCount : 0;
  const errors =
    (r.wrongCount === 1 ? "1 errore" : `${r.wrongCount} errori`) +
    (skipped > 0 ? ` e ${skipped} senza risposta` : "");
  if (graded(kind) && r.passed !== null) {
    const what = kind === "SCHEDA" ? "Scheda" : kind === "SCHEDA_ESAME" ? "Scheda d'esame" : "Simulazione";
    if (r.passed) {
      return {
        title: `${what} superata`,
        text:
          r.wrongCount === 0 && skipped === 0
            ? "Nessun errore: all'esame sarebbe andata benissimo."
            : `${errors[0].toUpperCase()}${errors.slice(1)} su ${r.totalQuestions}: all'esame sarebbe andata bene.`,
        icon: "/images/sala-quiz/trofeo.png",
      };
    }
    return {
      title: `${what} non superata`,
      text: `${errors[0].toUpperCase()}${errors.slice(1)}: all'esame se ne possono fare al massimo 3. Guarda le correzioni qui sotto e riprova.`,
      icon: "/images/3d/esame-3d.png",
    };
  }
  return {
    title:
      kind === "REVIEW" ? "Ripasso finito" : kind === "TOPIC" ? "Quiz del tema finito" : "Esercitazione finita",
    text:
      r.wrongCount === 0
        ? "Tutte giuste. Ottimo lavoro."
        : `${r.correctCount} giuste e ${errors}. Ripassa le correzioni qui sotto.`,
    icon: "/images/3d/cartellina.png",
  };
}

/** Spiegazione accorciata: le ministeriali arrivano a 30 righe. */
function HintBox({ paragraphs }: { paragraphs: string[] }) {
  const [open, setOpen] = useState(false);
  const long = paragraphs.length > 3 || paragraphs.join(" ").length > 360;
  const shown = open || !long ? paragraphs : paragraphs.slice(0, 2);
  return (
    <div className={s.hint} style={{ marginTop: 12 }}>
      {shown.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      {long && !open ? (
        <div style={{ marginTop: 12 }}>
          <Button variant="secondary" size="small" onClick={() => setOpen(true)}>
            Leggi tutta la spiegazione
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function Result({
  sessionId,
  kind,
  linked,
  againLabel,
  backLabel = "Torna ai quiz",
  onAgain,
  onBack,
  onLink,
  onError,
}: {
  sessionId: string;
  kind: QuizKind;
  linked: boolean;
  againLabel: string;
  backLabel?: string;
  onAgain: () => void;
  onBack: () => void;
  onLink: () => void;
  onError: (e: unknown) => void;
}) {
  const [r, setR] = useState<QuizResult | null>(null);
  const [lesson, setLesson] = useState<TheoryTopicLink | null>(null);
  useEffect(() => {
    salaApi.result(sessionId).then(setR).catch(onError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  if (!r) {
    return (
      <main className={s.screen} style={{ paddingTop: 48, paddingBottom: 48 }}>
        <Bone h={200} r={24} />
        <div className={s.resCols}>
          <div>
            {[0, 1, 2].map((i) => (
              <Bone key={i} h={96} style={{ marginTop: 24 }} />
            ))}
          </div>
          <div>
            {[0, 1, 2, 3].map((i) => (
              <Bone key={i} h={20} r={6} style={{ marginTop: 32 }} />
            ))}
          </div>
        </div>
      </main>
    );
  }

  const h = heading(kind, r);
  const duration = r.durationSec;

  return (
    <>
      <main className={s.screen} style={{ paddingTop: 48, paddingBottom: 48 }} data-testid="sala-result">
        <section className={cx(s.hero, s.resHero, s.enter)} style={cascade(0)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={h.icon} alt="" />
          <div>
            <h1 className={s.title}>{h.title}</h1>
            <p className={s.callout} style={{ marginTop: 8 }}>
              {h.text}
            </p>
          </div>
          <div className={s.stats}>
            <div className={s.stat}>
              <b className={s.num}>{r.correctCount}</b>
              <span>giuste</span>
            </div>
            <div className={s.stat}>
              <b className={s.num}>{r.wrongCount}</b>
              <span>{r.wrongCount === 1 ? "errore" : "errori"}</span>
            </div>
            <div className={s.stat}>
              <b className={s.num}>{duration === null ? "—" : minutesText(duration).replace(/ \d+ s$/, "")}</b>
              <span>tempo</span>
            </div>
          </div>
        </section>

        {!linked ? (
          <div className={cx(s.hint, s.enter)} style={{ ...cascade(1), display: "flex", alignItems: "center", gap: 16, justifyContent: "space-between" }}>
            <span>Senza profilo questo risultato non resta salvato. Collegati e lo ritrovi nell&apos;app la prossima volta.</span>
            <Button variant="secondary" size="small" onClick={onLink}>
              Collega il profilo
            </Button>
          </div>
        ) : null}

        <div className={s.resCols}>
          <section className={cx(s.enter)} style={cascade(2)}>
            <h2 className={s.section}>
              {r.wrongAnswers.length === 0 ? "Nessuna risposta sbagliata" : "Le risposte sbagliate"}
            </h2>
            {r.wrongAnswers.length === 0 ? (
              <p className={s.callout} style={{ marginTop: 8 }}>
                Non c&apos;è niente da correggere.
              </p>
            ) : (
              r.wrongAnswers.map((w) => {
                const hint = w.hint ? hintParagraphs(w.hint.descriptionHtml) : [];
                return (
                  <div key={w.id} className={cx(s.wrong, !w.imageUrl && s.noImage)}>
                    {w.imageUrl ? (
                      <div className={s.mini}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={w.imageUrl} alt="" />
                      </div>
                    ) : null}
                    <div>
                      <p className={s.wrongQ}>{w.questionText}</p>
                      <div className={s.wrongA}>
                        {typeof w.studentAnswer === "boolean" ? (
                          <>
                            Hai risposto {truthLabel(w.studentAnswer)}, era <b>{truthLabel(w.correctAnswer)}</b>
                          </>
                        ) : (
                          <>
                            La risposta giusta era <b>{truthLabel(w.correctAnswer)}</b>
                          </>
                        )}
                      </div>
                      {hint.length ? <HintBox paragraphs={hint} /> : null}
                      {w.theoryTopic ? (
                        <div style={{ marginTop: 12 }}>
                          <Button
                            variant="secondary"
                            size="small"
                            onClick={() => setLesson(w.theoryTopic ?? null)}
                          >
                            Ripassa il tema
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
          </section>

          <section className={cx(s.enter)} style={cascade(3)}>
            <h2 className={s.section}>Per argomento</h2>
            <div style={{ marginTop: 4 }}>
              {r.chaptersBreakdown.map((c) => (
                <div key={c.chapterNumber} className={s.chap}>
                  <ChapterIcon n={c.chapterNumber} size={28} />
                  <span className={s.chapD}>{c.description}</span>
                  <ProgressBar value={c.total ? (c.correct / c.total) * 100 : 0} />
                  <span className={cx(s.chapV, s.num)}>
                    {c.correct}/{c.total}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>

      <div className={s.bottombar}>
        <Button variant="secondary" onClick={onBack} testId="sala-result-back">
          {backLabel}
        </Button>
        <Button onClick={onAgain}>{againLabel}</Button>
      </div>

      <LessonSheet
        topic={lesson}
        onClose={() => setLesson(null)}
        onError={onError}
        closeLabel="Torna al risultato"
      />
    </>
  );
}

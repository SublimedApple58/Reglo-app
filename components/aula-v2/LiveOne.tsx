"use client";

import { useMemo, useRef, useState } from "react";
import { Button, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import type { LiveSnapshot } from "@/lib/aula/live-public";
import a from "./aula.module.css";
import { ConsoleTop, PresencePanel } from "./LiveExam";
import { QuizFigure } from "./QuizFigure";

const CHECK = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4.5 12.5l5 5L19.5 7" />
  </svg>
);

/**
 * REG-982 fase 3 — console «una alla volta» (e la correzione di «tutte
 * insieme», che è una domanda svelata alla volta). Fonte di verità 1:1:
 * /tmp/hiro-anteprime/reg-982/vista-docente.html, scena 2.
 * A sinistra la domanda: figura grande, risposte impilate, comando e numeri.
 * A destra «In classe»: semaforo durante la domanda, ✓/✕ dopo lo svelamento.
 * Fluidità: lo svelamento non sposta niente (cambiano solo fondo e colore delle
 * risposte, 240 ms, e i segni compaiono in dissolvenza); la domanda nuova
 * entra salendo (260 ms).
 */
export function LiveOne({
  snap,
  code,
  img,
  busy,
  endBusy,
  error,
  onReveal,
  onNext,
  onEnd,
}: {
  snap: LiveSnapshot;
  code: string;
  img: (q: { id: string; imageUrl: string | null }) => string | null;
  busy: boolean;
  /** I puntini su «Termina il quiz» (correzione: termina senza conferma). */
  endBusy: boolean;
  error: string | null;
  onReveal: () => void;
  onNext: () => void;
  onEnd: () => void;
}) {
  const q = snap.question!;
  const shown = q.correctAnswer !== null;
  const n = snap.participantCount;
  const total = snap.totalQuestions;
  const index = snap.currentIndex ?? 0;
  const counts = snap.reveal?.counts;
  const imageUrl = img(q);

  // La prima domanda vista non si anima; le successive entrano salendo.
  const firstId = useRef(q.id);

  // Fase 4: spiegazione aperta per questa domanda; con la domanda dopo si chiude da sola.
  const hint = shown ? q.hint : null;
  const [hintFor, setHintFor] = useState<string | null>(null);
  const hintOpen = !!hint && hintFor === q.id;
  const hintRef = useRef<HTMLDivElement>(null);
  // Ad apertura finita (altezza vera), il riquadro entra nella vista se serve: scorrimento morbido.
  const onHintOpened = (e: React.TransitionEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && e.propertyName === "grid-template-rows" && hintOpen)
      hintRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const results = snap.reveal?.results;
  const marks = useMemo(
    () => (shown && results ? new Map(results.map((r) => [r.name, r.correct])) : undefined),
    [shown, results],
  );

  const line = error ? (
    <b className={a.editError} role="alert">
      {error}
    </b>
  ) : shown ? (
    <>
      <b>
        {counts?.correct ?? 0} di {n}
      </b>{" "}
      giuste
    </>
  ) : (
    <>
      <b>
        {snap.answeredCount ?? 0} di {n}
      </b>{" "}
      hanno risposto
    </>
  );

  return (
    <div className={a.exRoot}>
      <ConsoleTop code={code} busy={endBusy} onEnd={onEnd} />
      <div className={a.exStage}>
        <main className={a.exMain}>
          <div key={q.id} className={cx(a.oneQ, q.id !== firstId.current && a.exQEnter)} data-testid="live-question" data-q={q.id}>
            <div className={cx(a.exNum, s.num)}>
              Domanda <b>{index + 1}</b> di {total}
            </div>
            <p className={a.exQText} style={{ marginTop: 20 }}>
              {q.text}
            </p>
            <div className={cx(a.oneRow, !imageUrl && a.oneRowNoImg)}>
              {imageUrl ? (
                <div className={cx(a.exQImg, a.oneImg)}>
                  <QuizFigure src={imageUrl} crop={q.imageCrop} />
                </div>
              ) : null}
              <div className={a.oneSide}>
                <div className={a.oneAnswers}>
                  {[true, false].map((v) => {
                    const right = shown && v === q.correctAnswer;
                    return (
                      <div key={String(v)} className={cx(a.oneAns, right && a.oneAnsRight)} data-right={right || undefined}>
                        {v ? "Vero" : "Falso"}
                        {right ? CHECK : shown && counts ? <small className={s.num}>{counts.wrong}</small> : null}
                      </div>
                    );
                  })}
                </div>
                <div className={a.oneActions}>
                  {shown ? (
                    <>
                      <Button className={a.oneBtn} busy={busy} onClick={onNext}>
                        {index + 1 >= total ? "Com'è andata" : "Prossima domanda"}
                      </Button>
                      {hint ? (
                        <Button
                          variant="secondary"
                          className={a.oneBtn}
                          onClick={() => setHintFor(hintOpen ? null : q.id)}
                        >
                          {hintOpen ? "Nascondi" : "Spiegazione"}
                        </Button>
                      ) : null}
                    </>
                  ) : (
                    <Button className={a.oneBtn} busy={busy} onClick={onReveal}>
                      Mostra la risposta
                    </Button>
                  )}
                  <p className={s.num}>{line}</p>
                </div>
              </div>
            </div>
            {hint ? (
              <div
                ref={hintRef}
                className={cx(a.oneHint, hintOpen && a.oneHintOpen)}
                aria-hidden={!hintOpen}
                onTransitionEnd={onHintOpened}
              >
                <div>
                  <div className={a.oneHintInner} data-testid="live-hint">
                    <h3>{hint.title}</h3>
                    {hint.paragraphs.map((p, i) => (
                      <p key={i}>{p}</p>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </main>
        <PresencePanel rows={snap.participants ?? []} marks={marks} />
      </div>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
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
 * Spiegazione (fase 4, rivista): la pagina non scorre mai. «Spiegazione» fa
 * uno zoom sulla correzione: domanda, figura, risposte e comandi si
 * rimpiccioliscono in alto (stessi elementi, che si spostano: View
 * Transitions, 280 ms) e la spiegazione prende il resto, scorrendo dentro di
 * sé. «Nascondi» fa la strada inversa.
 */

/** Durata e curva dello zoom: veloce, morbido, senza rimbalzo. */
const ZOOM_CSS = `
::view-transition-group(one-num),::view-transition-group(one-text),::view-transition-group(one-img),
::view-transition-group(one-ans),::view-transition-group(one-act),::view-transition-group(one-hint),
::view-transition-group(one-panel){
  animation-duration:280ms;animation-timing-function:cubic-bezier(0.2,0,0,1)}
::view-transition-old(one-img),::view-transition-new(one-img),
::view-transition-old(one-ans),::view-transition-new(one-ans){height:100%;object-fit:contain}
::view-transition-old(root),::view-transition-new(root){animation:none}
::view-transition-group(one-hint){z-index:0}
::view-transition-group(one-num),::view-transition-group(one-text),::view-transition-group(one-img),
::view-transition-group(one-ans),::view-transition-group(one-act){z-index:1}
::view-transition-old(one-ans),::view-transition-old(one-act){animation-duration:140ms}
::view-transition-new(one-hint){animation:240ms cubic-bezier(0.2,0,0,1) 60ms both oneHintIn}
::view-transition-old(one-hint){animation:180ms cubic-bezier(0.2,0,0,1) both oneHintOut}
::view-transition-old(one-panel):only-child{animation:160ms cubic-bezier(0.2,0,0,1) both onePanelOut}
::view-transition-new(one-panel):only-child{animation:240ms cubic-bezier(0.2,0,0,1) 60ms both onePanelIn}
@keyframes oneHintIn{from{opacity:0;transform:translateY(24px) scale(0.96)}}
@keyframes oneHintOut{to{opacity:0;transform:translateY(16px) scale(0.97)}}
@keyframes onePanelOut{to{opacity:0;transform:translateY(24px)}}
@keyframes onePanelIn{from{opacity:0;transform:translateY(24px)}}
`;

type ViewTransitionDoc = Document & { startViewTransition?: (cb: () => void) => unknown };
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
  const toggleHint = () => {
    const next = hintOpen ? null : q.id;
    const doc = document as ViewTransitionDoc;
    if (!doc.startViewTransition) return setHintFor(next);
    doc.startViewTransition(() => flushSync(() => setHintFor(next)));
  };
  // Aperta, la spiegazione prende il fuoco: frecce, spazio e telecomando la scorrono subito.
  // In fondo una sfumatura dice «continua»; sparisce quando si arriva alla fine.
  const markEnd = () => {
    const el = hintRef.current;
    if (el) el.toggleAttribute("data-end", el.scrollTop + el.clientHeight >= el.scrollHeight - 2);
  };
  useEffect(() => {
    if (!hintOpen) return;
    hintRef.current?.focus({ preventScroll: true });
    markEnd();
  }, [hintOpen]);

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
    <div className={cx(a.exRoot, hintOpen && a.oneZoom)}>
      <style>{ZOOM_CSS}</style>
      <ConsoleTop code={code} busy={endBusy} onEnd={onEnd} />
      <div className={a.exStage}>
        <main className={a.exMain}>
          <div key={q.id} className={cx(a.oneQ, q.id !== firstId.current && a.exQEnter)} data-testid="live-question" data-q={q.id}>
            <div className={cx(a.exNum, s.num)}>
              Domanda <b>{index + 1}</b> di {total}
            </div>
            <p className={cx(a.exQText, a.oneText)}>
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
                          aria-expanded={hintOpen}
                          onClick={toggleHint}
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
            {hint && hintOpen ? (
              <div ref={hintRef} className={a.oneHint} tabIndex={-1} data-testid="live-hint" data-scroll-ok onScroll={markEnd}>
                <h3>{hint.title}</h3>
                {hint.blocks.map((b, i) =>
                  b.kind === "p" ? (
                    <p key={i}>{b.text}</p>
                  ) : (
                    <ul key={i}>
                      {b.items.map((it, k) => (
                        <li key={k}>{it}</li>
                      ))}
                    </ul>
                  ),
                )}
              </div>
            ) : null}
          </div>
        </main>
        <PresencePanel rows={snap.participants ?? []} marks={marks} />
      </div>
    </div>
  );
}

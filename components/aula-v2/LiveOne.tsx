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

/**
 * Zoom pulito (Tiziano, 17/12): ogni pezzo è UN elemento che si muove e scala
 * (FLIP), mai due versioni in dissolvenza: la vecchia immagine è nascosta, la
 * nuova è dal vivo. Da compatti i pezzi restano a misura piena e si
 * rimpiccioliscono con `scale` dall'angolo in alto a sinistra, nella stessa
 * disposizione: nessuno attraversa un altro. Ciò che esce sparisce prima;
 * ciò che entra arriva a spazio libero.
 */
const MOVING = ["one-num", "one-text", "one-img", "one-ans", "one-act"];
const sel = (pseudo: string, names: string[]) => names.map((n) => `::view-transition-${pseudo}(${n})`).join(",");
const EASE = "cubic-bezier(0.2,0,0,1)";
const ZOOM_CSS = `
${sel("group", [...MOVING, "one-panel"])}{animation-duration:260ms;animation-timing-function:${EASE};animation-fill-mode:both;z-index:1}
${sel("old", MOVING)}{animation:none;opacity:0}
${sel("new", MOVING)}{animation:none}
::view-transition-old(one-panel):not(:only-child){animation:none;opacity:0}
::view-transition-new(one-panel):not(:only-child){animation:none}
::view-transition-old(one-panel):only-child{animation:120ms ${EASE} both onePanelOut}
::view-transition-new(one-panel):only-child{animation:150ms ${EASE} 150ms both onePanelIn}
::view-transition-old(root),::view-transition-new(root){animation:none}
::view-transition-group(one-hint){z-index:0}
::view-transition-new(one-hint){animation:150ms ${EASE} 150ms both oneHintIn}
::view-transition-old(one-hint){animation:90ms ${EASE} both oneHintOut}
html[data-one-zoom="out"]${sel("group", MOVING).split(",").join(`,html[data-one-zoom="out"]`)}{animation-delay:60ms;animation-duration:240ms}
@keyframes oneHintIn{from{opacity:0;transform:translateY(16px)}}
@keyframes oneHintOut{to{opacity:0}}
@keyframes onePanelOut{to{opacity:0;transform:translateY(16px)}}
@keyframes onePanelIn{from{opacity:0;transform:translateY(16px)}}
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
  const rootRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLParagraphElement>(null);
  const imgRef = useRef<HTMLDivElement>(null);
  const sideRef = useRef<HTMLDivElement>(null);
  const ansRef = useRef<HTMLDivElement>(null);

  /** Misure a scena grande: da compatti i pezzi tengono queste e scalano. */
  const measure = () => {
    const root = rootRef.current;
    if (!root) return;
    const phone = window.matchMedia("(max-width: 900px)").matches;
    const set = (k: string, v: number) => root.style.setProperty(k, String(v));
    const px = (k: string, v: number) => root.style.setProperty(k, `${v}px`);
    const t = textRef.current?.getBoundingClientRect();
    const i = imgRef.current?.getBoundingClientRect();
    const sd = sideRef.current?.getBoundingClientRect();
    const an = ansRef.current?.getBoundingClientRect();
    if (t) {
      px("--t-w", t.width);
      px("--t-h", t.height);
    }
    if (i) {
      px("--i-w", i.width);
      px("--i-h", i.height);
      set("--ki", Math.min(1, (phone ? 80 : 136) / i.height));
    }
    if (sd) px("--s-w", sd.width);
    if (an) {
      px("--a-w", an.width);
      px("--a-h", an.height);
    }
    set("--kt", phone ? 0.6 : 0.5);
    set("--ka", phone ? 0.8 : 0.6);
  };
  const toggleHint = () => {
    const next = hintOpen ? null : q.id;
    if (!hintOpen) measure();
    const doc = document as ViewTransitionDoc;
    if (!doc.startViewTransition) return setHintFor(next);
    const html = document.documentElement;
    html.dataset.oneZoom = next ? "in" : "out";
    const vt = doc.startViewTransition(() => flushSync(() => setHintFor(next))) as { finished?: Promise<void> };
    void vt.finished?.finally(() => delete html.dataset.oneZoom);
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
    <div ref={rootRef} className={cx(a.exRoot, hintOpen && a.oneZoom)}>
      <style>{ZOOM_CSS}</style>
      <ConsoleTop code={code} busy={endBusy} onEnd={onEnd} />
      <div className={a.exStage}>
        <main className={a.exMain}>
          <div key={q.id} className={cx(a.oneQ, q.id !== firstId.current && a.exQEnter)} data-testid="live-question" data-q={q.id}>
            <div className={cx(a.exNum, s.num)}>
              Domanda <b>{index + 1}</b> di {total}
            </div>
            <p ref={textRef} className={cx(a.exQText, a.oneText)}>
              {q.text}
            </p>
            <div className={cx(a.oneRow, !imageUrl && a.oneRowNoImg)}>
              {imageUrl ? (
                <div ref={imgRef} className={cx(a.exQImg, a.oneImg)}>
                  <QuizFigure src={imageUrl} crop={q.imageCrop} />
                </div>
              ) : null}
              <div ref={sideRef} className={a.oneSide}>
                <div ref={ansRef} className={a.oneAnswers}>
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
                        <Button variant="secondary" className={cx(a.oneBtn, a.swap)} onClick={toggleHint}>
                          {/* Etichetta: la vecchia esce, poi entra la nuova, a larghezza ferma. */}
                          <span data-on={!hintOpen || undefined} aria-hidden={hintOpen || undefined}>
                            Spiegazione
                          </span>
                          <span data-on={hintOpen || undefined} aria-hidden={!hintOpen || undefined}>
                            Nascondi
                          </span>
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

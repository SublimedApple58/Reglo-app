"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import type { LiveQuestionView, LiveSnapshot } from "@/lib/aula/live-public";
import type { LiveReviewRow } from "@/lib/aula/live-review";
import a from "./aula.module.css";
import { ConsoleTop } from "./LiveExam";
import { QuizFigure } from "./QuizFigure";

/**
 * REG-982 fase 5 — fine di «tutte insieme» con l'approfondimento.
 * Fonte di verità 1:1: /tmp/hiro-anteprime/reg-982/vista-docente.html, scena 3
 * e foglio «approfondisci».
 * La pagina non scorre: scorre solo l'elenco (e, se serve, il corpo del foglio).
 * Fluidità (niente trasparenze né testi doppi in nessun fotogramma):
 * - apertura: il foglio, sempre opaco, cresce dalla riga toccata fino alla sua
 *   misura (ritaglio animato, 280 ms); il contenuto compare quando il foglio è
 *   quasi aperto (160 ms, da 120 ms); il fondo si scurisce in 220 ms;
 * - fra una domanda e l'altra il guscio resta fermo: il contenuto prima esce
 *   (120 ms), poi entra il nuovo (180 ms);
 * - chiusura: prima sparisce il contenuto (90 ms), poi il foglio rientra nella
 *   riga (200 ms) e il fondo torna chiaro.
 */

const CHECK = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M4.5 12.5l5 5L19.5 7" />
  </svg>
);
const CHEVRON = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d="M9 6l6 6-6 6" />
  </svg>
);
const CLOSE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
    <path d="M5 5l14 14M19 5L5 19" />
  </svg>
);

const OUT_MS = 120;
const CLOSE_MS = 300;
const EASE = "cubic-bezier(0.2, 0, 0, 1)";

/** «Davide, Elena, Marco e altri 6»: al massimo tre nomi. */
export function wrongLine(names: string[]) {
  if (names.length <= 1) return names.join("");
  if (names.length <= 4) return `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
  return `${names.slice(0, 3).join(", ")} e altri ${names.length - 3}`;
}

export function LiveReview({
  snap,
  code,
  img,
  onBack,
  backLabel = "Torna ad Aula",
  onReview,
  busy,
  error,
}: {
  snap: LiveSnapshot;
  code: string;
  img: (q: { id: string; imageUrl: string | null }) => string | null;
  onBack: () => void;
  /** Il bottone in alto: dalla console si torna a «Com'è andata». */
  backLabel?: string;
  /** Correzione in sequenza: una domanda alla volta su console e telefoni. */
  onReview: () => void;
  busy: boolean;
  error: string | null;
}) {
  const summary = snap.summary!;
  const rows = summary.review ?? [];
  const n = summary.rows.length;
  const byId = new Map((snap.questions ?? []).map((q) => [q.id, q]));

  // Foglio: `at` = posizione nell'elenco; `shown` resta durante la chiusura.
  const [at, setAt] = useState<number | null>(null);
  const [shown, setShown] = useState<number | null>(null);
  const [closing, setClosing] = useState(false);
  const [swapOut, setSwapOut] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const open = (i: number, el: HTMLButtonElement) => {
    if (timer.current) clearTimeout(timer.current);
    opener.current = el;
    // Riaperto mentre si chiudeva: via le animazioni di chiusura rimaste ferme.
    sheetRef.current?.getAnimations({ subtree: true }).forEach((x) => x.cancel());
    setClosing(false);
    setSwapOut(false);
    setAt(i);
    setShown(i);
  };
  /** Il ritaglio che fa coincidere il foglio con la riga dell'elenco (o un riquadro al centro). */
  const fromRow = (i: number) => {
    const card = cardRef.current;
    const list = listRef.current;
    if (!card || !list) return null;
    const c = card.getBoundingClientRect();
    const r = list.querySelectorAll("button")[i]?.getBoundingClientRect();
    const l = list.getBoundingClientRect();
    const seen = r && r.top >= l.top && r.bottom <= l.bottom;
    if (!seen) return `inset(${c.height * 0.3}px ${c.width * 0.3}px round 12px)`;
    return `inset(${r.top - c.top}px ${c.right - r.right}px ${c.bottom - r.bottom}px ${r.left - c.left}px round 12px)`;
  };
  const full = () =>
    window.matchMedia("(max-width: 900px)").matches ? "inset(0px round 24px)" : "inset(0px round 28px)";

  const close = (byKey = false) => {
    if (at === null) return;
    const card = cardRef.current;
    const clip = fromRow(at);
    setAt(null);
    setClosing(true);
    if (card) {
      for (const el of Array.from(card.children))
        el.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 90,
          easing: "linear",
          fill: "forwards",
        });
      if (clip)
        card.animate([{ clipPath: full() }, { clipPath: clip }], {
          duration: 200,
          delay: 70,
          easing: EASE,
          fill: "forwards",
        });
      // Rientrato nella riga, sparisce piano: il testo della riga riaffiora senza scatto.
      sheetRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 80,
        delay: 210,
        easing: "linear",
        fill: "forwards",
      });
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setShown(null);
      setClosing(false);
      opener.current?.focus({
        preventScroll: true,
        focusVisible: byKey,
      } as FocusOptions);
    }, CLOSE_MS);
  };
  // Il guscio resta; il contenuto esce, poi entra il nuovo (mai due versioni insieme).
  const go = (d: number) => {
    if (at === null || swapOut || !rows.length) return;
    const next = (at + d + rows.length) % rows.length;
    setSwapOut(true);
    timer.current = setTimeout(() => {
      setAt(next);
      setShown(next);
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
      setSwapOut(false);
    }, OUT_MS);
  };

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  // Apertura: il foglio cresce dalla riga, poi compare il contenuto; il fuoco va al foglio.
  const opened = at !== null;
  useLayoutEffect(() => {
    if (!opened || at === null) return;
    const card = cardRef.current;
    const clip = fromRow(at);
    if (card && clip) {
      card.animate([{ clipPath: clip }, { clipPath: full() }], {
        duration: 280,
        easing: EASE,
      });
      for (const el of Array.from(card.children)) {
        el.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 160,
          delay: 120,
          easing: EASE,
          fill: "backwards",
        });
      }
    }
    sheetRef.current?.focus({ preventScroll: true });
  }, [opened]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (at === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(true);
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Le figure vicine si caricano prima: cambiando domanda non compaiono a scatto.
  useEffect(() => {
    if (at === null) return;
    for (const d of [-1, 1]) {
      const r = rows[(at + d + rows.length) % rows.length];
      const q = r && byId.get(r.id);
      const url = q && img(q);
      if (url) new Image().src = url;
    }
  }, [at]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sfumatura in fondo finché la lista (o il foglio) continua.
  const markEnd = (el: HTMLElement | null) => {
    if (el) el.toggleAttribute("data-end", el.scrollTop + el.clientHeight >= el.scrollHeight - 2);
  };
  useEffect(() => markEnd(listRef.current), [rows.length]);
  useEffect(() => markEnd(bodyRef.current), [shown]);

  const row = shown !== null ? rows[shown] : null;
  const q = row ? byId.get(row.id) : undefined;

  return (
    <div className={cx(a.exRoot, s.fade)}>
      <ConsoleTop code={code} label={backLabel} onEnd={onBack} />
      <div className={a.rvStage}>
        <main className={a.rvEnd} ref={listRef} data-scroll-ok onScroll={(e) => markEnd(e.currentTarget)}>
          <div className={a.rvHead}>
            <div className={a.rvHeadText}>
              <h1 className={cx(a.rvTitle, s.num)}>
                Media {summary.average ?? 0} di {summary.total}
              </h1>
              <p className={a.rvSub}>{rows.length ? "Le domande, dalla più sbagliata" : "Nessuno ha risposto."}</p>
            </div>
            {n && rows.length ? (
              <Button className={a.rvReview} busy={busy} onClick={onReview} testId="review-start">
                Rivedi le domande
              </Button>
            ) : null}
          </div>
          {error ? (
            <p className={a.rvError} role="alert">
              {error}
            </p>
          ) : null}
          <div className={a.rvList} data-testid="review-list">
            {rows.map((r, i) => (
              <button key={r.id} type="button" className={a.rvRow} onClick={(e) => open(i, e.currentTarget)}>
                <span className={cx(a.rvN, s.num)}>{r.n}</span>
                <span className={a.rvMid}>
                  <span className={a.rvText}>{r.text}</span>
                  <span className={a.rvMini}>
                    <span style={{ width: `${r.pct}%` }} />
                  </span>
                </span>
                <span className={cx(a.rvPct, s.num)}>
                  <b>{r.pct}%</b> giuste
                </span>
                {CHEVRON}
              </button>
            ))}
          </div>
        </main>
      </div>

      {shown !== null && row ? (
        <>
          <div className={cx(a.rvBack, closing && a.rvBackOut)} onClick={() => close()} aria-hidden />
          <div
            ref={sheetRef}
            className={cx(a.rvSheet, closing && a.rvSheetOut)}
            role="dialog"
            aria-modal="true"
            aria-label={`Domanda ${row.n} di ${summary.total}`}
            tabIndex={-1}
            data-testid="review-sheet"
          >
            <div ref={cardRef} className={a.rvCard}>
              <button type="button" className={a.rvX} aria-label="Chiudi" onClick={() => close()}>
                {CLOSE}
              </button>
              <div
                ref={bodyRef}
                className={cx(a.rvBody, swapOut && a.rvSwapOut)}
                data-scroll-ok
                onScroll={(e) => markEnd(e.currentTarget)}
              >
                <ReviewBody row={row} q={q} total={summary.total} n={n} img={img} />
              </div>
              <div className={a.rvNav}>
                <Button variant="secondary" className={a.rvBtn} onClick={() => go(-1)}>
                  Precedente
                </Button>
                <Button className={a.rvBtn} onClick={() => go(1)}>
                  Successiva
                </Button>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

function ReviewBody({
  row,
  q,
  total,
  n,
  img,
}: {
  row: LiveReviewRow;
  q: LiveQuestionView | undefined;
  total: number;
  n: number;
  img: (q: { id: string; imageUrl: string | null }) => string | null;
}) {
  const right = q?.correctAnswer ?? null;
  const url = q?.imageUrl ? img(q) : null;
  return (
    <>
      <div className={cx(a.exNum, s.num)}>
        Domanda <b>{row.n}</b> di {total}
      </div>
      <p className={a.rvQText}>{row.text}</p>
      {url ? (
        <div className={a.rvImg}>
          <QuizFigure src={url} crop={q!.imageCrop} />
        </div>
      ) : null}
      {right !== null ? (
        <div className={a.rvAnswers}>
          <div className={cx(a.rvAns, a.oneAnsRight)} data-right>
            {right ? "Vero" : "Falso"}
            {CHECK}
          </div>
          <div className={a.rvAns}>
            {right ? "Falso" : "Vero"}
            <small className={s.num}>{row.wrongChoice}</small>
          </div>
        </div>
      ) : null}
      <p className={a.rvWho}>
        {row.wrong.length ? (
          <>
            <b className={s.num}>
              {row.wrong.length} su {n}
            </b>{" "}
            {row.wrong.length === 1 ? "ha" : "hanno"} sbagliato: {wrongLine(row.wrong)}
          </>
        ) : (
          "Nessuno ha sbagliato"
        )}
      </p>
      {q?.hint ? (
        <div className={a.rvHint}>
          <h3>{q.hint.title}</h3>
          {q.hint.blocks.map((b, i) =>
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
    </>
  );
}

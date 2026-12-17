"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import type { LiveQuestionView, LiveSnapshot } from "@/lib/aula/live-public";
import type { LivePresenceRow, PresenceState } from "@/lib/aula/live-presence";
import a from "./aula.module.css";

const EASE = "cubic-bezier(0.2, 0, 0, 1)";

/**
 * REG-982 — console del quiz «tutte insieme» mentre la classe risponde.
 * Fonte di verità 1:1: /tmp/hiro-anteprime/reg-982/vista-docente.html (scena 1).
 * A sinistra la domanda più indietro fra i presenti (testo e figura grande) e
 * quanti l'hanno passata; a destra «In classe» con il semaforo di ognuno.
 * Fluidità: il semaforo anima solo l'opacità, la domanda cambia con una
 * dissolvenza in salita nella stessa cella, le righe si muovono solo quando
 * qualcuno entra o esce (FLIP).
 */
export function LiveExam({
  snap,
  code,
  img,
  busy,
  error,
  onEnd,
}: {
  snap: LiveSnapshot;
  code: string;
  img: (q: { id: string; imageUrl: string | null }) => string | null;
  busy: boolean;
  error: string | null;
  onEnd: () => void;
}) {
  const rows = snap.participants ?? [];
  const questions = snap.questions ?? [];
  const total = snap.totalQuestions;
  const active = rows.filter((r) => r.state !== "away");
  const done = active.filter((r) => r.state === "ok").length;
  const allFinished = active.length > 0 && active.every((r) => r.at === null);

  // Se la minima sparisce perché i rimasti sono tutti fuori, resta l'ultima vista.
  const lastMin = useRef<number>(0);
  if (snap.minQuestionIndex !== null) lastMin.current = snap.minQuestionIndex;
  const index = allFinished ? null : (snap.minQuestionIndex ?? lastMin.current);
  const question = index !== null ? (questions[index] ?? null) : null;

  // Le figure delle prossime domande si caricano prima: quando la minima avanza
  // l'immagine è già pronta e non compare a scatto.
  const upcoming =
    index === null
      ? ""
      : questions
          .slice(index, index + 3)
          .map((q) => img(q) ?? "")
          .join("\n");
  useEffect(() => {
    for (const url of upcoming.split("\n")) if (url) new Image().src = url;
  }, [upcoming]);

  return (
    <div className={a.exRoot}>
      <header className={a.exTop}>
        <div className={a.exBrand}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/nav/logo-reglo-tight.png" alt="" />
          Quiz in classe
        </div>
        <div className={a.exCode}>
          Codice<b className={s.num}>{code}</b>
        </div>
        <Button variant="secondary" className={a.exEnd} busy={busy} onClick={onEnd}>
          Termina il quiz
        </Button>
      </header>

      <div className={a.exStage}>
        <main className={a.exMain}>
          <div className={cx(a.exNum, s.num)}>
            {index === null ? (
              "Hanno finito tutti"
            ) : (
              <>
                Domanda <b>{index + 1}</b> di {total}
              </>
            )}
          </div>
          <QuestionCell question={question} img={img} />
          <div className={a.exProgress}>
            <div className={cx(a.exProgressLbl, s.num)}>
              {error ? (
                <b className={a.editError} role="alert">
                  {error}
                </b>
              ) : (
                <span>
                  <b>
                    {done} di {active.length}
                  </b>{" "}
                  hanno risposto
                </span>
              )}
            </div>
            <div className={a.exBar}>
              <span style={{ width: `${active.length ? (done / active.length) * 100 : 0}%` }} />
            </div>
          </div>
        </main>

        <aside className={a.exPanel}>
          <h2>
            In classe <span className={s.num}>{rows.length}</span>
          </h2>
          <PresenceList rows={rows} />
          <div className={a.exLegend}>
            <span>
              <i className={a.exDotOk} />
              Ha risposto
            </span>
            <span>
              <i className={a.exDotWait} />
              Non ancora
            </span>
            <span>
              <i className={a.exDotAway} />
              Fuori
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
}

type CellItem = { key: string; q: LiveQuestionView | null; leaving: boolean; first: boolean };

/**
 * Domanda nella stessa cella: quando cambia, la vecchia sale e sparisce
 * (180 ms) e la nuova sale e compare (260 ms). La prima non si anima.
 */
function QuestionCell({
  question,
  img,
}: {
  question: LiveQuestionView | null;
  img: (q: { id: string; imageUrl: string | null }) => string | null;
}) {
  const key = question?.id ?? "__done";
  const [items, setItems] = useState<CellItem[]>(() => [{ key, q: question, leaving: false, first: true }]);

  useEffect(() => {
    setItems((prev) => {
      const current = prev.find((i) => !i.leaving);
      if (current?.key === key) return prev;
      return [
        ...prev.filter((i) => !i.leaving).map((i) => ({ ...i, leaving: true })),
        { key, q: question, leaving: false, first: false },
      ];
    });
    const t = setTimeout(() => setItems((prev) => prev.filter((i) => !i.leaving)), 200);
    return () => clearTimeout(t);
    // La domanda cambia solo con la chiave: gli altri campi arrivano uguali a ogni poll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <div className={a.exQWrap}>
      {items.map((it) => (
        <div key={it.key} className={cx(a.exQ, it.leaving ? a.exQLeave : !it.first && a.exQEnter)} aria-hidden={it.leaving || undefined}>
          {it.q ? (
            <>
              <p className={a.exQText}>{it.q.text}</p>
              {it.q.imageUrl ? (
                <div className={a.exQImg}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img(it.q)!} alt="" decoding="async" />
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/**
 * Lista in ordine alfabetico stabile: lo stato non riordina mai. Chi entra
 * compare in dissolvenza; chi sta sotto scivola al suo posto (FLIP, solo
 * transform). Le righe uguali non si ridisegnano (memo).
 */
function PresenceList({ rows }: { rows: LivePresenceRow[] }) {
  const ref = useRef<HTMLUListElement>(null);
  const tops = useRef<Map<string, number> | null>(null);
  const names = rows.map((r) => r.name).join("\n");

  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    const prev = tops.current;
    const next = new Map<string, number>();
    for (const li of Array.from(list.children) as HTMLElement[]) {
      const name = li.dataset.name!;
      const top = li.offsetTop;
      next.set(name, top);
      if (!prev) continue;
      const was = prev.get(name);
      if (was === undefined) {
        li.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: EASE });
      } else if (was !== top) {
        li.animate([{ transform: `translateY(${was - top}px)` }, { transform: "none" }], { duration: 260, easing: EASE });
      }
    }
    tops.current = next;
  }, [names]);

  return (
    <ul ref={ref} className={a.exList}>
      {rows.map((r) => (
        <PresenceRow key={r.name} name={r.name} state={r.state} at={r.at} />
      ))}
    </ul>
  );
}

const PresenceRow = memo(function PresenceRow({ name, state, at }: { name: string; state: PresenceState; at: number | null }) {
  return (
    <li className={a.exRow} data-name={name} data-s={state}>
      <span className={a.tl} aria-hidden>
        <i className={a.tlR} />
        <i className={a.tlA} />
        <i className={a.tlG} />
      </span>
      <span className={a.exName}>{name}</span>
      <span className={cx(a.exMeta, s.num)}>{state === "away" ? "" : at === null ? "ha finito" : `alla ${at + 1}`}</span>
    </li>
  );
});

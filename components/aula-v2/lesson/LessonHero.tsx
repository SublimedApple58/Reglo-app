"use client";

import { startTransition, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import { Bone, Button, cascade, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import { useAulaBase } from "../base";
import { useWait } from "../useWait";
import { LessonApiError, lessonApi, newRequestId, romeTime, type LessonSnapshot } from "./api";
import { useLesson } from "./LessonProvider";
import { AULA_BOOKS_ICON } from "./LessonScreens";
import { StartSheet } from "./StartSheet";
import l from "./lesson.module.css";

/**
 * La card protagonista di Aula durante la giornata delle lezioni (anteprime 01-v3, 10-v4): lezione in arrivo,
 * «Avvia una lezione», lezione in corso, argomento live. La card resta montata: quando cambia stato il contenuto
 * vecchio esce in 120 ms, l'altezza segue in 260 ms, il nuovo entra da 80 a 280 ms (`01-avvia-lezione-v2-passaggio`).
 */

/** Orologio del server, ridisegnato ogni 15 s (minuti e «tra N minuti»). */
function useServerNow(offset: number) {
  const [t, setT] = useState(() => Date.now() + offset);
  useEffect(() => {
    setT(Date.now() + offset);
    const id = setInterval(() => setT(Date.now() + offset), 15_000);
    return () => clearInterval(id);
  }, [offset]);
  return t;
}

const minutes = (n: number) => `${n} ${n === 1 ? "minuto" : "minuti"}`;

/** Card che resta montata e passa da un contenuto all'altro. `stateKey` dice quando è un contenuto nuovo. */
function MorphCard({ stateKey, children }: { stateKey: string; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const last = useRef<{ key: string; node: ReactNode; height: number }>({ key: stateKey, node: children, height: 0 });
  const [out, setOut] = useState<{ key: string; node: ReactNode } | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useLayoutEffect(() => {
    const el = box.current;
    const prev = last.current;
    if (prev.key !== stateKey && el && inner.current) {
      timers.current.forEach(clearTimeout);
      const from = prev.height || el.getBoundingClientRect().height;
      const to = inner.current.getBoundingClientRect().height;
      setOut({ key: prev.key, node: prev.node });
      el.style.height = `${from}px`;
      void el.offsetHeight;
      el.style.height = `${to}px`;
      timers.current = [
        setTimeout(() => setOut(null), 300),
        setTimeout(() => {
          if (box.current) box.current.style.height = "";
        }, 280),
      ];
    }
    last.current = { key: stateKey, node: children, height: inner.current?.getBoundingClientRect().height ?? 0 };
  }, [stateKey, children]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  return (
    <section ref={box} className={cx(s.hero, l.morph, s.enter)} style={{ ...cascade(1), marginTop: 32 }}>
      {out ? (
        <div key={`out-${out.key}`} className={cx(l.layer, l.layerOut)} aria-hidden>
          {out.node}
        </div>
      ) : null}
      <div ref={inner} key={stateKey} className={cx(l.layer, out && l.layerIn)}>
        {children}
      </div>
    </section>
  );
}

/** Altezza che si apre e si chiude morbida (la riga calma sotto la card). */
function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const [kept, setKept] = useState(children);
  useEffect(() => {
    if (open) setKept(children);
  }, [open, children]);
  return (
    <div
      style={{
        display: "grid",
        gridTemplateRows: open ? "1fr" : "0fr",
        opacity: open ? 1 : 0,
        transition: "grid-template-rows 260ms cubic-bezier(0.2,0,0,1), opacity 200ms cubic-bezier(0.2,0,0,1)",
      }}
    >
      <div style={{ overflow: "hidden", minHeight: 0 }}>{open ? children : kept}</div>
    </div>
  );
}

const Chevron = () => (
  <span>
    <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 18l6-6-6-6" />
    </svg>
  </span>
);

export function LessonHero() {
  const BASE = useAulaBase();
  const router = useRouter();
  const { lesson, agenda, agendaReady, offset, adopt, refresh, tabId } = useLesson();
  const now = useServerNow(offset);
  const [sheet, setSheet] = useState(false);
  const wait = useWait();

  // La sala d'attesa si precarica appena si vede la card (pagina senza dati suoi: la lezione arriva dall'avvio),
  // così dopo «Avvia la lezione» si apre senza aspettare il server.
  useEffect(() => {
    router.prefetch(`${BASE}/lezione`, { kind: "full" } as unknown as Parameters<typeof router.prefetch>[1]);
  }, [router, BASE]);

  // Lezione nuova, foglio chiuso e sala d'attesa arrivano insieme, nella stessa transizione del clic: fino ad allora
  // il bottone resta coi puntini e la card non cambia sotto.
  const openLesson = async (code: string, after?: () => void, ready?: LessonSnapshot | null) => {
    // La route d'avvio risponde già con la lezione: si rilegge solo se manca (lezione già aperta altrove).
    const snap = ready?.code === code ? ready : await lessonApi.current(tabId).catch(() => null);
    startTransition(() => {
      if (snap && snap.code === code) adopt(snap);
      after?.();
      router.push(`${BASE}/lezione`);
    });
  };

  // I puntini restano dal clic fino alla sala d'attesa montata (useWait), non solo fino alla risposta dell'avvio.
  const startAgenda = (blockId: string) =>
    wait.run("start", async () => {
      try {
        const res = await lessonApi.start(blockId, newRequestId(), tabId);
        await openLesson(res.code, undefined, res.lesson);
      } catch (e) {
        if (e instanceof LessonApiError && e.code === "TEACHER_HAS_LESSON" && typeof e.extra.code === "string") {
          await openLesson(e.extra.code);
        } else {
          // Avviata da un altro, finita o non ancora aperta: la card si riallinea all'agenda.
          await refresh();
        }
      }
    });

  let key: string;
  let body: ReactNode;
  if (!agendaReady && !lesson) {
    // Dati del layout vecchi (cache del router): stessa impalcatura della card finché l'agenda vera non risponde,
    // poi il contenuto entra col passaggio della card.
    key = "sync";
    body = (
      <>
        <Bone w={132} h={132} r={24} style={{ flex: "none" }} />
        <div className={s.heroText}>
          <Bone w={180} h={16} />
          <Bone w={340} h={28} style={{ marginTop: 12 }} />
          <Bone w={280} h={18} style={{ marginTop: 12 }} />
        </div>
        <div className={s.heroButtons}>
          <Bone w={180} h={56} r={12} />
        </div>
      </>
    );
  } else if (lesson) {
    const topic = lesson.topic;
    const eyebrow = (
      <p className={l.eyebrow}>
        Lezione in corso <span className={s.num}>· dalle {romeTime(lesson.startedAt ?? now)}</span>
      </p>
    );
    key = `run:${lesson.code}:${topic?.chapterId ?? "-"}`;
    body = topic ? (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={quizChapterIconSrc(topic.number) ?? AULA_BOOKS_ICON} alt="" />
        <div className={s.heroText}>
          {eyebrow}
          <h2 className={s.cardTitle}>{topic.title}</h2>
          <p className={cx(s.callout, s.num)} style={{ marginTop: 6 }}>
            {topic.source === "chosen"
              ? "È l'argomento scelto in agenda."
              : `È l'argomento della lezione: l'hai aperto alle ${romeTime(topic.since ?? now)}.`}
          </p>
        </div>
        <div className={s.heroButtons}>
          <Button variant="secondary" busy={wait.busy === "open"} onClick={() => wait.go("open", `${BASE}/argomenti/${topic.number}`)}>
            Apri l&apos;argomento
          </Button>
          <Button busy={wait.busy === "present"} onClick={() => wait.go("present", `${BASE}/presenta/${topic.number}`)}>
            Presenta
          </Button>
        </div>
      </>
    ) : (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={AULA_BOOKS_ICON} alt="" />
        <div className={s.heroText}>
          {eyebrow}
          <h2 className={cx(s.cardTitle, s.num)}>
            {lesson.origin === "aula" ? "Lezione di teoria" : `Lezione delle ${romeTime(lesson.lessonStartsAt ?? now)}`}
          </h2>
          <p className={s.callout} style={{ marginTop: 6 }}>
            Apri o presenta un capitolo: diventa l&apos;argomento della lezione.
          </p>
        </div>
      </>
    );
  } else if (agenda) {
    const start = new Date(agenda.startsAt).getTime();
    const left = Math.ceil((start - now) / 60_000);
    const since = Math.floor((now - start) / 60_000);
    key = `agenda:${agenda.blockId}`;
    body = (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={(agenda.chapter && quizChapterIconSrc(agenda.chapter.number)) || AULA_BOOKS_ICON} alt="" />
        <div className={s.heroText}>
          <p className={l.eyebrow}>
            Oggi alle {romeTime(start)}{" "}
            <span className={s.num}>
              · {left > 0 ? `tra ${minutes(left)}` : since > 0 ? `iniziata da ${minutes(since)}` : "adesso"}
            </span>
          </p>
          <h2 className={cx(s.cardTitle, s.num)}>{agenda.chapter ? agenda.chapter.title : `Lezione delle ${romeTime(start)}`}</h2>
          <p className={cx(s.callout, s.num)} style={{ marginTop: 6 }}>
            Con {agenda.instructorName}
            {agenda.going
              ? ` · ${agenda.going} ${agenda.going === 1 ? "ha detto" : "hanno detto"} «ci sarò»`
              : ""}
          </p>
        </div>
        <div className={s.heroButtons}>
          {agenda.chapter ? (
            <Button
              variant="secondary"
              busy={wait.busy === "open"}
              onClick={() => wait.go("open", `${BASE}/argomenti/${agenda.chapter!.number}`)}
            >
              Apri l&apos;argomento
            </Button>
          ) : null}
          <Button busy={wait.busy === "start"} onClick={() => startAgenda(agenda.blockId)}>
            Avvia lezione
          </Button>
        </div>
      </>
    );
  } else {
    key = "none";
    body = (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={AULA_BOOKS_ICON} alt="" />
        <div className={s.heroText}>
          <p className={l.eyebrow}>
            Adesso <span className={s.num}>· {romeTime(now)}</span>
          </p>
          <h2 className={s.cardTitle}>Nessuna lezione in agenda adesso</h2>
          <p className={s.callout} style={{ marginTop: 6 }}>
            Avviala da qui: finisce in agenda da sola, e l&apos;argomento lo prende dal primo capitolo che apri.
          </p>
        </div>
        <div className={s.heroButtons}>
          <Button onClick={() => setSheet(true)}>Avvia una lezione</Button>
        </div>
      </>
    );
  }

  return (
    <>
      <MorphCard stateKey={key}>{body}</MorphCard>
      <Collapse open={agendaReady && !lesson && !!agenda}>
        <button type="button" className={l.quietRow} onClick={() => setSheet(true)}>
          Non è questa? <b>Avvia un&apos;altra lezione</b>
          <Chevron />
        </button>
      </Collapse>
      {!lesson ? (
        <StartSheet
          open={sheet}
          onClose={() => setSheet(false)}
          offset={offset}
          onStarted={(code, ready) => openLesson(code, () => setSheet(false), ready)}
        />
      ) : null}
    </>
  );
}

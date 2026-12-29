"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { hintParagraphs, salaApi, type StartedQuiz, type TheoryTopicLink } from "./api";
import { LessonSheet } from "./Theory";
import { clock, truthLabel } from "./format";
import type { QuizKind } from "./SalaQuizApp";
import { Button, IconButton, IconX, Sheet, cx } from "./ui";
import s from "./sala.module.css";

// La domanda, come nell'app (reglo-mobile QuizSessionScreen):
// - EXAM e SCHEDA_ESAME (REG-977): come all'esame vero. Niente correzione,
//   20 minuti, si va avanti e indietro (anche dalla griglia numerata), la
//   risposta si cambia finché non si consegna; «Consegna» all'ultima domanda o
//   a risposte complete, con conferma se ne mancano; a tempo scaduto si
//   consegna da sé. L'esito (vuote = errori) arriva solo alla consegna. Qui
//   l'esame si discosta dall'app, che va ancora in fila.
// - SCHEDA: correzione subito, 2 s prima di andare avanti, griglia libera,
//   cronometro, chiusa alla 4ª sbagliata, si riprende da dov'eri.
// - PRACTICE / CHAPTER / REVIEW: correzione subito.

const MAX_ERRORS = 3;
const SCHEDA_COOLDOWN_MS = 2000;
const AUTO_FAIL_PAUSE_MS = 1800;

type Dot = null | boolean;

export function Quiz({
  kind,
  started,
  title,
  icon,
  onExit,
  onDone,
  onError,
}: {
  kind: QuizKind;
  started: StartedQuiz;
  title: string;
  /** Icona dell'argomento accanto al titolo (schede e domande di un argomento). */
  icon?: string | null;
  onExit: () => void;
  onDone: (sessionId: string) => void;
  onError: (e: unknown) => void;
}) {
  const questions = started.questions;
  const total = questions.length;
  const examLike = kind === "EXAM" || kind === "SCHEDA_ESAME";
  const isScheda = kind === "SCHEDA";

  const [dots, setDots] = useState<Dot[]>(() =>
    questions.map((q) => (q.answered ? (kind === "SCHEDA_ESAME" ? true : q.answered.isCorrect) : null)),
  );
  const [chosen, setChosen] = useState<Array<boolean | null>>(() =>
    questions.map((q) => q.answered?.studentAnswer ?? null),
  );
  const [index, setIndex] = useState(() => {
    const first = questions.findIndex((q) => !q.answered);
    return first === -1 ? 0 : first;
  });
  const [wrong, setWrong] = useState(started.wrongCount ?? 0);
  const [correct, setCorrect] = useState(started.correctCount ?? 0);
  const [cooldown, setCooldown] = useState(false);
  const [autoFailed, setAutoFailed] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number | null>(started.timeLimitSec);
  // REG-978: il tema di teoria di ogni domanda sbagliata (arriva con la risposta).
  const [topics, setTopics] = useState<Record<number, TheoryTopicLink | null>>({});
  const [lesson, setLesson] = useState<TheoryTopicLink | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const pending = useRef<Promise<unknown>[]>([]);
  // All'esame le risposte partono una dopo l'altra: cambiando idea in fretta
  // l'ultima scelta arriva per ultima e vince.
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const done = useRef(false);

  const q = questions[index];
  const answer = chosen[index];
  // Nelle modalità con correzione la risposta data si vede (anche riaprendo
  // una domanda della scheda); all'esame no.
  const showFeedback = !examLike && answer !== null;

  const finish = useCallback(
    async (alreadyClosed = false) => {
      if (done.current) return;
      done.current = true;
      setFinishing(true);
      try {
        await Promise.allSettled(pending.current);
        if (!alreadyClosed) await salaApi.complete(started.sessionId).catch(() => null);
        onDone(started.sessionId);
      } catch (e) {
        onError(e);
      }
    },
    [started.sessionId, onDone, onError],
  );

  // Conto alla rovescia (esame) e cronometro (scheda).
  useEffect(() => {
    if (started.timeLimitSec === null) return;
    const t = setInterval(() => setTimeLeft((p) => (p === null ? p : Math.max(0, p - 1))), 1000);
    return () => clearInterval(t);
  }, [started.timeLimitSec]);
  useEffect(() => {
    if (timeLeft === 0) void finish();
  }, [timeLeft, finish]);
  useEffect(() => {
    if (!isScheda) return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [isScheda]);

  const respond = (value: boolean) => {
    if (!q || autoFailed || finishing) return;
    if (examLike) {
      if (answer === value) return;
      setChosen((c) => c.map((x, i) => (i === index ? value : x)));
      setDots((d) => d.map((x, i) => (i === index ? true : x)));
      const questionId = q.id;
      const req = chain.current.then(() => salaApi.answer(started.sessionId, questionId, value));
      chain.current = req.catch(() => null);
      pending.current.push(
        req.catch((e) => {
          onError(e);
          throw e;
        }),
      );
      return;
    }
    if (answer !== null) return;
    const isCorrect = value === q.correctAnswer;
    const newWrong = wrong + (isCorrect ? 0 : 1);
    setChosen((c) => c.map((x, i) => (i === index ? value : x)));
    setDots((d) => d.map((x, i) => (i === index ? isCorrect : x)));
    setWrong(newWrong);
    if (isCorrect) setCorrect((c) => c + 1);

    const at = index;
    const req = salaApi
      .answer(started.sessionId, q.id, value)
      .then((r) => {
        if (!isCorrect && r.theoryTopic) setTopics((t) => ({ ...t, [at]: r.theoryTopic ?? null }));
        return r;
      })
      .catch((e) => {
        onError(e);
        throw e;
      });
    pending.current.push(req);

    if (isScheda && newWrong > MAX_ERRORS) {
      setAutoFailed(true);
      setTimeout(() => void finish(true), AUTO_FAIL_PAUSE_MS);
      return;
    }

    if (isScheda) {
      setCooldown(true);
      setTimeout(() => setCooldown(false), SCHEDA_COOLDOWN_MS);
    }
  };

  const next = () => {
    if (cooldown || autoFailed || finishing) return;
    if (isScheda) {
      const after = dots.findIndex((d, i) => i > index && d === null);
      const any = dots.findIndex((d) => d === null);
      const target = after !== -1 ? after : any;
      if (target === -1) return void finish();
      setIndex(target);
    } else {
      if (index >= total - 1) return void finish();
      setIndex(index + 1);
    }
  };

  const goTo = (i: number) => {
    if (!(isScheda || examLike) || cooldown || autoFailed || finishing) return;
    if (i < 0 || i >= total) return;
    setIndex(i);
  };

  const lastStep = isScheda ? dots.every((d) => d !== null) : index >= total - 1;

  // Esame: «Consegna» all'ultima domanda o quando hai risposto a tutte.
  const missing = examLike ? chosen.flatMap((c, i) => (c === null ? [i] : [])) : [];
  const canSubmit = examLike && (index >= total - 1 || missing.length === 0);
  const submit = () => {
    if (finishing) return;
    if (missing.length > 0) setSubmitOpen(true);
    else void finish();
  };

  // Tastiera: V / F (o frecce), Invio per andare avanti. All'esame le frecce
  // spostano fra le domande.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (exitOpen || submitOpen || lesson) return;
      const k = e.key.toLowerCase();
      if (examLike) {
        if (k === "v") respond(true);
        else if (k === "f") respond(false);
        else if (e.key === "ArrowLeft") goTo(index - 1);
        else if (e.key === "ArrowRight" || e.key === "Enter") goTo(index + 1);
        return;
      }
      if (k === "v" || e.key === "ArrowLeft") respond(true);
      else if (k === "f" || e.key === "ArrowRight") respond(false);
      else if (e.key === "Enter" && showFeedback) next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function abandon() {
    done.current = true;
    await salaApi.abandon(started.sessionId).catch(() => null);
    onExit();
  }

  const timer = examLike ? (
    <span className={cx(s.timer, s.num, (timeLeft ?? 0) <= 120 && s.low)} aria-label="Tempo rimasto">
      {clock(timeLeft ?? 0)}
    </span>
  ) : isScheda ? (
    <span className={cx(s.qbarRight, s.num)}>{clock(elapsed)}</span>
  ) : (
    <span className={cx(s.qbarRight, s.num)}>
      {correct} {correct === 1 ? "giusta" : "giuste"} · {wrong} {wrong === 1 ? "errore" : "errori"}
    </span>
  );

  if (!q) return null;
  const hint = q.hint ? hintParagraphs(q.hint.descriptionHtml) : [];

  return (
    <>
      <header className={s.qbar}>
        <IconButton label="Esci dal quiz" onClick={() => setExitOpen(true)}>
          <IconX />
        </IconButton>
        <div className={s.qbarCenter}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {icon ? <img src={icon} alt="" /> : null}
          <span>{title}</span>
        </div>
        {timer}
      </header>

      <div className={cx(s.dots, examLike && s.examDots)} data-testid="sala-grid">
        {questions.map((_, i) => (
          <button
            key={i}
            type="button"
            tabIndex={isScheda || examLike ? 0 : -1}
            aria-label={`Domanda ${i + 1}${examLike && chosen[i] !== null ? ", con risposta" : ""}`}
            aria-current={i === index ? "step" : undefined}
            className={cx(
              s.dot,
              s.num,
              examLike
                ? cx(s.examDot, chosen[i] !== null && s.answered, i === index && s.cur)
                : i === index
                  ? s.cur
                  : dots[i] === true
                    ? s.ok
                    : dots[i] === false
                      ? s.ko
                      : null,
            )}
            style={{ cursor: isScheda || examLike ? "pointer" : "default" }}
            onClick={() => goTo(i)}
          >
            {i + 1}
          </button>
        ))}
      </div>

      <div className={s.qstage}>
      <main key={index} className={cx(s.qwrap, !q.imageUrl && s.noImage, s.fade)} data-testid="sala-question">
        {q.imageUrl ? (
          <div className={s.qimg}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={q.imageUrl} alt="Figura della domanda" />
          </div>
        ) : null}
        <div className={s.qbody}>
          <div className={cx(s.qnum, s.num)}>
            Domanda {index + 1} di {total}
          </div>
          <p className={s.qtext}>{q.questionText}</p>
          <div className={s.answers}>
            {[true, false].map((v) => {
              const state = showFeedback
                ? v === q.correctAnswer
                  ? s.right
                  : v === answer
                    ? s.wrong
                    : s.muted
                : examLike && answer === v
                  ? s.sel
                  : null;
              return (
                <button
                  key={String(v)}
                  type="button"
                  className={cx(s.ans, state)}
                  disabled={(!examLike && answer !== null) || autoFailed || finishing}
                  onClick={() => respond(v)}
                  data-testid={v ? "sala-answer-true" : "sala-answer-false"}
                >
                  {truthLabel(v)}
                </button>
              );
            })}
          </div>

          {showFeedback ? (
            <div className={cx(s.hint, s.fade)}>
              <div className={s.hintHead}>
                <div className={s.hintTitle} style={{ color: answer === q.correctAnswer ? "var(--lime-ink)" : "var(--danger)" }}>
                  {answer === q.correctAnswer ? "Giusto" : `Sbagliato: era ${truthLabel(q.correctAnswer)}`}
                </div>
                {answer !== q.correctAnswer && topics[index] ? (
                  <Button
                    variant="secondary"
                    size="small"
                    className={s.fade}
                    onClick={() => setLesson(topics[index] ?? null)}
                    testId="sala-review-topic"
                  >
                    Ripassa il tema
                  </Button>
                ) : null}
              </div>
              {hint.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          ) : null}

          {autoFailed ? (
            <div className={cx(s.hint, s.fade)}>
              <div className={s.hintTitle} style={{ color: "var(--danger)" }}>
                Più di {MAX_ERRORS} errori
              </div>
              <p>La scheda finisce qui. Vediamo insieme le risposte.</p>
            </div>
          ) : null}
        </div>
      </main>
      </div>

      {/* Il piede c'è sempre: così la domanda non cambia altezza quando
          compare «Avanti». */}
      {examLike ? (
        <div className={s.bottombar}>
          <Button
            variant="secondary"
            className={s.navBtn}
            disabled={index === 0 || finishing}
            onClick={() => goTo(index - 1)}
            testId="sala-prev"
          >
            Indietro
          </Button>
          {index < total - 1 ? (
            <Button
              variant={canSubmit ? "secondary" : "primary"}
              className={s.navBtn}
              disabled={finishing}
              onClick={() => goTo(index + 1)}
              testId="sala-next"
            >
              Avanti
            </Button>
          ) : null}
          {canSubmit ? (
            <Button
              variant="primary"
              className={cx(s.navBtn, s.fade)}
              busy={finishing}
              onClick={submit}
              testId="sala-submit"
            >
              Consegna
            </Button>
          ) : null}
        </div>
      ) : (
        <div className={cx(s.bottombar, !(showFeedback && !autoFailed) && s.bottombarIdle)}>
          {showFeedback && !autoFailed ? (
            <Button
              className={s.fade}
              variant={lastStep ? "primary" : "primary"}
              disabled={cooldown}
              busy={finishing}
              onClick={next}
              testId="sala-next"
            >
              {lastStep ? "Vedi il risultato" : "Avanti"}
            </Button>
          ) : null}
        </div>
      )}

      <Sheet open={submitOpen} label="Consegna" onClose={() => setSubmitOpen(false)}>
        <h2 className={s.title}>
          {missing.length === 1 ? "Manca 1 risposta" : `Mancano ${missing.length} risposte`}
        </h2>
        <p className={s.callout} style={{ marginTop: 8 }}>
          Le domande senza risposta contano come errori. Tocca un numero per tornarci.
        </p>
        <div className={s.missingList}>
          {missing.map((i) => (
            <button
              key={i}
              type="button"
              className={cx(s.dot, s.num, s.examDot)}
              aria-label={`Torna alla domanda ${i + 1}`}
              onClick={() => {
                setSubmitOpen(false);
                goTo(i);
              }}
            >
              {i + 1}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 12, marginTop: 32 }}>
          <Button variant="secondary" block onClick={() => setSubmitOpen(false)}>
            Torna alle domande
          </Button>
          <Button
            block
            busy={finishing}
            onClick={() => {
              setSubmitOpen(false);
              void finish();
            }}
            testId="sala-submit-confirm"
          >
            Consegna
          </Button>
        </div>
      </Sheet>

      <LessonSheet topic={lesson} onClose={() => setLesson(null)} onError={onError} />

      <Sheet open={exitOpen} label="Esci dal quiz" onClose={() => setExitOpen(false)}>
        <h2 className={s.title}>Vuoi uscire dal quiz?</h2>
        <p className={s.callout} style={{ marginTop: 8 }}>
          Le risposte date finora non contano.
        </p>
        <div style={{ display: "flex", gap: 12, marginTop: 32 }}>
          <Button variant="secondary" block onClick={() => void abandon()}>
            Esci dal quiz
          </Button>
          <Button block onClick={() => setExitOpen(false)}>
            Continua il quiz
          </Button>
        </div>
      </Sheet>
    </>
  );
}

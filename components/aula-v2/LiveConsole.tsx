"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { Button, Sheet, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import {
  endAulaLiveSession,
  nextAulaExamReview,
  openNextAulaQuestion,
  revealAulaQuestion,
  startAulaExam,
  startAulaExamReview,
} from "@/lib/actions/aula.actions";
import type { LiveSnapshot } from "@/lib/aula/live-public";
import { useAulaBase } from "./Shell";
import a from "./aula.module.css";
import { QuizFigure } from "./QuizFigure";
import { useStableImage } from "./useStableImage";
import { LiveExam } from "./LiveExam";
import { LiveOne } from "./LiveOne";
import { LiveReview } from "./LiveReview";
import { aulaJoinLabel, aulaJoinUrl, aulaPublicOrigin } from "@/lib/aula/public-url";
import { useLessonMaybe } from "./lesson/LessonProvider";
import { useWait } from "./useWait";

const POLL_MS = 1500;

/**
 * Console del quiz in classe, proiettata (REG-978, Aula v2). Legge lo stato
 * dalla stessa API pubblica dei telefoni e lo comanda con le azioni del docente.
 */
export function AulaLiveRoom({ code }: { code: string }) {
  const BASE = useAulaBase();
  const router = useRouter();
  const wait = useWait();
  const [snap, setSnap] = useState<LiveSnapshot | null>(null);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  // REG-982: «Termina il quiz» a domanda in corso chiede conferma; i puntini vanno sul bottone premuto.
  const [ending, setEnding] = useState<false | "ask" | "busy">(false);
  const [origin, setOrigin] = useState("");
  // Fine di «tutte insieme»: prima «Com'è andata» (come una alla volta), poi, a richiesta, l'approfondimento.
  const [deep, setDeep] = useState(false);
  const img = useStableImage();

  // Indirizzo pubblico (app.reglo.it in produzione), mai l'host locale del docente.
  useEffect(() => setOrigin(aulaPublicOrigin(process.env.NEXT_PUBLIC_SERVER_URL, window.location.origin)), []);

  const poll = useCallback(async () => {
    try {
      const res = await fetch(`/api/aula/live/${code}/state`, { cache: "no-store" });
      if (res.status === 404) return setGone(true);
      const json = await res.json();
      if (json.success) setSnap(json.data as LiveSnapshot);
    } catch {
      // Rete instabile: riprova al giro dopo.
    }
  }, [code]);

  useEffect(() => {
    void poll();
    const id = setInterval(poll, POLL_MS);
    return () => clearInterval(id);
  }, [poll]);

  /** Comando del docente: il bottone gira finché lo stato nuovo non arriva. */
  const run = async (action: () => Promise<{ success: boolean; message?: string }>) => {
    setBusy(true);
    setError(null);
    const res = await action();
    if (!res.success) setError(res.message ?? "Non è andato. Riprova.");
    await poll();
    setBusy(false);
  };

  const end = async () => {
    setEnding("busy");
    await run(() => endAulaLiveSession(code));
    setEnding(false);
  };

  // Puntini sul bottone fino ad Aula a schermo (useWait), non solo fino alla chiusura del quiz.
  const close = () =>
    wait.run("close", async () => {
      if (snap && snap.status !== "ENDED") await endAulaLiveSession(code);
      router.push(BASE);
    });

  const n = snap?.participantCount ?? 0;
  // Quiz della lezione in corso (04-quiz-lezione-A): i collegati hanno già l'invito sul telefono.
  const lessonCtx = useLessonMaybe();
  const invited = lessonCtx?.lesson?.quiz?.code === code ? lessonCtx.lesson.present.count : null;
  const total = snap?.totalQuestions ?? 0;
  const modeLine = snap?.mode === "EXAM" ? "tutte insieme" : "una alla volta";
  const status = snap?.status;
  const ended = status === "ENDED";
  // Ripartita la correzione (o un quiz nuovo): si torna a «Com'è andata» alla fine.
  useEffect(() => {
    if (status && status !== "ENDED") setDeep(false);
  }, [status]);

  const topBar = (
    <div className={cx(a.conTop, snap?.mode === "EXAM" && ended && s.fade)}>
      <div className={a.conTopTitle}>
        <b>Quiz in classe</b>
        {snap ? (
          <span className={s.num}>
            {snap.title ? ` · ${snap.title}` : ""} · {total} domande, {modeLine}
          </span>
        ) : null}
      </div>
      <Button
        variant="secondary"
        size="pill"
        busy={wait.busy === "close" && !closing}
        onClick={() => (ended || gone || (status === "LOBBY" && n === 0) ? close() : setClosing(true))}
      >
        Chiudi il quiz
      </Button>
    </div>
  );

  const errorLine = error ? (
    <b className={a.editError} role="alert">
      {error}
    </b>
  ) : null;

  // REG-982: «tutte insieme» in svolgimento ha la sua scena, testata compresa.
  const examRunning = !!snap && !gone && status === "IN_PROGRESS";
  // REG-982 fase 3: una domanda alla volta (e la correzione di «tutte insieme») ha la sua scena.
  const oneRunning =
    !!snap && !gone && !!snap.question && (status === "QUESTION_OPEN" || status === "QUESTION_REVEALED" || status === "REVIEWING");
  // REG-982 fase 5: fine di «tutte insieme» con l'approfondimento delle domande.
  const reviewEnd = !!snap && !gone && ended && snap.mode === "EXAM" && !!snap.summary?.review && deep;
  // «Tutte insieme» finita, con qualcosa da approfondire: il bottone accanto a «Chiudi il quiz».
  const canDeepen = !!snap && ended && snap.mode === "EXAM" && !!snap.summary?.review?.length && !!snap.summary.rows.length;

  return (
    <div className={s.root}>
      <div className={a.console}>
        {examRunning || oneRunning || reviewEnd ? null : topBar}

        {gone ? (
          <main className={cx(a.conMain, s.fade)}>
            <h1 className={cx(s.largeTitle, a.conTitle)}>
              Questo quiz è chiuso
            </h1>
            <p className={cx(s.callout, a.conLead)}>
              Ne prepari uno nuovo da un argomento o da un tema.
            </p>
            <div style={{ marginTop: 32 }}>
              <Button {...wait.nav(BASE)}>Torna ad Aula</Button>
            </div>
          </main>
        ) : !snap ? (
          <main className={a.conMain} aria-busy>
            <div className={a.joinCols}>
              <div>
                <div className={a.skel} style={{ width: "70%", height: 64 }} />
                <div className={a.skel} style={{ width: "90%", height: 28, marginTop: 24 }} />
                <div className={a.skel} style={{ width: "50%", height: 96, marginTop: 24 }} />
              </div>
              <div className={cx(a.qrCard, a.qrSkel, a.skel)} />
            </div>
          </main>
        ) : null}

        {snap && status === "LOBBY" ? (
          <>
            <main className={cx(a.conMain, s.fade)}>
              <div className={a.joinCols}>
                <div>
                  <h1 className={cx(s.largeTitle, a.conTitle)}>
                    {invited !== null ? "Il quiz arriva sui telefoni" : "Entrate dal telefono"}
                  </h1>
                  <p className={cx(s.callout, a.conLead)}>
                    {invited !== null
                      ? "Chi è in lezione ha già l'invito sul telefono. Gli altri inquadrano il codice, oppure vanno su"
                      : "Inquadrate il codice con la fotocamera, oppure andate su"}
                  </p>
                  <p className={a.joinUrl}>
                    <b>{origin ? aulaJoinLabel(origin) : "\u00a0"}</b> {invited !== null ? "e scrivono" : "e scrivete"}
                  </p>
                  <div className={cx(a.joinCode, s.num)}>
                    {code.slice(0, 3)} {code.slice(3)}
                  </div>
                </div>
                <div className={a.qrCard}>
                  {origin ? (
                    <QRCodeSVG value={aulaJoinUrl(origin, code)} size={300} level="M" marginSize={0} />
                  ) : null}
                </div>
              </div>
              <div className={a.names}>
                <h2 className={s.section}>
                  {n ? `${n} in classe` : "Ancora nessuno in classe"}
                  {invited ? (
                    <span className={s.num} style={{ fontWeight: 400, color: "var(--ink2)" }}>
                      {" "}
                      · {invited} {invited === 1 ? "invitato" : "invitati"} dalla lezione
                    </span>
                  ) : null}
                </h2>
                <div className={a.namesGrid} data-scroll-ok>
                  {snap.names.map((x) => (
                    <span key={x} className={s.fade}>
                      {x}
                    </span>
                  ))}
                </div>
              </div>
            </main>
            <div className={a.conBar}>
              <div className={a.conBarText}>{errorLine ?? "Il quiz parte quando sono entrati tutti."}</div>
              <Button
                busy={busy}
                disabled={n === 0}
                onClick={() => void run(() => (snap.mode === "EXAM" ? startAulaExam(code) : openNextAulaQuestion(code)))}
              >
                {n === 0 ? "Inizia" : `Inizia con ${n} ${n === 1 ? "allievo" : "allievi"}`}
              </Button>
            </div>
          </>
        ) : null}

        {oneRunning && snap ? (
          <LiveOne
            snap={snap}
            code={code}
            img={img}
            busy={busy && ending !== "busy"}
            endBusy={ending === "busy"}
            error={error}
            onReveal={() => void run(() => revealAulaQuestion(code))}
            onNext={() => void run(() => (status === "REVIEWING" ? nextAulaExamReview(code) : openNextAulaQuestion(code)))}
            onEnd={() => (status === "REVIEWING" ? void end() : setEnding("ask"))}
          />
        ) : null}

        {examRunning && snap ? (
          <LiveExam
            snap={snap}
            code={code}
            img={img}
            busy={busy}
            error={error}
            onEnd={() => void run(() => endAulaLiveSession(code))}
          />
        ) : null}

        {reviewEnd && snap ? <LiveReview
            snap={snap}
            code={code}
            img={img}
            onBack={() => setDeep(false)}
            backLabel="Com'è andata"
            onReview={() => void run(() => startAulaExamReview(code))}
            busy={busy}
            error={error}
          /> : null}

        {snap && ended && snap.summary && !reviewEnd ? (
          <>
            <main className={cx(a.conMain, s.fade)}>
              <h1 className={cx(s.largeTitle, a.conTitle)}>
                Com&apos;è andata
              </h1>
              {snap.summary.rows.length ? (
                <>
                  <div className={a.conStats} style={{ marginTop: 28 }}>
                    <div className={a.conStat}>
                      <b className={s.num}>{snap.summary.accuracy ?? 0}%</b>
                      <span>risposte giuste</span>
                    </div>
                    <div className={a.conStat}>
                      <b className={s.num}>
                        {snap.summary.atMostOneWrong} di {snap.summary.rows.length}
                      </b>
                      <span>con al massimo 1 errore</span>
                    </div>
                  </div>
                  <div className={a.endCols}>
                    <div className={a.endCol}>
                      <h2 className={s.section}>Classifica</h2>
                      <div className={a.endList} data-scroll-ok>
                        {snap.summary.rows.map((x, k) => (
                          <div key={x.name} className={a.rankRow}>
                            <span className={cx(a.rankN, s.num)}>{k + 1}</span>
                            <span>{x.name}</span>
                            <span className={cx(a.rankV, s.num)}>
                              {x.score} di {snap.summary!.total}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                    {snap.summary.hardest.length ? (
                      <div className={a.endCol}>
                        <h2 className={s.section}>Le più sbagliate</h2>
                        <div className={a.endList} data-scroll-ok>
                          {snap.summary.hardest.map((x) => (
                            <div
                              key={x.id}
                              className={a.rankRow}
                              style={{ gridTemplateColumns: "minmax(0,1fr) auto", padding: "12px 0" }}
                            >
                              <span style={{ fontSize: 17, lineHeight: "24px" }}>{x.text}</span>
                              <span className={cx(a.rankV, s.num)}>
                                {x.wrong} {x.wrong === 1 ? "errore" : "errori"}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </>
              ) : (
                <p className={cx(s.callout, a.conLead)}>
                  Nessuno ha risposto.
                </p>
              )}
            </main>
            <div className={cx(a.conBar, canDeepen && a.conBarTwo)}>
              <div className={a.conBarText}>{errorLine}</div>
              {canDeepen ? (
                <Button variant="secondary" onClick={() => setDeep(true)} testId="end-deepen">
                  Approfondisci le domande
                </Button>
              ) : null}
              <Button {...wait.nav(BASE)}>Chiudi il quiz</Button>
            </div>
          </>
        ) : null}
      </div>

      <Sheet open={ending === "ask" || ending === "busy"} onClose={() => setEnding(false)} label="Termina il quiz">
        <h2 className={s.title}>Terminare il quiz?</h2>
        <p className={s.callout} style={{ marginTop: 12 }}>
          Gli allievi non potranno più rispondere e il quiz non si riapre. Poi vedete com&apos;è andata.
        </p>
        <div className={a.dialogBtns}>
          <Button busy={ending === "busy"} onClick={() => void end()}>
            Termina il quiz
          </Button>
          <Button variant="secondary" onClick={() => setEnding(false)}>
            Continua il quiz
          </Button>
        </div>
      </Sheet>

      <Sheet open={closing} onClose={() => setClosing(false)} label="Chiudi il quiz">
        <h2 className={s.title}>Chiudere il quiz?</h2>
        <p className={s.callout} style={{ marginTop: 12 }}>
          Gli allievi non potranno più rispondere e il quiz non si riapre.
        </p>
        <div className={a.dialogBtns}>
          <Button busy={wait.busy === "close"} onClick={close}>
            Chiudi il quiz
          </Button>
          <Button variant="secondary" onClick={() => setClosing(false)}>
            Continua il quiz
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

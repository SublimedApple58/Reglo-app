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
import { useStableImage } from "./useStableImage";
import { aulaJoinLabel, aulaJoinUrl, aulaPublicOrigin } from "@/lib/aula/public-url";

const POLL_MS = 1500;

/**
 * Console del quiz in classe, proiettata (REG-978, Aula v2). Legge lo stato
 * dalla stessa API pubblica dei telefoni e lo comanda con le azioni del docente.
 */
export function AulaLiveRoom({ code }: { code: string }) {
  const BASE = useAulaBase();
  const router = useRouter();
  const [snap, setSnap] = useState<LiveSnapshot | null>(null);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [origin, setOrigin] = useState("");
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

  const close = async () => {
    setBusy(true);
    if (snap && snap.status !== "ENDED") await endAulaLiveSession(code);
    router.push(BASE);
  };

  const n = snap?.participantCount ?? 0;
  const total = snap?.totalQuestions ?? 0;
  const modeLine = snap?.mode === "EXAM" ? "tutte insieme" : "una alla volta";
  const status = snap?.status;
  const ended = status === "ENDED";

  const topBar = (
    <div className={a.conTop}>
      <div className={a.conTopTitle}>
        <b>Quiz in classe</b>
        {snap ? (
          <span className={s.num}>
            {snap.title ? ` · ${snap.title}` : ""} · {total} domande, {modeLine}
          </span>
        ) : null}
      </div>
      <Button
        variant="outline"
        size="pill"
        onClick={() => (ended || gone || (status === "LOBBY" && n === 0) ? void close() : setClosing(true))}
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

  return (
    <div className={s.root}>
      <div className={a.console}>
        {topBar}

        {gone ? (
          <main className={cx(a.conMain, s.fade)}>
            <h1 className={cx(s.largeTitle, a.conTitle)}>
              Questo quiz è chiuso
            </h1>
            <p className={cx(s.callout, a.conLead)}>
              Ne prepari uno nuovo da un argomento o da un tema.
            </p>
            <div style={{ marginTop: 32 }}>
              <Button onClick={() => router.push(BASE)}>Torna ad Aula</Button>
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
                    Entrate dal telefono
                  </h1>
                  <p className={cx(s.callout, a.conLead)}>
                    Inquadrate il codice con la fotocamera, oppure andate su
                  </p>
                  <p className={a.joinUrl}>
                    <b>{origin ? aulaJoinLabel(origin) : "\u00a0"}</b> e scrivete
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
                <h2 className={s.section}>{n ? `${n} in classe` : "Ancora nessuno in classe"}</h2>
                <div className={a.namesGrid}>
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

        {snap && (status === "QUESTION_OPEN" || status === "QUESTION_REVEALED" || status === "REVIEWING") && snap.question ? (
          <QuestionView
            key={`${snap.question.id}-${status === "QUESTION_OPEN" ? "q" : "r"}`}
            snap={snap}
            imageUrl={img(snap.question)}
            bar={
              status === "QUESTION_OPEN" ? (
                <>
                  <div className={cx(a.conBarText, s.num)}>
                    {errorLine ?? (
                      <>
                        <b>
                          {snap.answeredCount ?? 0} di {n}
                        </b>{" "}
                        hanno risposto
                        <span className={a.answeredBar}>
                          <i style={{ width: `${n ? ((snap.answeredCount ?? 0) / n) * 100 : 0}%` }} />
                        </span>
                      </>
                    )}
                  </div>
                  <Button busy={busy} onClick={() => void run(() => revealAulaQuestion(code))}>
                    Mostra la risposta
                  </Button>
                </>
              ) : (
                <>
                  <div className={a.conBarText}>{errorLine ?? "Commentate insieme, poi passate alla prossima."}</div>
                  <Button
                    busy={busy}
                    onClick={() =>
                      void run(() => (status === "REVIEWING" ? nextAulaExamReview(code) : openNextAulaQuestion(code)))
                    }
                  >
                    {(snap.currentIndex ?? 0) + 1 >= total ? "Com'è andata" : "Prossima domanda"}
                  </Button>
                </>
              )
            }
          />
        ) : null}

        {snap && status === "IN_PROGRESS" ? (
          <>
            <main className={cx(a.conMain, s.fade)}>
              <h1 className={cx(s.largeTitle, a.conTitle)}>
                Rispondete dal telefono
              </h1>
              <p className={cx(s.callout, a.conLead)}>
                Ognuno risponde a tutte le {total} domande. Si può cambiare risposta finché il quiz è aperto.
              </p>
              <div className={a.conStats} style={{ marginTop: 40 }}>
                <div className={a.conStat}>
                  <b className={s.num}>
                    {snap.examProgress?.completed ?? 0} di {n}
                  </b>
                  <span>hanno finito</span>
                </div>
                <div className={a.conStat}>
                  <b className={s.num}>{snap.examProgress?.answersReceived ?? 0}</b>
                  <span>risposte arrivate</span>
                </div>
              </div>
            </main>
            <div className={a.conBar}>
              <div className={a.conBarText}>{errorLine ?? "Quando avete finito, chiudete e vedete com'è andata."}</div>
              <Button busy={busy} onClick={() => void run(() => endAulaLiveSession(code))}>
                Termina il quiz
              </Button>
            </div>
          </>
        ) : null}

        {snap && ended && snap.summary ? (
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
                    <div>
                      <h2 className={s.section}>Classifica</h2>
                      <div style={{ marginTop: 8 }}>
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
                      <div>
                        <h2 className={s.section}>Le più sbagliate</h2>
                        <div style={{ marginTop: 8 }}>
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
            <div className={a.conBar}>
              <div className={a.conBarText}>{errorLine}</div>
              {snap.mode === "EXAM" && snap.summary.rows.length ? (
                <Button variant="outline" busy={busy} onClick={() => void run(() => startAulaExamReview(code))}>
                  Rivedi le domande
                </Button>
              ) : null}
              <Button onClick={() => router.push(BASE)}>Chiudi il quiz</Button>
            </div>
          </>
        ) : null}
      </div>

      <Sheet open={closing} onClose={() => setClosing(false)} label="Chiudi il quiz">
        <h2 className={s.title}>Chiudere il quiz?</h2>
        <p className={s.callout} style={{ marginTop: 12 }}>
          Gli allievi non potranno più rispondere e il quiz non si riapre.
        </p>
        <div className={a.dialogBtns}>
          <Button busy={busy} onClick={() => void close()}>
            Chiudi il quiz
          </Button>
          <Button variant="outline" onClick={() => setClosing(false)}>
            Continua il quiz
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

/** Una domanda proiettata: aperta, o con la risposta e i numeri della classe. */
function QuestionView({ snap, imageUrl, bar }: { snap: LiveSnapshot; imageUrl: string | null; bar: React.ReactNode }) {
  const q = snap.question!;
  const shown = q.correctAnswer !== null;
  const c = snap.reveal?.counts;
  return (
    <>
      <main className={cx(a.conMain, s.fade)}>
        <div className={a.conQ}>
          <div>
            <div className={cx(a.conQMeta, s.num)}>
              Domanda {(snap.currentIndex ?? 0) + 1} di {snap.totalQuestions}
            </div>
            <p className={a.conQText}>{q.text}</p>
            <div className={a.conAnswers}>
              {[true, false].map((v) => (
                <span
                  key={String(v)}
                  className={cx(
                    a.conAns,
                    shown && v === q.correctAnswer && a.conAnsRight,
                    shown && v !== q.correctAnswer && a.conAnsOff,
                  )}
                >
                  {v ? "Vero" : "Falso"}
                </span>
              ))}
            </div>
            {shown && c ? (
              <div className={cx(a.conStats, s.fade)}>
                <div className={a.conStat}>
                  <b className={s.num}>{c.correct}</b>
                  <span>{c.correct === 1 ? "giusta" : "giuste"}</span>
                </div>
                <div className={a.conStat}>
                  <b className={s.num}>{c.wrong}</b>
                  <span>{c.wrong === 1 ? "sbagliata" : "sbagliate"}</span>
                </div>
                <div className={a.conStat}>
                  <b className={s.num}>{c.noAnswer}</b>
                  <span>senza risposta</span>
                </div>
              </div>
            ) : null}
          </div>
          {imageUrl ? (
            <div className={a.conQImg}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrl} alt="" />
            </div>
          ) : null}
        </div>
      </main>
      <div className={a.conBar}>{bar}</div>
    </>
  );
}

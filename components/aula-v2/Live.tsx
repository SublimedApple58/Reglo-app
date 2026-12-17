"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { Button, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import { useAulaBase } from "./Shell";
import a from "./aula.module.css";

type Q = { id: string; questionText: string; imageUrl: string | null; correctAnswer: boolean };

/** Nomi di prova per l'anteprima (nell'implementazione arrivano dai telefoni). */
const NAMES = ["Giulia R.", "Marco B.", "Sara L.", "Luca F.", "Aisha K.", "Davide M.", "Chiara P.", "Omar S."];
const CODE = "K7PQ2M";

/** Console del quiz in classe, proiettata. */
export function AulaLiveConsole({
  questions,
  chapterTitle,
  vista,
  modo,
  n,
}: {
  questions: Q[];
  chapterTitle: string;
  vista: string;
  modo: "one" | "all";
  n: number;
}) {
  const BASE = useAulaBase();
  const router = useRouter();
  const [step, setStep] = useState(vista);
  const [qi, setQi] = useState(2);
  const total = Math.min(n, questions.length || n);
  const q = questions[qi % Math.max(questions.length, 1)];
  const joined = NAMES.slice(0, step === "attesa" ? 6 : 8);
  const modeLine = modo === "one" ? "una alla volta" : "tutte insieme";

  return (
    <div className={s.root}>
      <div className={a.console}>
        <div className={a.conTop}>
          <div className={a.conTopTitle}>
            <b>Quiz in classe</b> · {chapterTitle} · {total} domande, {modeLine}
          </div>
          <Button variant="outline" size="pill" onClick={() => router.push(BASE)}>
            Chiudi il quiz
          </Button>
        </div>

        {step === "attesa" ? (
          <>
            <main className={a.conMain}>
              <div className={a.joinCols}>
                <div>
                  <h1 className={s.largeTitle} style={{ fontSize: 56, lineHeight: "64px" }}>
                    Entrate dal telefono
                  </h1>
                  <p className={s.callout} style={{ marginTop: 16, fontSize: 22, lineHeight: "32px" }}>
                    Inquadrate il codice con la fotocamera, oppure andate su
                  </p>
                  <p className={a.joinUrl}>
                    <b>reglo.it/aula</b> e scrivete
                  </p>
                  <div className={cx(a.joinCode, s.num)}>
                    {CODE.slice(0, 3)} {CODE.slice(3)}
                  </div>
                </div>
                <div className={a.qrCard}>
                  <QRCodeSVG value={`https://app.reglo.it/aula-live/${CODE}`} size={300} level="M" marginSize={0} />
                </div>
              </div>
              <div className={a.names}>
                <h2 className={s.section}>{joined.length} in classe</h2>
                <div className={a.namesGrid}>
                  {joined.map((x) => (
                    <span key={x}>{x}</span>
                  ))}
                </div>
              </div>
            </main>
            <div className={a.conBar}>
              <div className={a.conBarText}>Il quiz parte quando sono entrati tutti.</div>
              <Button onClick={() => setStep(modo === "one" ? "domanda" : "classifica")}>
                Inizia con {joined.length} allievi
              </Button>
            </div>
          </>
        ) : null}

        {(step === "domanda" || step === "risposta") && q ? (
          <>
            <main className={a.conMain}>
              <div className={a.conQ}>
                <div>
                  <div className={cx(a.conQMeta, s.num)}>
                    Domanda {qi + 1} di {total}
                  </div>
                  <p className={a.conQText}>{q.questionText}</p>
                  <div className={a.conAnswers}>
                    {[true, false].map((v) => (
                      <span
                        key={String(v)}
                        className={cx(
                          a.conAns,
                          step === "risposta" && v === q.correctAnswer && a.conAnsRight,
                          step === "risposta" && v !== q.correctAnswer && a.conAnsOff,
                        )}
                      >
                        {v ? "Vero" : "Falso"}
                      </span>
                    ))}
                  </div>
                  {step === "risposta" ? (
                    <div className={cx(a.conStats, s.fade)}>
                      <div className={a.conStat}>
                        <b className={s.num}>6</b>
                        <span>giuste</span>
                      </div>
                      <div className={a.conStat}>
                        <b className={s.num}>1</b>
                        <span>sbagliata</span>
                      </div>
                      <div className={a.conStat}>
                        <b className={s.num}>1</b>
                        <span>senza risposta</span>
                      </div>
                    </div>
                  ) : null}
                </div>
                {q.imageUrl ? (
                  <div className={a.conQImg}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={q.imageUrl} alt="" />
                  </div>
                ) : null}
              </div>
            </main>
            <div className={a.conBar}>
              <div className={cx(a.conBarText, s.num)}>
                {step === "domanda" ? (
                  <>
                    <b>7 di 8</b> hanno risposto
                    <span className={a.answeredBar}>
                      <i style={{ width: "87%" }} />
                    </span>
                  </>
                ) : (
                  "Commentate insieme, poi passate alla prossima."
                )}
              </div>
              {step === "domanda" ? (
                <Button onClick={() => setStep("risposta")}>Mostra la risposta</Button>
              ) : (
                <Button
                  onClick={() => {
                    if (qi + 1 >= total) setStep("classifica");
                    else {
                      setQi(qi + 1);
                      setStep("domanda");
                    }
                  }}
                >
                  Prossima domanda
                </Button>
              )}
            </div>
          </>
        ) : null}

        {step === "classifica" ? (
          <>
            <main className={a.conMain}>
              <h1 className={s.largeTitle} style={{ fontSize: 56, lineHeight: "64px" }}>
                Com&apos;è andata
              </h1>
              <div className={a.conStats} style={{ marginTop: 28 }}>
                <div className={a.conStat}>
                  <b className={s.num}>78%</b>
                  <span>risposte giuste</span>
                </div>
                <div className={a.conStat}>
                  <b className={s.num}>5 di 8</b>
                  <span>con al massimo 1 errore</span>
                </div>
              </div>
              <div className={a.endCols}>
                <div>
                  <h2 className={s.section}>Classifica</h2>
                  <div style={{ marginTop: 8 }}>
                    {NAMES.map((x, k) => (
                      <div key={x} className={a.rankRow}>
                        <span className={cx(a.rankN, s.num)}>{k + 1}</span>
                        <span>{x}</span>
                        <span className={cx(a.rankV, s.num)}>{10 - Math.floor(k / 2)} di 10</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <h2 className={s.section}>Le più sbagliate</h2>
                  <div style={{ marginTop: 8 }}>
                    {questions.slice(0, 3).map((x, k) => (
                      <div key={x.id} className={a.rankRow} style={{ gridTemplateColumns: "minmax(0,1fr) auto", padding: "12px 0" }}>
                        <span style={{ fontSize: 17, lineHeight: "24px" }}>{x.questionText}</span>
                        <span className={cx(a.rankV, s.num)}>{[5, 4, 3][k]} errori</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </main>
            <div className={a.conBar}>
              <div className={a.conBarText} />
              <Button variant="outline" onClick={() => setStep("risposta")}>
                Rivedi le domande
              </Button>
              <Button onClick={() => router.push(BASE)}>Chiudi il quiz</Button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

/** Pagina dell'allievo sul telefono (oggi /aula-live/[code]). */
export function AulaPhone({ school, question, vista }: { school: string; question: Q | null; vista: string }) {
  const [step, setStep] = useState(vista);
  const [name, setName] = useState(vista === "entra" ? "" : "Giulia");
  const [answer, setAnswer] = useState<boolean | null>(vista === "inviata" || vista === "esito" ? true : null);
  const right = question ? answer === question.correctAnswer : false;

  return (
    <div className={s.root}>
      <div className={a.phone}>
        <header className={s.top}>
          <div className={s.brand}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/nav/logo-reglo-tight.png" alt="" />
            Quiz in classe
          </div>
          {step !== "entra" ? <span className={s.meta}>{name}</span> : null}
        </header>

        {step === "entra" ? (
          <main className={a.phoneMain}>
            <h1 className={s.largeTitle}>Entra nel quiz</h1>
            <p className={s.callout} style={{ marginTop: 8 }}>
              {school}. Scrivi il nome che vedrà l&apos;istruttore.
            </p>
            <input
              className={a.phoneField}
              placeholder="Il tuo nome"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="given-name"
            />
            <div style={{ marginTop: "auto" }}>
              <Button block disabled={!name.trim()} onClick={() => setStep("attesa")}>
                Entra
              </Button>
            </div>
          </main>
        ) : null}

        {step === "attesa" ? (
          <main className={a.phoneMain} style={{ justifyContent: "center", textAlign: "center" }}>
            <h1 className={s.title}>Ci sei, {name}</h1>
            <p className={a.phoneWait}>Il quiz parte quando l&apos;istruttore lo avvia. Guarda lo schermo.</p>
          </main>
        ) : null}

        {(step === "domanda" || step === "inviata" || step === "esito") && question ? (
          <main className={a.phoneMain}>
            <div className={cx(s.meta, s.num)}>Domanda 3 di 10</div>
            <p className={a.phoneQ}>{question.questionText}</p>
            {question.imageUrl ? (
              <div className={a.phoneImg}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={question.imageUrl} alt="" />
              </div>
            ) : null}
            {step === "inviata" ? <p className={a.phoneWait}>Risposta inviata. Guarda lo schermo.</p> : null}
            {step === "esito" ? (
              <p className={a.phoneWait} style={{ color: right ? "var(--lime-ink)" : "var(--danger)", fontWeight: 600 }}>
                {right ? "Giusta!" : "Sbagliata"}
              </p>
            ) : null}
            <div className={a.phoneAnswers}>
              {[true, false].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  disabled={step !== "domanda"}
                  className={cx(
                    a.phoneAns,
                    step === "inviata" && answer === v && a.phoneAnsSel,
                    step === "inviata" && answer !== v && a.phoneAnsOff,
                    step === "esito" && v === question.correctAnswer && a.phoneAnsRight,
                    step === "esito" && answer === v && v !== question.correctAnswer && a.phoneAnsWrong,
                    step === "esito" && answer !== v && v !== question.correctAnswer && a.phoneAnsOff,
                  )}
                  onClick={() => {
                    setAnswer(v);
                    setStep("inviata");
                  }}
                >
                  {v ? "Vero" : "Falso"}
                </button>
              ))}
            </div>
          </main>
        ) : null}
      </div>
    </div>
  );
}

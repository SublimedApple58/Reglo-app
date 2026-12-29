"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import { aulaErrorMessage } from "@/components/pages/Aula/aula-errors";
import type { LiveSnapshot } from "@/lib/aula/live-public";
import a from "./aula.module.css";
import { QuizFigure } from "./QuizFigure";
import { useStableImage } from "./useStableImage";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/autoscuole/instructor-link-deeplink";

/** Lo store giusto per il telefono (iPhone o Android); da computer App Store. */
const appStoreLink = () => (typeof navigator !== "undefined" && /android/i.test(navigator.userAgent) ? PLAY_STORE_URL : APP_STORE_URL);

const POLL_MS = 1500;
const STORAGE_KEY = (code: string) => `aula:rejoin:${code}`;

type Me = { participantId: string; name: string };

/**
 * Telefono dell'allievo nel quiz in classe (REG-978, Aula v2). Pubblico, senza
 * account: ci si arriva dal QR. Il rientro usa il rejoinToken sul telefono.
 */
export function AulaLivePhone({ code }: { code: string }) {
  const [me, setMe] = useState<Me | null>(null);
  const [name, setName] = useState("");
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [snap, setSnap] = useState<LiveSnapshot | null>(null);
  const [gone, setGone] = useState(false);
  /** LIVE: la risposta data alla domanda aperta (finché il server non la conferma). */
  const [given, setGiven] = useState<{ id: string; value: boolean } | null>(null);
  /** EXAM: risposte date su questo telefono, unite a quelle del server. */
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const img = useStableImage();

  const poll = useCallback(async () => {
    try {
      const q = me ? `?participantId=${me.participantId}` : "";
      const res = await fetch(`/api/aula/live/${code}/state${q}`, { cache: "no-store" });
      if (res.status === 404) return setGone(true);
      const json = await res.json();
      if (json.success) setSnap(json.data as LiveSnapshot);
    } catch {
      // Rete del telefono instabile: riprova al giro dopo.
    }
  }, [code, me]);

  useEffect(() => {
    void poll();
    // Pagina nascosta: niente battito, così la console la vede fuori (REG-982).
    const id = setInterval(() => {
      if (document.visibilityState !== "hidden") void poll();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [poll]);

  // REG-982: «fuori pagina» subito. Uscita (scheda nascosta, app cambiata,
  // finestra senza fuoco) → beacon away:true; ritorno → away:false + poll subito.
  useEffect(() => {
    if (!me) return;
    let away = false;
    const report = (next: boolean) => {
      if (next === away) return;
      away = next;
      const body = JSON.stringify({ participantId: me.participantId, away: next });
      const url = `/api/aula/live/${code}/presence`;
      const sent = typeof navigator.sendBeacon === "function" && navigator.sendBeacon(url, body);
      if (!sent) void fetch(url, { method: "POST", body, keepalive: true }).catch(() => {});
      if (!next) void poll();
    };
    const leave = () => report(true);
    const back = () => {
      if (document.visibilityState === "visible") report(false);
    };
    const onVisibility = () => (document.visibilityState === "hidden" ? leave() : back());
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", leave);
    window.addEventListener("blur", leave);
    window.addEventListener("pageshow", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("blur", leave);
      window.removeEventListener("pageshow", back);
      window.removeEventListener("focus", back);
    };
  }, [me, code, poll]);

  const join = useCallback(
    async (joinName: string, rejoinToken?: string) => {
      setJoining(true);
      setError(null);
      try {
        const res = await fetch(`/api/aula/live/${code}/join`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: joinName, rejoinToken }),
        });
        const json = await res.json();
        if (!json.success) {
          if (!rejoinToken) setError(aulaErrorMessage(json.message, "Non riesci a entrare. Riprova."));
          return;
        }
        setMe({ participantId: json.data.participantId, name: json.data.name });
        try {
          localStorage.setItem(STORAGE_KEY(code), JSON.stringify({ rejoinToken: json.data.rejoinToken, name: json.data.name }));
        } catch {
          // Senza storage si entra lo stesso: solo il rientro automatico non c'è.
        }
      } catch {
        setError("Connessione assente. Riprova.");
      } finally {
        setJoining(false);
      }
    },
    [code],
  );

  // Rientro automatico: stesso telefono, stesso nome.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY(code));
      if (!saved) return;
      const { rejoinToken, name: savedName } = JSON.parse(saved) as { rejoinToken: string; name: string };
      setName(savedName);
      void join(savedName, rejoinToken);
    } catch {
      // niente da riprendere
    }
  }, [code, join]);

  const send = async (value: boolean, questionId?: string) => {
    if (!me) return;
    if (questionId) setLocal((l) => ({ ...l, [questionId]: value }));
    else if (snap?.question) setGiven({ id: snap.question.id, value });
    await fetch(`/api/aula/live/${code}/answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ participantId: me.participantId, answer: value, questionId }),
    }).catch(() => {});
  };

  const examAnswers = useMemo(() => ({ ...(snap?.you?.answers ?? {}), ...local }), [snap?.you?.answers, local]);
  const status = snap?.status;

  const header = (
    <header className={s.top}>
      <div className={s.brand}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/nav/logo-reglo-tight.png" alt="" />
        Quiz in classe
      </div>
      {me ? <span className={s.meta}>{me.name}</span> : null}
    </header>
  );

  let body: React.ReactNode;

  if (gone) {
    body = (
      <main className={a.phoneMain} style={{ justifyContent: "center", textAlign: "center" }}>
        <h1 className={s.title}>Questo quiz è chiuso</h1>
        <p className={a.phoneWait}>Controlla il codice sullo schermo dell&apos;aula.</p>
        <div style={{ marginTop: 24 }}>
          <Button variant="secondary" onClick={() => (window.location.href = "/aula-live")}>
            Scrivi un altro codice
          </Button>
        </div>
      </main>
    );
  } else if (!me) {
    body = (
      <main className={a.phoneMain}>
        <h1 className={s.largeTitle}>{snap?.inLesson ? "Come ti chiami?" : "Entra nel quiz"}</h1>
        <p className={s.callout} style={{ marginTop: 8 }}>
          {snap?.inLesson
            ? "Il nome lo vede il docente sullo schermo dell'aula."
            : `${snap?.title ? `${snap.title}. ` : ""}Scrivi il nome che vedrà l'istruttore.`}
        </p>
        <form
          style={{ display: "contents" }}
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) void join(name.trim());
          }}
        >
          <input
            className={a.phoneField}
            placeholder={snap?.inLesson ? "Nome e iniziale del cognome" : "Il tuo nome"}
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            autoComplete="given-name"
            enterKeyHint="go"
          />
          {error ? (
            <p role="alert" style={{ color: "var(--danger)", marginTop: 12, fontSize: 15 }}>
              {error}
            </p>
          ) : null}
          <div style={{ marginTop: "auto", paddingTop: 24 }}>
            <Button block type="submit" busy={joining} disabled={!name.trim()}>
              Entra
            </Button>
          </div>
          {snap?.inLesson ? (
            <p className={a.phoneAway} style={{ marginTop: 16, textAlign: "center" }}>
              Così entri nel quiz. Per la presenza alla lezione serve l&apos;app Reglo:{" "}
              <a href={appStoreLink()} style={{ color: "inherit", textDecoration: "underline" }}>
                scaricala
              </a>
              .
            </p>
          ) : null}
        </form>
      </main>
    );
  } else if (!snap || status === "LOBBY") {
    body = (
      <main className={cx(a.phoneMain, s.fade)} style={{ justifyContent: "center", textAlign: "center" }}>
        <h1 className={s.title}>Ci sei, {me.name}</h1>
        <p className={a.phoneWait}>Il quiz parte quando l&apos;istruttore lo avvia. Guarda lo schermo.</p>
        <p className={a.phoneAway}>Se esci dalla pagina, lo schermo lo mostra.</p>
      </main>
    );
  } else if (snap.mode === "LIVE" && (status === "QUESTION_OPEN" || status === "QUESTION_REVEALED") && snap.question) {
    const q = snap.question;
    const mine = given?.id === q.id ? given.value : (snap.you?.answer ?? null);
    const sent = mine !== null;
    const shown = status === "QUESTION_REVEALED" && q.correctAnswer !== null;
    const right = shown && mine === q.correctAnswer;
    body = (
      <main key={q.id} className={cx(a.phoneMain, s.fade)}>
        <div className={cx(s.meta, s.num)}>
          Domanda {(snap.currentIndex ?? 0) + 1} di {snap.totalQuestions}
        </div>
        <p className={a.phoneQ}>{q.text}</p>
        {q.imageUrl ? (
          <div className={a.phoneImg}>
            <QuizFigure src={img(q)!} crop={q.imageCrop} />
          </div>
        ) : null}
        {shown ? (
          <p className={a.phoneWait} style={{ color: !sent ? undefined : right ? "var(--lime-ink)" : "var(--danger)", fontWeight: 600 }}>
            {!sent ? "Non hai risposto" : right ? "Giusta!" : "Sbagliata"}
          </p>
        ) : sent ? (
          <p className={a.phoneWait}>Risposta inviata. Guarda lo schermo.</p>
        ) : null}
        <div className={a.phoneAnswers}>
          {[true, false].map((v) => (
            <button
              key={String(v)}
              type="button"
              disabled={sent || shown}
              className={cx(
                a.phoneAns,
                !shown && sent && mine === v && a.phoneAnsSel,
                !shown && sent && mine !== v && a.phoneAnsOff,
                shown && v === q.correctAnswer && a.phoneAnsRight,
                shown && mine === v && v !== q.correctAnswer && a.phoneAnsWrong,
                shown && mine !== v && v !== q.correctAnswer && a.phoneAnsOff,
              )}
              onClick={() => void send(v)}
            >
              {v ? "Vero" : "Falso"}
            </button>
          ))}
        </div>
      </main>
    );
  } else if (snap.mode === "EXAM" && status === "IN_PROGRESS" && snap.questions) {
    const done = snap.questions.filter((q) => examAnswers[q.id] !== undefined).length;
    body = (
      <main className={cx(a.phoneMain, s.fade)} style={{ paddingTop: 0 }}>
        <div className={cx(a.examHead, s.num)}>
          <b>
            {done} di {snap.questions.length}
          </b>{" "}
          risposte · puoi cambiarle finché il quiz è aperto
          <span className={a.examHeadAway}>Se esci dalla pagina, lo schermo lo mostra.</span>
        </div>
        {snap.questions.map((q, i) => (
          <section key={q.id} className={a.examItem}>
            <div className={cx(s.meta, s.num)}>Domanda {i + 1}</div>
            <p className={a.phoneQ} style={{ fontSize: 19, lineHeight: "26px" }}>
              {q.text}
            </p>
            {q.imageUrl ? (
              <div className={a.phoneImg} style={{ height: 160 }}>
                <QuizFigure src={img(q)!} crop={q.imageCrop} loading="lazy" />
              </div>
            ) : null}
            <div className={a.phoneAnswers} style={{ marginTop: 0, paddingTop: 16 }}>
              {[true, false].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  className={cx(a.phoneAns, a.examAns, examAnswers[q.id] === v && a.phoneAnsSel, examAnswers[q.id] === !v && a.phoneAnsOff)}
                  onClick={() => void send(v, q.id)}
                >
                  {v ? "Vero" : "Falso"}
                </button>
              ))}
            </div>
          </section>
        ))}
      </main>
    );
  } else if (snap.mode === "EXAM" && (status === "REVIEWING" || status === "ENDED") && snap.questions) {
    body = (
      <main className={cx(a.phoneMain, s.fade)}>
        <h1 className={s.largeTitle}>
          <span className={s.num}>
            {snap.you?.score ?? 0} di {snap.you?.total ?? snap.totalQuestions}
          </span>
        </h1>
        <p className={s.callout} style={{ marginTop: 8 }}>
          Le tue risposte giuste. Qui sotto la correzione.
        </p>
        {snap.questions.map((q, i) => {
          const g = examAnswers[q.id];
          const ok = snap.you?.perQuestion?.[q.id];
          return (
            <section key={q.id} className={a.examItem}>
              <div className={cx(s.meta, s.num)}>Domanda {i + 1}</div>
              <p className={a.phoneQ} style={{ fontSize: 19, lineHeight: "26px" }}>
                {q.text}
              </p>
              <p className={a.examVerdict} style={{ color: g === undefined ? "var(--ink2)" : ok ? "var(--lime-ink)" : "var(--danger)" }}>
                {g === undefined ? "Non hai risposto" : `Hai risposto ${g ? "Vero" : "Falso"}`}
                {q.correctAnswer !== null && (g === undefined || !ok) ? ` · era ${q.correctAnswer ? "Vero" : "Falso"}` : ""}
              </p>
            </section>
          );
        })}
      </main>
    );
  } else if (status === "ENDED") {
    const row = snap.summary?.rows.find((r) => r.name === me.name);
    body = (
      <main className={cx(a.phoneMain, s.fade)} style={{ justifyContent: "center", textAlign: "center" }}>
        <h1 className={s.title}>Fine del quiz</h1>
        {row ? (
          <p className={a.phoneWait}>
            Hai fatto <b className={s.num}>{row.score} di {snap.summary!.total}</b>. Guarda la classifica sullo schermo.
          </p>
        ) : (
          <p className={a.phoneWait}>Guarda lo schermo.</p>
        )}
      </main>
    );
  } else {
    body = (
      <main className={cx(a.phoneMain, s.fade)} style={{ justifyContent: "center", textAlign: "center" }}>
        <p className={a.phoneWait}>Guarda lo schermo.</p>
      </main>
    );
  }

  return (
    <div className={s.root}>
      <div className={a.phone}>
        {header}
        {body}
      </div>
    </div>
  );
}

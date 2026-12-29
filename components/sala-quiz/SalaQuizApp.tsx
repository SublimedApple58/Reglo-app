"use client";

import { NameAvatar } from "@/components/ui/name-avatar";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  salaApi,
  SalaApiError,
  setExpectLinked,
  type SalaState,
  type SalaStudent,
  type StartedQuiz,
} from "./api";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import { Home, type HomeActions } from "./Home";
import { LinkSheet } from "./LinkSheet";
import { Pairing } from "./Pairing";
import { Quiz } from "./Quiz";
import { Result } from "./Result";
import { Schede, type ChapterTab } from "./Schede";
import { TopicView } from "./Theory";
import { Bone, Button, Sheet, cx } from "./ui";
import s from "./sala.module.css";

/**
 * Sala quiz (REG-975): la pagina pubblica per i PC dell'autoscuola.
 * Una schermata alla volta, niente URL interni: chi si siede trova sempre la
 * home. Vedi docs/features/sala-quiz.md.
 */

export type QuizKind = "EXAM" | "PRACTICE" | "REVIEW" | "SCHEDA" | "SCHEDA_ESAME" | "CHAPTER" | "TOPIC";

export type View =
  | { name: "home" }
  | { name: "examSchede" }
  | { name: "chapter"; chapterId: string; chapterNumber?: number | null; tab?: ChapterTab }
  // REG-978: un tema di teoria
  | { name: "topic"; chapterNumber: number; slug: string; from: View }
  | {
      name: "quiz";
      kind: QuizKind;
      started: StartedQuiz;
      title: string;
      icon?: string | null;
      from: View;
      topicId?: string;
    }
  | { name: "result"; sessionId: string; kind: QuizKind; title: string; from: View; topicId?: string }
  | { name: "bye"; firstName: string; reason: "logout" | "idle" };

type Boot =
  | { name: "loading" }
  | { name: "pair" }
  | { name: "inactive" }
  | { name: "ready"; state: SalaState };

const IDLE_MS = 3 * 60 * 1000;
const IDLE_GRACE_S = 30;

export function SalaQuizApp() {
  const [boot, setBoot] = useState<Boot>({ name: "loading" });
  const [student, setStudentState] = useState<SalaStudent | null>(null);
  const [view, setView] = useState<View>({ name: "home" });
  const [linkOpen, setLinkOpen] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const setStudent = useCallback((st: SalaStudent | null) => {
    setExpectLinked(Boolean(st));
    setStudentState(st);
  }, []);

  const load = useCallback(async () => {
    try {
      const state = await salaApi.state();
      if (!state.station) return setBoot({ name: "pair" });
      if (!state.active) return setBoot({ name: "inactive" });
      setStudent(state.student ?? null);
      setBoot({ name: "ready", state });
    } catch {
      setBoot({ name: "loading" });
      setTimeout(() => void load(), 4000);
    }
  }, [setStudent]);

  useEffect(() => {
    void load();
  }, [load]);

  const goHome = useCallback(() => {
    setView({ name: "home" });
  }, []);

  const onError = useCallback(
    (e: unknown) => {
      if (e instanceof SalaApiError) {
        if (e.code === "NO_STATION") return setBoot({ name: "pair" });
        if (e.code === "INACTIVE") return setBoot({ name: "inactive" });
        if (e.code === "NOT_LINKED") {
          const firstName = student?.firstName ?? "";
          setStudent(null);
          setLinkOpen(false);
          setView({ name: "bye", firstName, reason: "idle" });
          return;
        }
      }
      setNotice(e instanceof Error ? e.message : "Qualcosa non ha funzionato. Riprova.");
    },
    [student, setStudent],
  );

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const run = useCallback(
    async (key: string, fn: () => Promise<void>) => {
      if (busyKey) return;
      setBusyKey(key);
      try {
        await fn();
      } catch (e) {
        onError(e);
      } finally {
        setBusyKey(null);
      }
    },
    [busyKey, onError],
  );

  const openQuiz = useCallback(
    (
      kind: QuizKind,
      started: StartedQuiz,
      title: string,
      from: View,
      chapterNumber?: number | null,
      topicId?: string,
    ) => {
      const icon = chapterNumber ? quizChapterIconSrc(chapterNumber) : null;
      setView({ name: "quiz", kind, started, title, icon, from, topicId });
    },
    [],
  );

  /** Quiz di un tema di teoria (REG-978): si torna al tema. */
  const startTopicQuiz = useCallback(
    (topicId: string, title: string, from: View, chapterNumber: number) =>
      void run(`topic:${topicId}`, async () =>
        openQuiz("TOPIC", await salaApi.startTopic(topicId), title, from, chapterNumber, topicId),
      ),
    [run, openQuiz],
  );

  const logout = useCallback(
    async (reason: "logout" | "idle") => {
      const firstName = student?.firstName ?? "";
      try {
        await salaApi.logout();
      } catch {
        /* il cookie scade comunque */
      }
      setStudent(null);
      setView({ name: "bye", firstName, reason });
    },
    [student, setStudent],
  );

  // ── Uscita automatica per inattività (fuori dai quiz) ──────────────────────
  const [idleLeft, setIdleLeft] = useState<number | null>(null);
  const lastActivity = useRef(Date.now());
  const inQuiz = view.name === "quiz";
  useEffect(() => {
    if (!student) return;
    const bump = () => {
      lastActivity.current = Date.now();
    };
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    events.forEach((ev) => window.addEventListener(ev, bump, { passive: true }));
    const t = setInterval(() => {
      if (inQuiz) {
        lastActivity.current = Date.now();
        return;
      }
      const idle = Date.now() - lastActivity.current;
      if (idle >= IDLE_MS) {
        const left = IDLE_GRACE_S - Math.floor((idle - IDLE_MS) / 1000);
        setIdleLeft(left > 0 ? left : 0);
      } else setIdleLeft(null);
    }, 1000);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, bump));
      clearInterval(t);
    };
  }, [student, inQuiz]);
  useEffect(() => {
    if (idleLeft === 0) {
      setIdleLeft(null);
      void logout("idle");
    }
  }, [idleLeft, logout]);

  // «Sei uscito»: dopo qualche secondo torna da sola alla home.
  useEffect(() => {
    if (view.name !== "bye") return;
    const t = setTimeout(goHome, 3500);
    return () => clearTimeout(t);
  }, [view, goHome]);

  const actions: HomeActions = {
    onError,
    openLink: () => setLinkOpen(true),
    openExamSchede: () => setView({ name: "examSchede" }),
    openChapter: (chapterId, chapterNumber) => setView({ name: "chapter", chapterId, chapterNumber }),
    startExam: () =>
      void run("exam", async () =>
        openQuiz("EXAM", await salaApi.start("EXAM"), "Simulazione d'esame", { name: "home" }),
      ),
    startPractice: () =>
      void run("practice", async () =>
        openQuiz("PRACTICE", await salaApi.start("PRACTICE"), "Esercitazione", { name: "home" }),
      ),
    startReview: () =>
      void run("review", async () =>
        openQuiz("REVIEW", await salaApi.start("REVIEW"), "Ripasso degli errori", { name: "home" }),
      ),
    continueChapter: (chapterId) =>
      void run(`continue:${chapterId}`, async () => {
        const { schede, chapter } = await salaApi.chapterSchede(chapterId);
        const pick =
          schede.find((x) => x.status === "in_progress") ??
          schede.find((x) => x.status === "not_started") ??
          schede.find((x) => x.status === "failed") ??
          schede[0];
        if (!pick) return setView({ name: "chapter", chapterId });
        const started = await salaApi.startScheda(pick.id);
        openQuiz(
          "SCHEDA",
          started,
          `${chapter?.description ?? started.chapterDescription ?? "Argomento"} · Scheda ${pick.schedaNumber}`,
          { name: "home" },
          chapter?.chapterNumber,
        );
      }),
  };

  /** «Rifai» dal risultato: stessa cosa, di nuovo. */
  const againFor = (v: Extract<View, { name: "result" }>): { label: string; run: () => void } => {
    switch (v.kind) {
      case "EXAM":
        return { label: "Nuova simulazione", run: actions.startExam };
      case "PRACTICE":
        return { label: "Nuova esercitazione", run: actions.startPractice };
      case "REVIEW":
        return { label: "Ripassa ancora", run: actions.startReview };
      case "TOPIC": {
        const from = v.from;
        return {
          label: "Rifai il quiz del tema",
          run: () =>
            v.topicId && from.name === "topic"
              ? startTopicQuiz(v.topicId, v.title, from, from.chapterNumber)
              : setView(from),
        };
      }
      default:
        return { label: "Le altre schede", run: () => setView(v.from) };
    }
  };

  // ── Schermate ───────────────────────────────────────────────────────────────

  if (boot.name === "loading") {
    return (
      <div className={s.root}>
        <TopBar />
        <main className={s.screen} style={{ paddingTop: 48 }}>
          <Bone w={420} h={44} r={10} />
          <Bone w={560} h={20} r={6} style={{ marginTop: 14 }} />
          <Bone h={196} r={24} style={{ marginTop: 32 }} />
        </main>
      </div>
    );
  }

  if (boot.name === "pair") {
    return (
      <div className={s.root}>
        <TopBar />
        <Pairing onPaired={() => void load()} />
      </div>
    );
  }

  if (boot.name === "inactive") {
    return (
      <div className={s.root}>
        <TopBar />
        <Moment
          icon="/images/3d/barriera-3d.png"
          title="La sala quiz è in pausa"
          text="Chiedi in segreteria: torna disponibile appena l'autoscuola la riattiva."
        />
      </div>
    );
  }

  const schoolName = boot.state.station?.companyName ?? "";

  return (
    <div className={s.root}>
      {view.name !== "quiz" ? (
        <TopBar
          school={schoolName}
          student={student}
          onLogout={() => void logout("logout")}
          onLink={view.name !== "home" && view.name !== "bye" && !student ? () => setLinkOpen(true) : undefined}
          onHome={view.name !== "home" ? goHome : undefined}
        />
      ) : null}

      {notice ? (
        <div className={cx(s.page, s.fade)} style={{ paddingTop: 20 }} role="status">
          <div className={s.hint} style={{ marginTop: 0 }}>
            {notice}
          </div>
        </div>
      ) : null}

      {view.name === "home" ? <Home key={student ? "in" : "out"} student={student} actions={actions} busyKey={busyKey} /> : null}

      {view.name === "examSchede" || view.name === "chapter" ? (
        <Schede
          key={view.name === "chapter" ? view.chapterId : "exam"}
          chapterId={view.name === "chapter" ? view.chapterId : null}
          chapterNumber={view.name === "chapter" ? view.chapterNumber : null}
          tab={view.name === "chapter" ? view.tab : undefined}
          onTab={(tab) => view.name === "chapter" && setView({ ...view, tab })}
          onOpenTopic={(chapterNumber, slug) =>
            setView({ name: "topic", chapterNumber, slug, from: view.name === "chapter" ? { ...view } : view })
          }
          linked={Boolean(student)}
          busyKey={busyKey}
          onBack={goHome}
          onError={onError}
          onPracticeChapter={(chapterId, title, chapterNumber) =>
            void run(`chapter:${chapterId}`, async () =>
              openQuiz("CHAPTER", await salaApi.start("CHAPTER", chapterId), title, view, chapterNumber),
            )
          }
          onOpen={(x, data) =>
            void run(`scheda:${x.id}`, async () => {
              if (view.name === "chapter") {
                const started = await salaApi.startScheda(x.id);
                openQuiz(
                  "SCHEDA",
                  started,
                  `${data.chapter?.description ?? started.chapterDescription ?? "Argomento"} · Scheda ${x.schedaNumber}`,
                  view,
                  data.chapter?.chapterNumber,
                );
              } else {
                openQuiz("SCHEDA_ESAME", await salaApi.startExamScheda(x.id), `Scheda d'esame ${x.schedaNumber}`, view);
              }
            })
          }
        />
      ) : null}

      {view.name === "topic" ? (
        <TopicView
          key={`${view.chapterNumber}/${view.slug}`}
          chapterNumber={view.chapterNumber}
          slug={view.slug}
          linked={Boolean(student)}
          busyKey={busyKey}
          onBack={() => setView(view.from)}
          onOpenTopic={(slug) => setView({ ...view, slug })}
          onStartQuiz={(topicId, title) => startTopicQuiz(topicId, title, view, view.chapterNumber)}
          onError={onError}
        />
      ) : null}

      {view.name === "quiz" ? (
        <Quiz
          key={view.started.sessionId}
          kind={view.kind}
          started={view.started}
          title={view.title}
          icon={view.icon}
          onError={onError}
          onExit={() => setView(view.from)}
          onDone={(sessionId) =>
            setView({
              name: "result",
              sessionId,
              kind: view.kind,
              title: view.title,
              from: view.from,
              topicId: view.topicId,
            })
          }
        />
      ) : null}

      {view.name === "result" ? (
        <Result
          key={view.sessionId}
          sessionId={view.sessionId}
          kind={view.kind}
          linked={Boolean(student)}
          againLabel={againFor(view).label}
          backLabel={view.kind === "TOPIC" && view.from.name === "topic" ? "Torna al tema" : undefined}
          onAgain={againFor(view).run}
          onBack={() => setView(view.from.name === "home" ? { name: "home" } : view.from)}
          onLink={() => setLinkOpen(true)}
          onError={onError}
        />
      ) : null}

      {view.name === "bye" ? (
        <Moment
          icon="/images/sala-quiz/piantina.png"
          title={view.reason === "idle" ? "Sei uscito dal tuo profilo" : "Sei uscito"}
          text={
            view.reason === "idle"
              ? "Non c'era nessuno alla postazione, così abbiamo chiuso il profilo. Quello che hai fatto è salvato."
              : `Quello che hai fatto è salvato nell'app${view.firstName ? `. Alla prossima, ${view.firstName}` : ""}.`
          }
          action={<Button onClick={goHome}>Torna ai quiz</Button>}
        />
      ) : null}

      <LinkSheet
        open={linkOpen}
        onClose={() => setLinkOpen(false)}
        onLinked={(st) => {
          setStudent(st);
          setLinkOpen(false);
          goHome();
        }}
      />

      <Sheet open={idleLeft !== null && idleLeft > 0} label="Sei ancora qui?">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/sala-quiz/orologio.png" alt="" width={96} height={96} />
        <h2 className={s.title} style={{ marginTop: 16 }}>
          Sei ancora qui?
        </h2>
        <p className={cx(s.callout, s.num)} style={{ marginTop: 8 }}>
          Fra {idleLeft ?? 0} secondi esci dal tuo profilo, così nessun altro lo usa.
        </p>
        <div style={{ display: "flex", gap: 12, marginTop: 32 }}>
          <Button variant="secondary" block onClick={() => void logout("logout")}>
            Esci
          </Button>
          <Button
            block
            onClick={() => {
              lastActivity.current = Date.now();
              setIdleLeft(null);
              void salaApi.state().catch(() => null);
            }}
          >
            Sono qui
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

// ── Pezzi comuni ──────────────────────────────────────────────────────────────

export function TopBar({
  school,
  student,
  onLogout,
  onLink,
  onHome,
}: {
  school?: string;
  student?: SalaStudent | null;
  onLogout?: () => void;
  onLink?: () => void;
  onHome?: () => void;
}) {
  return (
    <header className={s.top}>
      <div
        className={s.brand}
        onClick={onHome}
        style={{ cursor: onHome ? "pointer" : undefined }}
        role={onHome ? "button" : undefined}
        aria-label={onHome ? "Torna alla home" : undefined}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/nav/logo-reglo-tight.png" alt="" />
        Reglo
        {school ? <span className={s.school}>{school}</span> : null}
      </div>
      {student ? (
        <div className={s.who}>
          <NameAvatar name={student.name} size={40} />
          <span className={s.whoName}>{student.name}</span>
          <Button variant="secondary" size="pill" onClick={onLogout} testId="sala-logout">
            Esci
          </Button>
        </div>
      ) : onLink ? (
        <Button variant="secondary" size="pill" onClick={onLink}>
          Collega il tuo profilo
        </Button>
      ) : null}
    </header>
  );
}

export function Moment({
  icon,
  title,
  text,
  action,
}: {
  icon: string;
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <main className={cx(s.moment, s.enter)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={icon} alt="" />
      <h1 className={s.title} style={{ marginTop: 24 }}>
        {title}
      </h1>
      <p className={s.callout} style={{ marginTop: 10, maxWidth: 560 }}>
        {text}
      </p>
      {action ? <div style={{ marginTop: 32 }}>{action}</div> : null}
    </main>
  );
}

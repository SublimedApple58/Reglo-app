"use client";

import { useEffect, useMemo, useState } from "react";
import {
  salaApi,
  type ChapterProgress,
  type SalaStudent,
  type StudentStats,
} from "./api";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import { examSentence } from "./format";
import { Bone, Button, ProgressBar, Row, RowCard, cascade, cx } from "./ui";
import s from "./sala.module.css";

export type HomeActions = {
  startExam: () => void;
  startPractice: () => void;
  startReview: () => void;
  openExamSchede: () => void;
  openChapter: (chapterId: string, chapterNumber?: number) => void;
  continueChapter: (chapterId: string) => void;
  openLink: () => void;
  onError: (e: unknown) => void;
};

/** Il capitolo da cui ripartire: quello a metà, poi il primo non finito. */
function nextChapter(topics: ChapterProgress[]) {
  return (
    topics.find((t) => t.completedSchede > 0 && t.completedSchede < t.totalSchede) ??
    topics.find((t) => t.completedSchede < t.totalSchede) ??
    topics[0] ??
    null
  );
}

function lastExamLine(stats: StudentStats | null) {
  const last = stats?.recentSessions.find(
    (r) => (r.mode === "EXAM" || r.mode === "SCHEDA_ESAME") && r.completedAt,
  );
  if (!last) return "30 domande, 20 minuti, al massimo 3 errori";
  const errors = last.wrongCount === 1 ? "1 errore" : `${last.wrongCount} errori`;
  if (last.passed === true) return `L'ultima: ${errors}, superata`;
  if (last.passed === false) return `L'ultima: ${errors}, da rifare`;
  return `L'ultima: ${errors}`;
}

export function Home({
  student,
  actions,
  busyKey,
}: {
  student: SalaStudent | null;
  actions: HomeActions;
  busyKey: string | null;
}) {
  const [topics, setTopics] = useState<ChapterProgress[] | null>(null);
  const [stats, setStats] = useState<StudentStats | null>(null);
  const linked = Boolean(student);

  useEffect(() => {
    let alive = true;
    setTopics(null);
    setStats(null);
    Promise.all([salaApi.topics(), linked ? salaApi.stats() : Promise.resolve(null)])
      .then(([t, st]) => {
        if (!alive) return;
        setTopics(t);
        setStats(st);
      })
      .catch((e) => alive && actions.onError(e));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linked]);

  const loading = topics === null || (linked && stats === null);

  return (
    <main className={s.screen} style={{ paddingTop: 48, paddingBottom: 72 }}>
      {linked ? (
        <LinkedHome student={student!} topics={topics} stats={stats} loading={loading} actions={actions} busyKey={busyKey} />
      ) : (
        <AnonHome topics={topics} actions={actions} busyKey={busyKey} />
      )}
    </main>
  );
}

function TopicRows({
  topics,
  actions,
  withProgress,
}: {
  topics: ChapterProgress[] | null;
  actions: HomeActions;
  withProgress?: boolean;
}) {
  if (!topics) {
    return (
      <div className={s.rows}>
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} style={{ height: 76, display: "flex", alignItems: "center", borderBottom: "1px solid var(--line)" }}>
            <Bone w={i % 2 ? "62%" : "78%"} h={18} r={6} />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className={cx(s.rows, s.fade)}>
      {topics.map((t) => (
        <Row
          key={t.id}
          n={t.chapterNumber}
          icon={quizChapterIconSrc(t.chapterNumber)}
          text={t.description}
          value={
            withProgress && t.completedSchede > 0
              ? t.completedSchede === t.totalSchede
                ? "Fatto"
                : `${t.completedSchede} di ${t.totalSchede}`
              : undefined
          }
          onClick={() => actions.openChapter(t.id, t.chapterNumber)}
        />
      ))}
    </div>
  );
}

function AnonHome({
  topics,
  actions,
  busyKey,
}: {
  topics: ChapterProgress[] | null;
  actions: HomeActions;
  busyKey: string | null;
}) {
  return (
    <>
      <h1 className={cx(s.largeTitle, s.enter)} style={cascade(0)}>
        Quiz della patente
      </h1>
      <p className={cx(s.callout, s.enter)} style={{ ...cascade(0), marginTop: 8 }}>
        Allenati qui. Collega il tuo profilo per ritrovare tutto nell&apos;app.
      </p>

      <section className={cx(s.hero, s.heroAction, s.enter)} style={cascade(1)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/3d/esame-3d.png" alt="" />
        <div className={s.heroText}>
          <h2 className={s.cardTitle}>Simulazione d&apos;esame</h2>
          <p className={s.callout} style={{ marginTop: 6 }}>
            Come all&apos;esame: 30 domande, 20 minuti, al massimo 3 errori.
          </p>
        </div>
        <div className={s.heroButtons}>
          <Button variant="secondary" onClick={actions.openExamSchede}>
            Tutte le schede
          </Button>
          <Button busy={busyKey === "exam"} onClick={actions.startExam} testId="sala-start-exam">
            Inizia
          </Button>
        </div>
      </section>

      <div className={s.cards2}>
        <RowCard
          i={2}
          icon="/images/3d/cartellina.png"
          title="Esercitazione"
          sub="30 domande con la correzione subito"
          onClick={actions.startPractice}
          testId="sala-start-practice"
        />
        <RowCard
          i={3}
          icon="/images/3d/chiave-3d.png"
          title="Collega il tuo profilo"
          sub="Ritrovi i quiz nell'app e riparti da dove eri"
          onClick={actions.openLink}
          testId="sala-open-link"
        />
      </div>

      <div className={s.sectionHead}>
        <h2 className={s.section}>Argomenti</h2>
      </div>
      <TopicRows topics={topics} actions={actions} />
    </>
  );
}

function LinkedHome({
  student,
  topics,
  stats,
  loading,
  actions,
  busyKey,
}: {
  student: SalaStudent;
  topics: ChapterProgress[] | null;
  stats: StudentStats | null;
  loading: boolean;
  actions: HomeActions;
  busyKey: string | null;
}) {
  const summary = useMemo(() => {
    if (!topics || !stats) return null;
    const attempted = stats.chaptersProgress.reduce((a, c) => a + c.attemptedCount, 0);
    const correct = stats.chaptersProgress.reduce((a, c) => a + c.correctCount, 0);
    return {
      next: nextChapter(topics),
      rate: attempted > 0 ? Math.round((correct / attempted) * 100) : null,
      done: topics.filter((t) => t.totalSchede > 0 && t.completedSchede === t.totalSchede).length,
    };
  }, [topics, stats]);

  const weak = useMemo(() => {
    if (!topics || !stats) return [];
    return stats.weakChapters
      .map((w) => ({ ...w, id: topics.find((t) => t.chapterNumber === w.chapterNumber)?.id }))
      .filter((w): w is typeof w & { id: string } => Boolean(w.id));
  }, [topics, stats]);

  const greeting = examSentence(student.theoryExamAt) ?? "Riprendi da dove eri: trovi qui tutto quello che hai fatto nell'app.";
  const next = summary?.next;

  return (
    <>
      <h1 className={cx(s.largeTitle, s.enter)} style={cascade(0)}>
        Ciao {student.firstName || student.name}
      </h1>
      <p className={cx(s.callout, s.enter)} style={{ ...cascade(0), marginTop: 8 }}>
        {greeting}
      </p>

      {loading || !summary ? (
        <section className={cx(s.hero, s.heroProgress)}>
          <div className={s.heroProgressMain}>
            <Bone w={120} h={16} r={6} />
            <Bone w="60%" h={30} r={8} style={{ marginTop: 14 }} />
            <Bone w="40%" h={18} r={6} style={{ marginTop: 12 }} />
            <Bone h={6} r={3} style={{ marginTop: 24 }} />
            <Bone w={150} h={56} style={{ marginTop: 24 }} />
          </div>
          <div className={s.heroProgressStats}>
            <Bone w={360} h={60} />
          </div>
        </section>
      ) : (
        <section className={cx(s.hero, s.heroProgress, s.enter)} style={cascade(1)}>
          <div className={s.heroProgressMain}>
            {next ? (
              <>
                <h2 className={s.cardTitle}>
                  {next.description}
                </h2>
                <p className={s.callout} style={{ marginTop: 6 }}>
                  {next.completedSchede === 0
                    ? `${next.totalSchede} schede da fare`
                    : `Sei alla scheda ${Math.min(next.completedSchede + 1, next.totalSchede)} di ${next.totalSchede}`}
                </p>
                <div style={{ marginTop: 20 }}>
                  <ProgressBar value={next.totalSchede ? (next.completedSchede / next.totalSchede) * 100 : 0} />
                </div>
                <div style={{ marginTop: 24 }}>
                  <Button
                    busy={busyKey === `continue:${next.id}`}
                    onClick={() => actions.continueChapter(next.id)}
                    testId="sala-continue"
                  >
                    {next.completedSchede === 0 ? "Inizia" : "Continua"}
                  </Button>
                </div>
              </>
            ) : null}
          </div>
          <div className={s.heroProgressStats}>
            <div className={s.stats}>
              <div className={s.stat}>
                <b className={s.num}>{summary.rate === null ? "—" : `${summary.rate}%`}</b>
                <span>risposte giuste</span>
              </div>
              <div className={s.stat}>
                <b className={s.num}>{stats!.totalSessions}</b>
                <span>{stats!.totalSessions === 1 ? "quiz fatto" : "quiz fatti"}</span>
              </div>
              <div className={s.stat}>
                <b className={s.num}>
                  {summary.done} di {topics!.length}
                </b>
                <span>argomenti finiti</span>
              </div>
            </div>
          </div>
        </section>
      )}

      <div className={s.cards2}>
        <RowCard
          i={2}
          icon="/images/3d/esame-3d.png"
          title="Simulazione d'esame"
          sub={loading ? "30 domande, 20 minuti" : lastExamLine(stats)}
          onClick={actions.openExamSchede}
          testId="sala-open-exam"
        />
        <RowCard
          i={3}
          icon="/images/3d/cartellina.png"
          title="Esercitazione"
          sub="30 domande con la correzione subito"
          onClick={actions.startPractice}
          testId="sala-start-practice"
        />
      </div>

      {weak.length > 0 ? (
        <>
          <div className={s.sectionHead}>
            <h2 className={s.section}>Da migliorare</h2>
            <Button variant="secondary" size="small" busy={busyKey === "review"} onClick={actions.startReview}>
              Ripassa i tuoi errori
            </Button>
          </div>
          <div className={cx(s.rows, s.fade)}>
            {weak.map((w) => (
              <Row
                key={w.id}
                n={w.chapterNumber}
                icon={quizChapterIconSrc(w.chapterNumber)}
                text={w.description}
                value={`${w.correctRate}% giuste`}
                onClick={() => actions.openChapter(w.id, w.chapterNumber)}
              />
            ))}
          </div>
        </>
      ) : null}

      <div className={s.sectionHead}>
        <h2 className={s.section}>Argomenti</h2>
      </div>
      <TopicRows topics={topics} actions={actions} withProgress />
    </>
  );
}

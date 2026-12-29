"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import { Button, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import a from "../aula.module.css";
import { useAulaBase } from "../base";
import { useWait } from "../useWait";
import { lessonApi, romeTime, type LessonSummary } from "./api";
import { useLessonMaybe } from "./LessonProvider";
import { AULA_BOOKS_ICON } from "./LessonScreens";
import l from "./lesson.module.css";

/**
 * «Lezione finita» (anteprime 05-lezione-finita-v3 e -senza-quiz). Dopo «Termina» il riepilogo c'è già (risposta
 * del POST); dopo un refresh si rilegge da `GET [code]/summary` (2 h). Testata e barra sono subito a schermo, il
 * contenuto entra in dissolvenza.
 */

const FESTA = "/images/v2/3d/festa@2x.png";
const TROFEO = "/images/3d/trofeo-3d.png";

const duration = (secs: number) => {
  const mins = Math.max(1, Math.round(secs / 60));
  return mins >= 60 ? `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, "0")}` : `${mins} min`;
};

const romeDay = (iso: string) => {
  const d = new Date(iso);
  const day = d.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Rome" });
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}, ${romeTime(d)}`;
};

function chapterLine(c: LessonSummary["chapters"][number]): string {
  const quiz = c.quiz ? `quiz di ${c.quiz.questions} domande` : null;
  if (c.slides > 0) return quiz ? `Presentato, ${c.slides} slide · ${quiz}` : `Presentato, ${c.slides} slide`;
  if (quiz) return `Ripasso con un ${quiz}`;
  return c.secs >= 60 ? `Aperto per ${duration(c.secs)}` : "Aperto in lezione";
}

function Row({ icon, title, sub, value, small }: { icon: string; title: string; sub: string; value?: string; small?: boolean }) {
  return (
    <div className={l.endRow}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={icon} alt="" className={small ? l.endIconSmall : undefined} />
      <div>
        {title}
        <small>{sub}</small>
      </div>
      <span className={cx(l.endV, s.num)}>{value ?? ""}</span>
    </div>
  );
}

export function LessonFinished() {
  const BASE = useAulaBase();
  const router = useRouter();
  const wait = useWait();
  const code = (useSearchParams()?.get("code") ?? "").toUpperCase();
  const ctx = useLessonMaybe();
  const ready = ctx?.finished && ctx.finished.code === code ? ctx.finished : null;
  const [loaded, setLoaded] = useState<LessonSummary | null>(null);
  const summary = ready ?? loaded;

  useEffect(() => {
    if (ready || !code) return;
    let off = false;
    lessonApi
      .summary(code)
      .then((x) => !off && setLoaded(x))
      .catch(() => !off && router.replace(BASE));
    return () => {
      off = true;
    };
  }, [ready, code, router, BASE]);

  const topic = summary?.topic?.title ?? summary?.chapters[0]?.title ?? null;
  const head = summary
    ? [topic, `${romeTime(summary.lessonStartsAt)}–${romeTime(summary.endedAt)}`].filter(Boolean).join(" · ")
    : "";

  return (
    <div className={s.root}>
      <div className={a.console}>
        <div className={a.conTop}>
          <div className={cx(a.conTopTitle, s.num)}>
            <b>Lezione</b>
            {head ? <span className={s.fade}> · {head}</span> : null}
          </div>
          <span />
        </div>

        <main className={cx(a.conMain, l.endMain)}>
          {summary ? (
            <div className={s.fade}>
              <div className={cx(l.endHead, s.enter)} style={{ ["--i" as string]: 0 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={FESTA} alt="" />
                <div>
                  <h1 className={cx(s.largeTitle, a.conTitle)}>Lezione finita</h1>
                  <p className={cx(s.callout, a.conLead)} style={{ marginTop: 4 }}>
                    {[topic ?? "Lezione", summary.instructorName].filter(Boolean).join(" con ")}
                  </p>
                </div>
              </div>

              <div className={cx(a.conStats, l.endStats, s.enter)} style={{ ["--i" as string]: 1 }}>
                <div className={a.conStat}>
                  <b className={s.num}>{summary.presentCount}</b>
                  <span>{summary.presentCount === 1 ? "presente" : "presenti"}</span>
                </div>
                {summary.quizzes ? (
                  <>
                    <div className={a.conStat}>
                      <b className={s.num}>{summary.quizzes.count}</b>
                      <span>quiz in classe</span>
                    </div>
                    <div className={a.conStat}>
                      <b className={s.num}>{summary.quizzes.correctPct}%</b>
                      <span>risposte giuste</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className={a.conStat}>
                      <b className={s.num}>{duration(summary.durationSecs)}</b>
                      <span>di lezione</span>
                    </div>
                    <div className={a.conStat}>
                      <b className={s.num}>{summary.slidesPresented}</b>
                      <span>{summary.slidesPresented === 1 ? "slide presentata" : "slide presentate"}</span>
                    </div>
                  </>
                )}
              </div>

              <div className={l.endCols}>
                <div className={s.enter} style={{ ["--i" as string]: 2 }}>
                  <h2 className={s.section}>Capitoli trattati</h2>
                  <div style={{ marginTop: 8 }}>
                    {summary.chapters.length ? (
                      summary.chapters.map((c) => (
                        <Row
                          key={c.chapterId}
                          icon={quizChapterIconSrc(c.number) ?? AULA_BOOKS_ICON}
                          title={c.title}
                          sub={chapterLine(c)}
                          value={c.quiz ? `${c.quiz.correctPct}%` : undefined}
                        />
                      ))
                    ) : (
                      <p className={s.callout} style={{ marginTop: 12 }}>
                        Nessun capitolo aperto in questa lezione.
                      </p>
                    )}
                  </div>
                </div>
                <div className={s.enter} style={{ ["--i" as string]: 3 }}>
                  {summary.quizzes && summary.quizzes.best.length ? (
                    <>
                      <h2 className={s.section}>I migliori della lezione</h2>
                      <div style={{ marginTop: 8 }}>
                        {summary.quizzes.best.map((b, n) => (
                          <Row
                            key={b.studentId}
                            icon={TROFEO}
                            small={n > 0}
                            title={b.name}
                            sub={n === 0 ? "Il migliore della lezione" : `${n + 1}° posto`}
                            value={`${b.correct} su ${b.total}`}
                          />
                        ))}
                      </div>
                    </>
                  ) : summary.nextLesson ? (
                    <>
                      <h2 className={s.section}>Prossima lezione</h2>
                      <div style={{ marginTop: 8 }}>
                        <Row
                          icon={(summary.nextLesson.chapter && quizChapterIconSrc(summary.nextLesson.chapter.number)) || AULA_BOOKS_ICON}
                          title={summary.nextLesson.chapter?.title ?? "Lezione di teoria"}
                          sub={[romeDay(summary.nextLesson.startsAt), summary.nextLesson.instructorName].filter(Boolean).join(" · ")}
                          value={
                            summary.nextLesson.going
                              ? `${summary.nextLesson.going} ${summary.nextLesson.going === 1 ? "ci sarà" : "ci saranno"}`
                              : undefined
                          }
                        />
                      </div>
                    </>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}
        </main>

        <div className={a.conBar}>
          <div className={a.conBarText}>Le presenze sono già nel registro della lezione, in agenda.</div>
          <Button className={l.dark} busy={wait.busy === "home"} onClick={() => wait.go("home", BASE)}>
            Torna ad Aula
          </Button>
        </div>
      </div>
    </div>
  );
}

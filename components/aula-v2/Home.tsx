"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import { Button, Row, RowCard, cascade, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import { AulaShell, plural, useAulaBase } from "./Shell";
import { QuizSheet } from "./QuizSheet";

export type HomeChapter = {
  chapterNumber: number;
  description: string;
  topicCount: number;
  firstSlug: string | null;
};

export function AulaHome({
  school,
  chapters,
  decks,
  resume,
  quizOpen,
}: {
  school: string;
  chapters: HomeChapter[];
  decks: number;
  /** Ultima lezione presentata su questo PC (nell'implementazione: localStorage). */
  resume: { chapterNumber: number; chapterTitle: string; slug: string; title: string; position: number; total: number; slide: number } | null;
  quizOpen?: boolean;
}) {
  const BASE = useAulaBase();
  const router = useRouter();
  const [quiz, setQuiz] = useState(Boolean(quizOpen));
  const first = chapters.find((c) => c.topicCount > 0) ?? null;

  return (
    <AulaShell school={school}>
      <main className={s.screen} style={{ paddingTop: 48, paddingBottom: 72 }}>
        <h1 className={cx(s.largeTitle, s.enter)} style={cascade(0)}>
          Aula
        </h1>
        <p className={cx(s.callout, s.enter)} style={{ ...cascade(0), marginTop: 8 }}>
          Le lezioni di teoria, pronte da presentare in classe.
        </p>

        {resume ? (
          <section className={cx(s.hero, s.heroAction, s.enter)} style={cascade(1)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={quizChapterIconSrc(resume.chapterNumber) ?? ""} alt="" />
            <div className={s.heroText}>
              <h2 className={s.cardTitle}>{resume.title}</h2>
              <p className={cx(s.callout, s.num)} style={{ marginTop: 6 }}>
                {resume.chapterTitle} · tema {resume.position} di {resume.total} · eri alla slide {resume.slide}
              </p>
            </div>
            <div className={s.heroButtons}>
              <Button
                variant="outline"
                onClick={() => router.push(`${BASE}/argomenti/${resume.chapterNumber}/temi/${resume.slug}`)}
              >
                Apri il tema
              </Button>
              <Button
                onClick={() =>
                  router.push(`${BASE}/presenta/${resume.chapterNumber}?tema=${resume.slug}&slide=${resume.slide}`)
                }
              >
                Riprendi
              </Button>
            </div>
          </section>
        ) : first ? (
          <section className={cx(s.hero, s.heroAction, s.enter)} style={cascade(1)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={quizChapterIconSrc(first.chapterNumber) ?? ""} alt="" />
            <div className={s.heroText}>
              <h2 className={s.cardTitle}>{first.description}</h2>
              <p className={s.callout} style={{ marginTop: 6 }}>
                {plural(first.topicCount, "tema pronto", "temi pronti")} da presentare. Puoi cambiare ogni testo.
              </p>
            </div>
            <div className={s.heroButtons}>
              <Button variant="outline" onClick={() => router.push(`${BASE}/argomenti/${first.chapterNumber}`)}>
                Apri l&apos;argomento
              </Button>
              <Button onClick={() => router.push(`${BASE}/presenta/${first.chapterNumber}`)}>Presenta</Button>
            </div>
          </section>
        ) : null}

        <div className={s.cards2}>
          <RowCard
            i={2}
            icon="/images/3d/megafono-3d.png"
            title="Quiz in classe"
            sub="La classe risponde dal telefono"
            onClick={() => setQuiz(true)}
          />
          <RowCard
            i={3}
            icon="/images/3d/cartellina.png"
            title="Le tue presentazioni"
            sub={decks ? `${plural(decks, "presentazione", "presentazioni")} con slide e foto tue` : "Slide e foto tue, per ciò che non c'è"}
            onClick={() => router.push(`${BASE}/presentazioni`)}
          />
        </div>

        <div className={s.sectionHead}>
          <h2 className={s.section}>Argomenti</h2>
        </div>
        <div className={cx(s.rows, s.fade)}>
          {chapters.map((c) => (
            <Row
              key={c.chapterNumber}
              n={c.chapterNumber}
              icon={quizChapterIconSrc(c.chapterNumber)}
              text={c.description}
              value={c.topicCount ? plural(c.topicCount, "tema", "temi") : "In arrivo"}
              valueInk={c.topicCount > 0}
              onClick={() => router.push(`${BASE}/argomenti/${c.chapterNumber}`)}
            />
          ))}
        </div>
      </main>

      <QuizSheet
        open={quiz}
        onClose={() => setQuiz(false)}
        source={null}
        chapters={chapters.map((c) => ({ chapterNumber: c.chapterNumber, description: c.description }))}
      />
    </AulaShell>
  );
}

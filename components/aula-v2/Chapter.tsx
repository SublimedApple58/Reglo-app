"use client";

import { useState } from "react";
import { SceneStill } from "@/components/aula-v2/Scene";
import { useRouter } from "next/navigation";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import { Button, Sheet, cascade, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import { AulaBack, AulaShell, MoreMenu, plural, useAulaBase } from "./Shell";
import { QuizSheet } from "./QuizSheet";
import { duplicateAulaChapter } from "@/lib/actions/aula-decks.actions";
import { aulaErrorMessage } from "@/components/pages/Aula/aula-errors";
import a from "./aula.module.css";
import { LoadingDots } from "@/components/ui/loading-dots";
import { useWait } from "./useWait";

export type ChapterTopic = {
  id: string;
  slug: string;
  title: string;
  coverUrl: string | null;
  coverScene?: string | null;
  questionCount: number;
  customized: boolean;
  baseChanged?: boolean;
};

export function AulaChapter({
  school,
  chapterNumber,
  title,
  topics,
}: {
  school: string;
  chapterNumber: number;
  title: string;
  topics: ChapterTopic[];
}) {
  const BASE = useAulaBase();
  const router = useRouter();
  const wait = useWait();
  const [quiz, setQuiz] = useState(false);
  const [dup, setDup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dupError, setDupError] = useState<string | null>(null);
  const icon = quizChapterIconSrc(chapterNumber);
  const empty = topics.length === 0;

  return (
    <AulaShell school={school}>
      <div className={s.screenHead} style={{ paddingTop: 32, paddingBottom: 8 }}>
        <AulaBack onClick={() => wait.go(BASE, BASE)} />
        <h1
          className={cx(s.largeTitle, s.lessonTitle, s.enter)}
          style={{ ...cascade(0), marginTop: 20, display: "flex", alignItems: "center", gap: 16 }}
        >
          {icon ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className={s.lessonIcon} src={icon} alt="" />
          ) : null}
          <span style={{ minWidth: 0 }}>{title}</span>
        </h1>
        <p className={cx(s.callout, s.enter)} style={{ ...cascade(0), marginTop: 8 }}>
          {empty
            ? "La lezione di Reglo arriva presto. Il quiz in classe c'è già."
            : `${plural(topics.length, "tema", "temi")}. Presenti tutto l'argomento o un tema alla volta.`}
        </p>
        <div className={cx(a.actions, s.enter)} style={{ ...cascade(1), position: "relative", zIndex: 30 }}>
          {!empty ? (
            <Button {...wait.nav(`${BASE}/presenta/${chapterNumber}`)}>Presenta l&apos;argomento</Button>
          ) : null}
          <Button variant={empty ? "primary" : "secondary"} onClick={() => setQuiz(true)}>
            Quiz in classe
          </Button>
          {!empty ? (
            <MoreMenu
              items={[
                {
                  label: "Duplica come presentazione tua",
                  sub: "Una copia a slide da cambiare come vuoi",
                  onClick: () => setDup(true),
                },
              ]}
            />
          ) : null}
        </div>
      </div>

      <main className={s.screen} style={{ paddingTop: 36, paddingBottom: 72 }}>
        {!empty ? (
          <div className={s.topicGrid}>
            {topics.map((t, i) => (
              // La card apre il tema; «Presenta» parte subito con il tema da solo:
              // home → argomento → Presenta = 2 clic.
              <div
                key={t.id}
                className={cx(s.topicCard, a.topicSplit, s.enter)}
                style={cascade(Math.min(i, 10) * 0.5 + 1)}
              >
                <button
                  type="button"
                  className={a.topicOpen}
                  aria-busy={wait.busy === `${BASE}/argomenti/${chapterNumber}/temi/${t.slug}` || undefined}
                  onClick={() => wait.go(`${BASE}/argomenti/${chapterNumber}/temi/${t.slug}`, `${BASE}/argomenti/${chapterNumber}/temi/${t.slug}`)}
                >
                  <span className={s.topicThumb}>
                    {t.coverUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={t.coverUrl} alt="" />
                    ) : t.coverScene ? (
                      <SceneStill sceneKey={t.coverScene} />
                    ) : null}
                  </span>
                  <span style={{ minWidth: 0 }}>
                    <span className={s.topicTitle} style={{ display: "block" }}>
                      {t.title}
                    </span>
                    <span
                      className={cx(s.topicSub, s.num)}
                      style={{ display: "block", color: t.baseChanged ? "var(--ink)" : undefined }}
                    >
                      {/* In attesa del tema: i puntini al posto della riga sotto il titolo. */}
                      {wait.busy === `${BASE}/argomenti/${chapterNumber}/temi/${t.slug}` ? (
                        <LoadingDots className="scale-[0.85] origin-left" />
                      ) : t.baseChanged
                        ? "Reglo l'ha aggiornata"
                        : t.customized
                          ? "La tua versione"
                          : plural(t.questionCount, "domanda", "domande")}
                    </span>
                  </span>
                </button>
                <Button
                  size="small"
                  variant="secondary"
                  className={a.topicPresent}
                  {...wait.nav(`${BASE}/presenta/${chapterNumber}?tema=${encodeURIComponent(t.slug)}`)}
                >
                  Presenta
                </Button>
              </div>
            ))}
          </div>
        ) : null}
      </main>

      <QuizSheet open={quiz} onClose={() => setQuiz(false)} source={{ chapterNumber, chapterTitle: title }} />

      <Sheet open={dup} onClose={() => setDup(false)} label="Duplica come presentazione tua">
        <h2 className={s.title}>Duplica come presentazione tua</h2>
        <p className={s.callout} style={{ marginTop: 12 }}>
          Fai una copia a slide di «{title}» fra le tue presentazioni: puoi aggiungere foto, togliere slide e
          scegliere le domande.
        </p>
        <p className={s.callout} style={{ marginTop: 12 }}>
          La copia resta com&apos;è: se poi cambi la lezione qui, la copia non cambia.
        </p>
        {dupError ? (
          <p className={a.formNote} role="alert" style={{ color: "var(--danger)" }}>
            {dupError}
          </p>
        ) : null}
        <div className={a.dialogBtns}>
          <Button
            busy={busy}
            onClick={async () => {
              setBusy(true);
              setDupError(null);
              const res = await duplicateAulaChapter({ chapterNumber });
              if (!res.success) {
                setBusy(false);
                setDupError(aulaErrorMessage(res.message, res.message ?? "La copia non è riuscita. Riprova."));
                return;
              }
              router.push(`${BASE}/presentazioni/${res.data.id}`);
            }}
          >
            Duplica
          </Button>
          <Button variant="secondary" onClick={() => setDup(false)}>
            Annulla
          </Button>
        </div>
      </Sheet>
    </AulaShell>
  );
}

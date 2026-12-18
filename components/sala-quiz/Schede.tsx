"use client";

import { useEffect, useState } from "react";
import { salaApi, type SchedaSummary, type SchedeResponse, type TheoryChapter } from "./api";
import { LoadingDots } from "@/components/ui/loading-dots";
import { TopicGrid } from "./Theory";
import { Bone, Button, ChapterIcon, IconBack, IconButton, Segmented, cascade, cx } from "./ui";
import s from "./sala.module.css";

function statusLine(x: SchedaSummary, linked: boolean) {
  const errors = (n: number | null) => (n === 1 ? "1 errore" : `${n ?? 0} errori`);
  switch (x.status) {
    case "passed":
      return { text: `Superata · ${errors(x.errorCount)}`, cls: s.okText };
    case "failed":
      return { text: `Da rifare · ${errors(x.errorCount)}`, cls: s.koText };
    case "in_progress":
      return { text: linked ? "Da finire" : `${x.totalQuestions} domande`, cls: s.inkText };
    default:
      return { text: `${x.totalQuestions} domande`, cls: null };
  }
}

export type ChapterTab = "study" | "practice";

/**
 * Le schede d'esame o un argomento. L'argomento con le lezioni di teoria
 * (REG-978) ha «Studia» (i temi) e «Esercitati» (le schede, come prima).
 */
export function Schede({
  chapterId,
  chapterNumber,
  tab,
  onTab,
  onOpenTopic,
  linked,
  busyKey,
  onBack,
  onOpen,
  onPracticeChapter,
  onError,
}: {
  chapterId: string | null;
  /** Numero dell'argomento: serve per le lezioni. */
  chapterNumber?: number | null;
  tab?: ChapterTab;
  onTab?: (tab: ChapterTab) => void;
  onOpenTopic?: (chapterNumber: number, slug: string) => void;
  linked: boolean;
  busyKey: string | null;
  onBack: () => void;
  onOpen: (scheda: SchedaSummary, data: SchedeResponse) => void;
  onPracticeChapter?: (chapterId: string, title: string, chapterNumber?: number) => void;
  onError: (e: unknown) => void;
}) {
  const [data, setData] = useState<SchedeResponse | null>(null);
  const [theory, setTheory] = useState<TheoryChapter | null | "none">(chapterNumber ? null : "none");
  useEffect(() => {
    setData(null);
    (chapterId ? salaApi.chapterSchede(chapterId) : salaApi.examSchede()).then(setData).catch(onError);
    if (chapterId && chapterNumber) {
      setTheory(null);
      // Senza lezioni (o se non rispondono) l'argomento resta com'era: solo le schede.
      salaApi
        .theoryChapter(chapterNumber)
        .then((t) => setTheory(t.topics.length > 0 ? t : "none"))
        .catch(() => setTheory("none"));
    } else setTheory("none");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId, chapterNumber]);

  const hasTheory = theory !== null && theory !== "none";
  const theoryLoading = theory === null;
  const current: ChapterTab = hasTheory ? (tab ?? "study") : "practice";

  const title = chapterId ? (data?.chapter?.description ?? "") : "Simulazioni d'esame";
  const sum = data?.summary;
  const sub = !data
    ? ""
    : !linked
      ? chapterId
        ? `${sum!.totalSchede} schede su questo argomento, con la correzione subito.`
        : `${sum!.totalSchede} schede da 30 domande, come all'esame.`
      : sum!.completedCount === 0
        ? `${sum!.totalSchede} schede, nessuna ancora fatta.`
        : `${sum!.passedCount} superate su ${sum!.totalSchede}${sum!.failedCount ? `, ${sum!.failedCount} da rifare` : ""}.`;

  const number = data?.chapter?.chapterNumber ?? chapterNumber ?? undefined;
  const studySub =
    hasTheory && theory
      ? `${theory.topics.length === 1 ? "1 tema" : `${theory.topics.length} temi`} da studiare, ognuno con il suo quiz.`
      : "";
  const ready = Boolean(data) && !theoryLoading;

  // Titolo e comandi restano fermi; se le schede non stanno nell'altezza,
  // scorre solo la griglia.
  return (
    <>
    <div className={s.screenHead} style={{ paddingTop: 32, paddingBottom: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <IconButton label="Indietro" onClick={onBack}>
          <IconBack />
        </IconButton>
      </div>
      <div className={s.sectionHead} style={{ marginTop: 20, alignItems: "flex-end" }}>
        <div style={{ minWidth: 0 }}>
          {ready ? (
            <>
              <h1
                className={cx(s.largeTitle, s.enter)}
                style={{ ...cascade(0), display: "flex", alignItems: "center", gap: 16 }}
              >
                {number ? <ChapterIcon n={number} size={48} /> : null}
                <span style={{ minWidth: 0 }}>{title}</span>
              </h1>
              <p className={cx(s.callout, s.enter)} style={{ ...cascade(0), marginTop: 8 }}>
                {current === "study" ? studySub : sub}
              </p>
            </>
          ) : (
            <>
              <Bone w={420} h={44} r={10} />
              <Bone w={300} h={20} r={6} style={{ marginTop: 14 }} />
            </>
          )}
        </div>
        {chapterId && ready && current === "practice" && onPracticeChapter ? (
          <Button
            variant="secondary"
            className={s.fade}
            busy={busyKey === `chapter:${chapterId}`}
            onClick={() => onPracticeChapter(chapterId, title, number)}
          >
            Domande a caso
          </Button>
        ) : null}
      </div>
      {hasTheory ? (
        <div className={s.fade} style={{ marginTop: 24 }}>
          <Segmented
            label="Studia o esercitati"
            value={current}
            onChange={(v) => onTab?.(v)}
            options={[
              { value: "study", label: "Studia", testId: "sala-tab-study" },
              { value: "practice", label: "Esercitati", testId: "sala-tab-practice" },
            ]}
          />
        </div>
      ) : theoryLoading && chapterId ? (
        <Bone w={320} h={56} r={28} style={{ marginTop: 24 }} />
      ) : null}
    </div>

    {current === "study" && hasTheory ? (
      <main key="study" className={cx(s.screen, s.fade)} style={{ paddingTop: 4, paddingBottom: 48 }}>
        <TopicGrid
          topics={theory.topics}
          chapterNumber={theory.chapter.chapterNumber}
          onOpen={(slug) => onOpenTopic?.(theory.chapter.chapterNumber, slug)}
        />
      </main>
    ) : (

    <main key="practice" className={s.screen} style={{ paddingTop: 4, paddingBottom: 48 }}>
      <div className={s.schedeGrid} style={{ marginTop: 0 }}>
        {!ready || !data
          ? Array.from({ length: 12 }).map((_, i) => <Bone key={i} h={128} r={20} />)
          : data.schede.map((x, i) => {
              const st = statusLine(x, linked);
              const locked = linked && x.status === "passed";
              const busy = busyKey === `scheda:${x.id}`;
              return (
                <button
                  key={x.id}
                  type="button"
                  className={cx(s.schedaCard, s.enter)}
                  style={cascade(Math.min(i, 12) * 0.5)}
                  disabled={locked || Boolean(busyKey)}
                  onClick={() => onOpen(x, data)}
                  data-testid="sala-scheda"
                >
                  <span className={cx(s.schedaN, s.num)}>{x.schedaNumber}</span>
                  <span className={cx(s.schedaS, st.cls)}>{busy ? <LoadingDots /> : st.text}</span>
                </button>
              );
            })}
      </div>
    </main>
    )}
    </>
  );
}

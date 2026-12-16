"use client";

import { useEffect, useState } from "react";
import { salaApi, type SchedaSummary, type SchedeResponse } from "./api";
import { LoadingDots } from "@/components/ui/loading-dots";
import { Bone, Button, ChapterIcon, IconBack, IconButton, cascade, cx } from "./ui";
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

/** Le schede d'esame o quelle di un argomento, a griglia. */
export function Schede({
  chapterId,
  linked,
  busyKey,
  onBack,
  onOpen,
  onPracticeChapter,
  onError,
}: {
  chapterId: string | null;
  linked: boolean;
  busyKey: string | null;
  onBack: () => void;
  onOpen: (scheda: SchedaSummary, data: SchedeResponse) => void;
  onPracticeChapter?: (chapterId: string, title: string, chapterNumber?: number) => void;
  onError: (e: unknown) => void;
}) {
  const [data, setData] = useState<SchedeResponse | null>(null);
  useEffect(() => {
    setData(null);
    (chapterId ? salaApi.chapterSchede(chapterId) : salaApi.examSchede()).then(setData).catch(onError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId]);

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

  const chapterNumber = data?.chapter?.chapterNumber;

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
          {data ? (
            <>
              <h1
                className={cx(s.largeTitle, s.enter)}
                style={{ ...cascade(0), display: "flex", alignItems: "center", gap: 16 }}
              >
                {chapterNumber ? <ChapterIcon n={chapterNumber} size={48} /> : null}
                <span style={{ minWidth: 0 }}>{title}</span>
              </h1>
              <p className={cx(s.callout, s.enter)} style={{ ...cascade(0), marginTop: 8 }}>
                {sub}
              </p>
            </>
          ) : (
            <>
              <Bone w={420} h={44} r={10} />
              <Bone w={300} h={20} r={6} style={{ marginTop: 14 }} />
            </>
          )}
        </div>
        {chapterId && data && onPracticeChapter ? (
          <Button
            variant="secondary"
            busy={busyKey === `chapter:${chapterId}`}
            onClick={() => onPracticeChapter(chapterId, title, chapterNumber)}
          >
            Domande a caso
          </Button>
        ) : null}
      </div>
    </div>

    <main className={s.screen} style={{ paddingTop: 4, paddingBottom: 48 }}>
      <div className={s.schedeGrid} style={{ marginTop: 0 }}>
        {!data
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
    </>
  );
}

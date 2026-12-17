"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import { Button, IconChevron, Row, Segmented, Sheet } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import { useAulaBase } from "./Shell";
import { createAulaTheoryLiveSession } from "@/lib/actions/aula.actions";
import a from "./aula.module.css";

export type QuizSource = { chapterNumber: number; chapterTitle: string; topicTitle?: string | null; topicSlug?: string | null };

/** Foglio «Quiz in classe»: da dove, come, quante. Poi la console a schermo intero. */
export function QuizSheet({
  open,
  onClose,
  source,
  chapters,
}: {
  open: boolean;
  onClose: () => void;
  source: QuizSource | null;
  /** Per scegliere l'argomento quando il quiz parte dalla home. */
  chapters?: { chapterNumber: number; description: string }[];
}) {
  const BASE = useAulaBase();
  const router = useRouter();
  const [picked, setPicked] = useState<QuizSource | null>(source);
  const [picking, setPicking] = useState(false);
  const [mode, setMode] = useState<"one" | "all">("one");
  const [count, setCount] = useState<"10" | "20" | "30">("10");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const from = picked ?? source;

  const start = async () => {
    if (!from) return;
    setBusy(true);
    setError(null);
    const res = await createAulaTheoryLiveSession({
      chapterNumber: from.chapterNumber,
      topicSlug: from.topicSlug ?? null,
      count: Number(count) as 10 | 20 | 30,
      mode: mode === "one" ? "LIVE" : "EXAM",
    });
    if (!res.success) {
      setBusy(false);
      setError(res.message ?? "Il quiz non è partito. Riprova.");
      return;
    }
    router.push(`${BASE}/live/${res.data.code}`);
  };

  if (picking && chapters) {
    return (
      <Sheet open={open} onClose={onClose} onBack={() => setPicking(false)} label="Scegli l'argomento">
        <h2 className={s.title}>Domande da</h2>
        <div className={`${s.rows} ${s.rows1}`} style={{ marginTop: 16 }}>
          {chapters.map((c) => (
            <Row
              key={c.chapterNumber}
              icon={quizChapterIconSrc(c.chapterNumber)}
              n={c.chapterNumber}
              text={c.description}
              onClick={() => {
                setPicked({ chapterNumber: c.chapterNumber, chapterTitle: c.description });
                setPicking(false);
              }}
            />
          ))}
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet open={open} onClose={onClose} label="Quiz in classe">
      <h2 className={s.title}>Quiz in classe</h2>
      <p className={s.callout} style={{ marginTop: 8 }}>
        Proietti le domande, la classe risponde dal telefono.
      </p>

      <div className={a.formLabel}>Domande da</div>
      <button
        type="button"
        className={a.pickRow}
        onClick={() => (chapters ? setPicking(true) : undefined)}
        style={{ cursor: chapters ? "pointer" : "default" }}
      >
        {from && quizChapterIconSrc(from.chapterNumber) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={quizChapterIconSrc(from.chapterNumber)!} alt="" />
        ) : null}
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>{from ? (from.topicTitle ?? from.chapterTitle) : "Scegli l'argomento"}</b>
          {from?.topicTitle ? <span>{from.chapterTitle}</span> : from ? <span>Tutto l&apos;argomento</span> : null}
        </div>
        {chapters ? (
          <span className={s.chev}>
            <IconChevron />
          </span>
        ) : null}
      </button>

      <div className={a.formLabel}>Come</div>
      <Segmented
        label="Come"
        value={mode}
        onChange={setMode}
        options={[
          { value: "one", label: "Una alla volta" },
          { value: "all", label: "Tutte insieme" },
        ]}
      />
      <p className={a.formNote}>
        {mode === "one"
          ? "Mostri una domanda, la classe risponde e vedi subito com'è andata."
          : "Ognuno risponde a tutte dal suo telefono; alla fine la classifica e la correzione."}
      </p>

      <div className={a.formLabel}>Quante domande</div>
      <Segmented
        label="Quante domande"
        value={count}
        onChange={setCount}
        options={[
          { value: "10", label: "10" },
          { value: "20", label: "20" },
          { value: "30", label: "30" },
        ]}
      />

      {error ? (
        <p className={a.formNote} role="alert" style={{ color: "var(--danger)", marginTop: 24 }}>
          {error}
        </p>
      ) : null}
      <div style={{ marginTop: error ? 12 : 36 }}>
        <Button block busy={busy} disabled={!from} onClick={() => void start()}>
          Prepara il quiz
        </Button>
      </div>
    </Sheet>
  );
}

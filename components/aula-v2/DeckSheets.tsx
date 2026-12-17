"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import {
  createAulaDeckLiveSession,
  listAulaDeckQuestions,
  resolveAulaDeckQuestion,
} from "@/lib/actions/aula-decks.actions";
import { aulaErrorMessage } from "@/components/pages/Aula/aula-errors";
import { Bone, Button, IconChevron, Row, Segmented, Sheet, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import { useAulaBase } from "./Shell";
import type { SlideAssets } from "./SlideView";
import a from "./aula.module.css";

type Chapter = { chapterNumber: number; description: string };
type Question = { id: string; text: string; imageKey: string | null; correctAnswer: boolean };

/** Foglio «Domanda»: argomento, poi la domanda da mettere in una slide. */
export function DeckQuestionSheet({
  open,
  onClose,
  chapter,
  chapters,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  chapter: Chapter | null;
  chapters: Chapter[];
  onPick: (questionId: string, info: SlideAssets["questions"][string]) => void;
}) {
  const [from, setFrom] = useState<Chapter | null>(chapter);
  const [picking, setPicking] = useState(false);
  const [list, setList] = useState<Question[] | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setFrom((f) => f ?? chapter);
      setQ("");
      setError(null);
    }
  }, [open, chapter]);

  useEffect(() => {
    if (!open || !from) return;
    let live = true;
    setList(null);
    void listAulaDeckQuestions({ chapterNumber: from.chapterNumber }).then((res) => {
      if (!live) return;
      if (res.success) setList(res.data);
      else setError(aulaErrorMessage(res.message, "Le domande non si sono caricate. Riprova."));
    });
    return () => {
      live = false;
    };
  }, [open, from]);

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (list ?? []).filter((x) => words.every((w) => x.text.toLowerCase().includes(w))).slice(0, 80);
  }, [list, q]);

  if (picking || (open && !from)) {
    return (
      <Sheet open={open} onClose={onClose} onBack={from ? () => setPicking(false) : undefined} label="Scegli l'argomento">
        <h2 className={s.title}>Domande da</h2>
        <div className={cx(s.rows, s.rows1)} style={{ marginTop: 16 }}>
          {chapters.map((c) => (
            <Row
              key={c.chapterNumber}
              n={c.chapterNumber}
              icon={quizChapterIconSrc(c.chapterNumber)}
              text={c.description}
              onClick={() => {
                setFrom(c);
                setPicking(false);
              }}
            />
          ))}
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet open={open} onClose={onClose} label="Domanda" wide>
      <h2 className={s.title}>Domanda</h2>
      <p className={s.callout} style={{ marginTop: 8 }}>
        Va in una slide a sé, con «Vedi soluzione».
      </p>
      <button type="button" className={a.pickRow} style={{ marginTop: 20 }} onClick={() => setPicking(true)}>
        {from && quizChapterIconSrc(from.chapterNumber) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={quizChapterIconSrc(from.chapterNumber)!} alt="" />
        ) : null}
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>{from?.description}</b>
          <span>{list ? `${list.length} domande` : "Domande dell'argomento"}</span>
        </div>
        <span className={s.chev}>
          <IconChevron />
        </span>
      </button>
      <div className={s.field} style={{ marginTop: 16, height: 56 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca nel testo" aria-label="Cerca nel testo" style={{ fontSize: 18 }} />
      </div>
      {error ? (
        <p className={a.formNote} role="alert" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      ) : null}
      <div className={a.qList}>
        {list === null
          ? [0, 1, 2, 3].map((k) => <Bone key={k} h={56} r={12} style={{ marginTop: 12 }} />)
          : shown.map((x) => (
              <button
                key={x.id}
                type="button"
                className={a.qRow}
                disabled={busy !== null}
                onClick={async () => {
                  setBusy(x.id);
                  const res = await resolveAulaDeckQuestion({ id: x.id });
                  setBusy(null);
                  if (!res.success) return setError(res.message ?? "Riprova.");
                  onPick(x.id, res.data);
                }}
              >
                <span className={a.qRowT}>{x.text}</span>
                <span className={a.qRowV}>{busy === x.id ? "…" : x.correctAnswer ? "Vero" : "Falso"}</span>
              </button>
            ))}
        {list && !shown.length ? <p className={a.formNote}>Nessuna domanda con queste parole.</p> : null}
      </div>
    </Sheet>
  );
}

/** «Quiz in classe» da una presentazione tua. */
export function DeckQuizSheet({
  open,
  onClose,
  deck,
}: {
  open: boolean;
  onClose: () => void;
  deck: { id: string; title: string; questionCount: number; chapterTitle: string | null };
}) {
  const BASE = useAulaBase();
  const router = useRouter();
  const [mode, setMode] = useState<"one" | "all">("one");
  const [count, setCount] = useState<"10" | "20" | "30">("10");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = deck.questionCount > 0;
  const can = chosen || deck.chapterTitle !== null;

  const start = async () => {
    setBusy(true);
    setError(null);
    const res = await createAulaDeckLiveSession({ id: deck.id, mode: mode === "one" ? "LIVE" : "EXAM", count: Number(count) as 10 | 20 | 30 });
    if (!res.success) {
      setBusy(false);
      setError(aulaErrorMessage(res.message, res.message ?? "Il quiz non è partito. Riprova."));
      return;
    }
    router.push(`${BASE}/live/${res.data.code}`);
  };

  return (
    <Sheet open={open} onClose={onClose} label="Quiz in classe">
      <h2 className={s.title}>Quiz in classe</h2>
      <p className={s.callout} style={{ marginTop: 8 }}>
        Proietti le domande, la classe risponde dal telefono.
      </p>
      <div className={a.formLabel}>Domande da</div>
      <div className={a.pickRow} style={{ cursor: "default" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>{deck.title}</b>
          <span>
            {chosen
              ? deck.questionCount === 1
                ? "La domanda scelta nelle slide"
                : `Le ${deck.questionCount} domande scelte nelle slide`
              : deck.chapterTitle
                ? `A caso da «${deck.chapterTitle}»`
                : "Nessuna domanda: aggiungine una nelle slide o scegli l'argomento"}
          </span>
        </div>
      </div>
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
      {!chosen && can ? (
        <>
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
        </>
      ) : null}
      {error ? (
        <p className={a.formNote} role="alert" style={{ color: "var(--danger)", marginTop: 24 }}>
          {error}
        </p>
      ) : null}
      <div style={{ marginTop: error ? 12 : 36 }}>
        <Button block busy={busy} disabled={!can} onClick={() => void start()}>
          Prepara il quiz
        </Button>
      </div>
    </Sheet>
  );
}

"use client";
/**
 * REG-1006 — l'argomento della lezione teorica: facoltativo, si cambia quando si
 * vuole. I temi sono quelli dell'Aula (`GET /api/autoscuole/theory-lessons/topics`),
 * ognuno con la SUA miniatura (la stessa di Aula e sala quiz: figura del banco o
 * fotogramma della scena), NUDA; l'icona del capitolo solo se il tema non ne ha.
 *
 * La sotto-pagina «Argomento»: freccia nuda, ricerca sempre aperta, «Nessun
 * argomento», poi «Fatti di recente» (lezioni dell'autoscuola) e «Tutti gli
 * argomenti». Righe ariose come le righe Profilo di Airbnb.
 */
import * as React from "react";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import { matchesPersonSearch } from "@/lib/autoscuole/people-search";
import { FieldInput, IcoSearch, styles as s } from "./kit";
import { StepBack, MONTHS } from "./panel-kit";

export type TheoryTopic = { id: string; title: string; chapterNumber: number; chapterTitle: string; coverUrl?: string | null; lastLessonAt?: string };
export type TheoryTopics = { recent: TheoryTopic[]; all: TheoryTopic[] };

let topicsP: Promise<TheoryTopics> | null = null;
let topicsAt = 0;
/** Una lettura ogni 45 minuti (le miniature del banco possono essere URL firmati da 1 ora);
 *  `fresh` dopo un salvataggio (cambiano i «recenti»). */
export const loadTheoryTopics = (fresh = false) => {
  if (fresh || Date.now() - topicsAt > 45 * 60_000) topicsP = null;
  if (!topicsP) topicsAt = Date.now();
  return (topicsP ??= fetch("/api/autoscuole/theory-lessons/topics", { cache: "no-store" })
    .then((r) => r.json().catch(() => null))
    .then((r: { success?: boolean; data?: TheoryTopics } | null) => (r?.success && r.data ? r.data : { recent: [], all: [] }))
    .catch(() => {
      topicsP = null;
      return { recent: [], all: [] };
    }));
};

export function useTheoryTopics(active: boolean) {
  const [v, setV] = React.useState<TheoryTopics | null>(null);
  React.useEffect(() => {
    if (!active) return;
    let live = true;
    void loadTheoryTopics().then((x) => live && setV(x));
    return () => {
      live = false;
    };
  }, [active]);
  return v;
}

/** Miniatura del tema, nuda; senza miniatura l'icona 3D del capitolo; senza nessuna delle due niente. */
export function TopicIcon({ topic, size = 32 }: { topic: Pick<TheoryTopic, "chapterNumber" | "coverUrl">; size?: number }) {
  const src = topic.coverUrl || quizChapterIconSrc(topic.chapterNumber);
  if (!src) return <span style={{ width: size, height: size, flex: "none" }} aria-hidden />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" width={size} height={size} className={s.topicIco} draggable={false} loading="lazy" decoding="async" />;
}

/** Valore della riga «Argomento» nel riepilogo. */
export function TopicValue({ topic }: { topic: Pick<TheoryTopic, "title" | "chapterNumber" | "coverUrl"> | null }) {
  if (!topic) return <span className={s.muted}>Facoltativo</span>;
  return (
    <span className={s.topicVal}>
      <TopicIcon topic={topic} size={32} />
      <span className={s.topicValT}>{topic.title}</span>
    </span>
  );
}

const shortDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};

export function TopicStep({
  topics,
  value,
  onPick,
  onBack,
}: {
  topics: TheoryTopics | null;
  value: string | null;
  onPick: (t: TheoryTopic | null) => void;
  onBack: () => void;
}) {
  const [q, setQ] = React.useState("");
  const query = q.trim();
  const found = query && topics ? topics.all.filter((t) => matchesPersonSearch(`${t.title} ${t.chapterTitle}`, query)).slice(0, 60) : null;
  const item = (t: TheoryTopic, recent = false) => (
    <button key={(recent ? "r:" : "a:") + t.id} type="button" className={s.topicIt} aria-pressed={value === t.id} onClick={() => onPick(t)}>
      <TopicIcon topic={t} size={44} />
      <span className={s.topicTx}>
        <span className={s.topicT}>{t.title}</span>
        <span className={s.topicS}>
          {t.chapterTitle}
          {recent && t.lastLessonAt ? ` · fatto il ${shortDay(t.lastLessonAt)}` : ""}
        </span>
      </span>
      {value === t.id && <Tick />}
    </button>
  );
  return (
    <>
      <StepBack onClick={onBack} />
      <h2 className={s.ptitle}>Argomento</h2>
      <div className={s.sec} style={{ marginTop: 20 }}>
        <FieldInput icon={<IcoSearch />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca un argomento" autoFocus />
      </div>
      <div className={s.topicList}>
        {found ? (
          found.length ? (
            found.map((t) => item(t))
          ) : (
            <p className={s.who}>Nessun argomento con queste parole.</p>
          )
        ) : (
          <>
            <button type="button" className={s.topicIt} aria-pressed={value === null} onClick={() => onPick(null)}>
              <span className={s.topicTx}>
                <span className={s.topicT}>Nessun argomento</span>
              </span>
              {value === null && <Tick />}
            </button>
            {topics && topics.recent.length > 0 && (
              <>
                <p className={s.topicSec}>Fatti di recente</p>
                {topics.recent.map((t) => item(t, true))}
              </>
            )}
            {topics && (
              <>
                <p className={s.topicSec}>Tutti gli argomenti</p>
                {topics.all.map((t) => item(t))}
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}

function Tick() {
  return (
    <svg className={s.topicTick} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m5 12 5 5 9-10" />
    </svg>
  );
}

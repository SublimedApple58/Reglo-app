"use client";
/**
 * REG-1006 — l'argomento della lezione teorica è un CAPITOLO ministeriale (gli
 * «argomenti» di Aula e sala quiz), facoltativo, si cambia quando si vuole.
 * Elenco da `GET /api/autoscuole/theory-lessons/chapters`, ognuno con la sua
 * icona 3D del capitolo, NUDA.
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

export type TheoryChapter = { id: string; chapterNumber: number; title: string; lastLessonAt?: string };
export type TheoryChapters = { recent: TheoryChapter[]; all: TheoryChapter[] };

let chaptersP: Promise<TheoryChapters> | null = null;
/** Una lettura per sessione; `fresh` dopo un salvataggio (cambiano i «recenti»). */
export const loadTheoryChapters = (fresh = false) => {
  if (fresh) chaptersP = null;
  return (chaptersP ??= fetch("/api/autoscuole/theory-lessons/chapters", { cache: "no-store" })
    .then((r) => r.json().catch(() => null))
    .then((r: { success?: boolean; data?: TheoryChapters } | null) => (r?.success && r.data ? r.data : { recent: [], all: [] }))
    .catch(() => {
      chaptersP = null;
      return { recent: [], all: [] };
    }));
};

export function useTheoryChapters(active: boolean) {
  const [v, setV] = React.useState<TheoryChapters | null>(null);
  React.useEffect(() => {
    if (!active) return;
    let live = true;
    void loadTheoryChapters().then((x) => live && setV(x));
    return () => {
      live = false;
    };
  }, [active]);
  return v;
}

/** Icona 3D del capitolo, nuda (la stessa di Aula, sala quiz e app). */
export function ChapterIcon({ chapter, size = 32 }: { chapter: Pick<TheoryChapter, "chapterNumber">; size?: number }) {
  const src = quizChapterIconSrc(chapter.chapterNumber);
  if (!src) return <span style={{ width: size, height: size, flex: "none" }} aria-hidden />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" width={size} height={size} className={s.topicIco} draggable={false} loading="lazy" decoding="async" />;
}

/** Valore della riga «Argomento» nel riepilogo. */
export function ChapterValue({ chapter }: { chapter: Pick<TheoryChapter, "title" | "chapterNumber"> | null }) {
  if (!chapter) return <span className={s.muted}>Facoltativo</span>;
  return (
    <span className={s.topicVal}>
      <ChapterIcon chapter={chapter} size={32} />
      <span className={s.topicValT}>{chapter.title}</span>
    </span>
  );
}

const shortDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};

export function ChapterStep({
  chapters: topics,
  value,
  onPick,
  onBack,
}: {
  chapters: TheoryChapters | null;
  value: string | null;
  onPick: (c: TheoryChapter | null) => void;
  onBack: () => void;
}) {
  const [q, setQ] = React.useState("");
  const query = q.trim();
  const found = query && topics ? topics.all.filter((t) => matchesPersonSearch(`${t.title} capitolo ${t.chapterNumber}`, query)) : null;
  const item = (t: TheoryChapter, recent = false) => (
    <button key={(recent ? "r:" : "a:") + t.id} type="button" className={s.topicIt} aria-pressed={value === t.id} onClick={() => onPick(t)}>
      <ChapterIcon chapter={t} size={44} />
      <span className={s.topicTx}>
        <span className={s.topicT}>{t.title}</span>
        <span className={s.topicS}>
          Capitolo {t.chapterNumber}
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

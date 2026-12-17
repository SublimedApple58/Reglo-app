"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  salaApi,
  type TheoryBlock,
  type TheoryPage,
  type TheorySource,
  type TheoryTopicResponse,
  type TheoryTopicSummary,
} from "./api";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import { Bone, Button, IconBack, IconButton, ProgressBar, Sheet, cascade, cx } from "./ui";
import s from "./sala.module.css";

/**
 * Lezioni di teoria nella sala quiz (REG-978). Il contenuto è quello
 * dell'autoscuola (la sua copia del tema o l'originale Reglo): la pagina non
 * fa differenze. Piano: plans/quiz/004-teoria-lezioni.md, fase 8.
 */

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function progressLine(t: { questionCount: number; progress: TheoryTopicSummary["progress"] }) {
  if (!t.progress || t.progress.attemptedCount === 0) return plural(t.questionCount, "domanda", "domande");
  return `${t.progress.attemptedCount} di ${t.questionCount} domande fatte`;
}

// ── Elenco dei temi di un argomento ───────────────────────────────────────────

export function TopicGrid({
  topics,
  onOpen,
}: {
  topics: TheoryTopicSummary[] | null;
  onOpen: (slug: string) => void;
}) {
  if (!topics) {
    return (
      <div className={s.topicGrid}>
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className={s.topicCard} style={{ cursor: "default", boxShadow: "none", background: "transparent" }}>
            <Bone w={88} h={88} r={14} />
            <div style={{ flex: 1 }}>
              <Bone w={i % 2 ? "70%" : "85%"} h={20} r={6} />
              <Bone w={110} h={16} r={6} style={{ marginTop: 10 }} />
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className={s.topicGrid}>
      {topics.map((t, i) => (
        <button
          key={t.id}
          type="button"
          className={cx(s.topicCard, s.enter)}
          style={cascade(Math.min(i, 10) * 0.5)}
          onClick={() => onOpen(t.slug)}
          data-testid="sala-topic"
        >
          <span className={s.topicThumb}>
            {t.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={t.coverUrl} alt="" />
            ) : null}
          </span>
          <span style={{ minWidth: 0 }}>
            <span className={s.topicTitle} style={{ display: "block" }}>
              {t.title}
            </span>
            <span className={cx(s.topicSub, s.num)} style={{ display: "block" }}>
              {progressLine(t)}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

// ── Il testo della lezione ────────────────────────────────────────────────────

type Group =
  | { kind: "signs"; items: Extract<TheoryBlock, { type: "sign" }>[] }
  | { kind: "block"; block: Exclude<TheoryBlock, { type: "sign" }> };

/** I segnali uno dopo l'altro stanno in una galleria. */
function groupBlocks(blocks: TheoryBlock[]): Group[] {
  const out: Group[] = [];
  for (const b of blocks) {
    if (b.type === "sign") {
      const last = out[out.length - 1];
      if (last?.kind === "signs") last.items.push(b);
      else out.push({ kind: "signs", items: [b] });
    } else out.push({ kind: "block", block: b });
  }
  return out;
}

export function LessonBody({
  page,
  onSource,
}: {
  page: TheoryPage;
  onSource: (sourceId: string, quote: string) => void;
}) {
  return (
    <div className={s.article}>
      {groupBlocks(page.blocks).map((g, i) => {
        if (g.kind === "signs") {
          return (
            <div key={i} className={s.signs}>
              {g.items.map((sign, j) => (
                <figure key={j} className={s.sign} style={{ margin: 0 }}>
                  <div className={s.signImg}>
                    {sign.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={sign.imageUrl} alt={sign.name} />
                    ) : null}
                  </div>
                  <figcaption className={s.signName}>{sign.name}</figcaption>
                </figure>
              ))}
            </div>
          );
        }
        const b = g.block;
        switch (b.type) {
          case "heading":
            return <h2 key={i}>{b.text}</h2>;
          case "text":
            return <p key={i}>{b.text}</p>;
          case "bullets":
            return (
              <ul key={i}>
                {b.items.map((it, j) => (
                  <li key={j}>{it}</li>
                ))}
              </ul>
            );
          case "rule":
            return (
              <div key={i} className={s.ruleBlock}>
                <p className={s.rule}>{b.text}</p>
                <button
                  type="button"
                  className={s.ruleSrc}
                  onClick={() => onSource(b.source.sourceId, b.source.quote)}
                >
                  {b.source.ref}
                </button>
              </div>
            );
          case "quizTrap":
            return (
              <p key={i}>
                <span className={s.trapLead}>Nei quiz: </span>
                {b.text}
              </p>
            );
          case "image":
            return (
              <figure key={i} className={s.figure}>
                {b.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.imageUrl} alt={b.caption ?? ""} />
                ) : null}
                {b.caption ? <figcaption>{b.caption}</figcaption> : null}
              </figure>
            );
          case "quizRef":
            return b.question ? (
              <p key={i}>
                {b.question.questionText}{" "}
                <span className={s.trapLead}>{b.question.correctAnswer ? "Vero." : "Falso."}</span>
              </p>
            ) : null;
        }
      })}
    </div>
  );
}

// ── Fonti ─────────────────────────────────────────────────────────────────────

function itDate(iso: string | null) {
  if (!iso) return null;
  const [y, m, d] = iso.split("-");
  return `${Number(d)}/${Number(m)}/${y}`;
}

/** Le citazioni della lezione, fonte per fonte. */
function quotesBySource(page: TheoryPage) {
  const map = new Map<string, Array<{ ref: string; quote: string }>>();
  for (const b of page.blocks) {
    if (b.type !== "rule") continue;
    const list = map.get(b.source.sourceId) ?? [];
    if (!list.some((q) => q.quote === b.source.quote)) list.push({ ref: b.source.ref, quote: b.source.quote });
    map.set(b.source.sourceId, list);
  }
  return map;
}

export function SourcesSheet({
  page,
  open,
  focus,
  onClose,
}: {
  page: TheoryPage | null;
  open: boolean;
  focus: { sourceId: string; quote: string } | null;
  onClose: () => void;
}) {
  const focusRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open && focus) {
      const t = setTimeout(() => focusRef.current?.scrollIntoView({ block: "center" }), 60);
      return () => clearTimeout(t);
    }
  }, [open, focus]);
  if (!page) return null;
  const quotes = quotesBySource(page);
  const notices = Array.from(new Set(page.sources.map((x) => x.notice).filter(Boolean))) as string[];
  const ordered: TheorySource[] = focus
    ? [...page.sources].sort((a, b) => Number(b.id === focus.sourceId) - Number(a.id === focus.sourceId))
    : page.sources;

  return (
    <Sheet open={open} onClose={onClose} label="Fonti della lezione">
      <h2 className={s.title}>Fonti della lezione</h2>
      <p className={s.callout} style={{ marginTop: 8 }}>
        Ogni regola viene da qui, parola per parola.
      </p>
      <div style={{ marginTop: 28 }}>
        {ordered.map((src) => {
          const on = focus?.sourceId === src.id;
          return (
            <div key={src.id} className={s.source} ref={on ? focusRef : undefined}>
              <div className={s.sourceTitle}>{src.title}</div>
              {src.vigenteAl ? (
                <div className={s.meta} style={{ marginTop: 4 }}>
                  Testo in vigore al {itDate(src.vigenteAl)}
                </div>
              ) : null}
              {(quotes.get(src.id) ?? []).map((q, j) => (
                <p
                  key={j}
                  className={cx(s.sourceQuote, on && focus?.quote === q.quote && s.sourceQuoteOn)}
                >
                  <b>{q.ref}</b> · «{q.quote}»
                </p>
              ))}
            </div>
          );
        })}
      </div>
      {notices.map((n) => (
        <p key={n} className={s.meta} style={{ marginTop: 28 }}>
          {n}
        </p>
      ))}
    </Sheet>
  );
}

// ── Pagina del tema ───────────────────────────────────────────────────────────

export function TopicSkeleton() {
  return (
    <>
      <div className={s.screenHead} style={{ paddingTop: 32, paddingBottom: 20 }}>
        <Bone w={44} h={44} r={22} />
        <Bone w={520} h={44} r={10} style={{ marginTop: 20 }} />
        <Bone w={300} h={20} r={6} style={{ marginTop: 14 }} />
      </div>
      <main className={s.screen} style={{ paddingTop: 12, paddingBottom: 48 }}>
        <div className={s.lessonCols}>
          <div className={s.article}>
            {[92, 100, 76, 0, 64, 100, 88].map((w, i) =>
              w === 0 ? (
                <div key={i} className={s.signs}>
                  {[0, 1, 2].map((j) => (
                    <Bone key={j} h={150} r={18} />
                  ))}
                </div>
              ) : (
                <Bone key={i} w={`${w}%`} h={20} r={6} />
              ),
            )}
          </div>
          <div className={cx(s.hero, s.asideCard)}>
            <Bone w={160} h={24} r={6} />
            <Bone w="90%" h={18} r={6} style={{ marginTop: 12 }} />
            <Bone h={56} r={12} style={{ marginTop: 24 }} />
          </div>
        </div>
      </main>
    </>
  );
}

export function TopicView({
  chapterNumber,
  slug,
  linked,
  busyKey,
  onBack,
  onOpenTopic,
  onStartQuiz,
  onError,
}: {
  chapterNumber: number;
  slug: string;
  linked: boolean;
  busyKey: string | null;
  onBack: () => void;
  onOpenTopic: (slug: string) => void;
  onStartQuiz: (topicId: string, title: string) => void;
  onError: (e: unknown) => void;
}) {
  const [data, setData] = useState<TheoryTopicResponse | null>(null);
  const [sources, setSources] = useState<{ sourceId: string; quote: string } | null | "all">(null);
  const scroller = useRef<HTMLElement>(null);

  useEffect(() => {
    let alive = true;
    setData(null);
    salaApi
      .theoryTopic(chapterNumber, slug)
      .then((d) => alive && setData(d))
      .catch((e) => alive && onError(e));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterNumber, slug]);

  if (!data) return <TopicSkeleton />;
  const t = data.topic;
  const busy = busyKey === `topic:${t.id}`;
  const p = t.progress;

  return (
    <>
      <div className={s.screenHead} style={{ paddingTop: 32, paddingBottom: 20 }}>
        <IconButton label="Indietro" onClick={onBack}>
          <IconBack />
        </IconButton>
        <h1
          className={cx(s.largeTitle, s.lessonTitle, s.enter)}
          style={{ ...cascade(0), marginTop: 20, display: "flex", alignItems: "center", gap: 16 }}
        >
          {quizChapterIconSrc(data.chapter.chapterNumber) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className={s.lessonIcon} src={quizChapterIconSrc(data.chapter.chapterNumber)!} alt="" />
          ) : null}
          <span style={{ minWidth: 0 }}>{t.title}</span>
        </h1>
        <p className={cx(s.callout, s.enter, s.num)} style={{ ...cascade(0), marginTop: 8 }}>
          {data.chapter.description} · tema {t.position} di {t.topicCount}
        </p>
      </div>

      <main ref={scroller} className={s.screen} style={{ paddingTop: 12, paddingBottom: 56 }} data-testid="sala-lesson">
        <div className={s.lessonCols}>
          <div className={cx(s.enter)} style={cascade(1)}>
            <LessonBody page={t} onSource={(sourceId, quote) => setSources({ sourceId, quote })} />

            {data.prev || data.next ? (
              <nav className={s.topicNav} aria-label="Altri temi">
                {data.prev ? (
                  <button type="button" className={s.topicNavBtn} onClick={() => onOpenTopic(data.prev!.slug)}>
                    <span>Tema precedente</span>
                    <b>{data.prev.title}</b>
                  </button>
                ) : (
                  <span />
                )}
                {data.next ? (
                  <button
                    type="button"
                    className={cx(s.topicNavBtn, s.topicNavNext)}
                    onClick={() => onOpenTopic(data.next!.slug)}
                  >
                    <span>Tema successivo</span>
                    <b>{data.next.title}</b>
                  </button>
                ) : null}
              </nav>
            ) : null}
          </div>

          <aside className={cx(s.lessonAside, s.enter)} style={cascade(2)}>
            <section className={cx(s.hero, s.asideCard, s.asideQuiz)}>
              <h2 className={s.section}>Quiz del tema</h2>
              <p className={cx(s.callout, s.num)} style={{ marginTop: 8, fontSize: 17, lineHeight: "24px" }}>
                {t.questionCount > 20
                  ? `20 domande alla volta fra le ${t.questionCount} di questo tema, con la correzione subito.`
                  : `Le ${plural(t.questionCount, "domanda", "domande")} di questo tema, con la correzione subito.`}
              </p>
              {linked && p && p.attemptedCount > 0 ? (
                <div style={{ marginTop: 20 }}>
                  <ProgressBar value={t.questionCount ? (p.attemptedCount / t.questionCount) * 100 : 0} />
                  <p className={cx(s.meta, s.num)} style={{ marginTop: 10 }}>
                    {p.attemptedCount} di {t.questionCount} fatte · {plural(p.correctCount, "giusta", "giuste")}
                  </p>
                </div>
              ) : null}
              <div style={{ marginTop: 24 }}>
                <Button
                  block
                  busy={busy}
                  disabled={t.questionCount === 0}
                  onClick={() => onStartQuiz(t.id, t.title)}
                  testId="sala-topic-quiz"
                >
                  Fai il quiz del tema
                </Button>
              </div>
            </section>
            {t.sources.length > 0 ? (
              <div style={{ marginTop: 16 }}>
                <Button variant="outline" block onClick={() => setSources("all")}>
                  Fonti della lezione
                </Button>
              </div>
            ) : null}
          </aside>
        </div>
      </main>

      <div className={cx(s.bottombar, s.lessonBar)}>
        <div className={cx(s.lessonBarText, s.num)}>
          <b>Quiz del tema</b>
          <span>
            {linked && p && p.attemptedCount > 0
              ? `${p.attemptedCount} di ${t.questionCount} domande fatte`
              : plural(t.questionCount, "domanda", "domande")}
          </span>
        </div>
        <Button busy={busy} disabled={t.questionCount === 0} onClick={() => onStartQuiz(t.id, t.title)}>
          Fai il quiz
        </Button>
      </div>

      <SourcesSheet
        page={t}
        open={sources !== null}
        focus={sources === "all" ? null : sources}
        onClose={() => setSources(null)}
      />
    </>
  );
}

// ── «Ripassa il tema»: la lezione sopra il quiz o il risultato ────────────────

export function LessonSheet({
  topic,
  onClose,
  onError,
  closeLabel = "Torna alle domande",
}: {
  topic: { chapterNumber: number; slug: string } | null;
  onClose: () => void;
  onError: (e: unknown) => void;
  closeLabel?: string;
}) {
  const [data, setData] = useState<TheoryTopicResponse | null>(null);
  const [focus, setFocus] = useState<{ sourceId: string; quote: string } | null>(null);
  const key = topic ? `${topic.chapterNumber}/${topic.slug}` : null;

  useEffect(() => {
    if (!topic) return;
    let alive = true;
    setData((d) => (d && `${d.chapter.chapterNumber}/${d.topic.slug}` === key ? d : null));
    salaApi
      .theoryTopic(topic.chapterNumber, topic.slug)
      .then((d) => alive && setData(d))
      .catch((e) => alive && onError(e));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  let body: ReactNode;
  if (!data) {
    body = (
      <>
        <Bone w="70%" h={38} r={10} />
        <Bone w={260} h={18} r={6} style={{ marginTop: 12 }} />
        {[100, 84, 92, 70].map((w, i) => (
          <Bone key={i} w={`${w}%`} h={20} r={6} style={{ marginTop: i ? 14 : 32 }} />
        ))}
      </>
    );
  } else {
    body = (
      <div className={s.fade}>
        <h2 className={s.title}>{data.topic.title}</h2>
        <p className={s.callout} style={{ marginTop: 8 }}>
          {data.chapter.description}
        </p>
        <div style={{ marginTop: 32 }}>
          <LessonBody page={data.topic} onSource={(sourceId, quote) => setFocus({ sourceId, quote })} />
        </div>
        <div style={{ marginTop: 40 }}>
          <Button block onClick={onClose}>
            {closeLabel}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <Sheet open={topic !== null && focus === null} onClose={onClose} label="Ripassa il tema" wide>
        {body}
      </Sheet>
      <SourcesSheet page={data?.topic ?? null} open={focus !== null} focus={focus} onClose={() => setFocus(null)} />
    </>
  );
}

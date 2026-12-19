"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { SceneStill } from "@/components/aula-v2/Scene";
import { QuizFigure, isCompositeFigure } from "./QuizFigure";
import {
  salaApi,
  type TheoryBlock,
  type TheoryPage,
  type TheorySource,
  type TheorySourceRef,
  type TheoryTopicResponse,
  type TheoryTopicSummary,
} from "./api";
import { Bone, Button, IconBack, IconButton, Sheet, cascade, cx } from "./ui";
import s from "./sala.module.css";

/**
 * Lezioni di teoria nella sala quiz (REG-978). Il contenuto è quello
 * dell'autoscuola (la sua copia del tema o l'originale Reglo): la pagina non
 * fa differenze. Piano: plans/quiz/004-teoria-lezioni.md, fase 8.
 *
 * Piano 008 (fase 3): la lezione si legge «a passi» (impaginazione B
 * approvata): una sezione per schermata, indice a sinistra, «Indietro» e
 * «Avanti» in basso, segnali che si aprono con la loro spiegazione, «Ricorda»,
 * «Fonti» e il quiz del tema all'ultimo passo.
 */

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Orari e intervalli («8-20», «7,00-9,00») mai spezzati a capo sul trattino (piano 009). */
const keepRanges = (t: string) => t.replace(/(\d)\s*-\s*(\d)/g, "$1\u2011$2");

function progressLine(t: { questionCount: number; progress: TheoryTopicSummary["progress"] }) {
  if (!t.progress || t.progress.attemptedCount === 0) return plural(t.questionCount, "domanda", "domande");
  return `${t.progress.attemptedCount} di ${t.questionCount} domande fatte`;
}

// ── Temi già caricati (prefetch) ──────────────────────────────────────────────

/**
 * Il tema si chiede appena il dito (o il mouse) arriva sulla card: quando la
 * lezione si apre i dati ci sono già e non passa lo scheletro. All'apertura si
 * richiede comunque, per avere i progressi aggiornati, e si aggiorna in silenzio.
 * Le immagini sono URL firmati a tempo: la cache dura poco.
 */
const TOPIC_TTL_MS = 2 * 60 * 1000;
const topicCache = new Map<string, { at: number; data?: TheoryTopicResponse; pending?: Promise<TheoryTopicResponse> }>();
const topicKey = (chapterNumber: number, slug: string) => `${chapterNumber}/${slug}`;

function cachedTopic(chapterNumber: number, slug: string): TheoryTopicResponse | null {
  const hit = topicCache.get(topicKey(chapterNumber, slug));
  return hit?.data && Date.now() - hit.at < TOPIC_TTL_MS ? hit.data : null;
}

function loadTopic(chapterNumber: number, slug: string): Promise<TheoryTopicResponse> {
  const key = topicKey(chapterNumber, slug);
  const hit = topicCache.get(key);
  if (hit?.pending) return hit.pending;
  const pending = salaApi.theoryTopic(chapterNumber, slug).then(
    (data) => {
      topicCache.set(key, { at: Date.now(), data });
      preloadImages(data.topic.blocks);
      return data;
    },
    (e) => {
      topicCache.delete(key);
      throw e;
    },
  );
  topicCache.set(key, { at: hit?.at ?? 0, data: hit?.data, pending });
  return pending;
}

export function prefetchTopic(chapterNumber: number, slug: string) {
  if (cachedTopic(chapterNumber, slug) || topicCache.get(topicKey(chapterNumber, slug))?.pending) return;
  loadTopic(chapterNumber, slug).catch(() => undefined);
}

/** Le figure si scaricano insieme ai dati: aprendo un passo non compaiono a pezzi. */
function preloadImages(blocks: TheoryBlock[]) {
  if (typeof window === "undefined") return;
  for (const b of blocks) {
    if ((b.type === "sign" || b.type === "image") && b.imageUrl) {
      const img = new Image();
      img.decoding = "async";
      img.src = b.imageUrl;
    }
  }
}

// ── Elenco dei temi di un argomento ───────────────────────────────────────────

export function TopicGrid({
  topics,
  chapterNumber,
  onOpen,
}: {
  topics: TheoryTopicSummary[] | null;
  chapterNumber?: number;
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
  const warm = (slug: string) => (chapterNumber ? prefetchTopic(chapterNumber, slug) : undefined);
  return (
    <div className={s.topicGrid}>
      {topics.map((t, i) => (
        <button
          key={t.id}
          type="button"
          className={cx(s.topicCard, s.enter)}
          style={cascade(Math.min(i, 10) * 0.5)}
          onPointerEnter={() => warm(t.slug)}
          onPointerDown={() => warm(t.slug)}
          onFocus={() => warm(t.slug)}
          onClick={() => onOpen(t.slug)}
          data-testid="sala-topic"
        >
          <span className={s.topicThumb}>
            {t.coverUrl ? (
              <QuizFigure src={t.coverUrl} className={s.qfig} />
            ) : t.coverScene ? (
              <SceneStill sceneKey={t.coverScene} />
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

type SignBlock = Extract<TheoryBlock, { type: "sign" }>;
type ImageBlock = Extract<TheoryBlock, { type: "image" }>;

type Group =
  | { kind: "signs"; items: SignBlock[] }
  | { kind: "ricorda"; title: string; items: string[] }
  | { kind: "block"; block: Exclude<TheoryBlock, { type: "sign" }> };

const isRicorda = (title: string) => title.trim().toLowerCase() === "ricorda";

/** I segnali uno dopo l'altro stanno in una galleria; «Ricorda» + elenco in un riquadro. */
function groupBlocks(blocks: TheoryBlock[], plain = false): Group[] {
  const out: Group[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type === "sign") {
      const last = out[out.length - 1];
      if (last?.kind === "signs") last.items.push(b);
      else out.push({ kind: "signs", items: [b] });
    } else if (!plain && b.type === "heading" && isRicorda(b.text) && blocks[i + 1]?.type === "bullets") {
      out.push({ kind: "ricorda", title: b.text, items: (blocks[i + 1] as { items: string[] }).items });
      i++;
    } else out.push({ kind: "block", block: b });
  }
  return out;
}

export type SignView = { name: string; imageUrl: string | null; explanation?: string };

function SignTile({ sign, onOpen }: { sign: SignBlock; onOpen?: (v: SignView) => void }) {
  const body = (
    <>
      <span className={s.signImg}>
        {sign.imageUrl ? <QuizFigure src={sign.imageUrl} className={s.qfig} /> : null}
      </span>
      <span className={s.signName}>{keepRanges(sign.name)}</span>
    </>
  );
  if (!onOpen) {
    return (
      <span className={cx(s.sign, isCompositeFigure(sign.imageUrl) && s.signWide)} role="img" aria-label={sign.name}>
        {body}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={cx(s.sign, s.signBtn, isCompositeFigure(sign.imageUrl) && s.signWide)}
      onClick={() => onOpen({ name: sign.name, imageUrl: sign.imageUrl, explanation: sign.explanation })}
      data-testid="sala-sign"
    >
      {body}
    </button>
  );
}

function RicordaBox({ title, items }: { title: string; items: string[] }) {
  return (
    <section className={s.ricorda}>
      <h2>{title}</h2>
      <ol>
        {items.map((it, j) => (
          <li key={j}>
            <span className={cx(s.ricordaN, s.num)}>{j + 1}</span>
            <span>{it}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function LessonBody({
  blocks,
  onSource,
  onSign,
  plain,
}: {
  blocks: TheoryBlock[];
  onSource: (sourceId: string, quote: string) => void;
  /** Segnali toccabili: si aprono con la loro spiegazione. */
  onSign?: (sign: SignView) => void;
  /** Impaginazione di prima (pagina del tema in Aula, che resta com'è): niente riquadro «Ricorda». */
  plain?: boolean;
}) {
  return (
    <div className={s.article}>
      {groupBlocks(blocks, plain).map((g, i) => {
        if (g.kind === "signs") {
          return (
            <div
              key={i}
              className={cx(
                s.signs,
                // Tre segnali col pannello: su una riga sola, così nessuno resta sotto la piega (rifiniture).
                g.items.length === 3 && g.items.every((x) => isCompositeFigure(x.imageUrl)) && s.signsWideRow,
              )}
            >
              {g.items.map((sign, j) => (
                <SignTile key={j} sign={sign} onOpen={onSign} />
              ))}
            </div>
          );
        }
        if (g.kind === "ricorda") return <RicordaBox key={i} title={g.title} items={g.items} />;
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
            return <FigureBlock key={i} b={b} />;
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

function FigureBlock({ b }: { b: ImageBlock & { imageUrl: string | null } }) {
  return (
    <figure className={s.figure}>
      {b.imageUrl ? <QuizFigure src={b.imageUrl} alt={b.caption ?? ""} className={s.qfig} /> : null}
      {b.caption ? <figcaption>{keepRanges(b.caption)}</figcaption> : null}
    </figure>
  );
}

/** Il segnale toccato: grande, con il nome e la frase che lo spiega. */
export function SignSheet({ sign, onClose }: { sign: SignView | null; onClose: () => void }) {
  // Durante la chiusura il foglio resta montato: tiene l'ultimo segnale, non si svuota.
  const last = useRef<SignView | null>(null);
  if (sign) last.current = sign;
  const v = sign ?? last.current;
  return (
    <Sheet open={sign !== null} onClose={onClose} label={v?.name ?? "Segnale"}>
      {v ? (
        <div className={s.signSheet}>
          <div className={s.signSheetTile}>
            {v.imageUrl ? <QuizFigure src={v.imageUrl} className={s.qfig} /> : null}
          </div>
          <h2 className={s.section}>{v.name}</h2>
          {v.explanation ? <p className={s.signSheetText}>{v.explanation}</p> : null}
        </div>
      ) : null}
    </Sheet>
  );
}

// ── Fonti ─────────────────────────────────────────────────────────────────────

function itDate(iso: string | null) {
  if (!iso) return null;
  const [y, m, d] = iso.split("-");
  return `${Number(d)}/${Number(m)}/${y}`;
}

/** Le citazioni della lezione, fonte per fonte (regole e affermazioni del tema). */
function quotesBySource(page: TheoryPage) {
  const all: TheorySourceRef[] = [
    ...page.blocks.flatMap((b) => (b.type === "rule" ? [b.source] : [])),
    ...(page.quotes ?? []),
  ];
  const map = new Map<string, Array<{ ref: string; quote: string }>>();
  for (const q of all) {
    const list = map.get(q.sourceId) ?? [];
    if (!list.some((x) => x.quote === q.quote)) list.push({ ref: q.ref, quote: q.quote });
    map.set(q.sourceId, list);
  }
  return map;
}

/** «CdS artt. 147, 148 · Regolamento art. 87»: le fonti in una riga, raggruppate per atto. */
export function sourcesLine(sources: TheorySource[]): string {
  const byAct = new Map<string, string[]>();
  for (const src of sources) {
    const act = src.ref.startsWith("D.Lgs. 285/1992")
      ? "CdS"
      : src.ref.startsWith("D.P.R. 495/1992")
        ? "Regolamento"
        : src.ref.replace(/\s+art\..*$/, "");
    const num = src.ref.match(/art\.\s*(\d+)/)?.[1];
    const list = byAct.get(act) ?? [];
    if (num && !list.includes(num)) list.push(num);
    byAct.set(act, list);
  }
  return Array.from(byAct.entries())
    .map(([act, nums]) =>
      nums.length ? `${act} ${nums.length > 1 ? "artt." : "art."} ${nums.sort((a, b) => +a - +b).join(", ")}` : act,
    )
    .join(" · ");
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

// ── Pagina del tema, a passi ──────────────────────────────────────────────────

type Step = { title: string; blocks: TheoryBlock[]; ricorda: boolean };

/** Un passo per titolo; quello che viene prima del primo titolo è l'introduzione. */
export function splitSteps(blocks: TheoryBlock[]): Step[] {
  const steps: Step[] = [{ title: "Introduzione", blocks: [], ricorda: false }];
  for (const b of blocks) {
    if (b.type === "heading") steps.push({ title: b.text, blocks: [], ricorda: isRicorda(b.text) });
    else steps[steps.length - 1].blocks.push(b);
  }
  return steps.filter((st, i) => i > 0 || st.blocks.length > 0);
}

export function TopicSkeleton() {
  return (
    <div className={s.steps}>
      <nav className={s.stepRail}>
        <Bone w={44} h={44} r={22} />
        <Bone w={140} h={16} r={6} style={{ marginTop: 28 }} />
        <Bone w="80%" h={26} r={8} style={{ marginTop: 10 }} />
        {[0, 1, 2, 3].map((i) => (
          <Bone key={i} w="70%" h={20} r={6} style={{ marginTop: i ? 24 : 32 }} />
        ))}
      </nav>
      <div className={s.stepPage}>
        <Bone w={160} h={16} r={6} />
        <Bone w="60%" h={38} r={10} style={{ marginTop: 12 }} />
        {[100, 92, 96, 70].map((w, i) => (
          <Bone key={i} w={`${w}%`} h={20} r={6} style={{ marginTop: i ? 14 : 28 }} />
        ))}
      </div>
    </div>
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
  const [data, setData] = useState<TheoryTopicResponse | null>(() => cachedTopic(chapterNumber, slug));
  const [sources, setSources] = useState<{ sourceId: string; quote: string } | null | "all">(null);
  const [sign, setSign] = useState<SignView | null>(null);
  const [cur, setCur] = useState(0);
  const [seen, setSeen] = useState(0);
  const pager = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const curRef = useRef(0);

  useEffect(() => {
    let alive = true;
    loadTopic(chapterNumber, slug)
      .then((d) => alive && setData(d))
      .catch((e) => alive && onError(e));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterNumber, slug]);

  const steps = data ? splitSteps(data.topic.blocks) : [];
  const n = steps.length;

  // La riga sopra il piede segue lo scorrimento in tempo reale (niente render per fotogramma).
  const paint = useCallback(() => {
    const el = pager.current;
    if (!el || !el.clientWidth) return;
    const f = el.scrollLeft / el.clientWidth;
    foot.current?.style.setProperty("--p", String(Math.min(1, (f + 1) / Math.max(1, n))));
    const k = Math.max(0, Math.min(n - 1, Math.round(f)));
    if (k !== curRef.current) {
      curRef.current = k;
      setCur(k);
      setSeen((x) => Math.max(x, k));
    }
  }, [n]);

  useLayoutEffect(() => {
    paint();
  }, [paint, data]);

  useEffect(() => {
    const el = pager.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          paint();
        });
    };
    // Cambiando la larghezza della finestra si resta sul passo in cui si era.
    const onResize = () => {
      el.scrollLeft = curRef.current * el.clientWidth;
      paint();
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(raf);
    };
  }, [paint, data]);

  const go = useCallback((k: number) => {
    const el = pager.current;
    if (!el) return;
    el.scrollTo({ left: k * el.clientWidth, behavior: "smooth" });
  }, []);

  const sheetOpen = sources !== null || sign !== null;
  useEffect(() => {
    if (sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" && curRef.current < n - 1) go(curRef.current + 1);
      if (e.key === "ArrowLeft" && curRef.current > 0) go(curRef.current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen, n, go]);

  // All'ultimo passo il tema dopo è già pronto.
  const nextSlug = data?.next?.slug;
  useEffect(() => {
    if (nextSlug && n > 0 && cur >= n - 1) prefetchTopic(chapterNumber, nextSlug);
  }, [cur, n, nextSlug, chapterNumber]);

  if (!data) return <TopicSkeleton />;
  const t = data.topic;
  const busy = busyKey === `topic:${t.id}`;
  const p = t.progress;
  const last = cur >= n - 1;
  const quizLine =
    linked && p && p.attemptedCount > 0
      ? `${p.attemptedCount} di ${t.questionCount} domande fatte`
      : plural(t.questionCount, "domanda", "domande");

  return (
    <>
      <div className={cx(s.steps, s.fade)} data-testid="sala-lesson">
        <nav className={s.stepRail} aria-label="In questa lezione">
          <IconButton label="Indietro" onClick={onBack}>
            <IconBack />
          </IconButton>
          <p className={s.stepKicker}>{data.chapter.description}</p>
          <h2 className={s.stepRailTitle}>{t.title}</h2>
          <ol className={s.stepIdx}>
            {steps.map((st, k) => (
              <li key={k}>
                <button
                  type="button"
                  className={cx(k === cur && s.stepOn, k <= seen && k !== cur && s.stepDone)}
                  aria-current={k === cur ? "step" : undefined}
                  onClick={() => go(k)}
                >
                  <i className={s.num}>{k + 1}</i>
                  <span>{st.title}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <div ref={pager} className={s.stepPager}>
          {steps.map((st, k) => (
            <article key={k} className={s.stepPage} aria-hidden={k !== cur || undefined}>
              <div className={s.stepInner}>
                {k === 0 ? (
                  <>
                    <p className={s.stepKicker} style={{ marginTop: 0 }}>
                      {data.chapter.description}
                    </p>
                    <h1 className={s.stepTitle}>{t.title}</h1>
                  </>
                ) : !st.ricorda ? (
                  <h1 className={s.stepTitle}>{st.title}</h1>
                ) : null}
                {st.ricorda && st.blocks[0]?.type === "bullets" ? (
                  <>
                    <RicordaBox title={st.title} items={st.blocks[0].items} />
                    {st.blocks.length > 1 ? (
                      <div style={{ marginTop: 24 }}>
                        <LessonBody
                          blocks={st.blocks.slice(1)}
                          onSource={(sourceId, quote) => setSources({ sourceId, quote })}
                          onSign={setSign}
                        />
                      </div>
                    ) : null}
                  </>
                ) : (
                  <>
                    {k > 0 && st.ricorda ? <h1 className={s.stepTitle}>{st.title}</h1> : null}
                    <LessonBody
                      blocks={st.blocks}
                      onSource={(sourceId, quote) => setSources({ sourceId, quote })}
                      onSign={setSign}
                    />
                  </>
                )}

                {k === n - 1 ? (
                  <div className={s.stepEnd}>
                    {t.sources.length > 0 ? (
                      <p className={s.stepSources}>
                        Fonti:{" "}
                        <button type="button" onClick={() => setSources("all")} data-testid="sala-lesson-sources">
                          {sourcesLine(t.sources)}
                        </button>
                        {t.sources.some((x) => x.notice) ? " · testo non ufficiale" : null}
                      </p>
                    ) : null}
                    {data.next ? (
                      <button
                        type="button"
                        className={s.stepNextTopic}
                        onPointerEnter={() => prefetchTopic(chapterNumber, data.next!.slug)}
                        onClick={() => onOpenTopic(data.next!.slug)}
                      >
                        <span>Tema successivo</span>
                        <b>{data.next.title}</b>
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      </div>

      <div ref={foot} className={cx(s.bottombar, s.stepFoot)}>
        <button
          type="button"
          className={s.stepBack}
          disabled={cur === 0}
          aria-hidden={cur === 0 || undefined}
          onClick={() => go(cur - 1)}
        >
          Indietro
        </button>
        <div className={s.stepFootRight}>
          {last ? (
            <span key="line" className={cx(s.meta, s.num, s.fade)} data-testid="sala-lesson-quizline">
              {quizLine}
            </span>
          ) : null}
          {last ? (
            <Button
              key="quiz"
              className={s.stepCta}
              busy={busy}
              disabled={t.questionCount === 0}
              onClick={() => onStartQuiz(t.id, t.title)}
              testId="sala-topic-quiz"
            >
              <span key="q" className={s.fade}>
                Fai il quiz del tema
              </span>
            </Button>
          ) : (
            <Button key="next" className={s.stepCta} onClick={() => go(cur + 1)} testId="sala-lesson-next">
              <span key="n" className={s.fade}>
                Avanti
              </span>
            </Button>
          )}
        </div>
      </div>

      <SignSheet sign={sign} onClose={() => setSign(null)} />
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
  const [sign, setSign] = useState<SignView | null>(null);
  const key = topic ? `${topic.chapterNumber}/${topic.slug}` : null;

  useEffect(() => {
    if (!topic) return;
    let alive = true;
    setData((d) =>
      d && `${d.chapter.chapterNumber}/${d.topic.slug}` === key ? d : cachedTopic(topic.chapterNumber, topic.slug),
    );
    loadTopic(topic.chapterNumber, topic.slug)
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
          <LessonBody
            blocks={data.topic.blocks}
            onSource={(sourceId, quote) => setFocus({ sourceId, quote })}
            onSign={setSign}
          />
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
      <Sheet open={topic !== null && focus === null && sign === null} onClose={onClose} label="Ripassa il tema" wide>
        {body}
      </Sheet>
      <SourcesSheet page={data?.topic ?? null} open={focus !== null} focus={focus} onClose={() => setFocus(null)} />
      <SignSheet sign={sign} onClose={() => setSign(null)} />
    </>
  );
}

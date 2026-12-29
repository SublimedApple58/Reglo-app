"use client";

import { useMemo, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { TheoryBlock, TheoryTopicResponse } from "@/components/sala-quiz/api";
import { LessonBody, SourcesSheet } from "@/components/sala-quiz/Theory";
import { Button, Segmented, Sheet, cascade, cx } from "@/components/sala-quiz/ui";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import { blocksToSlides } from "@/lib/aula/theory-slides";
import type { TheoryBlocks } from "@/lib/autoscuole/quiz-theory-blocks";
import s from "@/components/sala-quiz/sala.module.css";
import { AulaBack, AulaShell, useAulaBase } from "./Shell";
import { QuizSheet } from "./QuizSheet";
import a from "./aula.module.css";
import { BusyLabel } from "./BusyLabel";
import { useWait } from "./useWait";

// ── Testi modificabili ───────────────────────────────────────────────────────

type Editable = Extract<TheoryBlock, { type: "heading" | "text" | "rule" | "quizTrap" | "bullets" }>;
const isEditable = (b: TheoryBlock): b is Editable =>
  b.type === "heading" || b.type === "text" || b.type === "rule" || b.type === "quizTrap" || b.type === "bullets";

/** Testo confrontabile di un blocco (null = segnale, figura, domanda). */
const blockText = (b: TheoryBlock): string | null =>
  b.type === "bullets" ? b.items.join(" · ") : isEditable(b) ? (b as { text: string }).text : null;

function setText(b: TheoryBlock, text: string, item?: number): TheoryBlock {
  if (b.type === "bullets" && item !== undefined) {
    const items = [...b.items];
    items[item] = text;
    return { ...b, items };
  }
  return { ...(b as Editable), text } as TheoryBlock;
}

// ── Differenze parola per parola (LCS) ───────────────────────────────────────

type Piece = { t: string; k: "same" | "del" | "ins" };
function wordDiff(a0: string, b0: string): Piece[] {
  const A = a0.split(/(\s+)/);
  const B = b0.split(/(\s+)/);
  const n = A.length;
  const m = B.length;
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: Piece[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) {
      out.push({ t: A[i++], k: "same" });
      j++;
    } else if (L[i + 1][j] >= L[i][j + 1]) out.push({ t: A[i++], k: "del" });
    else out.push({ t: B[j++], k: "ins" });
  }
  while (i < n) out.push({ t: A[i++], k: "del" });
  while (j < m) out.push({ t: B[j++], k: "ins" });
  return out;
}

// ── Pagina del tema ──────────────────────────────────────────────────────────

/** Stato della lezione: copia dell'autoscuola o originale di Reglo. */
export type TopicLesson = {
  /** La lezione che leggono gli allievi è la versione dell'autoscuola. */
  mine: boolean;
  /** Reglo ha cambiato l'originale dopo la copia. */
  baseChanged: boolean;
  /** L'originale attuale, per il confronto (solo quando c'è la copia). */
  original: TheoryBlock[] | null;
};

/** Scritture: restituiscono il messaggio d'errore, o null se è andata. */
export type TopicActions = {
  save: (blocks: TheoryBlock[]) => Promise<string | null>;
  restore: () => Promise<string | null>;
  keep: () => Promise<string | null>;
};

export function AulaTopic({
  school,
  data,
  lesson,
  actions,
  isOwner,
}: {
  school: string;
  data: TheoryTopicResponse;
  lesson: TopicLesson;
  actions: TopicActions;
  isOwner: boolean;
}) {
  const BASE = useAulaBase();
  const router = useRouter();
  const wait = useWait();
  const t = data.topic;
  const mine = lesson.mine;
  const baseChanged = lesson.baseChanged;

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<TheoryBlock[]>(() => t.blocks);
  const [busy, setBusy] = useState<"save" | "restore" | "keep" | "use" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [quiz, setQuiz] = useState(false);
  const [compare, setCompare] = useState(false);
  const [restore, setRestore] = useState(false);
  const [leave, setLeave] = useState(false);
  const [sources, setSources] = useState<{ sourceId: string; quote: string } | null | "all">(null);

  const shown = t.blocks;
  const page = { ...t, blocks: shown };
  const slideCount = useMemo(
    () => blocksToSlides(shown as unknown as TheoryBlocks, t.title, new Map()).length + 2,
    [shown, t.title],
  );
  const dirty = editing && JSON.stringify(draft) !== JSON.stringify(shown);
  const icon = quizChapterIconSrc(data.chapter.chapterNumber);
  const present = () => wait.go("present", `${BASE}/presenta/${data.chapter.chapterNumber}?tema=${t.slug}`);
  const prevHref = data.prev ? `${BASE}/argomenti/${data.chapter.chapterNumber}/temi/${data.prev.slug}` : null;
  const nextHref = data.next ? `${BASE}/argomenti/${data.chapter.chapterNumber}/temi/${data.next.slug}` : null;

  const startEdit = () => {
    setDraft(shown);
    setEditing(true);
  };
  // Dopo una scrittura la pagina si ricarica dal server; l'interfaccia si
  // chiude insieme ai dati nuovi (stessa transizione), mai prima.
  const write = async (kind: "save" | "restore" | "keep" | "use", fn: () => Promise<string | null>, after: () => void) => {
    setBusy(kind);
    setError(null);
    const err = await fn();
    if (err) {
      setBusy(null);
      setError(err);
      return;
    }
    startTransition(() => {
      router.refresh();
      after();
      setBusy(null);
    });
  };
  const save = () => write("save", () => actions.save(draft), () => setEditing(false));

  return (
    <AulaShell school={school}>
      <div className={s.screenHead} style={{ paddingTop: 32, paddingBottom: 20 }}>
        <AulaBack onClick={() => (dirty ? setLeave(true) : router.push(`${BASE}/argomenti/${data.chapter.chapterNumber}`))} />
        <h1
          className={cx(s.largeTitle, s.lessonTitle, s.enter)}
          style={{ ...cascade(0), marginTop: 20, display: "flex", alignItems: "center", gap: 16 }}
        >
          {icon ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className={s.lessonIcon} src={icon} alt="" />
          ) : null}
          <span style={{ minWidth: 0 }}>{t.title}</span>
        </h1>
        <p className={cx(s.callout, s.enter, s.num)} style={{ ...cascade(0), marginTop: 8 }}>
          {editing
            ? "Tocca un testo per cambiarlo; lo leggeranno così tutti i tuoi allievi. Segnali, figure e fonti restano quelli di Reglo."
            : `${data.chapter.description} · tema ${t.position} di ${t.topicCount}`}
        </p>
      </div>

      <main className={s.screen} style={{ paddingTop: 12, paddingBottom: 56 }}>
        {editing ? (
          <div className={cx(a.editCol, s.fade)}>
            <EditArticle draft={draft} shown={shown} onChange={setDraft} />
          </div>
        ) : (
          <div className={s.lessonCols}>
            <div className={s.enter} style={cascade(1)}>
              {mine && baseChanged && isOwner ? (
                <section className={cx(s.hero, a.notice)}>
                  <div>
                    <h2 className={s.section}>Reglo ha aggiornato questa lezione</h2>
                    <p className={s.callout} style={{ marginTop: 6, fontSize: 17, lineHeight: "24px" }}>
                      Guarda cosa cambia e scegli quale versione tenere.
                    </p>
                  </div>
                  <Button size="small" onClick={() => setCompare(true)}>
                    Confronta
                  </Button>
                </section>
              ) : null}
              <LessonBody plain blocks={page.blocks} onSource={(sourceId, quote) => setSources({ sourceId, quote })} />
              {data.prev || data.next ? (
                <nav className={s.topicNav} aria-label="Altri temi">
                  {data.prev ? (
                    <button
                      type="button"
                      className={s.topicNavBtn}
                      style={{ position: "relative" }}
                      aria-busy={wait.busy === prevHref || undefined}
                      onClick={() => prevHref && wait.go(prevHref, prevHref)}
                    >
                      <BusyLabel on={wait.busy === prevHref}>
                        <span>Tema precedente</span>
                        <b>{data.prev.title}</b>
                      </BusyLabel>
                    </button>
                  ) : (
                    <span />
                  )}
                  {data.next ? (
                    <button
                      type="button"
                      className={cx(s.topicNavBtn, s.topicNavNext)}
                      style={{ position: "relative" }}
                      aria-busy={wait.busy === nextHref || undefined}
                      onClick={() => nextHref && wait.go(nextHref, nextHref)}
                    >
                      <BusyLabel on={wait.busy === nextHref}>
                        <span>Tema successivo</span>
                        <b>{data.next.title}</b>
                      </BusyLabel>
                    </button>
                  ) : null}
                </nav>
              ) : null}
            </div>

            <aside className={cx(s.lessonAside, s.enter)} style={cascade(2)}>
              <section className={cx(s.hero, s.asideCard, s.asideQuiz)}>
                <h2 className={s.section}>In classe</h2>
                <p className={cx(s.callout, s.num)} style={{ marginTop: 8, fontSize: 17, lineHeight: "24px" }}>
                  {slideCount} slide fatte da questa lezione: se la cambi, cambiano anche loro.
                </p>
                <div style={{ marginTop: 24 }}>
                  <Button block busy={wait.busy === "present"} onClick={present}>
                    Presenta il tema
                  </Button>
                </div>
                <div style={{ marginTop: 12 }}>
                  <Button block variant="secondary" onClick={() => setQuiz(true)}>
                    Quiz in classe
                  </Button>
                </div>
              </section>
              {isOwner ? (
                <div style={{ marginTop: 20 }}>
                  <Button block variant="secondary" onClick={startEdit}>
                    Modifica la lezione
                  </Button>
                </div>
              ) : null}
              {t.sources.length > 0 ? (
                <div className={a.quietLinks}>
                  <button type="button" className={a.quietLink} onClick={() => setSources("all")}>
                    Fonti della lezione
                  </button>
                </div>
              ) : null}
              {mine && isOwner ? (
                <p className={a.asideMeta}>
                  Questa è la tua versione della lezione: la leggono così i tuoi allievi.{" "}
                  <button type="button" className={a.linkBtn} onClick={() => setRestore(true)}>
                    Ripristina l&apos;originale
                  </button>
                </p>
              ) : null}
            </aside>
          </div>
        )}
      </main>

      {editing ? (
        <div className={cx(s.bottombar, a.editBar)}>
          <div className={a.editBarText}>
            {error && !compare && !restore ? (
              <b className={a.editError} role="alert">
                {error}
              </b>
            ) : (
              <>
                <b>Lo leggeranno così tutti i tuoi allievi</b>
                <span>Nella sala quiz, nell&apos;app e nelle slide.</span>
              </>
            )}
          </div>
          <Button variant="secondary" disabled={busy === "save"} onClick={() => (dirty ? setLeave(true) : setEditing(false))}>
            Annulla
          </Button>
          <Button busy={busy === "save"} disabled={!dirty} onClick={save}>
            Salva
          </Button>
        </div>
      ) : (
        <div className={cx(s.bottombar, s.lessonBar)}>
          <div className={cx(s.lessonBarText, s.num)}>
            <b>In classe</b>
            <span>{slideCount} slide da questa lezione</span>
          </div>
          <Button busy={wait.busy === "present"} onClick={present}>
            Presenta
          </Button>
        </div>
      )}

      <QuizSheet
        open={quiz}
        onClose={() => setQuiz(false)}
        source={{ chapterNumber: data.chapter.chapterNumber, chapterTitle: data.chapter.description, topicTitle: t.title, topicSlug: t.slug }}
      />

      <SourcesSheet
        page={page}
        open={sources !== null}
        focus={sources === "all" ? null : sources}
        onClose={() => setSources(null)}
      />

      {lesson.original && isOwner ? (
        <CompareSheet
          open={compare}
          mine={shown}
          original={lesson.original}
          busy={busy === "keep" ? "keep" : busy === "use" ? "use" : null}
          error={compare ? error : null}
          onClose={() => {
            setCompare(false);
            setError(null);
          }}
          onKeep={() => write("keep", actions.keep, () => setCompare(false))}
          onUseNew={() => write("use", actions.restore, () => setCompare(false))}
        />
      ) : null}

      <Sheet open={restore} onClose={() => setRestore(false)} label="Ripristina l'originale">
        <h2 className={s.title}>Ripristinare l&apos;originale?</h2>
        <p className={s.callout} style={{ marginTop: 12 }}>
          Le tue modifiche a «{t.title}» si perdono e torna la lezione di Reglo, per tutti i tuoi allievi.
        </p>
        {restore && error ? (
          <p className={a.editError} role="alert" style={{ marginTop: 12 }}>
            {error}
          </p>
        ) : null}
        <div className={a.dialogBtns}>
          <Button busy={busy === "restore"} onClick={() => write("restore", actions.restore, () => setRestore(false))}>
            Ripristina l&apos;originale
          </Button>
          <Button
            variant="secondary"
            disabled={busy === "restore"}
            onClick={() => {
              setRestore(false);
              setError(null);
            }}
          >
            Annulla
          </Button>
        </div>
      </Sheet>

      <Sheet open={leave} onClose={() => setLeave(false)} label="Uscire senza salvare">
        <h2 className={s.title}>Uscire senza salvare?</h2>
        <p className={s.callout} style={{ marginTop: 12 }}>
          Le modifiche che hai fatto a questa lezione si perdono.
        </p>
        <div className={a.dialogBtns}>
          <Button
            onClick={() => {
              setLeave(false);
              setEditing(false);
            }}
          >
            Esci senza salvare
          </Button>
          <Button variant="secondary" onClick={() => setLeave(false)}>
            Continua a modificare
          </Button>
        </div>
      </Sheet>
    </AulaShell>
  );
}

// ── Modifica sul posto ───────────────────────────────────────────────────────

function EditArticle({
  draft,
  shown,
  onChange,
}: {
  draft: TheoryBlock[];
  shown: TheoryBlock[];
  onChange: (b: TheoryBlock[]) => void;
}) {
  const update = (i: number, text: string, item?: number) =>
    onChange(draft.map((b, j) => (j === i ? setText(b, text, item) : b)));
  const remove = (i: number, item?: number) =>
    onChange(
      draft.flatMap((b, j) => {
        if (j !== i) return [b];
        if (b.type === "bullets" && item !== undefined && b.items.length > 1)
          return [{ ...b, items: b.items.filter((_, k) => k !== item) }];
        return [];
      }),
    );
  const row = (key: string | number, field: ReactNode, i: number, item?: number, extra?: ReactNode) => (
    <div key={key} className={a.editRow}>
      <div style={{ minWidth: 0 }}>
        {field}
        {extra}
      </div>
      <button type="button" className={a.editDel} aria-label="Togli questo testo" onClick={() => remove(i, item)}>
        <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
        </svg>
      </button>
    </div>
  );
  const changed = (i: number) => JSON.stringify(draft[i]) !== JSON.stringify(shown[i]);

  const out: ReactNode[] = [];
  let signs: Extract<TheoryBlock, { type: "sign" }>[] = [];
  const flushSigns = (key: string) => {
    if (!signs.length) return;
    out.push(
      <div key={key} className={s.signs}>
        {signs.map((sg, j) => (
          <figure key={j} className={s.sign} style={{ margin: 0 }}>
            <div className={s.signImg}>
              {sg.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={sg.imageUrl} alt={sg.name} />
              ) : null}
            </div>
            <figcaption className={s.signName}>{sg.name}</figcaption>
          </figure>
        ))}
      </div>,
    );
    signs = [];
  };

  draft.forEach((b, i) => {
    if (b.type === "sign") {
      signs.push(b);
      return;
    }
    flushSigns(`s${i}`);
    const cls = cx(a.editable, changed(i) && a.editChanged);
    switch (b.type) {
      case "heading":
        out.push(
          <div key={i} style={{ marginTop: i ? 44 : 0 }}>
            {row(
              "h",
              <textarea rows={1} className={cx(cls, a.editableH)} value={b.text} onChange={(e) => update(i, e.target.value)} />,
              i,
            )}
          </div>,
        );
        break;
      case "text":
      case "quizTrap":
        out.push(
          row(
            i,
            <textarea rows={1} className={cls} value={b.text} onChange={(e) => update(i, e.target.value)} />,
            i,
            undefined,
            b.type === "quizTrap" ? <div className={a.editHint}>Nei quiz</div> : null,
          ),
        );
        break;
      case "rule":
        out.push(
          <div key={i} className={s.ruleBlock}>
            {row(
              "r",
              <textarea rows={1} className={cx(cls, a.editableRule)} value={b.text} onChange={(e) => update(i, e.target.value)} />,
              i,
              undefined,
              <div className={a.editHint}>{b.source.ref}</div>,
            )}
          </div>,
        );
        break;
      case "bullets":
        out.push(
          <ul key={i}>
            {b.items.map((it, j) => (
              <li key={j}>
                {row(j, <textarea rows={1} className={cls} value={it} onChange={(e) => update(i, e.target.value, j)} />, i, j)}
              </li>
            ))}
          </ul>,
        );
        break;
      case "image":
        out.push(
          <figure key={i} className={s.figure}>
            {b.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={b.imageUrl} alt={b.caption ?? ""} />
            ) : null}
            {b.caption ? <figcaption>{b.caption}</figcaption> : null}
          </figure>,
        );
        break;
      case "quizRef":
        out.push(
          b.question ? (
            <p key={i} className={a.editFixed}>
              {b.question.questionText} <span className={s.trapLead}>{b.question.correctAnswer ? "Vero." : "Falso."}</span>
            </p>
          ) : null,
        );
        break;
    }
  });
  flushSigns("end");
  return <div className={cx(s.article, a.editArticle)}>{out}</div>;
}

// ── Confronta ────────────────────────────────────────────────────────────────

function CompareSheet({
  open,
  mine,
  original,
  onClose,
  onKeep,
  onUseNew,
  busy,
  error,
}: {
  open: boolean;
  mine: TheoryBlock[];
  original: TheoryBlock[];
  busy: "keep" | "use" | null;
  error: string | null;
  onClose: () => void;
  onKeep: () => void;
  onUseNew: () => void;
}) {
  const [side, setSide] = useState<"mine" | "new">("mine");
  const rows = original
    .map((b, i) => ({ type: b.type, mine: mine[i] ? blockText(mine[i]) : null, orig: blockText(b) }))
    .filter((r) => r.orig !== null || r.mine !== null);
  const changes = rows.filter((r) => r.mine !== r.orig).length;

  const col = (which: "mine" | "new") => (
    <div data-hidden={side !== which ? "true" : "false"}>
      <div className={a.cmpHead}>{which === "mine" ? "La tua versione" : "Nuovo originale di Reglo"}</div>
      <div className={a.cmpBody}>
        {rows.map((r, i) => {
          const same = r.mine === r.orig;
          const pieces = same ? null : wordDiff(r.mine ?? "", r.orig ?? "");
          const content = same
            ? which === "mine"
              ? r.mine
              : r.orig
            : pieces!
                .filter((p) => p.k === "same" || (which === "mine" ? p.k === "del" : p.k === "ins"))
                .map((p, j) =>
                  p.k === "same" ? (
                    <span key={j}>{p.t}</span>
                  ) : (
                    <span key={j} className={which === "mine" ? a.del : a.ins}>
                      {p.t}
                    </span>
                  ),
                );
          const Tag = r.type === "heading" ? "h3" : "p";
          return (
            <Tag key={i} className={same ? a.cmpSame : undefined}>
              {content}
            </Tag>
          );
        })}
      </div>
    </div>
  );

  return (
    <Sheet open={open} onClose={onClose} label="Confronta" wide>
      <h2 className={s.title}>Reglo ha aggiornato questa lezione</h2>
      <p className={s.callout} style={{ marginTop: 8 }}>
        {changes === 1 ? "Cambia un punto" : `Cambiano ${changes} punti`}: in verde ciò che porta il nuovo originale,
        barrato ciò che hai scritto tu e che lì non c&apos;è.
      </p>
      <div className={a.cmpSeg}>
        <Segmented
          label="Versione"
          value={side}
          onChange={setSide}
          options={[
            { value: "mine", label: "La tua" },
            { value: "new", label: "Nuovo originale" },
          ]}
        />
      </div>
      <div className={a.cmpCols}>
        {col("mine")}
        {col("new")}
      </div>
      {error ? (
        <p className={a.editError} role="alert" style={{ marginTop: 16 }}>
          {error}
        </p>
      ) : null}
      <div className={a.cmpFoot}>
        <Button variant="secondary" busy={busy === "keep"} disabled={busy === "use"} onClick={onKeep}>
          Tieni la mia
        </Button>
        <Button busy={busy === "use"} disabled={busy === "keep"} onClick={onUseNew}>
          Usa il nuovo originale
        </Button>
      </div>
    </Sheet>
  );
}

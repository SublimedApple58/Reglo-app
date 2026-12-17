"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import type { SlideBlock } from "@/lib/aula/slides";
import { createAulaDeck, saveAulaDeck } from "@/lib/actions/aula-decks.actions";
import { deleteAulaLesson, resolveAulaImageUrl, uploadAulaImage } from "@/lib/actions/aula.actions";
import { aulaErrorMessage } from "@/components/pages/Aula/aula-errors";
import { Button, IconChevron, Row, Sheet, cascade, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import { AulaBack, AulaShell, MoreMenu, useAulaBase } from "./Shell";
import { SlideView, type SlideAssets } from "./SlideView";
import { DeckQuestionSheet, DeckQuizSheet } from "./DeckSheets";
import { downscaleImage } from "./downscale";
import a from "./aula.module.css";

export type DeckRow = { id: string; title: string; chapter: string | null; updated: string };
export type DeckChapter = { chapterNumber: number; description: string };

/** Le tue presentazioni: elenco. `preview` = anteprima, nessuna scrittura. */
export function AulaDecks({
  school,
  decks,
  vista,
  preview,
}: {
  school: string;
  decks: DeckRow[];
  vista?: string;
  preview?: boolean;
}) {
  const BASE = useAulaBase();
  const router = useRouter();
  const [del, setDel] = useState<DeckRow | null>(vista === "elimina" ? (decks[0] ?? null) : null);
  const [busy, setBusy] = useState<"new" | "del" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    if (preview) return;
    setBusy("new");
    setError(null);
    const res = await createAulaDeck();
    if (!res.success) {
      setBusy(null);
      setError(aulaErrorMessage(res.message, res.message ?? "Non è stato possibile crearla. Riprova."));
      return;
    }
    router.push(`${BASE}/presentazioni/${res.data.id}`);
  };
  const remove = async () => {
    if (!del) return;
    if (preview) return setDel(null);
    setBusy("del");
    const res = await deleteAulaLesson(del.id);
    setBusy(null);
    if (!res.success) {
      setError(aulaErrorMessage(res.message, "Non è stato possibile eliminarla. Riprova."));
      setDel(null);
      return;
    }
    setDel(null);
    router.refresh();
  };

  return (
    <AulaShell school={school}>
      <div className={s.screenHead} style={{ paddingTop: 32, paddingBottom: 8 }}>
        <AulaBack onClick={() => router.push(BASE)} />
        <h1 className={cx(s.largeTitle, s.enter)} style={{ ...cascade(0), marginTop: 20 }}>
          Le tue presentazioni
        </h1>
        <p className={cx(s.callout, s.enter)} style={{ ...cascade(0), marginTop: 8 }}>
          Slide, foto e domande scelte da te, per ciò che non è nelle lezioni di Reglo.
        </p>
        <div className={cx(a.actions, s.enter)} style={cascade(1)}>
          <Button busy={busy === "new"} onClick={() => void create()}>
            Nuova presentazione
          </Button>
        </div>
        {error ? (
          <p className={a.formNote} role="alert" style={{ color: "var(--danger)", marginTop: 16 }}>
            {error}
          </p>
        ) : null}
      </div>
      <main className={s.screen} style={{ paddingTop: 28, paddingBottom: 72 }}>
        {decks.length === 0 ? (
          <p className={cx(s.callout, s.fade)}>
            Non hai ancora presentazioni. Creane una nuova, o da un argomento scegli «Duplica come presentazione tua».
          </p>
        ) : (
          <div className={cx(s.rows, s.rows1, s.fade)}>
            {decks.map((d) => (
              <div key={d.id} className={a.deckRow}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Row text={d.title} value={d.updated} onClick={() => router.push(`${BASE}/presentazioni/${d.id}`)} />
                </div>
                <MoreMenu
                  right
                  items={[
                    { label: "Presenta", onClick: () => router.push(`${BASE}/presentazioni/${d.id}/presenta`) },
                    { label: "Elimina", onClick: () => setDel(d) },
                  ]}
                />
              </div>
            ))}
          </div>
        )}
      </main>
      <Sheet open={del !== null} onClose={() => setDel(null)} label="Elimina presentazione">
        <h2 className={s.title}>Eliminare «{del?.title}»?</h2>
        <p className={s.callout} style={{ marginTop: 12 }}>
          La presentazione e le sue foto si cancellano. Le lezioni di Reglo non cambiano.
        </p>
        <div className={a.dialogBtns}>
          <Button busy={busy === "del"} onClick={() => void remove()}>
            Elimina
          </Button>
          <Button variant="outline" onClick={() => setDel(null)}>
            Annulla
          </Button>
        </div>
      </Sheet>
    </AulaShell>
  );
}

const ic = (d: string) => (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
const UP = "M12 19V5M5 12l7-7 7 7";
const DOWN = "M12 5v14M19 12l-7 7-7-7";
const BIN = "M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14";

const swap = <T,>(arr: T[], i: number, j: number) => {
  const n = [...arr];
  [n[i], n[j]] = [n[j], n[i]];
  return n;
};

/** Editor di una presentazione tua: rail, slide come appare proiettata, blocchi in fila. */
export function AulaDeckEditor({
  id,
  name,
  chapter: initialChapter,
  chapters,
  slides: initial,
  assets: initialAssets,
  vista,
  preview,
}: {
  id: string;
  name: string;
  chapter: DeckChapter | null;
  chapters: DeckChapter[];
  slides: SlideBlock[][];
  assets: SlideAssets;
  vista?: string;
  preview?: boolean;
}) {
  const BASE = useAulaBase();
  const router = useRouter();
  const [slides, setSlides] = useState<SlideBlock[][]>(initial.length ? initial : [[{ type: "heading", text: name }]]);
  const [assets, setAssets] = useState(initialAssets);
  const [cur, setCur] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const [title, setTitle] = useState(name);
  const [chapter, setChapter] = useState(initialChapter);
  const [dirty, setDirty] = useState(vista === "cambiata");
  const [pickChapter, setPickChapter] = useState(vista === "argomento");
  const [busy, setBusy] = useState<"save" | "present" | "photo" | "delete" | "quiz" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [questionSheet, setQuestionSheet] = useState(false);
  const [quizSheet, setQuizSheet] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const blocks = slides[cur] ?? [];
  const quizSlide = blocks.some((b) => b.type === "quizRef");
  const questionCount = useMemo(
    () => new Set(slides.flatMap((sl) => sl.flatMap((b) => (b.type === "quizRef" ? [b.questionId] : [])))).size,
    [slides],
  );

  // Uscire dalla pagina con modifiche non salvate: avviso del browser (ricarica, chiusura).
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [dirty]);

  const change = (next: SlideBlock[][]) => {
    setSlides(next);
    setDirty(true);
  };
  const setBlocks = (next: SlideBlock[]) => change(slides.map((x, i) => (i === cur ? next : x)));
  const add = (b: SlideBlock) => {
    setBlocks([...blocks, b]);
    setSel(blocks.length);
  };
  const goSlide = (i: number) => {
    setCur(i);
    setSel(null);
  };

  const save = async (): Promise<boolean> => {
    if (preview) {
      setDirty(false);
      return true;
    }
    setError(null);
    const res = await saveAulaDeck({ id, title: title.trim(), chapterNumber: chapter?.chapterNumber ?? null, slides });
    if (!res.success) {
      setError(aulaErrorMessage(res.message, res.message ?? "Non è stato salvato. Riprova."));
      return false;
    }
    setDirty(false);
    return true;
  };
  const run = async (what: NonNullable<typeof busy>, fn: () => Promise<void>) => {
    setBusy(what);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };

  const onPhoto = (f: File | undefined) => {
    if (!f) return;
    void run("photo", async () => {
      setError(null);
      try {
        const img = await downscaleImage(f);
        if (Math.ceil((img.base64.length * 3) / 4) > 3.5 * 1024 * 1024) {
          setError("La foto è troppo grande anche dopo averla ridotta: usane una più leggera.");
          return;
        }
        const res = await uploadAulaImage(img);
        if (!res.success || !res.data) {
          setError(aulaErrorMessage(res.message, "La foto non è stata caricata. Riprova."));
          return;
        }
        const r2Key = res.data.r2Key;
        const url = await resolveAulaImageUrl(r2Key);
        setAssets((x) => ({ ...x, images: { ...x.images, [r2Key]: url } }));
        add({ type: "image", r2Key });
      } catch {
        setError("Questo file non sembra una foto. Scegline un'altra.");
      }
    });
  };

  return (
    <div className={s.root}>
      <header className={a.edTop}>
        <AulaBack onClick={() => (dirty ? setLeaving(true) : router.push(`${BASE}/presentazioni`))} />
        <div className={a.edName}>
          <input
            className={a.edNameInput}
            value={title}
            maxLength={200}
            aria-label="Nome della presentazione"
            onChange={(e) => {
              setTitle(e.target.value);
              setDirty(true);
            }}
          />
          <button type="button" className={a.edChapter} onClick={() => setPickChapter(true)}>
            {chapter?.description ?? "Scegli l'argomento"}
            <IconChevron />
          </button>
        </div>
        <span className={a.edPresentLabel}>
          <Button
            variant="outline"
            size="small"
            busy={busy === "present"}
            onClick={() =>
              void run("present", async () => {
                if (dirty && !(await save())) return;
                router.push(`${BASE}/presentazioni/${id}/presenta`);
              })
            }
          >
            Presenta
          </Button>
        </span>
        <MoreMenu
          right
          items={[
            // Senza domande nelle slide e senza argomento il quiz non avrebbe da dove partire: non si propone.
            ...(questionCount || chapter ? [{
              label: "Quiz in classe",
              sub: questionCount === 1 ? "La domanda scelta nelle slide" : questionCount ? `Le ${questionCount} domande scelte nelle slide` : "Domande a caso dall'argomento",
              onClick: () =>
                void run("quiz", async () => {
                  if (dirty && !(await save())) return;
                  setQuizSheet(true);
                }),
            }] : []),
            { label: "Elimina presentazione", onClick: () => setAskDelete(true) },
          ]}
        />
        <Button size="small" disabled={!dirty || !title.trim()} busy={busy === "save"} onClick={() => void run("save", async () => void (await save()))}>
          Salva
        </Button>
      </header>

      <div className={a.edBody}>
        <nav className={a.rail} aria-label="Slide">
          {slides.map((x, i) => (
            <button key={i} type="button" className={cx(a.railItem, i === cur && a.railOn)} onClick={() => goSlide(i)}>
              <span className={s.num}>{i + 1}</span>
              <span className={a.railThumb}>
                <SlideView slide={{ kind: "blocks", blocks: x }} assets={assets} animate={false} />
              </span>
            </button>
          ))}
          <button
            type="button"
            className={a.railAdd}
            onClick={() => {
              change([...slides.slice(0, cur + 1), [{ type: "heading", text: "Nuova slide" }], ...slides.slice(cur + 1)]);
              setCur(cur + 1);
              setSel(0);
            }}
          >
            + Slide
          </button>
        </nav>

        <section className={a.edCenter}>
          {error ? (
            <p className={a.edError} role="alert">
              {error}
            </p>
          ) : null}
          <div className={a.edStage}>
            {quizSlide ? (
              <SlideView slide={{ kind: "blocks", blocks }} assets={assets} animate={false} />
            ) : (
              <div className={a.slide} style={{ animation: "none" }}>
                {blocks.length === 0 ? <p className={a.edEmpty}>Slide vuota: aggiungi un testo, un elenco o una foto.</p> : null}
                {blocks.map((b, i) => (
                  <div
                    key={i}
                    className={cx(a.edBlock, sel === i && a.edBlockOn)}
                    style={{
                      marginTop: i === 0 ? 0 : b.type === "image" ? "4cqh" : "3.6cqh",
                      flex: b.type === "image" ? 1 : undefined,
                      minHeight: 0,
                      display: b.type === "image" ? "flex" : undefined,
                    }}
                    onClick={() => setSel(i)}
                  >
                    {sel === i ? (
                      <div className={a.edTools}>
                        <button type="button" aria-label="Sposta su" disabled={i === 0} onClick={(e) => { e.stopPropagation(); setBlocks(swap(blocks, i, i - 1)); setSel(i - 1); }}>
                          {ic(UP)}
                        </button>
                        <button type="button" aria-label="Sposta giù" disabled={i === blocks.length - 1} onClick={(e) => { e.stopPropagation(); setBlocks(swap(blocks, i, i + 1)); setSel(i + 1); }}>
                          {ic(DOWN)}
                        </button>
                        <button type="button" aria-label="Elimina" onClick={(e) => { e.stopPropagation(); setBlocks(blocks.filter((_, j) => j !== i)); setSel(null); }}>
                          {ic(BIN)}
                        </button>
                      </div>
                    ) : null}
                    <EditBlock b={b} assets={assets} onChange={(nb) => setBlocks(blocks.map((x, j) => (j === i ? nb : x)))} />
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className={a.edAdd}>
            {!quizSlide ? (
              <>
                <span className={a.edAddLabel}>Aggiungi</span>
                {!blocks.some((b) => b.type === "heading") ? (
                  <Button variant="secondary" size="small" onClick={() => add({ type: "heading", text: "Titolo" })}>
                    Titolo
                  </Button>
                ) : null}
                <Button variant="secondary" size="small" onClick={() => add({ type: "text", text: "Nuovo testo" })}>
                  Testo
                </Button>
                <Button variant="secondary" size="small" onClick={() => add({ type: "bullets", items: ["Primo punto"] })}>
                  Elenco
                </Button>
                <Button variant="secondary" size="small" busy={busy === "photo"} onClick={() => file.current?.click()}>
                  Foto
                </Button>
              </>
            ) : null}
            <Button variant="secondary" size="small" onClick={() => setQuestionSheet(true)}>
              Domanda
            </Button>
            <span className={a.edSlideTools}>
              <span className={a.edAddLabel}>Slide</span>
              <button type="button" className={a.edIcon} aria-label="Sposta la slide su" disabled={cur === 0} onClick={() => { change(swap(slides, cur, cur - 1)); setCur(cur - 1); }}>
                {ic(UP)}
              </button>
              <button type="button" className={a.edIcon} aria-label="Sposta la slide giù" disabled={cur === slides.length - 1} onClick={() => { change(swap(slides, cur, cur + 1)); setCur(cur + 1); }}>
                {ic(DOWN)}
              </button>
              <button
                type="button"
                className={a.edIcon}
                aria-label="Elimina la slide"
                disabled={slides.length === 1}
                onClick={() => {
                  change(slides.filter((_, j) => j !== cur));
                  goSlide(Math.max(0, cur - 1));
                }}
              >
                {ic(BIN)}
              </button>
            </span>
            <input
              ref={file}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                onPhoto(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        </section>
      </div>

      <Sheet open={pickChapter} onClose={() => setPickChapter(false)} label="Argomento">
        <h2 className={s.title}>Argomento</h2>
        <p className={s.callout} style={{ marginTop: 8 }}>
          Serve per trovarla e per le domande del quiz in classe.
        </p>
        <div className={cx(s.rows, s.rows1)} style={{ marginTop: 16 }}>
          <Row
            text="Nessun argomento"
            value={chapter === null ? "Scelto" : undefined}
            valueInk
            onClick={() => {
              if (chapter !== null) setDirty(true);
              setChapter(null);
              setPickChapter(false);
            }}
          />
          {chapters.map((c) => (
            <Row
              key={c.chapterNumber}
              n={c.chapterNumber}
              icon={quizChapterIconSrc(c.chapterNumber)}
              text={c.description}
              value={c.chapterNumber === chapter?.chapterNumber ? "Scelto" : undefined}
              valueInk
              onClick={() => {
                if (c.chapterNumber !== chapter?.chapterNumber) setDirty(true);
                setChapter(c);
                setPickChapter(false);
              }}
            />
          ))}
        </div>
      </Sheet>

      <DeckQuestionSheet
        open={questionSheet}
        onClose={() => setQuestionSheet(false)}
        chapter={chapter}
        chapters={chapters}
        onPick={(questionId, info) => {
          setAssets((x) => ({ ...x, questions: { ...x.questions, [questionId]: info } }));
          // La domanda è una slide a sé, subito dopo quella aperta.
          change([...slides.slice(0, cur + 1), [{ type: "quizRef", questionId }], ...slides.slice(cur + 1)]);
          goSlide(cur + 1);
          setQuestionSheet(false);
        }}
      />

      <DeckQuizSheet
        open={quizSheet}
        onClose={() => setQuizSheet(false)}
        deck={{ id, title, questionCount, chapterTitle: chapter?.description ?? null }}
      />

      <Sheet open={leaving} onClose={() => setLeaving(false)} label="Esci senza salvare">
        <h2 className={s.title}>Uscire senza salvare?</h2>
        <p className={s.callout} style={{ marginTop: 12 }}>
          Le modifiche che non hai salvato si perdono.
        </p>
        <div className={a.dialogBtns}>
          <Button onClick={() => router.push(`${BASE}/presentazioni`)}>Esci senza salvare</Button>
          <Button variant="outline" onClick={() => setLeaving(false)}>
            Resta
          </Button>
        </div>
      </Sheet>

      <Sheet open={askDelete} onClose={() => setAskDelete(false)} label="Elimina presentazione">
        <h2 className={s.title}>Eliminare «{title}»?</h2>
        <p className={s.callout} style={{ marginTop: 12 }}>
          La presentazione e le sue foto si cancellano. Le lezioni di Reglo non cambiano.
        </p>
        <div className={a.dialogBtns}>
          <Button
            busy={busy === "delete"}
            onClick={() =>
              void run("delete", async () => {
                if (!preview) {
                  const res = await deleteAulaLesson(id);
                  if (!res.success) {
                    setAskDelete(false);
                    setError(aulaErrorMessage(res.message, "Non è stato possibile eliminarla. Riprova."));
                    return;
                  }
                }
                router.push(`${BASE}/presentazioni`);
              })
            }
          >
            Elimina
          </Button>
          <Button variant="outline" onClick={() => setAskDelete(false)}>
            Annulla
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

function EditBlock({ b, assets, onChange }: { b: SlideBlock; assets: SlideAssets; onChange: (b: SlideBlock) => void }) {
  switch (b.type) {
    case "heading":
      return <textarea rows={1} className={cx(a.edField, a.edH)} value={b.text} aria-label="Titolo" onChange={(e) => onChange({ ...b, text: e.target.value })} />;
    case "text":
      return (
        <div className={a.edT}>
          <textarea rows={1} className={a.edField} value={b.text} aria-label="Testo" onChange={(e) => onChange({ ...b, text: e.target.value })} />
          {b.note ? <span className={a.slideNote}>{b.note}</span> : null}
        </div>
      );
    case "bullets":
      return (
        <ul className={a.slideBullets} style={{ margin: 0 }}>
          {b.items.map((it, j) => (
            <li key={j}>
              <textarea
                rows={1}
                className={a.edField}
                value={it}
                aria-label={`Punto ${j + 1}`}
                onChange={(e) => onChange({ ...b, items: b.items.map((x, k) => (k === j ? e.target.value : x)) })}
                onKeyDown={(e) => {
                  // Invio = punto nuovo sotto; cancella su un punto vuoto = lo toglie.
                  if (e.key === "Enter" && !e.shiftKey && b.items.length < 20) {
                    e.preventDefault();
                    onChange({ ...b, items: [...b.items.slice(0, j + 1), "", ...b.items.slice(j + 1)] });
                  } else if (e.key === "Backspace" && it === "" && b.items.length > 1) {
                    e.preventDefault();
                    onChange({ ...b, items: b.items.filter((_, k) => k !== j) });
                  }
                }}
              />
            </li>
          ))}
        </ul>
      );
    case "image":
      return (
        <figure className={a.slideImg} style={{ maxWidth: "40cqw" }}>
          <div>
            {assets.images[b.r2Key] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={assets.images[b.r2Key]!} alt="" />
            ) : null}
          </div>
          <figcaption>
            <textarea
              rows={1}
              className={cx(a.edField, a.edCaption)}
              value={b.caption ?? ""}
              maxLength={300}
              placeholder="Didascalia"
              aria-label="Didascalia"
              onChange={(e) => onChange({ ...b, caption: e.target.value || undefined })}
            />
          </figcaption>
        </figure>
      );
    case "quizRef":
      return <p className={a.slideQText}>{assets.questions[b.questionId]?.questionText ?? "Domanda"}</p>;
  }
}

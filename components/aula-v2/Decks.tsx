"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { quizChapterIconSrc } from "@/lib/autoscuole/quiz-chapter-icons";
import type { SlideBlock } from "@/lib/aula/slides";
import { Button, IconBack, IconButton, IconChevron, Row, Sheet, cascade, cx } from "@/components/sala-quiz/ui";
import s from "@/components/sala-quiz/sala.module.css";
import { AulaShell, BASE, MoreMenu } from "./Shell";
import { SlideView, type LiveSlide, type SlideAssets } from "./SlideView";
import a from "./aula.module.css";

export type DeckRow = { id: string; title: string; chapter: string | null; updated: string };

/** Le tue presentazioni: elenco. */
export function AulaDecks({ school, decks, vista }: { school: string; decks: DeckRow[]; vista?: string }) {
  const router = useRouter();
  const [del, setDel] = useState<DeckRow | null>(vista === "elimina" ? (decks[0] ?? null) : null);
  return (
    <AulaShell school={school}>
      <div className={s.screenHead} style={{ paddingTop: 32, paddingBottom: 8 }}>
        <IconButton label="Indietro" onClick={() => router.push(BASE)}>
          <IconBack />
        </IconButton>
        <h1 className={cx(s.largeTitle, s.enter)} style={{ ...cascade(0), marginTop: 20 }}>
          Le tue presentazioni
        </h1>
        <p className={cx(s.callout, s.enter)} style={{ ...cascade(0), marginTop: 8 }}>
          Slide, foto e domande scelte da te, per ciò che non è nelle lezioni di Reglo.
        </p>
        <div className={cx(a.actions, s.enter)} style={cascade(1)}>
          <Button onClick={() => router.push(`${BASE}/presentazioni/editor?nome=Nuova%20presentazione&vuota=1`)}>
            Nuova presentazione
          </Button>
        </div>
      </div>
      <main className={s.screen} style={{ paddingTop: 28, paddingBottom: 72 }}>
        <div className={cx(s.rows, s.rows1, s.fade)}>
          {decks.map((d) => (
            <div key={d.id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Row
                  text={d.title}
                  value={d.updated}
                  onClick={() => router.push(`${BASE}/presentazioni/editor?nome=${encodeURIComponent(d.title)}`)}
                />
              </div>
              <MoreMenu
                right
                items={[
                  { label: "Presenta", onClick: () => router.push(`${BASE}/presenta/14`) },
                  { label: "Elimina", onClick: () => setDel(d) },
                ]}
              />
            </div>
          ))}
        </div>
      </main>
      <Sheet open={del !== null} onClose={() => setDel(null)} label="Elimina presentazione">
        <h2 className={s.title}>Eliminare «{del?.title}»?</h2>
        <p className={s.callout} style={{ marginTop: 12 }}>
          La presentazione e le sue foto si cancellano. Le lezioni di Reglo non cambiano.
        </p>
        <div className={a.dialogBtns}>
          <Button onClick={() => setDel(null)}>Elimina</Button>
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

/** Editor di una presentazione tua: rail, slide come appare proiettata, blocchi in fila. */
export function AulaDeckEditor({
  name,
  chapter,
  slides: initial,
  assets,
  vista,
}: {
  name: string;
  chapter: { chapterNumber: number; description: string };
  slides: LiveSlide[];
  assets: SlideAssets;
  vista?: string;
}) {
  const router = useRouter();
  const [slides, setSlides] = useState(initial);
  const [cur, setCur] = useState(Math.min(2, slides.length - 1));
  const [sel, setSel] = useState<number | null>(vista === "pulito" ? null : 1);
  const [title, setTitle] = useState(name);
  const [dirty, setDirty] = useState(vista === "cambiata");
  const [pickChapter, setPickChapter] = useState(vista === "argomento");
  const slide = slides[cur];
  const blocks = slide?.kind === "blocks" ? slide.blocks : [];

  const setBlocks = (next: SlideBlock[]) => {
    setSlides(slides.map((x, i) => (i === cur ? { kind: "blocks", blocks: next } : x)));
    setDirty(true);
  };
  const add = (b: SlideBlock) => {
    setBlocks([...blocks, b]);
    setSel(blocks.length);
  };

  return (
    <div className={s.root}>
      <header className={a.edTop}>
        <IconButton label="Indietro" onClick={() => router.push(`${BASE}/presentazioni`)}>
          <IconBack />
        </IconButton>
        <div className={a.edName}>
          <input
            className={a.edNameInput}
            value={title}
            aria-label="Nome della presentazione"
            onChange={(e) => {
              setTitle(e.target.value);
              setDirty(true);
            }}
          />
          <button type="button" className={a.edChapter} onClick={() => setPickChapter(true)}>
            {chapter.description}
            <IconChevron />
          </button>
        </div>
        <span className={a.edPresentLabel}>
          <Button variant="outline" size="small" onClick={() => router.push(`${BASE}/presenta/${chapter.chapterNumber}`)}>
            Presenta
          </Button>
        </span>
        <Button size="small" disabled={!dirty} onClick={() => setDirty(false)}>
          Salva
        </Button>
      </header>

      <div className={a.edBody}>
        <nav className={a.rail} aria-label="Slide">
          {slides.map((x, i) => (
            <button
              key={i}
              type="button"
              className={cx(a.railItem, i === cur && a.railOn)}
              onClick={() => {
                setCur(i);
                setSel(null);
              }}
            >
              <span className={s.num}>{i + 1}</span>
              <span className={a.railThumb}>
                <SlideView slide={x} assets={assets} animate={false} />
              </span>
            </button>
          ))}
          <button
            type="button"
            className={a.railAdd}
            onClick={() => {
              setSlides([...slides, { kind: "blocks", blocks: [{ type: "heading", text: "Nuova slide" }] }]);
              setCur(slides.length);
              setSel(0);
              setDirty(true);
            }}
          >
            + Slide
          </button>
        </nav>

        <section className={a.edCenter}>
          <div className={a.edStage}>
            {slide && slide.kind !== "blocks" ? (
              <SlideView slide={slide} assets={assets} animate={false} />
            ) : (
              <div className={a.slide} style={{ animation: "none" }}>
                {blocks.map((b, i) => (
                  <div
                    key={i}
                    className={cx(a.edBlock, sel === i && a.edBlockOn)}
                    style={{ marginTop: i === 0 ? 0 : b.type === "image" ? "4cqh" : "3.6cqh", flex: b.type === "image" ? 1 : undefined, minHeight: 0, display: b.type === "image" ? "flex" : undefined }}
                    onClick={() => setSel(i)}
                  >
                    {sel === i ? (
                      <div className={a.edTools}>
                        <button type="button" aria-label="Sposta su" disabled={i === 0} onClick={() => {
                          const n = [...blocks];
                          [n[i - 1], n[i]] = [n[i], n[i - 1]];
                          setBlocks(n);
                          setSel(i - 1);
                        }}>
                          {ic("M12 19V5M5 12l7-7 7 7")}
                        </button>
                        <button type="button" aria-label="Sposta giù" disabled={i === blocks.length - 1} onClick={() => {
                          const n = [...blocks];
                          [n[i + 1], n[i]] = [n[i], n[i + 1]];
                          setBlocks(n);
                          setSel(i + 1);
                        }}>
                          {ic("M12 5v14M19 12l-7 7-7-7")}
                        </button>
                        <button type="button" aria-label="Elimina" onClick={() => {
                          setBlocks(blocks.filter((_, j) => j !== i));
                          setSel(null);
                        }}>
                          {ic("M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14")}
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
            <span className={a.edAddLabel}>Aggiungi</span>
            <Button variant="secondary" size="small" onClick={() => add({ type: "text", text: "Nuovo testo" })}>
              Testo
            </Button>
            <Button variant="secondary" size="small" onClick={() => add({ type: "bullets", items: ["Primo punto"] })}>
              Elenco
            </Button>
            <Button variant="secondary" size="small" onClick={() => undefined}>
              Foto
            </Button>
            <Button variant="secondary" size="small" onClick={() => undefined}>
              Domanda
            </Button>
          </div>
        </section>
      </div>

      <Sheet open={pickChapter} onClose={() => setPickChapter(false)} label="Argomento">
        <h2 className={s.title}>Argomento</h2>
        <p className={s.callout} style={{ marginTop: 8 }}>
          Serve per trovarla e per le domande del quiz in classe.
        </p>
        <div className={cx(s.rows, s.rows1)} style={{ marginTop: 16 }}>
          {[2, 11, 14].map((n) => (
            <Row
              key={n}
              n={n}
              icon={quizChapterIconSrc(n)}
              text={n === 2 ? "Segnali di pericolo" : n === 11 ? "Limiti di velocità" : chapter.description}
              value={n === chapter.chapterNumber ? "Scelto" : undefined}
              valueInk
              onClick={() => setPickChapter(false)}
            />
          ))}
        </div>
      </Sheet>
    </div>
  );
}

function EditBlock({ b, assets, onChange }: { b: SlideBlock; assets: SlideAssets; onChange: (b: SlideBlock) => void }) {
  switch (b.type) {
    case "heading":
      return <textarea rows={1} className={cx(a.edField, a.edH)} value={b.text} onChange={(e) => onChange({ ...b, text: e.target.value })} />;
    case "text":
      return (
        <div className={a.edT}>
          <textarea rows={1} className={a.edField} value={b.text} onChange={(e) => onChange({ ...b, text: e.target.value })} />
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
                onChange={(e) => onChange({ ...b, items: b.items.map((x, k) => (k === j ? e.target.value : x)) })}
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
          {b.caption ? <figcaption>{b.caption}</figcaption> : null}
        </figure>
      );
    case "quizRef": {
      const q = assets.questions[b.questionId];
      return <p className={a.slideQText}>{q?.questionText ?? "Domanda"}</p>;
    }
  }
}

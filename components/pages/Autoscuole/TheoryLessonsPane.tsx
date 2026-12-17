"use client";

import React from "react";
import { IconChevronLeft, IconChevronRight, IconPlus, IconTrash } from "@tabler/icons-react";
import {
  getTheoryLessonEditor,
  getTheoryLessons,
  keepTheoryLessonCopy,
  restoreTheoryLessonOriginal,
  saveTheoryLessonCopy,
} from "@/lib/actions/quiz-theory-settings.actions";
import type { TheoryBlock as StoredBlock } from "@/lib/autoscuole/quiz-theory-blocks";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DragSegmented } from "@/components/ui/drag-segmented";
import { useFeedbackToast } from "@/components/ui/feedback-toast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { LessonBody } from "@/components/sala-quiz/Theory";
import type { TheoryBlock as ViewBlock, TheoryPage } from "@/components/sala-quiz/api";
import sala from "@/components/sala-quiz/sala.module.css";
import { cn } from "@/lib/utils";

/**
 * Impostazioni › Lezioni di teoria (REG-978 fase 9): il titolare riscrive i
 * temi con le parole dell'autoscuola. La sua versione la leggono tutti i suoi
 * allievi, in sala quiz e nell'app. Vedi docs/features/quiz-theory.md.
 */

type Lessons = Extract<Awaited<ReturnType<typeof getTheoryLessons>>, { success: true }>["data"];
type Editor = Extract<Awaited<ReturnType<typeof getTheoryLessonEditor>>, { success: true }>["data"];
type EditBlock = StoredBlock & { key: string };

const LIMITS = { heading: 120, text: 400, item: 300, items: 5, blocks: 40 };

let keySeq = 0;
const withKeys = (blocks: StoredBlock[]): EditBlock[] => blocks.map((b) => ({ ...b, key: `b${++keySeq}` }));
const strip = (blocks: EditBlock[]): StoredBlock[] =>
  blocks.map(({ key: _key, ...b }) => b as StoredBlock);

function itDay(iso: string | null) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "long" }).format(
    new Date(iso),
  );
}

/** Ciò che resta dopo il salvataggio: almeno un blocco con del testo o un'immagine. */
function hasContent(blocks: EditBlock[]) {
  return blocks.some((b) => {
    switch (b.type) {
      case "heading":
      case "text":
      case "rule":
      case "quizTrap":
        return b.text.trim().length > 0;
      case "bullets":
        return b.items.some((x) => x.trim().length > 0);
      default:
        return true;
    }
  });
}

function toPage(editor: Editor, blocks: StoredBlock[]): TheoryPage {
  const view: ViewBlock[] = blocks.flatMap((b): ViewBlock[] => {
    if (b.type === "image" || b.type === "sign") return [{ ...b, imageUrl: editor.imageUrls[b.r2Key] ?? null }];
    if (b.type === "quizRef") {
      const q = editor.questions[b.questionId];
      return [
        {
          type: "quizRef",
          questionId: b.questionId,
          question: q ? { id: b.questionId, questionText: q.questionText, imageUrl: null, correctAnswer: q.correctAnswer } : null,
        },
      ];
    }
    if (b.type === "bullets") {
      const items = b.items.filter((x) => x.trim());
      return items.length ? [{ ...b, items }] : [];
    }
    return b.text.trim() ? [b] : [];
  });
  return {
    id: editor.topic.id,
    slug: editor.topic.slug,
    title: editor.topic.title,
    variant: "company",
    baseChanged: false,
    updatedAt: null,
    blocks: view,
    sources: editor.sources,
  };
}

export function TheoryLessonsPane() {
  const [lessons, setLessons] = React.useState<Lessons | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [openId, setOpenId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    const res = await getTheoryLessons();
    if (res.success) {
      setLessons(res.data);
      setError(null);
    } else setError(res.message ?? "Impossibile caricare le lezioni.");
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (openId) {
    return (
      <LessonEditor
        key={openId}
        topicId={openId}
        onClose={() => {
          setOpenId(null);
          void load();
        }}
      />
    );
  }

  return (
    <div className="-mt-7 animate-in fade-in duration-200" data-testid="theory-lessons-pane">
      <p className="max-w-[680px] text-[15px] leading-[1.5] text-[#6a6a6a]">
        Le lezioni che i tuoi allievi leggono in sala quiz e nell&apos;app. Puoi riscriverle con le tue parole: la
        tua versione vale per tutti i tuoi allievi.
      </p>

      {error ? <p className="mt-[30px] text-[15px] text-[#6a6a6a]">{error}</p> : null}

      {!lessons && !error
        ? [5, 3].map((rows, i) => (
            <div key={i}>
              <Skeleton className="mt-[30px] h-5 w-48" />
              <div className="mt-3.5 rounded-[18px] border border-[#ebebeb]">
                {Array.from({ length: rows }).map((_, j) => (
                  <div key={j} className={cn("flex min-h-16 flex-col justify-center gap-2 px-[18px]", j > 0 && "border-t border-[#f0f0f0]")}>
                    <Skeleton className={cn("h-4", j % 2 ? "w-1/2" : "w-2/3")} />
                    <Skeleton className="h-3 w-28" />
                  </div>
                ))}
              </div>
            </div>
          ))
        : null}

      {lessons?.length === 0 ? (
        <p className="mt-[30px] text-[15px] text-[#6a6a6a]">Le lezioni non sono ancora pronte.</p>
      ) : null}

      {lessons?.map((chapter) => (
        <section key={chapter.chapterNumber}>
          <div className="mt-[30px] text-base font-semibold text-[#222222]">{chapter.description}</div>
          <div className="mt-3.5 overflow-hidden rounded-[18px] border border-[#ebebeb]">
            {chapter.topics.map((t, index) => (
              <button
                key={t.id}
                type="button"
                data-testid="theory-lesson-row"
                onClick={() => setOpenId(t.id)}
                className={cn(
                  "flex min-h-16 w-full items-center gap-3.5 px-[18px] py-3 text-left transition-colors duration-200 hover:bg-[#fafafa]",
                  index > 0 && "border-t border-[#f0f0f0]",
                )}
              >
                <div className="min-w-0 flex-1">
                  <b className="block text-[15px] font-medium text-[#222222]">{t.title}</b>
                  <span className={cn("text-[13px]", t.baseChanged ? "text-[#222222]" : "text-[#6a6a6a]")}>
                    {t.baseChanged
                      ? "Reglo ha aggiornato l'originale: scegli quale tenere"
                      : t.customized
                        ? `La tua versione · modificata il ${itDay(t.updatedAt)}${t.updatedBy ? ` da ${t.updatedBy}` : ""}`
                        : "Originale Reglo"}
                  </span>
                </div>
                <IconChevronRight size={18} stroke={1.6} className="shrink-0 text-[#929292]" />
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

// ── Editor ────────────────────────────────────────────────────────────────────

function LessonEditor({ topicId, onClose }: { topicId: string; onClose: () => void }) {
  const toast = useFeedbackToast();
  const [editor, setEditor] = React.useState<Editor | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [blocks, setBlocks] = React.useState<EditBlock[]>([]);
  const [saved, setSaved] = React.useState<string>("[]");
  const [saving, setSaving] = React.useState(false);
  const [busy, setBusy] = React.useState<"restore" | "keep" | null>(null);
  const [confirm, setConfirm] = React.useState<"restore" | "leave" | null>(null);
  const [compare, setCompare] = React.useState(false);
  const [mobileTab, setMobileTab] = React.useState<"edit" | "preview">("edit");

  const load = React.useCallback(async () => {
    const res = await getTheoryLessonEditor(topicId);
    if (!res.success) {
      setError(res.message ?? "Impossibile aprire la lezione.");
      return;
    }
    const start = (res.data.mine?.blocks ?? res.data.original?.blocks ?? []) as StoredBlock[];
    setEditor(res.data);
    setBlocks(withKeys(start));
    setSaved(JSON.stringify(start));
    setError(null);
  }, [topicId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const current = React.useMemo(() => strip(blocks), [blocks]);
  const dirty = editor !== null && JSON.stringify(current) !== saved;
  const page = React.useMemo(() => (editor ? toPage(editor, current) : null), [editor, current]);

  const update = (key: string, patch: Partial<EditBlock>) =>
    setBlocks((bs) => bs.map((b) => (b.key === key ? ({ ...b, ...patch } as EditBlock) : b)));
  const remove = (key: string) => setBlocks((bs) => bs.filter((b) => b.key !== key));
  const addParagraph = () =>
    setBlocks((bs) => [...bs, ...withKeys([{ type: "text", text: "" }])]);

  const save = async () => {
    setSaving(true);
    const res = await saveTheoryLessonCopy({ topicId, blocks: current });
    setSaving(false);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile salvare la lezione." });
      return;
    }
    toast.success({ description: "Lezione salvata. La leggono così tutti i tuoi allievi." });
    await load();
  };

  const restore = async () => {
    setBusy("restore");
    const res = await restoreTheoryLessonOriginal({ topicId });
    setBusy(null);
    setConfirm(null);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile ripristinare l'originale." });
      return;
    }
    setCompare(false);
    toast.success({ description: "Torna l'originale di Reglo." });
    await load();
  };

  const keep = async () => {
    setBusy("keep");
    const res = await keepTheoryLessonCopy({ topicId });
    setBusy(null);
    if (!res.success) {
      toast.error({ description: res.message ?? "Impossibile tenere la tua versione." });
      return;
    }
    setCompare(false);
    toast.success({ description: "Resta la tua versione." });
    await load();
  };

  const back = () => (dirty ? setConfirm("leave") : onClose());

  const header = (
    <button
      type="button"
      onClick={back}
      className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full px-2 text-[15px] font-medium text-[#222222] transition-colors duration-200 hover:bg-[#f2f2f2]"
      data-testid="theory-editor-back"
    >
      <IconChevronLeft size={18} stroke={1.8} />
      Tutte le lezioni
    </button>
  );

  if (error) {
    return (
      <div className="-mt-7">
        {header}
        <p className="mt-6 text-[15px] text-[#6a6a6a]">{error}</p>
      </div>
    );
  }

  if (!editor || !page) {
    return (
      <div className="-mt-7">
        {header}
        <Skeleton className="mt-5 h-7 w-2/3" />
        <Skeleton className="mt-3 h-4 w-48" />
        <div className="mt-7 grid gap-8 lg:grid-cols-2">
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className={cn("w-full rounded-[14px]", i % 2 ? "h-16" : "h-24")} />
            ))}
          </div>
          <div className="hidden space-y-3 lg:block">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className={cn("h-4", i % 3 === 2 ? "w-1/2" : "w-full")} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const status = editor.mine
    ? `La tua versione · modificata il ${itDay(editor.mine.updatedAt)}`
    : "Originale Reglo";

  return (
    <div className="-mt-7 animate-in fade-in duration-200" data-testid="theory-editor">
      {header}
      <h2 className="mt-4 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#222222]">
        {editor.topic.title}
      </h2>
      <p className="mt-1.5 text-[14px] text-[#6a6a6a]">
        {editor.topic.chapterDescription} · {status}
      </p>

      {editor.baseChanged ? (
        <div className="mt-6 rounded-[18px] border border-[#ebebeb] p-[18px]" data-testid="theory-base-changed">
          <b className="block text-[15px] font-semibold text-[#222222]">
            Reglo ha aggiornato l&apos;originale{editor.baseChangedAt ? ` il ${itDay(editor.baseChangedAt)}` : ""}
          </b>
          <p className="mt-1 text-[14px] leading-[1.5] text-[#6a6a6a]">
            I tuoi allievi continuano a leggere la tua versione finché non scegli.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="bare"
              className="h-11 px-[18px] text-[14.5px]"
              onClick={() => setCompare((c) => !c)}
              data-testid="theory-compare"
            >
              {compare ? "Torna alla modifica" : "Confronta"}
            </Button>
            <Button
              variant="secondary"
              size="bare"
              className="h-11 px-[18px] text-[14.5px]"
              loading={busy === "keep"}
              disabled={busy !== null}
              onClick={() => void keep()}
              data-testid="theory-keep"
            >
              Tieni la mia
            </Button>
            <Button
              size="bare"
              className="h-11 px-[18px] text-[14.5px]"
              loading={busy === "restore"}
              disabled={busy !== null}
              onClick={() => (dirty ? setConfirm("restore") : void restore())}
              data-testid="theory-use-new"
            >
              Usa il nuovo originale
            </Button>
          </div>
        </div>
      ) : null}

      {compare && editor.original ? (
        <div className="mt-7 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-2 animate-in fade-in duration-200" data-testid="theory-compare-view">
          <PreviewColumn title="La tua versione" page={page} />
          <PreviewColumn title="Nuovo originale" page={toPage(editor, editor.original.blocks as StoredBlock[])} />
        </div>
      ) : (
        <>
          <div className="mt-6 lg:hidden">
            <DragSegmented
              value={mobileTab}
              options={[
                { value: "edit", label: "Modifica" },
                { value: "preview", label: "Anteprima" },
              ]}
              onChange={setMobileTab}
            />
          </div>
          <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-10 pb-28 lg:mt-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className={cn("space-y-4", mobileTab === "preview" && "hidden lg:block")}>
              {blocks.map((b) => (
                <BlockField
                  key={b.key}
                  block={b}
                  editor={editor}
                  canRemove={blocks.length > 1}
                  onChange={(patch) => update(b.key, patch)}
                  onRemove={() => remove(b.key)}
                />
              ))}
              {blocks.length < LIMITS.blocks ? (
                <Button
                  variant="secondary"
                  size="bare"
                  className="h-11 px-[18px] text-[14.5px]"
                  onClick={addParagraph}
                  data-testid="theory-add-paragraph"
                >
                  <IconPlus size={17} stroke={1.6} />
                  Aggiungi un paragrafo
                </Button>
              ) : null}
            </div>
            <div className={cn(mobileTab === "edit" && "hidden lg:block")}>
              <div className="lg:sticky lg:top-4">
                <PreviewColumn title="Come la leggono gli allievi" page={page} />
              </div>
            </div>
          </div>

          <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center gap-2 border-t border-[#ebebeb] bg-white px-1 py-3.5">
            {editor.mine && editor.original && !editor.baseChanged ? (
              <Button
                variant="secondary"
                size="bare"
                className="h-11 px-[18px] text-[14.5px]"
                disabled={saving || busy !== null}
                onClick={() => setConfirm("restore")}
                data-testid="theory-restore"
              >
                Ripristina originale
              </Button>
            ) : null}
            <div className="ml-auto flex gap-2">
              {dirty ? (
                <Button
                  variant="secondary"
                  size="bare"
                  className="h-11 px-[18px] text-[14.5px]"
                  disabled={saving}
                  onClick={() => setBlocks(withKeys(JSON.parse(saved) as StoredBlock[]))}
                >
                  Annulla modifiche
                </Button>
              ) : null}
              <Button
                size="bare"
                className="h-11 min-w-[96px] px-[18px] text-[14.5px]"
                disabled={!dirty || !hasContent(blocks) || busy !== null}
                loading={saving}
                onClick={() => void save()}
                data-testid="theory-save"
              >
                Salva
              </Button>
            </div>
          </div>
        </>
      )}

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === "leave" ? "Uscire senza salvare?" : "Ripristinare l'originale?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "leave"
                ? "Le modifiche a questa lezione si perdono."
                : "La tua versione si cancella e i tuoi allievi tornano a leggere quella di Reglo."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                if (confirm === "leave") {
                  setConfirm(null);
                  onClose();
                  return;
                }
                e.preventDefault();
                void restore();
              }}
              disabled={busy === "restore"}
              data-testid="theory-confirm"
            >
              {confirm === "leave" ? "Esci" : "Ripristina"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PreviewColumn({ title, page }: { title: string; page: TheoryPage }) {
  return (
    <div>
      <div className="text-[14px] font-medium text-[#6a6a6a]">{title}</div>
      <div className={cn(sala.lessonPreview, "mt-3 rounded-[18px] border border-[#ebebeb] px-6 py-5")}>
        <LessonBody page={page} onSource={() => undefined} />
      </div>
    </div>
  );
}

// ── Un blocco ─────────────────────────────────────────────────────────────────

const fieldClass =
  "min-h-0 resize-none rounded-[14px] border-0 bg-white px-4 py-3 text-[15px] leading-[1.5] text-[#222222] shadow-clay-sink outline-none [field-sizing:content] focus-visible:shadow-clay-focus w-full min-w-0 max-w-full";

function BlockField({
  block,
  editor,
  canRemove,
  onChange,
  onRemove,
}: {
  block: EditBlock;
  editor: Editor;
  canRemove: boolean;
  onChange: (patch: Partial<EditBlock>) => void;
  onRemove: () => void;
}) {
  let body: React.ReactNode;
  switch (block.type) {
    case "heading":
      body = (
        <input
          className={cn(fieldClass, "h-12 text-[18px] font-semibold")}
          value={block.text}
          maxLength={LIMITS.heading}
          placeholder="Titolo"
          onChange={(e) => onChange({ text: e.target.value })}
        />
      );
      break;
    case "text":
    case "quizTrap":
      body = (
        <>
          {block.type === "quizTrap" ? (
            <div className="mb-1.5 text-[14px] font-semibold text-[#222222]">Nei quiz:</div>
          ) : null}
          <textarea
            className={fieldClass}
            value={block.text}
            maxLength={LIMITS.text}
            placeholder="Scrivi il paragrafo"
            onChange={(e) => onChange({ text: e.target.value })}
            data-testid="theory-field-text"
          />
        </>
      );
      break;
    case "rule":
      body = (
        <>
          <textarea
            className={cn(fieldClass, "font-medium")}
            value={block.text}
            maxLength={LIMITS.text}
            onChange={(e) => onChange({ text: e.target.value })}
          />
          <div className="mt-1.5 px-1 text-[13px] text-[#6a6a6a]">{block.source.ref}</div>
        </>
      );
      break;
    case "bullets":
      body = (
        <>
          <textarea
            className={fieldClass}
            value={block.items.join("\n")}
            onChange={(e) =>
              onChange({
                items: e.target.value
                  .split("\n")
                  .slice(0, LIMITS.items)
                  .map((x) => x.slice(0, LIMITS.item)),
              })
            }
          />
          <div className="mt-1.5 px-1 text-[13px] text-[#6a6a6a]">Una voce per riga, al massimo 5.</div>
        </>
      );
      break;
    case "sign":
    case "image": {
      const url = editor.imageUrls[block.r2Key];
      body = (
        <div className="flex items-center gap-3.5">
          <div className="flex size-16 shrink-0 items-center justify-center rounded-[12px] bg-[#f7f7f7] p-1.5">
            {url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt="" className="max-h-full max-w-full object-contain" />
            ) : null}
          </div>
          <input
            className={cn(fieldClass, "h-12")}
            value={block.type === "sign" ? block.name : (block.caption ?? "")}
            maxLength={block.type === "sign" ? 120 : 200}
            placeholder={block.type === "sign" ? "Nome del segnale" : "Didascalia"}
            onChange={(e) =>
              onChange(block.type === "sign" ? { name: e.target.value } : { caption: e.target.value })
            }
          />
        </div>
      );
      break;
    }
    case "quizRef": {
      const q = editor.questions[block.questionId];
      body = (
        <p className="px-1 text-[15px] leading-[1.5] text-[#6a6a6a]">
          {q ? q.questionText : "Domanda non più nel banco."}{" "}
          {q ? <b className="font-semibold text-[#222222]">{q.correctAnswer ? "Vero." : "Falso."}</b> : null}
        </p>
      );
      break;
    }
  }
  return (
    <div className="group flex items-start gap-2" data-testid="theory-block">
      <div className="min-w-0 flex-1">{body}</div>
      {canRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label="Togli"
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-[#929292] transition-colors duration-200 hover:bg-[#f2f2f2] hover:text-[#222222]"
        >
          <IconTrash size={18} stroke={1.6} />
        </button>
      ) : (
        <span className="size-11 shrink-0" />
      )}
    </div>
  );
}

"use client";

import { useEffect, useState, useTransition } from "react";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { useRouter } from "@/i18n/navigation";
import {
  createAulaLessonFromTheory,
  listAulaTheoryChapters,
} from "@/lib/actions/aula.actions";
import { aulaErrorMessage } from "@/components/pages/Aula/aula-errors";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type Chapter = {
  chapterId: string;
  chapterNumber: number;
  description: string;
  topics: Array<{ id: string; title: string; customized: boolean }>;
};

/**
 * REG-978 fase 10 — «Crea presentazione da questo argomento». Due passi nello
 * stesso dialog: l'argomento, poi i temi (tutti spuntati). La presentazione
 * nasce con la versione delle lezioni che vede l'autoscuola (la sua, se le ha
 * riscritte) e si apre nell'editor.
 */
export function AulaTheoryDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [chapters, setChapters] = useState<Chapter[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chapterNumber, setChapterNumber] = useState<number | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open || chapters) return;
    let cancelled = false;
    listAulaTheoryChapters().then((res) => {
      if (cancelled) return;
      if (res.success && res.data) setChapters(res.data);
      else setLoadError(aulaErrorMessage(res.message));
    });
    return () => {
      cancelled = true;
    };
  }, [open, chapters]);

  // Chiuso il dialog si riparte dal primo passo.
  useEffect(() => {
    if (open) return;
    setChapterNumber(null);
    setError(null);
  }, [open]);

  const chapter = chapters?.find((c) => c.chapterNumber === chapterNumber) ?? null;

  const openChapter = (c: Chapter) => {
    setChapterNumber(c.chapterNumber);
    setSelected(new Set(c.topics.map((t) => t.id)));
    setError(null);
  };

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const allChecked = chapter ? selected.size === chapter.topics.length : false;
  const toggleAll = () =>
    chapter && setSelected(allChecked ? new Set() : new Set(chapter.topics.map((t) => t.id)));

  const create = () => {
    if (!chapter) return;
    setError(null);
    startTransition(async () => {
      const res = await createAulaLessonFromTheory({
        chapterNumber: chapter.chapterNumber,
        topicIds: chapter.topics.filter((t) => selected.has(t.id)).map((t) => t.id),
      });
      if (res.success && res.data) router.push(`/aula/${res.data.id}`);
      else setError(aulaErrorMessage(res.message));
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="max-w-xl gap-0 p-0">
        {!chapter ? (
          <div key="chapters" className="animate-in fade-in-0 duration-200">
            <DialogHeader className="px-6 pb-4 pt-6 pr-16 text-left">
              <DialogTitle>Crea da una lezione di teoria</DialogTitle>
              <DialogDescription>
                Scegli l&apos;argomento. Le slide sono una copia: puoi cambiarle senza toccare la
                lezione.
              </DialogDescription>
            </DialogHeader>
            <div className="max-h-[60vh] overflow-y-auto px-3 pb-4">
              {loadError ? (
                <p className="px-3 py-4 text-sm text-destructive">{loadError}</p>
              ) : !chapters ? (
                <ul aria-hidden>
                  {[0, 1, 2].map((i) => (
                    <li key={i} className="flex min-h-[64px] items-center gap-3 px-3">
                      <div className="flex-1 space-y-2">
                        <Skeleton className="h-3 w-20" />
                        <Skeleton className="h-4 w-56 max-w-full" />
                      </div>
                      <Skeleton className="h-4 w-14" />
                    </li>
                  ))}
                </ul>
              ) : chapters.length === 0 ? (
                <p className="px-3 py-4 text-sm text-muted-foreground">
                  Non ci sono ancora lezioni di teoria.
                </p>
              ) : (
                <ul>
                  {chapters.map((c) => (
                    <li key={c.chapterNumber}>
                      <button
                        type="button"
                        onClick={() => openChapter(c)}
                        className="reglo-focus-ring flex min-h-[64px] w-full cursor-pointer items-center gap-3 rounded-[14px] px-3 py-2 text-left transition-colors duration-200 hover:bg-[#f5f5f5]"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-medium text-[#929292]">
                            Argomento {c.chapterNumber}
                          </span>
                          <span className="block text-[15px] font-semibold text-foreground">
                            {c.description}
                          </span>
                        </span>
                        <span className="shrink-0 text-[13px] font-medium text-[#929292]">
                          {c.topics.length === 1 ? "1 tema" : `${c.topics.length} temi`}
                        </span>
                        <IconChevronRight className="size-4 shrink-0 text-[#929292]" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : (
          <div key="topics" className="animate-in fade-in-0 slide-in-from-right-2 duration-200">
            <DialogHeader className="px-6 pb-3 pt-6 pr-16 text-left">
              <button
                type="button"
                onClick={() => setChapterNumber(null)}
                disabled={pending}
                className="reglo-focus-ring -ml-2 mb-1 inline-flex min-h-[36px] w-fit cursor-pointer items-center gap-1 rounded-full px-2 text-[13px] font-medium text-[#6a6a6a] transition-colors duration-200 hover:bg-[#f2f2f2]"
              >
                <IconChevronLeft className="size-4" />
                Argomenti
              </button>
              <DialogTitle>{chapter.description}</DialogTitle>
              <DialogDescription>
                Argomento {chapter.chapterNumber} · scegli i temi da mettere nella presentazione.
              </DialogDescription>
            </DialogHeader>
            <div className="max-h-[52vh] overflow-y-auto px-3">
              <label className="flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[14px] px-3 transition-colors duration-200 hover:bg-[#f5f5f5]">
                <Checkbox
                  className="size-5"
                  checked={allChecked ? true : selected.size === 0 ? false : "indeterminate"}
                  onCheckedChange={toggleAll}
                />
                <span className="text-[15px] font-semibold">Tutti i temi</span>
              </label>
              <div className="mx-3 border-t border-[#ebebeb]" />
              <ul className="py-1">
                {chapter.topics.map((t, i) => (
                  <li key={t.id}>
                    <label className="flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[14px] px-3 py-1.5 transition-colors duration-200 hover:bg-[#f5f5f5]">
                      <Checkbox
                        className="size-5"
                        checked={selected.has(t.id)}
                        onCheckedChange={() => toggle(t.id)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] text-foreground">
                          <span className="tabular-nums text-[#929292]">{i + 1}.</span> {t.title}
                        </span>
                        {t.customized && (
                          <span className="block text-[13px] text-[#929292]">
                            Con le parole della tua autoscuola
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
            <DialogFooter className="flex-col gap-2 border-t border-[#ebebeb] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className={cn("text-[13px]", error ? "text-destructive" : "text-[#929292]")}>
                {error ??
                  `${selected.size} di ${chapter.topics.length} ${
                    chapter.topics.length === 1 ? "tema" : "temi"
                  }`}
              </p>
              <Button disabled={selected.size === 0} loading={pending} onClick={create}>
                Crea presentazione
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

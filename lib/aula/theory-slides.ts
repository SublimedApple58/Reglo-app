import type { TheoryBlock, TheoryBlocks } from "@/lib/autoscuole/quiz-theory-blocks";
import type { Slide, SlideBlock } from "@/lib/aula/slides";

/**
 * REG-978 fase 10 — «Crea presentazione da questo argomento»: i temi di
 * teoria (già risolti: copia dell'autoscuola o originale) diventano slide di
 * Reglo Aula. Funzione pura, niente DB.
 *
 * Regole (piano 004, «Conversione per Aula»):
 * - una copertina per l'argomento, poi per ogni tema una slide titolo
 *   («Tema 2 di 7»);
 * - ogni `heading` apre una slide; i testi e le regole del paragrafo stanno
 *   insieme finché ci stanno (al massimo 3 e 480 caratteri per slide, poi la
 *   slide continua con lo stesso titolo);
 * - `rule` = testo con la fonte sotto (`note`), `quizTrap` = slide
 *   «Attenzione nei quiz», `bullets` a sé, segnali affiancati (max 3 per
 *   slide), `quizRef` resta e mostra la domanda con «Vedi soluzione».
 */

export const MAX_TEXTS_PER_SLIDE = 3;
/** Testo massimo per slide (caratteri): a 30 px sul proiettore oltre non ci sta. */
export const MAX_CHARS_PER_SLIDE = 480;
export const MAX_SIGNS_PER_SLIDE = 3;
export const MAX_TRAPS_PER_SLIDE = 2;
/** Limite del pacchetto Aula (`slidePackageSchema`). */
export const MAX_SLIDES = 400;

export type TheoryForSlides = {
  chapter: { chapterNumber: number; description: string };
  /** Introduzione dell'argomento (tema INTRO), se c'è. */
  intro: TheoryBlocks | null;
  topics: Array<{ title: string; blocks: TheoryBlocks }>;
  /** sourceId → nome breve della fonte («Codice della strada»). */
  sourceNames: Map<string, string>;
};

const SOURCE_KIND_NAMES: Record<string, string> = {
  CDS: "Codice della strada",
  REGOLAMENTO: "Regolamento del Codice",
  DLGS_59_2011: "D.Lgs. 59/2011",
  MIT_CIRCOLARE: "Ministero delle infrastrutture",
};

/** Nome breve di una fonte per la riga sotto la regola. */
export function sourceShortName(kind: string, title: string): string {
  return SOURCE_KIND_NAMES[kind] ?? title;
}

/** Riga sotto la regola: «art. 142 c. 1 · Codice della strada». */
export function ruleNote(
  source: Extract<TheoryBlock, { type: "rule" }>["source"],
  sourceNames: Map<string, string>,
): string {
  const name = sourceNames.get(source.sourceId);
  return name ? `${source.ref} · ${name}` : source.ref;
}

/** Converte una sequenza di blocchi di teoria in slide, sotto un titolo di partenza. */
export function blocksToSlides(
  blocks: TheoryBlocks,
  startHeading: string,
  sourceNames: Map<string, string>,
): Slide[] {
  const slides: Slide[] = [];
  // Stato in un oggetto: le chiusure sotto lo modificano e TypeScript non
  // restringe a torto i tipi come farebbe con dei `let`.
  const st: {
    heading: string;
    /** La slide di testo in costruzione: titolo + testi/regole. */
    current: SlideBlock[] | null;
    texts: number;
    chars: number;
    /** Ultima slide «a sé» dello stesso tipo, per raggrupparci segnali o tranelli. */
    group: { kind: "signs" | "traps"; slide: SlideBlock[]; count: number } | null;
  } = { heading: startHeading, current: null, texts: 0, chars: 0, group: null };

  // Una slide col solo titolo non si tiene: il titolo passa alla slide che
  // segue (segnali) o è sostituito dal suo (tranelli, domanda).
  const flush = () => {
    if (st.current && st.current.length > 1) slides.push(st.current);
    st.current = null;
    st.texts = 0;
    st.chars = 0;
  };
  /** Slide di testo aperta (con posto per un altro testo). */
  const textSlide = (text: string): SlideBlock[] => {
    const full =
      st.texts >= MAX_TEXTS_PER_SLIDE ||
      (st.texts > 0 && st.chars + text.length > MAX_CHARS_PER_SLIDE);
    if (!st.current || full) {
      flush();
      st.current = [{ type: "heading", text: st.heading }];
    }
    st.texts += 1;
    st.chars += text.length;
    return st.current;
  };

  for (const b of blocks) {
    if (st.group?.kind === "signs" && b.type !== "sign" && b.type !== "image") st.group = null;
    if (st.group?.kind === "traps" && b.type !== "quizTrap") st.group = null;

    switch (b.type) {
      case "heading": {
        flush();
        st.heading = b.text;
        st.current = [{ type: "heading", text: b.text }];
        break;
      }
      case "text": {
        textSlide(b.text).push({ type: "text", text: b.text });
        break;
      }
      case "rule": {
        textSlide(b.text).push({ type: "text", text: b.text, note: ruleNote(b.source, sourceNames) });
        break;
      }
      case "bullets": {
        // Elenco subito sotto il titolo: sta nella sua slide. Altrimenti è un
        // riepilogo: slide a sé «In breve».
        if (st.current && st.current.length === 1) {
          st.current.push({ type: "bullets", items: b.items });
          flush();
        } else {
          flush();
          slides.push([
            { type: "heading", text: "In breve" },
            { type: "bullets", items: b.items },
          ]);
        }
        break;
      }
      case "sign":
      case "image": {
        const headingOnly = !!st.current && st.current.length === 1;
        flush();
        const image: SlideBlock =
          b.type === "sign"
            ? // Nome uguale al titolo della slide: niente didascalia doppia.
              { type: "image", r2Key: b.r2Key, ...(b.name !== st.heading ? { caption: b.name } : {}) }
            : { type: "image", r2Key: b.r2Key, ...(b.caption ? { caption: b.caption } : {}) };
        if (!headingOnly && st.group?.kind === "signs" && st.group.count < MAX_SIGNS_PER_SLIDE) {
          st.group.slide.push(image);
          st.group.count += 1;
        } else {
          const slide: SlideBlock[] = [{ type: "heading", text: st.heading }, image];
          slides.push(slide);
          st.group = { kind: "signs", slide, count: 1 };
        }
        break;
      }
      case "quizTrap": {
        flush();
        if (st.group?.kind === "traps" && st.group.count < MAX_TRAPS_PER_SLIDE) {
          st.group.slide.push({ type: "text", text: b.text });
          st.group.count += 1;
        } else {
          const slide: SlideBlock[] = [
            { type: "heading", text: "Attenzione nei quiz" },
            { type: "text", text: b.text },
          ];
          slides.push(slide);
          st.group = { kind: "traps", slide, count: 1 };
        }
        break;
      }
      case "quizRef": {
        flush();
        slides.push([{ type: "quizRef", questionId: b.questionId }]);
        break;
      }
    }
  }
  flush();
  return slides;
}

/** Presentazione intera: copertina, introduzione, poi i temi scelti nell'ordine dato. */
export function theoryToSlides(input: TheoryForSlides): Slide[] {
  const { chapter, intro, topics, sourceNames } = input;
  const slides: Slide[] = [];
  const count = topics.length;
  slides.push([
    { type: "heading", text: chapter.description },
    {
      type: "text",
      text: `Argomento ${chapter.chapterNumber} · ${count === 1 ? "1 tema" : `${count} temi`}`,
    },
  ]);
  if (intro) slides.push(...blocksToSlides(intro, chapter.description, sourceNames));
  topics.forEach((t, i) => {
    // Slide titolo del tema (fa da separatore nelle presentazioni lunghe); un
    // testo d'apertura senza titolo sta poi sotto il titolo del tema.
    slides.push([
      { type: "heading", text: t.title },
      { type: "text", text: count === 1 ? chapter.description : `Tema ${i + 1} di ${count}` },
    ]);
    slides.push(...blocksToSlides(t.blocks, t.title, sourceNames));
  });
  if (slides.length > MAX_SLIDES) throw new Error("AULA_THEORY_TOO_MANY_SLIDES");
  return slides;
}

import { z } from "zod";

/**
 * REG-978 — blocchi di un tema di teoria (QuizTheoryVersion.blocks e
 * QuizTheoryCompanyTopic.blocks). Piano: plans/quiz/004-teoria-lezioni.md.
 *
 * Stessi tipi delle slide di Aula (`lib/aula/slides.ts`: heading, text, image,
 * bullets, quizRef) più tre nuovi (sign, rule, quizTrap), così un tema diventa
 * slide senza perdite. Testi brevi: la lezione si legge in sala quiz senza
 * scroll di pagina.
 */

/** Citazione di una fonte: `quote` deve comparire nel textSnapshot della fonte (gate). */
export const theorySourceRefSchema = z.object({
  sourceId: z.string().uuid(),
  /** es. "art. 141 c. 2" */
  ref: z.string().min(1).max(120),
  quote: z.string().min(1).max(1000),
});
export type TheorySourceRef = z.infer<typeof theorySourceRefSchema>;

const shortText = z.string().trim().min(1).max(400);

export const theoryBlockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("heading"), text: z.string().trim().min(1).max(120) }),
  z.object({ type: z.literal("text"), text: shortText }),
  z.object({
    type: z.literal("bullets"),
    items: z.array(z.string().trim().min(1).max(300)).min(1).max(5),
  }),
  z.object({
    type: z.literal("image"),
    /** GIF del banco (`quiz/images/NNN.gif`) o figura del Regolamento su R2. */
    r2Key: z.string().min(1),
    caption: z.string().trim().max(200).optional(),
  }),
  z.object({
    type: z.literal("sign"),
    r2Key: z.string().min(1),
    name: z.string().trim().min(1).max(120),
    /** Piano 008: una frase che spiega il segnale (si legge nel foglio che si apre toccandolo). */
    explanation: z.string().trim().min(1).max(220).optional(),
    /** Figura del Regolamento (es. "fig. II.1"), con la sua fonte. */
    figure: z.object({ sourceId: z.string().uuid(), ref: z.string().min(1).max(120) }).optional(),
  }),
  z.object({ type: z.literal("rule"), text: shortText, source: theorySourceRefSchema }),
  /** «Attenzione nei quiz»: il tranello frequente, dalle domande FALSE. */
  z.object({ type: z.literal("quizTrap"), text: shortText }),
  z.object({ type: z.literal("quizRef"), questionId: z.string().uuid() }),
]);
export type TheoryBlock = z.infer<typeof theoryBlockSchema>;

export const theoryBlocksSchema = z.array(theoryBlockSchema).min(1).max(40);
export type TheoryBlocks = z.infer<typeof theoryBlocksSchema>;

/** Tutte le citazioni dei blocchi `rule` (per QuizTheoryVersion.sourceRefs e per il gate). */
export function collectRuleSources(blocks: TheoryBlocks): TheorySourceRef[] {
  return blocks.flatMap((b) => (b.type === "rule" ? [b.source] : []));
}

/** Chiavi R2 delle immagini usate (image e sign). */
export function collectTheoryImageKeys(blocks: TheoryBlocks): string[] {
  return blocks.flatMap((b) => (b.type === "image" || b.type === "sign" ? [b.r2Key] : []));
}

import { z } from "zod";

/** Lezioni v2 — corpi delle route della console di Aula (`/api/aula/lesson/*`). */

const tabId = z.string().min(8).max(64);
const requestId = z.string().min(8).max(64);
const isoDate = z.string().datetime({ offset: true }).transform((s) => new Date(s));

export const startAgendaSchema = z.object({ blockId: z.string().uuid(), requestId });

export const startNowSchema = z.object({
  instructorId: z.string().uuid().optional(),
  endsAt: isoDate,
  requestId,
});

export const heartbeatSchema = z.object({
  tabId,
  foreground: z.boolean(),
  /** Secondi in primo piano per capitolo dall'ultimo battito riuscito (anche dopo un buco di rete). */
  secs: z.record(z.string().uuid(), z.number().int().min(0).max(24 * 60 * 60)).default({}),
});

export const viewSchema = z.object({
  tabId,
  view: z.object({
    kind: z.enum(["home", "waiting", "chapter", "present", "quiz"]),
    chapterId: z.string().uuid().nullish(),
    presentationId: z.string().max(64).nullish(),
    slide: z.number().int().min(0).max(10_000).nullish(),
    path: z
      .string()
      .max(300)
      .regex(/^\/[A-Za-z0-9\-_/?=&.%]*$/)
      .nullish(),
  }),
});

export const chapterSchema = z.object({
  tabId,
  chapterId: z.string().uuid().nullish(),
  chapterNumber: z.number().int().min(1).max(99).nullish(),
  /** Il tema aperto nel capitolo (slug di `QuizTheoryTopic`); assente o null = nessun tema. */
  topicSlug: z.string().trim().min(1).max(160).nullish(),
});

export const consoleSchema = z.object({ tabId });

export const endsAtSchema = z.object({ endsAt: isoDate });

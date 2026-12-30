import "server-only";

import { prisma } from "@/db/prisma";
import { countParticipants, getSession } from "@/lib/aula/live-state";
import { currentAvatarKey } from "@/lib/images/avatar-variant";
import { getSignedAssetUrl } from "@/lib/storage/r2";
import type { LessonState, TopicSource } from "@/lib/aula/lesson-state";

/**
 * Lezioni v2 — la lezione vista dall'allievo, una sola forma per tre usi: `GET /me/theory-live`, la risposta del
 * check-in e le push di aggiornamento (Live Activity iOS e notifica fissa Android). Spec 009 §7.
 */

export type ChapterInfo = { id: string; number: number; title: string };
const chapterCache = new Map<string, ChapterInfo>();

/** I capitoli sono una tabella piccola e fissa: si tengono in memoria. */
export async function chapterById(id: string): Promise<ChapterInfo | null> {
  const hit = chapterCache.get(id);
  if (hit) return hit;
  const row = await prisma.quizChapter.findUnique({
    where: { id },
    select: { id: true, chapterNumber: true, description: true },
  });
  if (!row) return null;
  const info = { id: row.id, number: row.chapterNumber, title: row.description.trim() };
  chapterCache.set(id, info);
  return info;
}

export async function chapterByNumber(n: number): Promise<ChapterInfo | null> {
  for (const c of chapterCache.values()) if (c.number === n) return c;
  const row = await prisma.quizChapter.findUnique({
    where: { chapterNumber: n },
    select: { id: true, chapterNumber: true, description: true },
  });
  if (!row) return null;
  const info = { id: row.id, number: row.chapterNumber, title: row.description.trim() };
  chapterCache.set(row.id, info);
  return info;
}

export type ThemeInfo = { slug: string; title: string };
/** Titoli dei temi per `capitolo:slug`: cambiano solo col backoffice, si tengono in memoria (anche i «non c'è»). */
const themeCache = new Map<string, ThemeInfo | null>();

/** Il tema `slug` del capitolo, o null se non esiste. Titolo di Reglo: è lo stesso per ogni autoscuola. */
export async function themeBySlug(chapterId: string, slug: string): Promise<ThemeInfo | null> {
  const key = `${chapterId}:${slug}`;
  if (themeCache.has(key)) return themeCache.get(key) ?? null;
  const row = await prisma.quizTheoryTopic.findUnique({
    where: { chapterId_slug: { chapterId, slug } },
    select: { slug: true, title: true },
  });
  const info = row ? { slug: row.slug, title: row.title.trim() } : null;
  themeCache.set(key, info);
  return info;
}

/** Senza argomento l'app mostra «Lezione di teoria» con la lavagna 3D (§5.15, §5.16). */
export const NO_TOPIC_TITLE = "Lezione di teoria";
/** Nome dell'icona 3D che l'app (e il widget della Live Activity) ha in bundle. */
export const chapterIconName = (n: number) => `chapter-${n}`;
export const NO_TOPIC_ICON = "lavagna";

export type TheoryLiveTopic = {
  chapterId: string;
  number: number;
  title: string;
  icon: string;
  source: TopicSource;
  /** Il tema aperto dentro il capitolo (dal 30/12, additivo): null se il docente non ne ha aperto uno. */
  theme: ThemeInfo | null;
};

/** Il docente della lezione (l'istruttore del blocco in agenda): `id` = `AutoscuolaInstructor.id`. */
export type TheoryLiveInstructor = { name: string; id: string; avatarUrl: string | null };

/**
 * `theory-live` va in polling: il docente (foto firmata compresa) si tiene in memoria per qualche minuto, molto meno
 * della durata dell'URL firmato (1 h). Senza utente o senza foto `avatarUrl` è null e l'app mostra le iniziali.
 */
const INSTRUCTOR_TTL_MS = 10 * 60_000;
const instructorCache = new Map<string, { at: number; value: { name: string; avatarUrl: string | null } | null }>();

async function instructorById(id: string): Promise<{ name: string; avatarUrl: string | null } | null> {
  const hit = instructorCache.get(id);
  if (hit && Date.now() - hit.at < INSTRUCTOR_TTL_MS) return hit.value;
  const row = await prisma.autoscuolaInstructor.findUnique({
    where: { id },
    select: { name: true, user: { select: { image: true, imageAvatar: true } } },
  });
  const image = row?.user?.image ?? null;
  const avatarUrl = image
    ? await getSignedAssetUrl(currentAvatarKey(image, row?.user?.imageAvatar) ?? image).catch(() => null)
    : null;
  const value = row ? { name: row.name, avatarUrl } : null;
  instructorCache.set(id, { at: Date.now(), value });
  return value;
}

export type TheoryLive = {
  code: string;
  blockId: string;
  title: string;
  startedAt: string;
  endsAt: string;
  topic: TheoryLiveTopic | null;
  /** `joined` (dal 29/12, facoltativo per il mobile): quanti sono già nel quiz aperto. */
  /** `questionCount` (dal 30/12, additivo): quante domande ha il quiz. */
  quiz: { code: string; status: string; joined?: number; questionCount: number } | null;
  /** `id` e `avatarUrl` dal 30/12 (additivi). */
  instructor: TheoryLiveInstructor | null;
  /** Cambia a ogni cambio di argomento, fine, quiz o stato: `?rev=` risponde 204 se è uguale. */
  rev: string;
};

export const theoryLiveRev = (state: Pick<LessonState, "code" | "rev">) => `${state.code}.${state.rev}`;

export async function buildTheoryLive(state: LessonState): Promise<TheoryLive> {
  const [chapter, theme, quiz, instructor, joined] = await Promise.all([
    state.topicChapterId ? chapterById(state.topicChapterId) : Promise.resolve(null),
    state.topicChapterId && state.topicThemeSlug
      ? themeBySlug(state.topicChapterId, state.topicThemeSlug).catch(() => null)
      : Promise.resolve(null),
    state.quizCode ? getSession(state.quizCode) : Promise.resolve(null),
    instructorById(state.instructorId).catch(() => null),
    state.quizCode ? countParticipants(state.quizCode).catch(() => null) : Promise.resolve(null),
  ]);
  const topic: TheoryLiveTopic | null = chapter
    ? {
        chapterId: chapter.id,
        number: chapter.number,
        title: chapter.title,
        icon: chapterIconName(chapter.number),
        source: state.topicSource ?? "live",
        theme,
      }
    : null;
  return {
    code: state.code,
    blockId: state.blockId,
    title: topic?.title ?? NO_TOPIC_TITLE,
    startedAt: new Date(state.startedAt).toISOString(),
    endsAt: new Date(state.endsAt).toISOString(),
    topic,
    quiz:
      quiz && state.quizCode
        ? {
            code: state.quizCode,
            status: quiz.status,
            ...(joined !== null ? { joined } : {}),
            questionCount: quiz.questionIds?.length ?? 0,
          }
        : null,
    // Il nome resta quello salvato nello stato all'avvio (come prima); dal DB solo se manca.
    instructor:
      state.instructorName || instructor
        ? {
            name: state.instructorName || instructor!.name,
            id: state.instructorId,
            avatarUrl: instructor?.avatarUrl ?? null,
          }
        : null,
    rev: theoryLiveRev(state),
  };
}

import "server-only";

import { createHash } from "crypto";
import { prisma } from "@/db/prisma";
import { countParticipants, getSession, listParticipants } from "@/lib/aula/live-state";
import { currentAvatarKey } from "@/lib/images/avatar-variant";
import { getSignedAssetUrl } from "@/lib/storage/r2";
import type { LessonState, LessonTopicEntry, TopicSource } from "@/lib/aula/lesson-state";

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

/** Un compagno entrato nel quiz della lezione: `id` = id utente. Senza foto `avatarUrl` è null (l'app mostra le iniziali). */
export type TheoryLiveQuizParticipant = { id: string; firstName: string; avatarUrl: string | null };

/** Quanti compagni si mostrano: gli ultimi entrati. */
export const QUIZ_PARTICIPANTS_SHOWN = 3;

/** Nome e foto firmata di un allievo: come per il docente, in memoria per qualche minuto (`theory-live` va in polling). */
const studentCache = new Map<string, { at: number; value: { firstName: string | null; avatarUrl: string | null } | null }>();

async function studentsById(ids: string[]): Promise<Map<string, { firstName: string | null; avatarUrl: string | null } | null>> {
  const out = new Map<string, { firstName: string | null; avatarUrl: string | null } | null>();
  const missing: string[] = [];
  for (const id of ids) {
    const hit = studentCache.get(id);
    if (hit && Date.now() - hit.at < INSTRUCTOR_TTL_MS) out.set(id, hit.value);
    else missing.push(id);
  }
  if (missing.length) {
    const rows = await prisma.user.findMany({
      where: { id: { in: missing } },
      select: { id: true, firstName: true, name: true, image: true, imageAvatar: true },
    });
    await Promise.all(
      missing.map(async (id) => {
        const row = rows.find((r) => r.id === id);
        const image = row?.image ?? null;
        const avatarUrl = image
          ? await getSignedAssetUrl(currentAvatarKey(image, row?.imageAvatar) ?? image).catch(() => null)
          : null;
        const fromName = row?.name && row.name !== "NO_NAME" ? row.name.trim().split(/\s+/)[0] : null;
        const value = row ? { firstName: row.firstName?.trim() || fromName || null, avatarUrl } : null;
        studentCache.set(id, { at: Date.now(), value });
        out.set(id, value);
      }),
    );
  }
  return out;
}

/**
 * I compagni nel quiz della lezione visti da `viewerUserId`: lui escluso. `joined` è il totale vero (app e
 * browser), `participants` gli ultimi entrati dall'app (solo loro hanno un account), `sig` cambia a ogni ingresso
 * o uscita e finisce in `rev`.
 */
async function quizCompanions(quizCode: string, viewerUserId: string) {
  const others = (await listParticipants(quizCode)).filter((p) => !p.userId || p.userId !== viewerUserId);
  const shown = others
    .filter((p): p is typeof p & { userId: string } => Boolean(p.userId))
    .sort((a, b) => (b.joinedAt ?? 0) - (a.joinedAt ?? 0))
    .slice(0, QUIZ_PARTICIPANTS_SHOWN);
  const profiles = await studentsById(shown.map((p) => p.userId)).catch(() => new Map());
  const participants: TheoryLiveQuizParticipant[] = shown.map((p) => {
    const profile = profiles.get(p.userId) ?? null;
    return {
      id: p.userId,
      firstName: profile?.firstName || p.name.trim().split(/\s+/)[0] || p.name,
      avatarUrl: profile?.avatarUrl ?? null,
    };
  });
  const sig = createHash("sha1")
    .update(others.map((p) => p.participantId).sort().join(","))
    .digest("hex")
    .slice(0, 10);
  return { joined: others.length, participants, sig };
}

export type TheoryLive = {
  code: string;
  blockId: string;
  title: string;
  startedAt: string;
  endsAt: string;
  topic: TheoryLiveTopic | null;
  /**
   * Tutti gli argomenti della lezione, in ordine (01/01/2027, additivo): stessi campi di `topic` più `startedAt`.
   * L'ultimo è quello di adesso. Solo con un lettore (come `quizzesDone`): nelle push manca.
   */
  topics?: TheoryLiveTopicItem[] | null;
  /** `joined` (dal 29/12, facoltativo per il mobile): quanti sono già nel quiz aperto. */
  /** `questionCount` (dal 30/12, additivo): quante domande ha il quiz. */
  /**
   * `participants` (dal 31/12, additivo): gli ultimi compagni entrati, al massimo 3, il più recente per primo.
   * Con un lettore (`GET /me/theory-live`, check-in) `joined` e `participants` escludono lui; nelle push
   * (nessun lettore) `participants` è null e `joined` conta tutti.
   */
  quiz: {
    code: string;
    status: string;
    joined?: number;
    questionCount: number;
    participants?: TheoryLiveQuizParticipant[] | null;
  } | null;
  /** `id` e `avatarUrl` dal 30/12 (additivi). */
  instructor: TheoryLiveInstructor | null;
  /**
   * I quiz finiti della lezione con i risultati di chi legge (01/01/2027, additivo). Solo con un lettore
   * (`GET /me/theory-live`, check-in): nelle push manca. Il quiz appena chiuso ha lo stesso `code` di `quiz.code`.
   */
  quizzesDone?: TheoryLiveQuizDone[] | null;
  /** Cambia a ogni cambio di argomento, fine, quiz o stato: `?rev=` risponde 204 se è uguale. */
  rev: string;
};

export type TheoryLiveTopicItem = TheoryLiveTopic & { startedAt: string };

/** La cronologia degli argomenti (`LessonState.topicHistory`) nella forma di `topic`. */
async function topicsOf(state: LessonState): Promise<TheoryLiveTopicItem[]> {
  const history = state.topicHistory?.length
    ? state.topicHistory
    : state.topicChapterId
      ? [{ chapterId: state.topicChapterId, themeSlug: state.topicThemeSlug ?? null, source: state.topicSource ?? "live", at: state.topicSince ?? state.startedAt }]
      : [];
  return topicItemsFromHistory(history);
}

/** La cronologia salvata sul blocco a «Termina» (`aulaTopicHistory`), letta con prudenza: null se manca o non è valida. */
export function parseTopicHistory(raw: unknown): LessonTopicEntry[] | null {
  if (!Array.isArray(raw)) return null;
  const out = raw
    .filter((h): h is LessonTopicEntry => !!h && typeof h === "object" && typeof (h as LessonTopicEntry).chapterId === "string")
    .map((h) => ({
      chapterId: h.chapterId,
      themeSlug: typeof h.themeSlug === "string" && h.themeSlug ? h.themeSlug : null,
      source: (h.source === "chosen" ? "chosen" : "live") as TopicSource,
      at: Number(h.at),
    }))
    .filter((h) => Number.isFinite(h.at));
  return out.length ? out : null;
}

/** Cronologia → argomenti nella forma di `topic` (capitoli e temi dalla memoria); un capitolo sparito si salta. */
export async function topicItemsFromHistory(history: LessonTopicEntry[]): Promise<TheoryLiveTopicItem[]> {
  const items = await Promise.all(
    history.map(async (h) => {
      const chapter = await chapterById(h.chapterId);
      if (!chapter) return null;
      const theme = h.themeSlug ? await themeBySlug(h.chapterId, h.themeSlug).catch(() => null) : null;
      return {
        chapterId: chapter.id,
        number: chapter.number,
        title: chapter.title,
        icon: chapterIconName(chapter.number),
        source: h.source,
        theme,
        startedAt: new Date(h.at).toISOString(),
      } satisfies TheoryLiveTopicItem;
    }),
  );
  return items.filter((t): t is TheoryLiveTopicItem => t !== null);
}

export type TheoryLiveQuizDoneAnswer = {
  /** 1-based, in ordine di domanda. */
  number: number;
  question: string;
  /** Risposta data; null = non risposta. */
  given: boolean | null;
  /** La risposta giusta. */
  correct: boolean;
  image: string | null;
};

export type TheoryLiveQuizDone = {
  code: string;
  startedAt: string;
  endedAt: string;
  questionCount: number;
  /** Risposte giuste; null = non ha partecipato (`skipped`). */
  correct: number | null;
  skipped?: boolean;
  topicTitle: string | null;
  answers: TheoryLiveQuizDoneAnswer[] | null;
};

/**
 * I quiz finiti della lezione per `studentId`: le `QuizSession` AULA salvate alla chiusura (`blockId` della
 * lezione), più i quiz salvati a cui non ha risposto (`skipped`). Il DB si legge solo quando la lezione ha almeno un
 * quiz salvato (`quizLinks[].saved`): il polling di `theory-live` resta leggero.
 */
async function quizzesDoneFor(state: LessonState, studentId: string): Promise<TheoryLiveQuizDone[]> {
  const links = (state.quizLinks ?? []).filter((l) => l.code !== state.quizCode);
  if (!links.some((l) => l.saved)) return [];
  const sessions = await prisma.quizSession.findMany({
    where: { studentId, mode: "AULA", blockId: state.blockId, status: "completed" },
    select: AULA_QUIZ_SESSION_SELECT,
    orderBy: { startedAt: "asc" },
  });
  const codeByStart = new Map(links.map((l) => [l.createdAt, l.code]));
  const done = (await quizzesDoneFromSessions(sessions)).map((d) => ({ ...d, code: codeByStart.get(Date.parse(d.startedAt)) ?? d.code }));
  // Quiz salvati a cui non ha risposto: «non fatto» (niente voto, non si apre).
  const mine = new Set(done.map((d) => d.code));
  for (const l of links) {
    if (!l.saved || mine.has(l.code)) continue;
    done.push({
      code: l.code,
      startedAt: new Date(l.createdAt).toISOString(),
      endedAt: new Date(l.endedAt ?? l.createdAt).toISOString(),
      questionCount: l.questionCount,
      correct: null,
      skipped: true,
      topicTitle: null,
      answers: null,
    });
  }
  return done.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
}

/** I campi di `QuizSession` che servono a `quizzesDoneFromSessions`. */
export const AULA_QUIZ_SESSION_SELECT = {
  id: true,
  startedAt: true,
  completedAt: true,
  questionIds: true,
  totalQuestions: true,
  correctCount: true,
  topicId: true,
  chapterId: true,
  answers: { select: { questionId: true, studentAnswer: true } },
} as const;

export type AulaQuizSessionRow = {
  id: string;
  startedAt: Date;
  completedAt: Date | null;
  questionIds: string[];
  totalQuestions: number;
  correctCount: number;
  topicId: string | null;
  chapterId: string | null;
  answers: { questionId: string; studentAnswer: boolean }[];
};

/**
 * Le sessioni AULA di un allievo → quiz finiti con le sue risposte (domande e immagini lette una volta per tutte).
 * `code` = id della sessione: chi ha il codice del quiz in Aula lo sostituisce.
 */
export async function quizzesDoneFromSessions(sessions: AulaQuizSessionRow[]): Promise<TheoryLiveQuizDone[]> {
  if (!sessions.length) return [];
  const questionIds = [...new Set(sessions.flatMap((q) => q.questionIds))];
  const topicIds = [...new Set(sessions.map((q) => q.topicId).filter((id): id is string => Boolean(id)))];
  const [questions, topics] = await Promise.all([
    questionIds.length
      ? prisma.quizQuestion.findMany({
          where: { id: { in: questionIds } },
          select: { id: true, questionText: true, correctAnswer: true, imageKey: true },
        })
      : Promise.resolve([]),
    topicIds.length
      ? prisma.quizTheoryTopic.findMany({ where: { id: { in: topicIds } }, select: { id: true, title: true } })
      : Promise.resolve([]),
  ]);
  const byId = new Map(questions.map((q) => [q.id, q]));
  const images = new Map(
    await Promise.all(
      questions
        .filter((q) => q.imageKey)
        .map(async (q) => [q.id, await getSignedAssetUrl(q.imageKey!).catch(() => null)] as const),
    ),
  );
  const topicTitle = new Map(topics.map((t) => [t.id, t.title.trim()]));

  const done: TheoryLiveQuizDone[] = await Promise.all(
    sessions.map(async (q) => {
      const given = new Map(q.answers.map((a) => [a.questionId, a.studentAnswer]));
      const chapter = !q.topicId && q.chapterId ? await chapterById(q.chapterId).catch(() => null) : null;
      return {
        code: q.id,
        startedAt: q.startedAt.toISOString(),
        endedAt: (q.completedAt ?? q.startedAt).toISOString(),
        questionCount: q.totalQuestions,
        correct: q.correctCount,
        topicTitle: (q.topicId ? topicTitle.get(q.topicId) : chapter?.title) ?? null,
        answers: q.questionIds
          .filter((id) => byId.has(id))
          .map((id, i) => {
            const question = byId.get(id)!;
            return {
              number: i + 1,
              question: question.questionText,
              given: given.has(id) ? given.get(id)! : null,
              correct: question.correctAnswer,
              image: images.get(id) ?? null,
            };
          }),
      };
    }),
  );
  return done.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
}

export const theoryLiveRev = (state: Pick<LessonState, "code" | "rev">) => `${state.code}.${state.rev}`;

/** `viewerUserId`: l'allievo che legge (escluso dai compagni del quiz). Assente nelle push. */
export async function buildTheoryLive(state: LessonState, viewerUserId?: string): Promise<TheoryLive> {
  const [chapter, theme, quiz, instructor, companions, quizzesDone, topics] = await Promise.all([
    state.topicChapterId ? chapterById(state.topicChapterId) : Promise.resolve(null),
    state.topicChapterId && state.topicThemeSlug
      ? themeBySlug(state.topicChapterId, state.topicThemeSlug).catch(() => null)
      : Promise.resolve(null),
    state.quizCode ? getSession(state.quizCode) : Promise.resolve(null),
    instructorById(state.instructorId).catch(() => null),
    !state.quizCode
      ? Promise.resolve(null)
      : viewerUserId
        ? quizCompanions(state.quizCode, viewerUserId).catch(() => null)
        : countParticipants(state.quizCode)
            .then((joined) => ({ joined, participants: null, sig: null }))
            .catch(() => null),
    viewerUserId
      ? quizzesDoneFor(state, viewerUserId).catch((error) => {
          console.error("[aula-lesson] quiz finiti non letti", error);
          return null;
        })
      : Promise.resolve(undefined),
    viewerUserId
      ? topicsOf(state).catch((error) => {
          console.error("[aula-lesson] argomenti della lezione non letti", error);
          return null;
        })
      : Promise.resolve(undefined),
  ]);
  const joined = companions?.joined ?? null;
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
    ...(topics !== undefined ? { topics } : {}),
    quiz:
      quiz && state.quizCode
        ? {
            code: state.quizCode,
            status: quiz.status,
            ...(joined !== null ? { joined } : {}),
            questionCount: quiz.questionIds?.length ?? 0,
            participants: companions?.participants ?? null,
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
    ...(quizzesDone !== undefined ? { quizzesDone } : {}),
    // Chi entra o esce dal quiz cambia `rev` (solo per chi legge: le push restano sul `rev` della lezione).
    rev: companions?.sig ? `${theoryLiveRev(state)}.${companions.sig}` : theoryLiveRev(state),
  };
}

import "server-only";

import crypto from "crypto";
import { prisma } from "@/db/prisma";

/**
 * Giri di schede (REG-975). Le schede STANDARD (setId null, uguali per tutti)
 * le crea `scripts/quiz-schede-seed.ts`. Qui il titolare ne rigenera un giro
 * nuovo per la sala quiz della sua autoscuola (`studentId` null) o per un
 * allievo, con le stesse regole dello script:
 *
 * - per argomento: tutte le domande del capitolo, argomenti alternati, schede
 *   da 30 (l'ultima con il resto);
 * - d'esame: 60 schede da 30 (2 domande per capitolo 1–10, 1 da 10 capitoli
 *   scelti fra l'11 e il 25), in ordine mescolato.
 *
 * Il seme è l'id del giro: ogni giro ha domande in un ordine diverso.
 * Il capitolo demo «999» (solo staging) non ha schede, come nello standard.
 */

const SCHEDA_SIZE = 30;
const EXAM_SCHEDE_COUNT = 60;
const MAX_CHAPTER = 25;

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

type Q = { id: string; argumentId: string };

/** Argomenti alternati: mescola dentro ogni argomento, poi uno per argomento a giro. */
function interleaveByArgument(questions: Q[], rng: () => number): string[] {
  const groups = new Map<string, Q[]>();
  for (const q of questions) {
    const g = groups.get(q.argumentId) ?? [];
    g.push(q);
    groups.set(q.argumentId, g);
  }
  const ordered = seededShuffle(
    Array.from(groups.values()).map((qs) => seededShuffle(qs, rng)),
    rng,
  );
  const result: string[] = [];
  for (let round = 0, more = true; more; round++) {
    more = false;
    for (const g of ordered) {
      if (round < g.length) {
        result.push(g[round].id);
        more = true;
      }
    }
  }
  return result;
}

type SchedaRow = {
  type: "CHAPTER" | "EXAM";
  chapterId: string | null;
  schedaNumber: number;
  questionIds: string[];
  totalQuestions: number;
};

async function buildSchede(seed: string): Promise<SchedaRow[]> {
  const chapters = await prisma.quizChapter.findMany({
    where: { chapterNumber: { gte: 1, lte: MAX_CHAPTER } },
    orderBy: { chapterNumber: "asc" },
    select: {
      id: true,
      chapterNumber: true,
      // REG-979: le domande ritirate dal listato non entrano nelle schede nuove.
      questions: {
        where: { retiredAt: null },
        select: { id: true, argumentId: true },
        orderBy: { externalId: "asc" },
      },
    },
  });

  const rows: SchedaRow[] = [];
  for (const ch of chapters) {
    const ids = interleaveByArgument(ch.questions, mulberry32(hashString(`${seed}:${ch.id}`)));
    for (let i = 0; i * SCHEDA_SIZE < ids.length; i++) {
      const questionIds = ids.slice(i * SCHEDA_SIZE, (i + 1) * SCHEDA_SIZE);
      rows.push({
        type: "CHAPTER",
        chapterId: ch.id,
        schedaNumber: i + 1,
        questionIds,
        totalQuestions: questionIds.length,
      });
    }
  }

  const first10 = chapters.filter((c) => c.chapterNumber <= 10 && c.questions.length >= 2);
  const last15 = chapters.filter((c) => c.chapterNumber >= 11 && c.questions.length >= 1);
  if (first10.length === 10 && last15.length >= 10) {
    for (let i = 0; i < EXAM_SCHEDE_COUNT; i++) {
      const rng = mulberry32(hashString(`${seed}:exam-scheda-${i}`));
      const ids: string[] = [];
      for (const ch of first10) ids.push(...seededShuffle(ch.questions, rng).slice(0, 2).map((q) => q.id));
      for (const ch of seededShuffle(last15, rng).slice(0, 10)) ids.push(seededShuffle(ch.questions, rng)[0].id);
      const questionIds = seededShuffle(ids, rng);
      rows.push({
        type: "EXAM",
        chapterId: null,
        schedaNumber: i + 1,
        questionIds,
        totalQuestions: questionIds.length,
      });
    }
  }
  return rows;
}

/**
 * Crea un giro nuovo e lo rende attivo (il precedente resta, `replacedAt`,
 * così le sessioni già fatte tengono la loro scheda). `studentId` null = sala quiz.
 */
export async function createSchedaSet(input: {
  companyId: string;
  studentId: string | null;
  createdById: string;
}) {
  const id = crypto.randomUUID();
  const rows = await buildSchede(id);
  if (rows.length === 0) throw new Error("I quiz non sono ancora disponibili.");
  // Tutto insieme: nessuno vede mai un giro senza schede.
  await prisma.$transaction([
    prisma.quizSchedaSet.updateMany({
      where: { companyId: input.companyId, studentId: input.studentId, replacedAt: null },
      data: { replacedAt: new Date() },
    }),
    prisma.quizSchedaSet.create({
      data: { id, companyId: input.companyId, studentId: input.studentId, createdById: input.createdById },
    }),
    prisma.quizScheda.createMany({ data: rows.map((r) => ({ ...r, setId: id })) }),
  ]);
  return { id, schedeCount: rows.length };
}

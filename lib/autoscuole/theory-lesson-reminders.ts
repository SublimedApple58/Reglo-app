import { prisma as defaultPrisma } from "@/db/prisma";
import { notifyAutoscuolaUser, PUSH_ONLY } from "@/lib/autoscuole/notify";
import { addRomeDays, romeClock, romeDayRange } from "@/lib/autoscuole/rome-day";
import { THEORY_LESSON_REASON } from "@/lib/autoscuole/theory-attendance";

/**
 * Lezioni v2 — promemoria delle lezioni teoriche (spec 009 §3.2, §3.3, §3.9, §4; piano aula/002, Fase 7).
 * Fissi per tutte le autoscuole, solo app (push + inbox), si rispettano manutenzione e canali dell'allievo.
 *
 * - `theory_lesson_eve`: alle 19:00 del giorno prima a chi ha detto «ci sarò»; più lezioni domani → una push.
 * - `theory_lesson_soon`: 2 h prima (non prima delle 07:30, e solo se mancano ancora 30'); niente se il «ci sarò»
 *   è arrivato dopo l'ora del promemoria o se la lezione è già avviata in Aula.
 * - `theory_lesson_review`: ai presenti, 1 h dopo la fine (quella vera, se terminata in Aula). Serve l'argomento.
 * - `theory_lesson_missed`: a chi ha detto «ci sarò» ed è assente, 2 h dopo la fine, SOLO con un registro
 *   (Aula avviata o appello salvato, D4). Serve l'argomento.
 * Le lezioni avviate al volo in Aula (`origin = aula`) sono escluse da sera prima e 2 h prima.
 *
 * Anti-doppioni: registro `AutoscuolaMessageLog` con `kind + blockId + studentId` e `startsAt` nel payload: se la
 * lezione si sposta, i promemoria ripartono. Il cron gira ogni minuto: le finestre durano qualche minuto e il
 * registro tiene una sola push.
 *
 * Annullata e spostata partono subito dall'azione dell'agenda (`notifyTheoryLessonsCancelled`,
 * `notifyTheoryLessonMoved`), non da qui.
 */

/**
 * Interruttore dei promemoria dal cron. Spento: il job scrive nei log a chi avrebbe mandato cosa (senza dati
 * personali). Si accende con un secondo deploy di Trigger, dopo un giorno di log controllati (spec R5).
 */
export const THEORY_V2_REMINDERS = false;

type PrismaClientLike = typeof defaultPrisma;

export type ReminderKind = "theory_lesson_eve" | "theory_lesson_soon" | "theory_lesson_review" | "theory_lesson_missed";

const H = 3600_000;
const M = 60_000;
const EVE_TIME = "19:00";
const MORNING_FLOOR = "07:30";
const SOON_LEAD_MS = 2 * H;
const SOON_MIN_LEFT_MS = 30 * M;
const REVIEW_AFTER_MS = 1 * H;
const MISSED_AFTER_MS = 2 * H;
/** Il cron gira ogni minuto: chi salta un giro recupera entro la finestra, il registro evita i doppioni. */
const WINDOW_MS = 10 * M;

export type ReminderLesson = {
  id: string;
  companyId: string;
  startsAt: Date;
  endsAt: Date;
  origin: string | null;
  aulaStartedAt: Date | null;
  aulaEndedAt: Date | null;
  attendanceTakenAt: Date | null;
  chapter: { chapterNumber: number; title: string } | null;
  rsvps: { studentId: string; createdAt: Date }[];
  present: string[];
};

export type PlannedReminder = {
  kind: ReminderKind;
  companyId: string;
  studentId: string;
  /** Le lezioni coperte (più d'una solo per la sera prima). */
  lessons: { id: string; startsAt: Date }[];
  title: string;
  body: string;
  data: Record<string, unknown>;
};

const romeHm = (d: Date) => romeClock(d).time;

/** L'istante di Roma di una data «YYYY-MM-DD» all'ora «HH:MM». */
function romeAt(date: string, time: string): Date {
  const [h, m] = time.split(":").map(Number);
  return new Date(romeDayRange(date).start.getTime() + (h * 60 + m) * M);
}

/** Quando parte il «2 h prima»: mai prima delle 07:30 del giorno della lezione; null se non resta tempo. */
export function soonSendAt(startsAt: Date): Date | null {
  const floor = romeAt(romeClock(startsAt).date, MORNING_FLOOR);
  const at = new Date(Math.max(startsAt.getTime() - SOON_LEAD_MS, floor.getTime()));
  return startsAt.getTime() - at.getTime() >= SOON_MIN_LEFT_MS ? at : null;
}

export const dedupKey = (kind: string, blockId: string, studentId: string, startsAt: Date | string) =>
  `${kind}:${blockId}:${studentId}:${typeof startsAt === "string" ? startsAt : startsAt.toISOString()}`;

const inWindow = (now: Date, at: Date) => now.getTime() >= at.getTime() && now.getTime() < at.getTime() + WINDOW_MS;

/** Puro: i promemoria dovuti adesso, tolti quelli già nel registro. */
export function planTheoryReminders(lessons: ReminderLesson[], now: Date, sent: Set<string>): PlannedReminder[] {
  const out: PlannedReminder[] = [];
  const clock = romeClock(now);

  // Sera prima: alle 19:00, le lezioni di domani raggruppate per allievo.
  if (clock.time === EVE_TIME) {
    const { start, end } = romeDayRange(addRomeDays(clock.date, 1));
    const byStudent = new Map<string, ReminderLesson[]>();
    for (const l of lessons) {
      if (l.origin === "aula" || l.startsAt < start || l.startsAt >= end) continue;
      for (const r of l.rsvps) {
        if (sent.has(dedupKey("theory_lesson_eve", l.id, r.studentId, l.startsAt))) continue;
        byStudent.set(r.studentId, [...(byStudent.get(r.studentId) ?? []), l]);
      }
    }
    for (const [studentId, list] of byStudent) {
      const sorted = [...list].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
      const first = sorted[0];
      const body =
        sorted.length > 1
          ? `Domani hai ${sorted.length} lezioni: ${sorted.map((l) => romeHm(l.startsAt)).join(sorted.length === 2 ? " e " : ", ")}.`
          : first.chapter
            ? `${first.chapter.title} alle ${romeHm(first.startsAt)}. Ti aspettiamo in aula.`
            : `Domani alle ${romeHm(first.startsAt)} c'è lezione di teoria.`;
      out.push({
        kind: "theory_lesson_eve",
        companyId: first.companyId,
        studentId,
        lessons: sorted.map((l) => ({ id: l.id, startsAt: l.startsAt })),
        title: "Domani c'è lezione",
        body,
        data: { blockId: first.id, startsAt: first.startsAt.toISOString() },
      });
    }
  }

  for (const l of lessons) {
    const base = { companyId: l.companyId, lessons: [{ id: l.id, startsAt: l.startsAt }] };
    const data = { blockId: l.id, startsAt: l.startsAt.toISOString(), ...(l.chapter ? { chapterNumber: l.chapter.chapterNumber } : {}) };

    // Due ore prima.
    const soonAt = l.origin === "aula" || l.aulaStartedAt ? null : soonSendAt(l.startsAt);
    if (soonAt && inWindow(now, soonAt) && now < l.startsAt) {
      for (const r of l.rsvps) {
        if (r.createdAt.getTime() > soonAt.getTime()) continue;
        if (sent.has(dedupKey("theory_lesson_soon", l.id, r.studentId, l.startsAt))) continue;
        out.push({
          ...base,
          kind: "theory_lesson_soon",
          studentId: r.studentId,
          title: "Oggi c'è lezione",
          body: l.chapter ? `Alle ${romeHm(l.startsAt)}: ${l.chapter.title}.` : `Alle ${romeHm(l.startsAt)} c'è lezione di teoria.`,
          data,
        });
      }
    }

    // Dopo la lezione: solo con l'argomento (senza, §5.16: niente ripasso da proporre).
    if (!l.chapter) continue;
    const end = l.aulaEndedAt ?? l.endsAt;
    if (inWindow(now, new Date(end.getTime() + REVIEW_AFTER_MS))) {
      for (const studentId of l.present) {
        if (sent.has(dedupKey("theory_lesson_review", l.id, studentId, l.startsAt))) continue;
        out.push({
          ...base,
          kind: "theory_lesson_review",
          studentId,
          title: `Ripassa ${l.chapter.title}`,
          body: "Fissa ciò che hai sentito oggi: bastano 10 minuti.",
          data,
        });
      }
    }
    const register = Boolean(l.aulaStartedAt || l.attendanceTakenAt);
    if (register && inWindow(now, new Date(end.getTime() + MISSED_AFTER_MS))) {
      const present = new Set(l.present);
      for (const r of l.rsvps) {
        if (present.has(r.studentId)) continue;
        if (sent.has(dedupKey("theory_lesson_missed", l.id, r.studentId, l.startsAt))) continue;
        out.push({
          ...base,
          kind: "theory_lesson_missed",
          studentId: r.studentId,
          title: "Te la sei persa?",
          body: `Ripassa ${l.chapter.title}: nell'app trovi tutto il capitolo.`,
          data,
        });
      }
    }
  }
  return out;
}

/** Sotto-task di `autoscuole-reminders` (cron ogni minuto). */
export async function processTheoryLessonReminders({
  prisma = defaultPrisma,
  now = new Date(),
  enabled = THEORY_V2_REMINDERS,
}: { prisma?: PrismaClientLike; now?: Date; enabled?: boolean } = {}) {
  const until = new Date(now.getTime() + 30 * H);
  const endedFrom = new Date(now.getTime() - MISSED_AFTER_MS - WINDOW_MS);
  const endedTo = new Date(now.getTime() - REVIEW_AFTER_MS + M);
  const rows = await prisma.autoscuolaInstructorBlock.findMany({
    where: {
      reason: THEORY_LESSON_REASON,
      OR: [
        { startsAt: { gt: now, lte: until } },
        { endsAt: { gte: endedFrom, lte: endedTo } },
        { aulaEndedAt: { gte: endedFrom, lte: endedTo } },
      ],
    },
    select: {
      id: true,
      companyId: true,
      startsAt: true,
      endsAt: true,
      origin: true,
      aulaStartedAt: true,
      aulaEndedAt: true,
      attendanceTakenAt: true,
      chapter: { select: { chapterNumber: true, description: true } },
      rsvps: { select: { studentId: true, createdAt: true } },
      attendance: { where: { status: "present" }, select: { studentId: true } },
    },
    take: 2000,
  });
  if (!rows.length) return { planned: 0, sent: 0, dryRun: !enabled };
  const lessons: ReminderLesson[] = rows.map((r) => ({
    id: r.id,
    companyId: r.companyId,
    startsAt: r.startsAt,
    endsAt: r.endsAt,
    origin: r.origin,
    aulaStartedAt: r.aulaStartedAt,
    aulaEndedAt: r.aulaEndedAt,
    attendanceTakenAt: r.attendanceTakenAt,
    chapter: r.chapter ? { chapterNumber: r.chapter.chapterNumber, title: r.chapter.description.trim() } : null,
    rsvps: r.rsvps,
    present: r.attendance.map((a) => a.studentId),
  }));
  const logs = await prisma.autoscuolaMessageLog.findMany({
    where: {
      blockId: { in: lessons.map((l) => l.id) },
      kind: { in: ["theory_lesson_eve", "theory_lesson_soon", "theory_lesson_review", "theory_lesson_missed"] },
    },
    select: { kind: true, blockId: true, studentId: true, payload: true },
  });
  const sent = new Set(
    logs.map((g) => {
      const startsAt = (g.payload as { startsAt?: string } | null)?.startsAt ?? "";
      return dedupKey(g.kind ?? "", g.blockId ?? "", g.studentId ?? "", startsAt);
    }),
  );
  const planned = planTheoryReminders(lessons, now, sent);
  if (!enabled) {
    // Prova a secco: quanti e quali, mai chi né cosa (niente dati personali nei log di Trigger).
    for (const p of planned) {
      console.info("[theory-v2-reminders] prova a secco", { kind: p.kind, companyId: p.companyId, blockIds: p.lessons.map((l) => l.id) });
    }
    return { planned: planned.length, sent: 0, dryRun: true };
  }
  for (const p of planned) {
    // Una riga di registro per lezione coperta: l'anti-doppioni vale anche per la push raggruppata.
    for (const [i, lesson] of p.lessons.entries()) {
      if (i === 0) {
        await notifyAutoscuolaUser({
          companyId: p.companyId,
          kind: p.kind,
          audience: "student",
          recipient: { userId: p.studentId },
          title: p.title,
          body: p.body,
          supports: PUSH_ONLY,
          data: p.data,
          blockId: lesson.id,
          logExtra: { startsAt: lesson.startsAt.toISOString() },
        });
      } else {
        await prisma.autoscuolaMessageLog.create({
          data: {
            companyId: p.companyId,
            kind: p.kind,
            blockId: lesson.id,
            studentId: p.studentId,
            channel: "push",
            recipient: p.studentId,
            status: "skipped",
            error: "raggruppato nella push della sera prima",
            payload: { startsAt: lesson.startsAt.toISOString() },
          },
        });
      }
    }
  }
  return { planned: planned.length, sent: planned.length, dryRun: false };
}

/* ══ Annullata e spostata: subito, dall'azione dell'agenda ══════════════════ */

const DAYS = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

/** «di oggi», «di domani», «di giovedì 8 gennaio» (giorno di Roma). */
export function dayPhrase(at: Date, now: Date): { of: string; on: string } {
  const day = romeClock(at).date;
  const today = romeClock(now).date;
  if (day === today) return { of: "di oggi", on: "oggi" };
  if (day === addRomeDays(today, 1)) return { of: "di domani", on: "domani" };
  const [y, m, d] = day.split("-").map(Number);
  const wd = DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const label = `${wd} ${d} ${MONTHS[m - 1]}`;
  return { of: `di ${label}`, on: label };
}

type ChangedLesson = { id: string; companyId: string; startsAt: Date; chapterTitle: string | null };

/** Puro: un messaggio per allievo; più lezioni (tutta la serie) → «N lezioni annullate». */
export function cancelledTexts(lessons: ChangedLesson[], now: Date): { title: string; body: string } {
  const future = [...lessons].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  if (future.length > 1) return { title: `${future.length} lezioni annullate`, body: "Le lezioni di teoria a cui avevi detto «ci sarò» non si fanno più." };
  const l = future[0];
  const when = `${dayPhrase(l.startsAt, now).of} alle ${romeHm(l.startsAt)}`;
  return {
    title: "Lezione annullata",
    body: l.chapterTitle ? `Quella ${when} su ${l.chapterTitle} non si fa più.` : `La lezione di teoria ${when} non si fa più.`,
  };
}

export function movedText(lesson: ChangedLesson, now: Date): { title: string; body: string } {
  const when = `${dayPhrase(lesson.startsAt, now).on} alle ${romeHm(lesson.startsAt)}`;
  return { title: "Lezione spostata", body: `${lesson.chapterTitle ?? "La lezione di teoria"} ora è ${when}.` };
}

/**
 * PRIMA di cancellare (D12: la cascade si porterebbe via i «ci sarò»): legge gli iscritti delle lezioni future e
 * restituisce l'invio, da far partire dopo la cancellazione: una push per allievo e il registro
 * (`kind = theory_lesson_cancelled`, `startsAt` e argomento nel payload: la riga «Annullata» del tab Lezioni si
 * ricostruisce da lì). Non lancia mai.
 */
export async function prepareTheoryLessonsCancelled(blockIds: string[], now: Date = new Date()): Promise<() => Promise<void>> {
  const noop = async () => {};
  try {
    if (!blockIds.length) return noop;
    const blocks = await defaultPrisma.autoscuolaInstructorBlock.findMany({
      where: { id: { in: blockIds }, reason: THEORY_LESSON_REASON, startsAt: { gt: now }, aulaStartedAt: null },
      select: {
        id: true,
        companyId: true,
        startsAt: true,
        chapter: { select: { description: true } },
        rsvps: { select: { studentId: true } },
      },
    });
    const byStudent = new Map<string, ChangedLesson[]>();
    for (const b of blocks) {
      const l = { id: b.id, companyId: b.companyId, startsAt: b.startsAt, chapterTitle: b.chapter?.description.trim() ?? null };
      for (const r of b.rsvps) byStudent.set(r.studentId, [...(byStudent.get(r.studentId) ?? []), l]);
    }
    if (!byStudent.size) return noop;
    return async () => {
    for (const [studentId, list] of byStudent) {
      const { title, body } = cancelledTexts(list, now);
      const first = [...list].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0];
      await notifyAutoscuolaUser({
        companyId: first.companyId,
        kind: "theory_lesson_cancelled",
        audience: "student",
        recipient: { userId: studentId },
        title,
        body,
        supports: PUSH_ONLY,
        data: { blockId: first.id, startsAt: first.startsAt.toISOString(), count: list.length },
        blockId: first.id,
        logExtra: { startsAt: first.startsAt.toISOString(), chapterTitle: first.chapterTitle, count: list.length },
      });
    }
    };
  } catch (e) {
    console.error("[theory-lesson-cancelled] iscritti non letti", e);
    return noop;
  }
}

/** Dopo lo spostamento (cambia `startsAt`): push a chi ha detto «ci sarò» (l'adesione resta). Non lancia mai. */
export async function notifyTheoryLessonMoved(blockId: string, previousStartsAt: Date, now: Date = new Date()): Promise<void> {
  try {
    const b = await defaultPrisma.autoscuolaInstructorBlock.findFirst({
      where: { id: blockId, reason: THEORY_LESSON_REASON },
      select: {
        id: true,
        companyId: true,
        startsAt: true,
        aulaStartedAt: true,
        chapter: { select: { description: true } },
        rsvps: { select: { studentId: true } },
      },
    });
    if (!b || b.aulaStartedAt || b.startsAt.getTime() === previousStartsAt.getTime() || b.startsAt <= now) return;
    const l = { id: b.id, companyId: b.companyId, startsAt: b.startsAt, chapterTitle: b.chapter?.description.trim() ?? null };
    const { title, body } = movedText(l, now);
    for (const r of b.rsvps) {
      await notifyAutoscuolaUser({
        companyId: b.companyId,
        kind: "theory_lesson_moved",
        audience: "student",
        recipient: { userId: r.studentId },
        title,
        body,
        supports: PUSH_ONLY,
        data: { blockId: b.id, startsAt: b.startsAt.toISOString() },
        blockId: b.id,
        logExtra: { startsAt: b.startsAt.toISOString(), previousStartsAt: previousStartsAt.toISOString() },
      });
    }
  } catch (e) {
    console.error("[theory-lesson-moved] push non partita", e);
  }
}

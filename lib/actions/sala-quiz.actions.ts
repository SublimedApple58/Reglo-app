"use server";

import { z } from "zod";
import { prisma } from "@/db/prisma";
import { formatError } from "@/lib/utils";
import { requireServiceAccess } from "@/lib/service-access";
import { isOwner } from "@/lib/autoscuole/roles";
import { createPairingCode, isSalaQuizAvailable } from "@/lib/sala-quiz/server";
import { ensureQuizCode, regenerateQuizCode } from "@/lib/sala-quiz/quiz-code";
import { createSchedaSet } from "@/lib/autoscuole/quiz-schede-generator";
import { AUTOSCUOLE_CACHE_SEGMENTS, invalidateAutoscuoleCache } from "@/lib/autoscuole/cache";

// Impostazioni › Sala quiz (REG-975): il titolare collega le postazioni con un
// codice a 6 cifre, le vede e le scollega. Vedi docs/features/sala-quiz.md.

async function requireOwner() {
  const context = await requireServiceAccess("AUTOSCUOLE");
  if (!isOwner(context.membership.autoscuolaRole)) {
    throw new Error("Operazione non consentita.");
  }
  return context;
}

/**
 * Solo il titolare (`OWNER`): codice quiz e rigenerazione delle schede non li
 * vedono né il titolare-istruttore né l'istruttore (scelta di Tiziano, 16/12/2026).
 */
async function requireTitolare() {
  const context = await requireServiceAccess("AUTOSCUOLE");
  if (context.membership.autoscuolaRole !== "OWNER") {
    throw new Error("Operazione non consentita.");
  }
  return context;
}

const studentIdSchema = z.string().uuid();

/** Le schede che si fanno davvero: d'esame e dei 25 argomenti. */
const SCHEDE_IN_USE = {
  OR: [{ type: "EXAM" as const }, { type: "CHAPTER" as const, chapter: { chapterNumber: { lte: 25 } } }],
};

/** Giro di schede attivo (null = schede standard) e quando è stato creato. */
async function activeSet(companyId: string, studentId: string | null) {
  return prisma.quizSchedaSet.findFirst({
    where: { companyId, studentId, replacedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true },
  });
}

async function requireStudentOf(companyId: string, studentId: string) {
  const member = await prisma.companyMember.findFirst({
    where: { companyId, userId: studentId, autoscuolaRole: "STUDENT" },
    select: { quizSeatGrantedAt: true },
  });
  if (!member) throw new Error("Allievo non trovato.");
  return member;
}

export async function getSalaQuizSettings() {
  try {
    const { membership, company } = await requireOwner();
    const available = isSalaQuizAvailable({
      id: company.id,
      name: company.name,
      maintenanceScope: company.maintenanceScope,
      services: company.services,
    });
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const stations = await prisma.quizStation.findMany({
      where: { companyId: membership.companyId, revokedAt: null },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        lastSeenAt: true,
        createdAt: true,
        _count: { select: { quizSessions: { where: { startedAt: { gt: weekAgo } } } } },
      },
    });
    const set = await activeSet(membership.companyId, null);
    const schedeCount = await prisma.quizScheda.count({ where: { setId: set?.id ?? null, ...SCHEDE_IN_USE } });
    return {
      success: true as const,
      data: {
        available,
        // Solo il titolare (OWNER) rigenera le schede della sala quiz.
        canRegenerateSchede: membership.autoscuolaRole === "OWNER",
        // 0 = nessuna scheda nel banco: la sezione non si mostra.
        schedeCount,
        schedeRegeneratedAt: set?.createdAt.toISOString() ?? null,
        stations: stations.map((s) => ({
          id: s.id,
          name: s.name,
          lastSeenAt: s.lastSeenAt?.toISOString() ?? null,
          createdAt: s.createdAt.toISOString(),
          quizzesThisWeek: s._count.quizSessions,
        })),
      },
    };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function createSalaQuizPairingCode() {
  try {
    const { membership, company } = await requireOwner();
    if (
      !isSalaQuizAvailable({
        id: company.id,
        name: company.name,
        maintenanceScope: company.maintenanceScope,
        services: company.services,
      })
    ) {
      throw new Error("La sala quiz si usa con il modulo Teoria attivo.");
    }
    const { code, expiresAt } = await createPairingCode(membership.companyId, membership.userId);
    return { success: true as const, data: { code, expiresAt: expiresAt.toISOString() } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

export async function revokeSalaQuizStation(input: { stationId: string }) {
  try {
    const { membership } = await requireOwner();
    const { stationId } = z.object({ stationId: z.string().uuid() }).parse(input);
    const now = new Date();
    const updated = await prisma.quizStation.updateMany({
      where: { id: stationId, companyId: membership.companyId, revokedAt: null },
      data: { revokedAt: now },
    });
    if (updated.count !== 1) throw new Error("Postazione non trovata.");
    // Chi era collegato lì esce subito.
    await prisma.quizStationSession.updateMany({
      where: { stationId, endedAt: null },
      data: { endedAt: now },
    });
    return { success: true as const, data: { stationId } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

// ── Tab Quiz dell'allievo: sezione «Sala quiz» (solo titolare) ──────────────

/** Codice quiz dell'allievo (creato se manca). `code` null senza posto quiz. */
export async function getStudentSalaQuiz(studentId: string) {
  try {
    const { membership } = await requireTitolare();
    const id = studentIdSchema.parse(studentId);
    await requireStudentOf(membership.companyId, id);
    const code = await ensureQuizCode(membership.companyId, id);
    if (!code) return { success: true as const, data: { code, schede: null } };
    return { success: true as const, data: { code, schede: await studentSchedeInfo(membership.companyId, id) } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/** Codice nuovo: quello vecchio non vale più, chi era collegato in sala esce. */
export async function regenerateStudentQuizCode(studentId: string) {
  try {
    const { membership } = await requireTitolare();
    const id = studentIdSchema.parse(studentId);
    const member = await requireStudentOf(membership.companyId, id);
    if (!member.quizSeatGrantedAt) throw new Error("L'allievo non ha i quiz attivi.");
    const code = await regenerateQuizCode(membership.companyId, id);
    return { success: true as const, data: { code } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/** Schede dell'allievo: giro attivo, quante ne ha fatte (completate) e quante sono. */
async function studentSchedeInfo(companyId: string, studentId: string) {
  const set = await activeSet(companyId, studentId);
  const setId = set?.id ?? null;
  const [total, done] = await Promise.all([
    prisma.quizScheda.count({ where: { setId, ...SCHEDE_IN_USE } }),
    prisma.quizSession.findMany({
      where: {
        companyId,
        studentId,
        status: "completed",
        mode: { in: ["SCHEDA", "SCHEDA_ESAME"] },
        scheda: { is: { setId } },
      },
      distinct: ["schedaId"],
      select: { schedaId: true },
    }),
  ]);
  return { regeneratedAt: set?.createdAt.toISOString() ?? null, done: done.length, total };
}

// ── Rigenerare le schede (solo titolare) ─────────────────────────────────────

/**
 * Giro nuovo di schede per chi usa la sala quiz senza profilo. Le sessioni
 * anonime già fatte tengono le loro schede (nessuno storico da perdere).
 */
export async function regenerateSalaQuizSchede() {
  try {
    const { membership } = await requireTitolare();
    const set = await createSchedaSet({
      companyId: membership.companyId,
      studentId: null,
      createdById: membership.userId,
    });
    return { success: true as const, data: { regeneratedAt: new Date().toISOString(), count: set.schedeCount } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

/**
 * Giro nuovo di schede per l'allievo. Le schede fatte restano nello storico e
 * le statistiche (per domanda) non cambiano; una scheda in corso la finisce,
 * il giro nuovo vale dalla scheda dopo. L'app mobile non cambia: legge le
 * schede dagli stessi endpoint.
 */
export async function regenerateStudentSchede(studentId: string) {
  try {
    const { membership } = await requireTitolare();
    const id = studentIdSchema.parse(studentId);
    const member = await requireStudentOf(membership.companyId, id);
    if (!member.quizSeatGrantedAt) throw new Error("L'allievo non ha i quiz attivi.");
    await createSchedaSet({ companyId: membership.companyId, studentId: id, createdById: membership.userId });
    await invalidateAutoscuoleCache({
      companyId: membership.companyId,
      segments: [AUTOSCUOLE_CACHE_SEGMENTS.QUIZ],
    });
    return { success: true as const, data: { schede: await studentSchedeInfo(membership.companyId, id) } };
  } catch (error) {
    return { success: false as const, message: formatError(error) };
  }
}

"use server";

import { z } from "zod";
import { prisma } from "@/db/prisma";
import { formatError } from "@/lib/utils";
import { requireServiceAccess } from "@/lib/service-access";
import { isOwner } from "@/lib/autoscuole/roles";
import { createPairingCode, isSalaQuizAvailable } from "@/lib/sala-quiz/server";
import { ensureQuizCode, regenerateQuizCode } from "@/lib/sala-quiz/quiz-code";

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
    return {
      success: true as const,
      data: {
        available,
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
    return { success: true as const, data: { code } };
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

"use server";

import { z } from "zod";
import { prisma } from "@/db/prisma";
import { formatError } from "@/lib/utils";
import { requireServiceAccess } from "@/lib/service-access";
import { isOwner } from "@/lib/autoscuole/roles";
import { createPairingCode, isSalaQuizAvailable } from "@/lib/sala-quiz/server";

// Impostazioni › Sala quiz (REG-975): il titolare collega le postazioni con un
// codice a 6 cifre, le vede e le scollega. Vedi docs/features/sala-quiz.md.

async function requireOwner() {
  const context = await requireServiceAccess("AUTOSCUOLE");
  if (!isOwner(context.membership.autoscuolaRole)) {
    throw new Error("Operazione non consentita.");
  }
  return context;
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

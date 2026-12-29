import "server-only";



import { prisma } from "@/db/prisma";
import { recordPortaleSnapshot } from "@/lib/portale/credentials";
import { parsePortaleSnapshot } from "@/lib/portale/snapshot";

import { mapPortaleReading, sectionsFromReading, type PortaleReading } from "./map";

const asDate = (iso: string | undefined) => (iso ? new Date(iso.length === 10 ? `${iso}T00:00:00.000Z` : `${iso}Z`) : undefined);

/**
 * Applica una lettura del Portale (REG-882, piano 014): aggiorna le pratiche
 * abbinate e scrive le sezioni della vista. La chiama il lettore dopo il giro
 * col PIN (W0); qui niente parla col Portale.
 */
export async function applyPortaleReading(companyId: string, reading: PortaleReading) {
  // Regola di Tiziano (22/12): i dati veri dell'autoscuola pilota non finiscono
  // nei DB dev o staging. La scrittura parte solo con l'interruttore esplicito.
  if (process.env.PORTALE_APPLY_READING !== "1") {
    throw new Error("Scrittura della lettura del Portale spenta (PORTALE_APPLY_READING).");
  }
  const cases = await prisma.autoscuolaCase.findMany({
    where: { companyId, status: { not: "closed" } },
    select: {
      id: true,
      marcaOperativa: true,
      status: true,
      student: { select: { taxCode: true, firstName: true, lastName: true } },
    },
  });
  const { patches, unmatched } = mapPortaleReading(reading, cases);
  const now = new Date(reading.readAt);
  await prisma.$transaction(
    patches.map(({ caseId, ...p }) =>
      prisma.autoscuolaCase.update({
        where: { id: caseId },
        data: {
          marcaOperativa: p.marcaOperativa,
          ministryProtocol: p.ministryProtocol,
          ministryStatus: p.ministryStatus,
          paymentCode: p.paymentCode,
          pinkSheetStatino: p.pinkSheetStatino,
          pinkSheetIssuedAt: asDate(p.pinkSheetIssuedAt),
          pinkSheetExpiresAt: asDate(p.pinkSheetExpiresAt),
          theoryExamAt: asDate(p.theoryExamAt),
          drivingExamAt: asDate(p.drivingExamAt),
          status: p.status,
          lastSyncedAt: now,
        },
      }),
    ),
  );

  // Sezioni nuove sopra la lettura di prima (uffici e avvisi restano).
  const row = await prisma.portaleCredential.findUnique({ where: { companyId }, select: { snapshot: true } });
  const prev = parsePortaleSnapshot(row?.snapshot) ?? { version: 1 as const, province: null, offices: [], sections: [], pinRequired: false };
  const fresh = sectionsFromReading(reading);
  const keys = new Set(fresh.map((s) => s.key));
  await recordPortaleSnapshot(companyId, {
    ...prev,
    pinRequired: false,
    sections: [...fresh, ...prev.sections.filter((s) => !keys.has(s.key))],
  });
  return { updated: patches.length, unmatched };
}

export type { PortaleReading };

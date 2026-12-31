/**
 * REG-882 piano 023, fase 4 — «Esame da prenotare» per la lista allievi: gli allievi la cui pratica, nell'ultima
 * lettura del Portale, si può prenotare e non ha prenotazione, e che non hanno già un esame in agenda.
 * Stessa regola della scheda (`vistaPortaleAllievo().daPrenotare`), calcolata per tutta l'autoscuola in tre query.
 * Solo dentro l'autoscuola data; niente nomi né codici nei log.
 */
import type { PrismaClient } from "@prisma/client";

import { ANY_EXAM_TYPES } from "@/lib/autoscuole/exam-kind";
import type { ValorePratica } from "@/lib/portale/coda/pratica";
import { vistaPortaleAllievo } from "@/lib/portale/vista-allievo";

/** Letture `pratica` guardate (le più recenti): basta e avanza per un'autoscuola. */
const MAX_LETTURE = 1000;

export async function caricaEsamiDaPrenotare(prisma: PrismaClient, o: { companyId: string; ora?: Date }): Promise<string[]> {
  const ora = o.ora ?? new Date();
  const letture = await prisma.portaleLettura.findMany({
    where: { companyId: o.companyId, tipo: "pratica" },
    orderBy: { lettoAt: "desc" },
    take: MAX_LETTURE,
    select: { parametri: true, valore: true, lettoAt: true },
  });
  // la più recente per pratica
  const perPratica = new Map<string, { valore: ValorePratica; lettoAt: Date }>();
  for (const l of letture) {
    const caseId = (l.parametri as { caseId?: unknown } | null)?.caseId;
    if (typeof caseId === "string" && !perPratica.has(caseId)) perPratica.set(caseId, { valore: l.valore as unknown as ValorePratica, lettoAt: l.lettoAt });
  }
  if (!perPratica.size) return [];
  const pratiche = await prisma.autoscuolaCase.findMany({
    where: { companyId: o.companyId, id: { in: [...perPratica.keys()] }, OR: [{ licensePath: { status: "active" } }, { licensePathId: null }] },
    select: { id: true, studentId: true, marcaOperativa: true, ministryStatus: true, pinkSheetExpiresAt: true },
  });
  if (!pratiche.length) return [];
  const esami = await prisma.autoscuolaAppointment.findMany({
    where: {
      companyId: o.companyId,
      studentId: { in: pratiche.map((p) => p.studentId) },
      type: { in: [...ANY_EXAM_TYPES] },
      status: { notIn: ["cancelled"] },
      startsAt: { gte: new Date(ora.getTime() - 86_400_000) },
    },
    orderBy: { startsAt: "asc" },
    select: { studentId: true, startsAt: true, createdAt: true },
  });
  const esamePer = new Map<string, { startsAt: Date; creatoAt: Date }>();
  for (const e of esami) if (e.studentId && !esamePer.has(e.studentId)) esamePer.set(e.studentId, { startsAt: e.startsAt, creatoAt: e.createdAt });

  const out: string[] = [];
  for (const p of pratiche) {
    const v = vistaPortaleAllievo({
      gestionale: true,
      pratica: p,
      lettura: perPratica.get(p.id) ?? null,
      ops: [],
      esameInAgenda: esamePer.get(p.studentId) ?? null,
      guideObbligatorieFatte: null,
      ora,
    });
    if (v?.daPrenotare && !out.includes(p.studentId)) out.push(p.studentId);
  }
  return out;
}

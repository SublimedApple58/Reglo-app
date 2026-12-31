/**
 * REG-882 piano 023, fase 1 — carica dal DB ciò che serve a `vistaPortaleAllievo` (puro) per un allievo.
 * Col modulo Gestionale spento non fa nessuna query sul Portale e restituisce null: la scheda resta com'è.
 * Solo dentro l'autoscuola data. Niente nomi né codici nei log.
 */
import type { PrismaClient } from "@prisma/client";

import { findCurrentCase } from "@/lib/autoscuole/cases";
import { ANY_EXAM_TYPES } from "@/lib/autoscuole/exam-kind";
import { isGestionaleEnabled } from "@/lib/autoscuole/gestionale";
import type { ValorePratica } from "@/lib/portale/coda/pratica";
import type { OpStato } from "@/lib/portale/coda/stato-lettura";
import { vistaPortaleAllievo, type PortaleAllievo } from "@/lib/portale/vista-allievo";

export async function caricaVistaPortaleAllievo(
  prisma: PrismaClient,
  o: { companyId: string; studentId: string; guideObbligatorieFatte: number | null; ora?: Date; gestionale?: boolean },
): Promise<PortaleAllievo | null> {
  const gestionale = o.gestionale ?? (await isGestionaleEnabled(o.companyId));
  if (!gestionale) return null;
  const pratica = await findCurrentCase(prisma, { companyId: o.companyId, studentId: o.studentId }, { id: true, marcaOperativa: true, ministryStatus: true, pinkSheetExpiresAt: true });
  if (!pratica) return null;
  const ora = o.ora ?? new Date();
  const perPratica = { path: ["caseId"], equals: pratica.id };
  const [lettura, ops, esame] = await Promise.all([
    prisma.portaleLettura.findFirst({ where: { companyId: o.companyId, tipo: "pratica", parametri: perPratica }, orderBy: { lettoAt: "desc" }, select: { valore: true, lettoAt: true } }),
    prisma.portaleOperazione.findMany({
      where: { companyId: o.companyId, natura: "lettura", tipo: "pratica", parametri: perPratica },
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: { stato: true, tentativi: true, ultimoEsito: true, ultimaFamiglia: true, ultimoTentativoAt: true, prossimoTentativo: true, updatedAt: true },
    }),
    prisma.autoscuolaAppointment.findFirst({
      where: { companyId: o.companyId, studentId: o.studentId, type: { in: [...ANY_EXAM_TYPES] }, status: { notIn: ["cancelled"] }, startsAt: { gte: new Date(ora.getTime() - 86_400_000) } },
      orderBy: { startsAt: "asc" },
      select: { startsAt: true, createdAt: true },
    }),
  ]);
  return vistaPortaleAllievo({
    gestionale,
    pratica,
    lettura: lettura ? { valore: lettura.valore as unknown as ValorePratica, lettoAt: lettura.lettoAt } : null,
    ops: ops as OpStato[],
    esameInAgenda: esame ? { startsAt: esame.startsAt, creatoAt: esame.createdAt } : null,
    guideObbligatorieFatte: o.guideObbligatorieFatte,
    ora,
  });
}

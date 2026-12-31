/**
 * REG-882 piano 023, fase 1 — carica dal DB ciò che serve a `vistaPortaleAllievo` (puro) per un allievo.
 * Col modulo Gestionale spento non fa nessuna query sul Portale e restituisce null: la scheda resta com'è.
 * Solo dentro l'autoscuola data. Niente nomi né codici nei log.
 */
import type { PrismaClient } from "@prisma/client";

import { findCurrentCase } from "@/lib/autoscuole/cases";
import { ANY_EXAM_TYPES } from "@/lib/autoscuole/exam-kind";
import { isGestionaleEnabled } from "@/lib/autoscuole/gestionale";
import { lessonsApply, REQUIRED_LESSONS, type LessonKind } from "@/lib/portale/driving-lessons/build";
import type { ValorePratica } from "@/lib/portale/coda/pratica";
import type { OpStato } from "@/lib/portale/coda/stato-lettura";
import { vistaPortaleAllievo, type PortaleAllievo } from "@/lib/portale/vista-allievo";

export async function caricaVistaPortaleAllievo(
  prisma: PrismaClient,
  o: { companyId: string; studentId: string; guideObbligatorieFatte?: number | null; ora?: Date; gestionale?: boolean },
): Promise<PortaleAllievo | null> {
  const gestionale = o.gestionale ?? (await isGestionaleEnabled(o.companyId));
  if (!gestionale) return null;
  const pratica = await findCurrentCase(prisma, { companyId: o.companyId, studentId: o.studentId }, { id: true, marcaOperativa: true, ministryStatus: true, pinkSheetExpiresAt: true, pinkSheetIssuedAt: true, category: true, licensePath: { select: { licenseCategory: true } } });
  if (!pratica) return null;
  const ora = o.ora ?? new Date();
  const perPratica = { path: ["caseId"], equals: pratica.id };
  const [lettura, ops, esame, fatte] = await Promise.all([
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
    o.guideObbligatorieFatte !== undefined ? Promise.resolve(o.guideObbligatorieFatte) : guideObbligatorieFatte(prisma, o.companyId, o.studentId, pratica),
  ]);
  return vistaPortaleAllievo({
    gestionale,
    pratica,
    lettura: lettura ? { valore: lettura.valore as unknown as ValorePratica, lettoAt: lettura.lettoAt } : null,
    ops: ops as OpStato[],
    esameInAgenda: esame ? { startsAt: esame.startsAt, creatoAt: esame.createdAt } : null,
    guideObbligatorieFatte: fatte,
    ora,
  });
}

const TIPI = Object.keys(REQUIRED_LESSONS) as LessonKind[];

/** Guide obbligatorie fatte e registrabili (come l'anteprima delle esercitazioni): solo patente B, dopo il foglio rosa, le prime ore di ogni tipo. */
async function guideObbligatorieFatte(
  prisma: PrismaClient,
  companyId: string,
  studentId: string,
  pratica: { pinkSheetIssuedAt: Date | null; category: string | null; licensePath: { licenseCategory: string | null } | null },
): Promise<number | null> {
  if (!pratica.pinkSheetIssuedAt || !lessonsApply(pratica.licensePath?.licenseCategory ?? pratica.category)) return null;
  const righe = await prisma.autoscuolaAppointment.findMany({
    where: { companyId, studentId, status: "completed", startsAt: { gte: pratica.pinkSheetIssuedAt }, OR: [{ type: { in: TIPI } }, { types: { hasSome: TIPI } }] },
    select: { type: true, types: true },
  });
  const usate: Record<LessonKind, number> = { extraurbano: 0, autostrada: 0, notturna: 0 };
  for (const r of righe) {
    const k = (TIPI.find((t) => r.types.includes(t)) ?? r.type) as LessonKind;
    if (k in usate && usate[k] < REQUIRED_LESSONS[k]) usate[k] += 1;
  }
  return TIPI.reduce((n, k) => n + usate[k], 0);
}

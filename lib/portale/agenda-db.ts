/**
 * REG-882 piano 023, fase 3 — ciò che l'agenda sa dal Portale, in una GET sola (prefetch all'apertura):
 * - `sedute`: le «Sedute del Portale» per «Quando» di «Nuovo esame» (prime 3 per tipo, con posti);
 * - `sospesi`: «Esame del Portale non in agenda» (foglio «N in sospeso»).
 * Solo dentro l'autoscuola data. Niente nomi né codici nei log.
 */
import type { PrismaClient } from "@prisma/client";

import { ANY_EXAM_TYPES, examKindOf } from "@/lib/autoscuole/exam-kind";
import { romaOra } from "@/lib/portale/coda/pianificatore";
import { lettureDelTipo } from "@/lib/portale/coda/risultati";
import { quando } from "@/lib/portale/coda/stato-lettura";
import { esamiNonInAgenda, type EsamePortaleNonInAgenda } from "@/lib/portale/reading/esami-non-in-agenda";
import { seduteDaLetture } from "@/lib/portale/reading/sedute-da-letture";
import { seduteFinte } from "@/lib/portale/reading/sedute-finte";
import { seduteDelTipo, seduteNuovoEsame, type SedutaNuovoEsame } from "@/lib/portale/reading/sedute-nuovo-esame";
import { sedutePerVista } from "@/lib/portale/reading/sedute-view";
import { parsePortaleSnapshot } from "@/lib/portale/snapshot";

export type PortaleAgenda = {
  sedute: { letti: string | null; driving: SedutaNuovoEsame[]; theory: SedutaNuovoEsame[] };
  sospesi: EsamePortaleNonInAgenda[];
};

export async function caricaPortaleAgenda(prisma: PrismaClient, o: { companyId: string; ora?: Date }): Promise<PortaleAgenda> {
  const ora = o.ora ?? new Date();
  const oggi = romaOra(ora).giorno;
  const [row, letSedute, letIscritti, pratiche, esami] = await Promise.all([
    prisma.portaleCredential.findUnique({ where: { companyId: o.companyId }, select: { snapshot: true } }),
    lettureDelTipo(prisma as never, o.companyId, "sedute"),
    lettureDelTipo(prisma as never, o.companyId, "iscritti-sedute", 10),
    prisma.autoscuolaCase.findMany({ where: { companyId: o.companyId, marcaOperativa: { not: null } }, orderBy: { createdAt: "desc" }, select: { studentId: true, marcaOperativa: true } }),
    prisma.autoscuolaAppointment.findMany({
      where: { companyId: o.companyId, type: { in: [...ANY_EXAM_TYPES] }, status: { notIn: ["cancelled"] }, startsAt: { gte: new Date(ora.getTime() - 86_400_000) } },
      select: { studentId: true, type: true, startsAt: true },
    }),
  ]);

  // sedute: dalla coda, altrimenti dal vecchio lettore; finte solo in sviluppo (come la GET delle sedute)
  const read = seduteDaLetture(letSedute) ?? parsePortaleSnapshot(row?.snapshot)?.examSessions ?? null;
  let rows = read?.rows ?? [];
  let readAt = read?.readAt ?? null;
  if (!read && process.env.PORTALE_SEDUTE_FINTE === "1" && !process.env.VERCEL) {
    rows = seduteFinte(ora);
    readAt = ora.toISOString();
  }
  const tutte = seduteNuovoEsame(sedutePerVista(rows), oggi);

  const sospesi = esamiNonInAgenda({
    letture: letIscritti,
    pratiche: pratiche.filter((p): p is { studentId: string; marcaOperativa: string } => Boolean(p.studentId)),
    esamiInAgenda: esami.flatMap((e) => {
      const kind = examKindOf(e.type);
      return e.studentId && kind ? [{ studentId: e.studentId, kind, day: romaOra(e.startsAt).giorno }] : [];
    }),
    oggi,
  });

  return {
    sedute: { letti: readAt ? quando(readAt, ora) : null, driving: seduteDelTipo(tutte, "driving"), theory: seduteDelTipo(tutte, "theory") },
    sospesi,
  };
}

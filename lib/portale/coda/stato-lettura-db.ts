/**
 * REG-882 piano 021 — lo stato dell'ultima lettura di una pagina, dal DB (ultime operazioni della coda per i
 * tipi della pagina). La logica sta in `stato-lettura.ts` (puro).
 */
import { giroAccesoDaEnv, statoLettura, type OpStato, type StatoLettura } from "@/lib/portale/coda/stato-lettura";

type PrismaLike = { portaleOperazione: { findMany(a: unknown): Promise<unknown[]> } };

export async function statoLetturaDb(
  prisma: PrismaLike,
  o: { companyId: string; tipi: string[]; lettoAt: Date | string | null; participio: string; ora?: Date; mai?: string },
): Promise<StatoLettura> {
  const ops = (await prisma.portaleOperazione.findMany({
    where: { companyId: o.companyId, natura: "lettura", tipo: { in: o.tipi } },
    orderBy: { updatedAt: "desc" },
    take: 20,
    select: { stato: true, tentativi: true, ultimoEsito: true, ultimaFamiglia: true, ultimoTentativoAt: true, prossimoTentativo: true, updatedAt: true },
  })) as OpStato[];
  return statoLettura({ ops, lettoAt: o.lettoAt, ora: o.ora ?? new Date(), participio: o.participio, giroAcceso: giroAccesoDaEnv(), mai: o.mai });
}

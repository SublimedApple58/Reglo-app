import type { Prisma } from "@prisma/client";

import { prisma } from "@/db/prisma";

/**
 * La pratica dell'allievo (`AutoscuolaCase`, REG-847 — gestionale T-1.5).
 *
 * Una pratica per percorso patente (`licensePathId` unico). La usano il
 * fascicolo (F1: incomplete ↔ ready) e la Motorizzazione (F3: tutto il resto),
 * con gli stessi nomi: plans/gestionale/002 §8.2 e 003 §2.3.
 *
 * Nascita e chiusura seguono il percorso e passano da
 * `lib/autoscuole/license-path-writes.ts`: chi apre o chiude un percorso non
 * deve ricordarsi della pratica.
 */

import { isOpenCaseStatus } from "./case-status";

export * from "./case-status";

type Db = Prisma.TransactionClient | typeof prisma;

type CaseRowLike = {
  id: string;
  status: string;
  licensePathId?: string | null;
  createdAt: Date;
  updatedAt?: Date;
};

/**
 * La pratica "corrente" tra quelle di un allievo, senza query: quella del
 * percorso aperto se c'e', altrimenti la pratica aperta aggiornata per ultima,
 * altrimenti la piu' recente. Serve ai lettori che caricano gia' le pratiche in
 * blocco (lista allievi, dettaglio allievo).
 */
export function pickCurrentCase<T extends CaseRowLike>(
  cases: readonly T[],
  openPathId?: string | null,
): T | null {
  if (!cases.length) return null;
  if (openPathId) {
    const ofPath = cases.find((c) => c.licensePathId === openPathId);
    if (ofPath) return ofPath;
  }
  const byRecent = [...cases].sort(
    (a, b) =>
      (b.updatedAt ?? b.createdAt).getTime() - (a.updatedAt ?? a.createdAt).getTime(),
  );
  return byRecent.find((c) => isOpenCaseStatus(c.status)) ?? byRecent[0] ?? null;
}

/**
 * La pratica corrente dell'allievo, con una query: quella del percorso aperto,
 * altrimenti la piu' recente. Null se l'allievo non ne ha nessuna.
 */
export async function findCurrentCase<S extends Prisma.AutoscuolaCaseSelect>(
  db: Db,
  params: { companyId: string; studentId: string },
  select: S,
) {
  const ofOpenPath = await db.autoscuolaCase.findFirst({
    where: {
      companyId: params.companyId,
      studentId: params.studentId,
      licensePath: { status: "active" },
    },
    select,
  });
  if (ofOpenPath) return ofOpenPath;
  return db.autoscuolaCase.findFirst({
    where: { companyId: params.companyId, studentId: params.studentId },
    orderBy: { createdAt: "desc" },
    select,
  });
}

/**
 * La pratica di un percorso, creandola se manca. Idempotente: l'indice unico su
 * `licensePathId` garantisce che ce ne sia una sola.
 *
 * Un percorso nuovo che trova una pratica scollegata dello stesso allievo (righe
 * storiche, o la pratica creata da un flusso vecchio) se la prende invece di
 * crearne un'altra: le date d'esame scritte li' restano all'allievo.
 */
export async function ensureCaseForPath(
  tx: Prisma.TransactionClient,
  path: {
    id: string;
    companyId: string;
    studentId: string;
    licenseCategory: string | null;
    status: string;
  },
): Promise<{ id: string; status: string }> {
  const existing = await tx.autoscuolaCase.findUnique({
    where: { licensePathId: path.id },
    select: { id: true, status: true },
  });
  if (existing) return existing;

  const isOpenPath = path.status === "active";

  const orphan = isOpenPath
    ? await tx.autoscuolaCase.findFirst({
        where: {
          companyId: path.companyId,
          studentId: path.studentId,
          licensePathId: null,
          status: { not: "closed" },
        },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      })
    : null;
  if (orphan) {
    return tx.autoscuolaCase.update({
      where: { id: orphan.id },
      data: { licensePathId: path.id, category: path.licenseCategory },
      select: { id: true, status: true },
    });
  }

  return tx.autoscuolaCase.create({
    data: {
      companyId: path.companyId,
      studentId: path.studentId,
      licensePathId: path.id,
      category: path.licenseCategory,
      status: isOpenPath ? "incomplete" : "closed",
    },
    select: { id: true, status: true },
  });
}

/** Chiude la pratica di un percorso che si e' chiuso. Niente se non c'e'. */
export async function closeCaseForPath(
  tx: Prisma.TransactionClient,
  licensePathId: string,
): Promise<void> {
  await tx.autoscuolaCase.updateMany({
    where: { licensePathId, status: { not: "closed" } },
    data: { status: "closed" },
  });
}

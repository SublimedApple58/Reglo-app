import type { Prisma } from "@prisma/client";

import { prisma } from "@/db/prisma";

import { isOpenCaseStatus } from "./case-status";
import { isGestionaleEnabled } from "./gestionale";

/**
 * La pratica dell'allievo (`AutoscuolaCase`, REG-847 — gestionale T-1.5).
 *
 * Una pratica per percorso patente (`licensePathId` unico). La usano il
 * fascicolo (F1: incomplete ↔ ready) e la Motorizzazione (F3: tutto il resto),
 * con gli stessi nomi: plans/gestionale/002 §8.2 e 003 §2.3.
 *
 * **Modulo «Gestionale» spento = tutto come prima** (regola dell'8/12/2026):
 * - la conversione delle pratiche di un'autoscuola (`convertCompanyCases`) si fa
 *   solo quando il modulo si accende;
 * - nascita e chiusura col percorso (`syncCaseWithPath`, chiamata da
 *   `license-path-writes.ts`) non fanno niente a modulo spento;
 * - i lettori scelgono la pratica con `findCurrentCase` / `pickCurrentCase` /
 *   `pickActiveCase`, che senza pratiche collegate a un percorso — cioè sempre,
 *   a modulo spento — danno esattamente la riga di prima.
 */

export * from "./case-status";

type Db = Prisma.TransactionClient | typeof prisma;

type CaseRowLike = {
  id: string;
  status: string;
  licensePathId?: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const caseOfPath = <T extends CaseRowLike>(cases: readonly T[], openPathId?: string | null) =>
  openPathId ? (cases.find((c) => c.licensePathId === openPathId) ?? null) : null;

/**
 * La pratica corrente per le **date** (esame di teoria/guida): quella del
 * percorso aperto, altrimenti la creata per ultima (la regola di prima).
 */
export function pickCurrentCase<T extends CaseRowLike>(
  cases: readonly T[],
  openPathId?: string | null,
): T | null {
  const ofPath = caseOfPath(cases, openPathId);
  if (ofPath) return ofPath;
  return [...cases].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null;
}

/**
 * La pratica **attiva** (registro guide): quella del percorso aperto se non è
 * chiusa, altrimenti la regola di prima — la pratica aperta aggiornata per ultima.
 */
export function pickActiveCase<T extends CaseRowLike>(
  cases: readonly T[],
  openPathId?: string | null,
): T | null {
  const ofPath = caseOfPath(cases, openPathId);
  if (ofPath) return isOpenCaseStatus(ofPath.status) ? ofPath : null;
  return (
    [...cases]
      .filter((c) => isOpenCaseStatus(c.status))
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0] ?? null
  );
}

/**
 * La pratica corrente dell'allievo, con una query (due se serve): quella del
 * percorso aperto, altrimenti la creata per ultima (la regola di prima).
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

type PathLike = {
  id: string;
  companyId: string;
  studentId: string;
  licenseCategory: string | null;
  status: string;
};

/**
 * La pratica di un percorso, creandola se manca. Idempotente: l'indice unico su
 * `licensePathId` garantisce che ce ne sia una sola. Non guarda il modulo: chi
 * la chiama ha già deciso (vedi `syncCaseWithPath`).
 *
 * Un percorso aperto che trova una pratica scollegata dello stesso allievo
 * (righe storiche) se la prende invece di crearne un'altra: le date d'esame
 * scritte lì restano all'allievo.
 */
export async function ensureCaseForPath(
  tx: Prisma.TransactionClient,
  path: PathLike,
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
      data: { licensePathId: path.id, category: path.licenseCategory, status: "incomplete" },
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

/** Chiude la pratica di un percorso che si è chiuso. Niente se non c'è. */
export async function closeCaseForPath(
  tx: Prisma.TransactionClient,
  licensePathId: string,
): Promise<void> {
  await tx.autoscuolaCase.updateMany({
    where: { licensePathId, status: { not: "closed" } },
    data: { status: "closed" },
  });
}

/**
 * Allinea la pratica al percorso appena scritto. **Solo a modulo acceso**: a
 * modulo spento non fa niente, come prima di REG-847.
 */
export async function syncCaseWithPath(
  tx: Prisma.TransactionClient,
  path: PathLike,
  options: { isGestionaleEnabled?: (companyId: string) => Promise<boolean> } = {},
): Promise<void> {
  const enabled = await (options.isGestionaleEnabled ?? isGestionaleEnabled)(path.companyId);
  if (!enabled) return;
  if (path.status === "active") {
    await ensureCaseForPath(tx, path);
    await tx.autoscuolaCase.updateMany({
      where: { licensePathId: path.id },
      data: { category: path.licenseCategory },
    });
  } else {
    await ensureCaseForPath(tx, path);
    await closeCaseForPath(tx, path.id);
  }
}

export { convertCompanyCases } from "./case-conversion";

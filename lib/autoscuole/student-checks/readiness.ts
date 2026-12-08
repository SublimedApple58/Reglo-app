import type { Prisma } from "@prisma/client";

import { prisma } from "@/db/prisma";
import { isGestionaleEnabled } from "@/lib/autoscuole/gestionale";

import type { DossierEvaluation } from "./types";

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Scrive l'esito dei controlli sulla pratica (REG-852): `readinessIssues`,
 * `readyAt` e lo stato `incomplete` ↔ `ready` (002 §8.2: F1 porta la pratica a
 * `ready` e la riporta a `incomplete` se un dato scade; il resto è di F3).
 *
 * - **Modulo «Gestionale» spento: non scrive niente** (regola dell'8/12/2026).
 * - Pratica in uno stato di F3 (`sending`, `sent`, …): aggiorna solo
 *   `readinessIssues`, mai stato né `readyAt`.
 * - `readyAt` resta quello della prima volta che è diventata pronta, finché lo
 *   resta; torna null se smette di esserlo.
 */
export async function applyCaseReadiness(
  db: Db,
  params: { caseId: string; companyId: string },
  evaluation: Pick<DossierEvaluation, "ready" | "issues">,
  options: { now?: Date; isGestionaleEnabled?: (companyId: string) => Promise<boolean> } = {},
): Promise<{ written: boolean; status?: string }> {
  const enabled = await (options.isGestionaleEnabled ?? isGestionaleEnabled)(params.companyId);
  if (!enabled) return { written: false };

  const current = await db.autoscuolaCase.findFirst({
    where: { id: params.caseId, companyId: params.companyId },
    select: { status: true, readyAt: true },
  });
  if (!current) return { written: false };

  const issues = evaluation.issues as unknown as Prisma.InputJsonValue;
  const f1Owned = current.status === "incomplete" || current.status === "ready";
  if (!f1Owned) {
    await db.autoscuolaCase.update({
      where: { id: params.caseId },
      data: { readinessIssues: issues },
    });
    return { written: true, status: current.status };
  }

  const status = evaluation.ready ? "ready" : "incomplete";
  await db.autoscuolaCase.update({
    where: { id: params.caseId },
    data: {
      status,
      readinessIssues: issues,
      readyAt: evaluation.ready ? (current.readyAt ?? options.now ?? new Date()) : null,
    },
  });
  return { written: true, status };
}

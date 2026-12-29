import type { Prisma } from "@prisma/client";

import { prisma } from "@/db/prisma";
import { getCachedCompanyServiceLimits } from "@/lib/autoscuole/cached-service";
import { documentSettings } from "@/lib/autoscuole/documents";

import { isRedoTarget, redoAppTarget, redoKindOf, redoMessage, resolveRedoReasons } from "./redo";

/**
 * REG-965 — le push del fascicolo nell'elenco notifiche dell'app (recupero di
 * `GET /api/autoscuole/notifications`). Una riga per ogni voce rimandata
 * indietro e una per l'approvazione, con gli stessi id delle push:
 *
 *   fascicolo_redo_<redoId>          data: { redoId, target, item, field, message, requestedAt }
 *   fascicolo_approved_<companyId>   data: { companyId, approvedAt }
 *   fascicolo_revoked_<companyId>    data: { companyId, revokedAt, note }   (REG-981)
 *   fascicolo_activated_<companyId>  data: { companyId, mode: "full", activatedAt }   (piano 012)
 *
 * Piano 012: nelle righe `fascicolo_redo` c'è `requestKind` ("redo" | "missing"):
 * `kind` è il tipo della notifica. L'attivazione parziale si recupera con le
 * righe `fascicolo_redo` delle sue voci; quella totale con la sua riga.
 *
 * `incomplete` del via (REG-981) viaggia solo nella push: qui non si sa com'era
 * il fascicolo in quel momento, e la home lo dice già da `outstanding`.
 * La revoca compare finché il via non torna: al via successivo si svuota e
 * resta solo l'approvazione nuova.
 *
 * Le richieste ritirate dalla segreteria (`closedAt`) non compaiono. Quelle
 * già rifatte dall'allievo restano: è una notizia arrivata, il tocco apre il
 * fascicolo che dice com'è adesso.
 */
export const FASCICOLO_REDO_KIND = "fascicolo_redo";
export const FASCICOLO_APPROVED_KIND = "fascicolo_approved";
export const FASCICOLO_REVOKED_KIND = "fascicolo_revoked";
export const FASCICOLO_ACTIVATED_KIND = "fascicolo_activated";

export type FascicoloNotification = {
  id: string;
  kind: string;
  data: Record<string, unknown>;
  createdAt: string;
};

type Db = Prisma.TransactionClient | typeof prisma;

export async function loadFascicoloNotifications(
  params: { companyId: string; studentId: string; since: Date; limit: number; kinds: ReadonlySet<string> },
  db: Db = prisma,
): Promise<FascicoloNotification[]> {
  const { companyId, studentId, since, limit, kinds } = params;
  const out: FascicoloNotification[] = [];

  if (kinds.has(FASCICOLO_REDO_KIND)) {
    const rows = await db.autoscuolaDossierRedo.findMany({
      where: { companyId, studentId, closedAt: null, requestedAt: { gte: since } },
      orderBy: { requestedAt: "desc" },
      take: limit,
      select: { id: true, target: true, reasons: true, note: true, snapshot: true, requestedAt: true },
    });
    // I nomi dei documenti in più servono solo se ne è stato rimandato uno.
    const labels = rows.some((row) => row.target.startsWith("other:"))
      ? Object.fromEntries(
          documentSettings(
            ((await getCachedCompanyServiceLimits(companyId).catch(() => null)) as Record<string, unknown> | null)
              ?.gestionaleDocuments,
          ).extra.map((extra) => [`other:${extra.key}`, extra.label]),
        )
      : {};
    for (const row of rows) {
      if (!isRedoTarget(row.target)) continue;
      const app = redoAppTarget(row.target);
      const requestKind = redoKindOf(row);
      out.push({
        id: `${FASCICOLO_REDO_KIND}_${row.id}`,
        kind: FASCICOLO_REDO_KIND,
        data: {
          redoId: row.id,
          requestKind,
          target: row.target,
          item: app?.item ?? null,
          field: app?.field ?? null,
          message: redoMessage(row.target, resolveRedoReasons(row.target, row.reasons), row.note, labels[row.target] ?? null, requestKind),
          requestedAt: row.requestedAt.toISOString(),
        },
        createdAt: row.requestedAt.toISOString(),
      });
    }
  }

  if (kinds.has(FASCICOLO_APPROVED_KIND)) {
    const member = await db.companyMember.findFirst({
      where: { companyId, userId: studentId, autoscuolaRole: "STUDENT", dossierApprovedAt: { gte: since } },
      select: { dossierApprovedAt: true },
    });
    if (member?.dossierApprovedAt) {
      out.push({
        id: `${FASCICOLO_APPROVED_KIND}_${companyId}`,
        kind: FASCICOLO_APPROVED_KIND,
        data: { companyId, approvedAt: member.dossierApprovedAt.toISOString() },
        createdAt: member.dossierApprovedAt.toISOString(),
      });
    }
  }

  if (kinds.has(FASCICOLO_REVOKED_KIND)) {
    const member = await db.companyMember.findFirst({
      where: { companyId, userId: studentId, autoscuolaRole: "STUDENT", dossierRevokedAt: { gte: since } },
      select: { dossierRevokedAt: true, dossierRevokeNote: true },
    });
    if (member?.dossierRevokedAt) {
      out.push({
        id: `${FASCICOLO_REVOKED_KIND}_${companyId}`,
        kind: FASCICOLO_REVOKED_KIND,
        data: { companyId, revokedAt: member.dossierRevokedAt.toISOString(), note: member.dossierRevokeNote },
        createdAt: member.dossierRevokedAt.toISOString(),
      });
    }
  }
  if (kinds.has(FASCICOLO_ACTIVATED_KIND)) {
    const member = await db.companyMember.findFirst({
      where: { companyId, userId: studentId, autoscuolaRole: "STUDENT", dossierActivatedAt: { gte: since } },
      select: { dossierActivatedAt: true },
    });
    if (member?.dossierActivatedAt) {
      out.push({
        id: `${FASCICOLO_ACTIVATED_KIND}_${companyId}`,
        kind: FASCICOLO_ACTIVATED_KIND,
        data: { companyId, mode: "full", activatedAt: member.dossierActivatedAt.toISOString() },
        createdAt: member.dossierActivatedAt.toISOString(),
      });
    }
  }
  return out;
}

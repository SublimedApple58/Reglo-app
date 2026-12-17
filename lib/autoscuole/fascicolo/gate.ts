import type { Prisma } from "@prisma/client";

import { prisma } from "@/db/prisma";
import { findCurrentCase } from "@/lib/autoscuole/cases";
import { resolveSignupStartPhase } from "@/lib/autoscuole/signup-start-phase";

import { DOSSIER_GATE_APPROVED, DOSSIER_GATE_PENDING, type DossierGate } from "./gate-phase";

/**
 * REG-866 — il cancello del fascicolo (decisione di Tiziano, 10/12/2026). Solo
 * a modulo «Gestionale» acceso.
 *
 * - Chi si registra dall'app nasce «In attesa» con il cancello chiuso
 *   (`pending_review`), qualunque sia l'impostazione «Chi si registra dall'app
 *   parte da»: finché la segreteria non approva, l'app non lo fa entrare nella
 *   home.
 * - Approvare il fascicolo e dare il via sono UN gesto. L'impostazione decide
 *   la fase all'approvazione: Teoria o Foglio rosa → ci passa da solo; «In
 *   attesa» → la sceglie la segreteria (Teoria, Foglio rosa o lasciarlo In
 *   attesa).
 * - L'approvazione è registrata a parte dalla fase: approvato e lasciato «In
 *   attesa» entra comunque nella home.
 * - Chi non è mai passato dal cancello (iscritto prima del modulo) ha
 *   `dossierGate` null e non viene mai bloccato.
 * - Chi è creato dalla segreteria e fa il «Primo accesso» (REG-965) entra
 *   subito solo se il fascicolo l'ha caricato tutto la segreteria; altrimenti
 *   aspetta la conferma, tenendo la fase che gli ha dato la segreteria
 *   (`first-access-gate.ts`).
 * - REG-981: il via si dà anche a fascicolo incompleto, e la segreteria lo
 *   può togliere (`revokeDossier`): il cancello torna chiuso finché non lo
 *   ridà. Lo stato per l'app è in `access.ts`.
 */
export {
  DOSSIER_GATE_APPROVED,
  DOSSIER_GATE_PENDING,
  keepsPhaseOnApproval,
  type DossierGate,
} from "./gate-phase";

/** Il cancello come lo legge l'app: chiuso solo se è scritto `pending_review`. */
export const dossierGateOf = (member: { dossierGate: string | null } | null | undefined): DossierGate =>
  member?.dossierGate === DOSSIER_GATE_PENDING ? DOSSIER_GATE_PENDING : DOSSIER_GATE_APPROVED;

/** Aspetta il via: cancello chiuso, oppure «In attesa» senza essere mai passato dal cancello. */
export const awaitsApproval = (member: { dossierGate: string | null; studentPhase: string | null }) =>
  member.dossierGate === DOSSIER_GATE_PENDING || (member.dossierGate === null && member.studentPhase === "AWAITING");

export type ApprovalPhase = "TEORIA" | "PRATICA" | "AWAITING";

/**
 * La fase in cui l'allievo passa da solo all'approvazione, dall'impostazione
 * dell'autoscuola. `null` = l'impostazione è «In attesa»: la sceglie la
 * segreteria. Senza la fase Teoria attiva si parte sempre dal Foglio rosa.
 */
export function approvalPhaseFromSettings(limits: Record<string, unknown> | null | undefined): "TEORIA" | "PRATICA" | null {
  const theory = Array.isArray(limits?.phasesEnabled) && limits.phasesEnabled.includes("TEORIA");
  if (!theory) return "PRATICA";
  const start = resolveSignupStartPhase(limits);
  return start === "AWAITING" ? null : start;
}

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Registra l'approvazione: cancello aperto (quando, chi) e data di iscrizione
 * al registro sulla pratica (`enrolledAt`), una volta sola. Non tocca la fase.
 * REG-981: dopo una revoca l'approvazione era stata svuotata, quindi si
 * riscrive; la revoca si svuota.
 */
export async function approveDossier(
  db: Db,
  params: { companyId: string; studentId: string; actorUserId: string; now?: Date },
): Promise<void> {
  const now = params.now ?? new Date();
  await db.companyMember.updateMany({
    where: { companyId: params.companyId, userId: params.studentId, autoscuolaRole: "STUDENT", dossierApprovedAt: null },
    data: {
      dossierGate: DOSSIER_GATE_APPROVED,
      dossierApprovedAt: now,
      dossierApprovedById: params.actorUserId,
      dossierRevokedAt: null,
      dossierRevokedById: null,
      dossierRevokeNote: null,
    },
  });
  const current = await findCurrentCase(
    db,
    { companyId: params.companyId, studentId: params.studentId },
    { id: true, enrolledAt: true },
  );
  if (current && !current.enrolledAt) {
    await db.autoscuolaCase.update({ where: { id: current.id }, data: { enrolledAt: now } });
  }
}

/**
 * REG-981 — toglie il via: cancello chiuso, approvazione svuotata, e quando,
 * chi e la nota della revoca. Non tocca la fase (al via successivo la tiene),
 * né la data di iscrizione al registro, né le guide già prenotate.
 * Restituisce false se non c'era niente da togliere.
 */
export async function revokeDossier(
  db: Db,
  params: { companyId: string; studentId: string; actorUserId: string; note: string | null; now?: Date },
): Promise<boolean> {
  const now = params.now ?? new Date();
  const result = await db.companyMember.updateMany({
    where: { companyId: params.companyId, userId: params.studentId, autoscuolaRole: "STUDENT" },
    data: {
      dossierGate: DOSSIER_GATE_PENDING,
      dossierApprovedAt: null,
      dossierApprovedById: null,
      dossierRevokedAt: now,
      dossierRevokedById: params.actorUserId,
      dossierRevokeNote: params.note,
    },
  });
  return result.count > 0;
}

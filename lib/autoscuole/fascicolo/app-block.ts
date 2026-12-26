import { prisma } from "@/db/prisma";
import { getCachedCompanyServiceLimits } from "@/lib/autoscuole/cached-service";
import { isGestionaleEnabledInLimits } from "@/lib/autoscuole/gestionale";

import { dossierAccessStatus } from "./access";
import { dossierActiveFor, effectiveDossierGate, existingStudentsPolicy } from "./existing-students";

/**
 * REG-981 — «Blocca app». Con l'app bloccata dalla segreteria il server
 * rifiuta le azioni NUOVE dell'allievo che gli fanno prendere una guida
 * (prenotazione, offerta di un posto liberato, scambio accettato) e i quiz
 * (avvio e risposte, dall'app e dalla sala quiz). Le guide
 * già prenotate restano, e restano aperti il fascicolo e il suo caricamento:
 * è da lì che l'allievo rientra.
 *
 * L'app lo sa da `access.status === "revoked"` e non propone niente; il codice
 * serve alle build vecchie e a chi arriva lo stesso (contratto API, §6).
 */
export const APP_BLOCKED_CODE = "APP_BLOCKED" as const;
export const APP_BLOCKED_MESSAGE = "L'autoscuola ha bloccato l'app: completa il fascicolo per rientrare.";

/** Vero solo a modulo Gestionale acceso, fascicolo attivo per l'allievo e via tolto. */
export async function isStudentAppBlocked(companyId: string, studentId: string): Promise<boolean> {
  const limits = (await getCachedCompanyServiceLimits(companyId)) as Record<string, unknown> | null;
  if (!isGestionaleEnabledInLimits(limits)) return false;
  const member = await prisma.companyMember.findFirst({
    where: { companyId, userId: studentId, autoscuolaRole: "STUDENT" },
    select: { dossierGate: true, dossierRevokedAt: true, dossierActivatedAt: true, createdAt: true },
  });
  if (!member?.dossierRevokedAt) return false;
  const policy = existingStudentsPolicy(limits);
  if (!dossierActiveFor(member, policy)) return false;
  return (
    dossierAccessStatus({ dossierGate: effectiveDossierGate(member, policy), dossierRevokedAt: member.dossierRevokedAt }) ===
    "revoked"
  );
}

/** Errore con il codice `APP_BLOCKED`, per chi lavora a eccezioni (servizio quiz). */
export class AppBlockedError extends Error {
  readonly code = APP_BLOCKED_CODE;
  readonly status = 403;
  constructor() {
    super(APP_BLOCKED_MESSAGE);
    this.name = "AppBlockedError";
  }
}

/** Lancia `AppBlockedError` se la segreteria ha bloccato l'app all'allievo. */
export async function assertStudentAppNotBlocked(companyId: string, studentId: string): Promise<void> {
  if (await isStudentAppBlocked(companyId, studentId)) throw new AppBlockedError();
}

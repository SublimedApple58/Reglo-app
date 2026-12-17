import { prisma } from "@/db/prisma";
import { getCachedCompanyServiceLimits } from "@/lib/autoscuole/cached-service";
import { isGestionaleEnabledInLimits } from "@/lib/autoscuole/gestionale";

import { dossierAccessStatus } from "./access";
import { dossierActiveFor, effectiveDossierGate, existingStudentsPolicy } from "./existing-students";

/**
 * REG-981 — «Blocca app». Con l'app bloccata dalla segreteria il server
 * rifiuta le azioni NUOVE dell'allievo che gli fanno prendere una guida
 * (prenotazione, offerta di un posto liberato, scambio accettato). Le guide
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
    select: { dossierGate: true, dossierRevokedAt: true, createdAt: true },
  });
  if (!member?.dossierRevokedAt) return false;
  const policy = existingStudentsPolicy(limits);
  if (!dossierActiveFor(member, policy)) return false;
  return (
    dossierAccessStatus({ dossierGate: effectiveDossierGate(member, policy), dossierRevokedAt: member.dossierRevokedAt }) ===
    "revoked"
  );
}

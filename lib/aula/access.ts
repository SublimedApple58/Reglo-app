import "server-only";

import { requireServiceAccess } from "@/lib/service-access";
import { isInstructor, isOwner } from "@/lib/autoscuole/roles";
import { getServiceLimits, normalizeCompanyServices } from "@/lib/services";

/**
 * Reglo Aula — chi entra: servizio AUTOSCUOLE attivo + flag `aulaEnabled` +
 * titolare o istruttore. Il modulo Teoria non serve: le lezioni di Reglo in
 * Aula ci sono anche a Teoria spenta (piano 006).
 */
export async function requireAulaTeacher() {
  const context = await requireServiceAccess("AUTOSCUOLE");
  const limits = getServiceLimits(normalizeCompanyServices(context.company.services), "AUTOSCUOLE");
  if (!limits.aulaEnabled) throw new Error("AULA_NOT_ENABLED");

  const role = context.membership.autoscuolaRole;
  if (!isOwner(role) && !isInstructor(role)) throw new Error("FORBIDDEN");

  return context;
}

/**
 * Cambiare la lezione che leggono gli allievi: solo il titolare (decisione di
 * Tiziano, 17/12/2026). L'istruttore entra in Aula ma «Modifica» non la vede.
 */
export async function requireAulaOwner() {
  const context = await requireAulaTeacher();
  if (!isOwner(context.membership.autoscuolaRole)) throw new Error("FORBIDDEN");
  return context;
}

import "server-only";

import { prisma } from "@/db/prisma";
import { PORTALE_CONSENT_VERSION } from "@/lib/portale/consent-text";

/**
 * REG-983 — autorizzazione del titolare all'accesso di Reglo al Portale.
 * Attiva = ultima riga senza revoca e con la versione del testo corrente: se il
 * testo cambia, il consenso va chiesto di nuovo. Senza consenso attivo non si
 * salvano credenziali e il lettore non parte.
 */

export type PortaleConsentStatus = {
  textVersion: string;
  acceptedAt: string;
  acceptedByName: string | null;
} | null;

export async function getActivePortaleConsent(companyId: string): Promise<PortaleConsentStatus> {
  const row = await prisma.portaleConsent.findFirst({
    where: { companyId, revokedAt: null, textVersion: PORTALE_CONSENT_VERSION },
    orderBy: { acceptedAt: "desc" },
    select: { textVersion: true, acceptedAt: true, userId: true },
  });
  if (!row) return null;
  const user = await prisma.user.findUnique({ where: { id: row.userId }, select: { name: true } });
  return {
    textVersion: row.textVersion,
    acceptedAt: row.acceptedAt.toISOString(),
    acceptedByName: user?.name && user.name !== "NO_NAME" ? user.name : null,
  };
}

export async function hasActivePortaleConsent(companyId: string) {
  const n = await prisma.portaleConsent.count({
    where: { companyId, revokedAt: null, textVersion: PORTALE_CONSENT_VERSION },
  });
  return n > 0;
}

/** Il titolare accetta il testo che ha visto: la versione deve essere quella corrente. */
export async function acceptPortaleConsent(input: { companyId: string; userId: string; textVersion: string }) {
  if (input.textVersion !== PORTALE_CONSENT_VERSION) throw new Error("TEXT_CHANGED");
  if (await hasActivePortaleConsent(input.companyId)) return;
  await prisma.portaleConsent.create({
    data: { companyId: input.companyId, userId: input.userId, textVersion: PORTALE_CONSENT_VERSION },
  });
}

/** Revoca: chiude ogni consenso aperto e cancella credenziali, dati letti e sessione salvata, insieme. */
export async function revokePortaleConsent(input: { companyId: string; userId: string }) {
  await prisma.$transaction([
    prisma.portaleConsent.updateMany({
      where: { companyId: input.companyId, revokedAt: null },
      data: { revokedAt: new Date(), revokedById: input.userId },
    }),
    prisma.portaleCredential.deleteMany({ where: { companyId: input.companyId } }),
    // Anche la sessione del worker (cookie cifrati): senza consenso non si entra più.
    prisma.portaleSessionState.deleteMany({ where: { companyId: input.companyId } }),
  ]);
}

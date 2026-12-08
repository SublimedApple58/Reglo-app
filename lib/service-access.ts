import { getActiveCompanyContext } from "@/lib/company-context";
import { prisma } from "@/db/prisma";
import { ROLE_FORBIDDEN_MESSAGE, isStudentMember } from "@/lib/autoscuole/access";
import {
  affiliateConsorzioId,
  isConsortium,
  isGestionaleEnabled,
  isServiceActive,
  normalizeCompanyServices,
  type ServiceKey,
} from "@/lib/services";

export async function requireServiceAccess(service: ServiceKey) {
  const context = await getActiveCompanyContext();
  const active = isServiceActive(
    normalizeCompanyServices(context.company.services),
    service,
    true,
  );

  if (!active) {
    throw new Error("SERVICE_NOT_ACTIVE");
  }

  return context;
}

/**
 * Come requireServiceAccess("AUTOSCUOLE"), ma richiede anche che la company
 * sia un CONSORZIO (limits.accountKind = "consorzio"). Prima riga di ogni
 * action/route solo-consorzio. Vedi docs/features/consorzio.md.
 */
export async function requireConsortium() {
  const context = await requireServiceAccess("AUTOSCUOLE");
  if (!isConsortium(normalizeCompanyServices(context.company.services))) {
    throw new Error("NOT_A_CONSORTIUM");
  }
  // REG-822: anche un consorzio ha allievi fra i membri. Le action del
  // consorzio (scuole, prezzi, fatturazione) non sono mai per loro.
  if (isStudentMember(context.membership)) {
    throw new Error(ROLE_FORBIDDEN_MESSAGE);
  }
  return context;
}

/**
 * Guardia delle action di un'**autoscuola consorziata** verso il consorzio
 * (elenco allievi/mezzi della scuola, slot occupati, invio richiesta di guida).
 *
 * Sono le prime action della piattaforma che attraversano il confine fra due
 * tenant, quindi qui non basta il flag nei limits: si rilegge
 * `ConsorzioSchool`, che è l'autorità, e si pretende che il collegamento sia
 * esattamente quello dichiarato. Restituisce anche `schoolId`, perché ogni
 * query a valle deve restare filtrata su QUELLA scuola: due consorziate dello
 * stesso consorzio non devono vedersi fra loro.
 *
 * Volutamente NON richiede `requireServiceAccess`: funziona anche a servizio
 * spento — è il senso della vista ridotta.
 */
export async function requireAffiliateSchool() {
  const context = await getActiveCompanyContext();
  // REG-822: la vista della consorziata è dello staff, mai di un allievo.
  if (isStudentMember(context.membership)) {
    throw new Error(ROLE_FORBIDDEN_MESSAGE);
  }
  const services = normalizeCompanyServices(context.company.services);
  const consorzioCompanyId = affiliateConsorzioId(services);
  if (!consorzioCompanyId) {
    throw new Error("NOT_A_CONSORZIO_AFFILIATE");
  }

  const school = await prisma.consorzioSchool.findFirst({
    where: {
      consorzioCompanyId,
      linkedCompanyId: context.membership.companyId,
      status: { not: "removed" },
    },
    select: { id: true, name: true, status: true },
  });
  if (!school) {
    // Il flag dice "consorziata" ma il collegamento non esiste più (scollegata
    // dal backoffice, o limits rimasti indietro): si nega, non si indovina.
    throw new Error("NOT_A_CONSORZIO_AFFILIATE");
  }

  return {
    ...context,
    consorzioCompanyId,
    schoolId: school.id,
    schoolName: school.name,
    schoolSuspended: school.status === "suspended",
    regloActive: isServiceActive(services, "AUTOSCUOLE", true),
  };
}

/**
 * Guardia delle funzioni che valgono **sia** per un'autoscuola con Reglo
 * attivo **sia** per una consorziata senza (REG-429).
 *
 * Oggi ce n'è una sola ed è la campanella del titolare: la vista ridotta la
 * mostra (è nella shell) e dalla Fase 9 ci arrivano le risposte del consorzio.
 * Con `requireServiceAccess` sarebbe rimasta vuota per sempre — e vuota in
 * silenzio, che è il modo peggiore.
 */
export async function requireAutoscuoleOrAffiliate() {
  const context = await getActiveCompanyContext();
  const services = normalizeCompanyServices(context.company.services);
  if (isServiceActive(services, "AUTOSCUOLE", true)) return context;

  const consorzioCompanyId = affiliateConsorzioId(services);
  if (consorzioCompanyId) {
    const school = await prisma.consorzioSchool.findFirst({
      where: {
        consorzioCompanyId,
        linkedCompanyId: context.membership.companyId,
        status: { not: "removed" },
      },
      select: { id: true },
    });
    if (school) return context;
  }

  throw new Error("SERVICE_NOT_ACTIVE");
}

export const GESTIONALE_NOT_ACTIVE = "GESTIONALE_NOT_ACTIVE";

/**
 * Guardia di tutto ciò che appartiene al modulo Reglo Gestionale (REG-961):
 * fascicolo, cassa, Motorizzazione, elenco comuni. Prima riga di ogni route o
 * action del gestionale. Ogni membro dell'autoscuola, allievi compresi (il
 * fascicolo lo compila l'allievo); i controlli di ruolo restano alle singole
 * route. Non richiede il servizio AUTOSCUOLE attivo: il gestionale deve
 * poter funzionare anche da solo.
 */
export async function requireGestionaleAccess() {
  const context = await getActiveCompanyContext();
  if (!isGestionaleEnabled(normalizeCompanyServices(context.company.services))) {
    throw new Error(GESTIONALE_NOT_ACTIVE);
  }
  return context;
}

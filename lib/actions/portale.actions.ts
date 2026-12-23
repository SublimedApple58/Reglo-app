"use server";

import { z } from "zod";

import { isOwner } from "@/lib/autoscuole/roles";
import {
  deletePortaleCredential,
  getPortaleCredentialStatus,
  savePortaleCredential,
} from "@/lib/portale/credentials";
import { savePortaleConfig } from "@/lib/portale/config";
import { acceptPortaleConsent, hasActivePortaleConsent, revokePortaleConsent } from "@/lib/portale/consent";
import { closePortaleWorkerSession } from "@/lib/portale/worker/client";
import { requireGestionaleAccess } from "@/lib/service-access";

// Impostazioni › Portale dell'Automobilista (REG-882). Solo titolare, solo a
// modulo Gestionale acceso. La password entra qui e non esce più: le risposte
// riportano solo lo stato. Niente log dell'input.

async function requireOwnerWithGestionale() {
  const context = await requireGestionaleAccess();
  if (!isOwner(context.membership.autoscuolaRole)) throw new Error("Operazione non consentita.");
  return context;
}

const saveSchema = z.object({
  username: z.string().trim().min(1, "Scrivi il nome utente.").max(30),
  // vuota = tiene quella già salvata
  password: z.string().max(15, "Il Portale accetta al massimo 15 caratteri."),
  // undefined = tiene il PIN, "" = lo toglie
  pin: z.string().trim().max(16).optional(),
});

const fail = (message: string) => ({ success: false as const, message });

export async function savePortaleCredentials(input: z.input<typeof saveSchema>) {
  try {
    const context = await requireOwnerWithGestionale();
    const parsed = saveSchema.safeParse(input);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dati non validi.");
    // REG-983: niente credenziali senza l'autorizzazione del titolare.
    // I codici non sono credenziali e non fanno entrare Reglo nel Portale:
    // si salvano anche prima del consenso (dal fascicolo si arriva qui diretti).
    await savePortaleCredential({
      companyId: context.company.id,
      userId: context.membership.userId,
      ...parsed.data,
    });
    return { success: true as const, data: await getPortaleCredentialStatus(context.company.id) };
  } catch (error) {
    // Mai l'errore grezzo: potrebbe contenere l'input.
    return fail(error instanceof Error && error.message === "Serve la password." ? error.message : "Impossibile salvare le credenziali.");
  }
}

export async function removePortaleCredentials() {
  try {
    const context = await requireOwnerWithGestionale();
    await deletePortaleCredential(context.company.id);
    // Anche la sessione tenuta dal worker (memoria e store): mai fa fallire l'azione.
    await closePortaleWorkerSession(context.company.id);
    return { success: true as const, data: await getPortaleCredentialStatus(context.company.id) };
  } catch {
    return fail("Impossibile togliere le credenziali.");
  }
}

// REG-983: autorizzazione all'accesso di Reglo al Portale. Solo titolare.
export async function acceptPortaleConsentAction(input: { textVersion: string }) {
  try {
    const context = await requireOwnerWithGestionale();
    await acceptPortaleConsent({
      companyId: context.company.id,
      userId: context.membership.userId,
      textVersion: z.string().max(40).parse(input.textVersion),
    });
    return { success: true as const, data: await getPortaleCredentialStatus(context.company.id) };
  } catch (error) {
    return fail(
      error instanceof Error && error.message === "TEXT_CHANGED"
        ? "Il testo è stato aggiornato: ricarica la pagina e rileggilo."
        : "Impossibile salvare il consenso.",
    );
  }
}

/** Revoca: cancella anche credenziali e dati letti dal Portale. */
export async function revokePortaleConsentAction() {
  try {
    const context = await requireOwnerWithGestionale();
    await revokePortaleConsent({ companyId: context.company.id, userId: context.membership.userId });
    await closePortaleWorkerSession(context.company.id);
    return { success: true as const, data: await getPortaleCredentialStatus(context.company.id) };
  } catch {
    return fail("Impossibile revocare il consenso.");
  }
}

/**
 * Codici dell'autoscuola per le pratiche (piano 014). Solo titolare. Non sono
 * credenziali e non fanno entrare Reglo nel Portale: si salvano anche prima del
 * consenso (dal fascicolo si arriva al pannello direttamente).
 */
export async function savePortaleConfigAction(input: {
  officeCode?: string | null;
  operatorCode?: string | null;
  ciaProvince?: string | null;
  ciaCode?: string | null;
  paymentMode?: string | null;
}) {
  try {
    const context = await requireOwnerWithGestionale();
    const res = await savePortaleConfig(context.company.id, context.membership.userId, input);
    if (!res.ok) return fail(res.message);
    return { success: true as const, data: await getPortaleCredentialStatus(context.company.id) };
  } catch {
    return fail("Impossibile salvare i codici.");
  }
}

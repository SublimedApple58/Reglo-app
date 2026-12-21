"use server";

import { z } from "zod";

import { isOwner } from "@/lib/autoscuole/roles";
import {
  deletePortaleCredential,
  getPortaleCredentialStatus,
  savePortaleCredential,
} from "@/lib/portale/credentials";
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
    return { success: true as const, data: await getPortaleCredentialStatus(context.company.id) };
  } catch {
    return fail("Impossibile togliere le credenziali.");
  }
}

import "server-only";

import { requireUserAndCompany } from "@/lib/auth-guard";
import { aulaContext, type AulaContext } from "@/lib/aula/catalog";
import { aulaErrorMessage } from "@/components/pages/Aula/aula-errors";

/** Contesto delle pagine di Aula v2, o il messaggio da mostrare se non si entra. */
export async function pageContext(locale: string): Promise<{ ctx: AulaContext } | { closed: string }> {
  // REG-773: chi è in manutenzione va alla schermata dedicata.
  await requireUserAndCompany(locale);
  try {
    return { ctx: await aulaContext() };
  } catch (e) {
    return { closed: aulaErrorMessage(e instanceof Error ? e.message : null) };
  }
}

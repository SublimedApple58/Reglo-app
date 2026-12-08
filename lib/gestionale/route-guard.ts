import { NextResponse } from "next/server";

import { GESTIONALE_NOT_ACTIVE, requireGestionaleAccess } from "@/lib/service-access";

/**
 * Guardia comune delle route del modulo Reglo Gestionale (REG-961): 403 a
 * modulo spento, 401 senza sessione o token. Restituisce la risposta d'errore
 * oppure il contesto dell'autoscuola se si può proseguire.
 */
export async function guardGestionaleRoute(): Promise<
  | { denied: NextResponse; context?: undefined }
  | { denied?: undefined; context: Awaited<ReturnType<typeof requireGestionaleAccess>> }
> {
  try {
    return { context: await requireGestionaleAccess() };
  } catch (error) {
    if (error instanceof Error && error.message === GESTIONALE_NOT_ACTIVE) {
      return { denied: NextResponse.json({ error: "Modulo Gestionale non attivo" }, { status: 403 }) };
    }
    return { denied: NextResponse.json({ error: "Non autorizzato" }, { status: 401 }) };
  }
}

import { NextResponse } from "next/server";

import { GESTIONALE_NOT_ACTIVE, requireGestionaleAccess } from "@/lib/service-access";

/**
 * Guardia comune delle route /api/geo/* (REG-879): sono del modulo Reglo
 * Gestionale (REG-961). Restituisce una risposta d'errore, oppure null se si
 * può proseguire: 403 a modulo spento, 401 senza sessione o token.
 */
export async function guardGeoRoute(): Promise<NextResponse | null> {
  try {
    await requireGestionaleAccess();
    return null;
  } catch (error) {
    if (error instanceof Error && error.message === GESTIONALE_NOT_ACTIVE) {
      return NextResponse.json({ error: "Modulo Gestionale non attivo" }, { status: 403 });
    }
    return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  }
}

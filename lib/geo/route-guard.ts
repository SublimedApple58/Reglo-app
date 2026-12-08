import type { NextResponse } from "next/server";

import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";

/**
 * Guardia comune delle route /api/geo/* (REG-879): sono del modulo Reglo
 * Gestionale (REG-961). Restituisce una risposta d'errore, oppure null se si
 * può proseguire: 403 a modulo spento, 401 senza sessione o token.
 */
export async function guardGeoRoute(): Promise<NextResponse | null> {
  const { denied } = await guardGestionaleRoute();
  return denied ?? null;
}

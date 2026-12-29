import { NextResponse } from "next/server";

import { isOwner } from "@/lib/autoscuole/roles";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { getPortaleCredentialStatus } from "@/lib/portale/credentials";

/**
 * GET Impostazioni › Portale dell'Automobilista (REG-882): stato delle
 * credenziali dell'autoscuola. Solo modulo Gestionale acceso e solo titolare.
 * Non restituisce mai password né PIN.
 */
export async function GET() {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  if (!isOwner(context.membership.autoscuolaRole)) {
    return NextResponse.json({ error: "Solo il titolare può collegare il Portale dell'Automobilista." }, { status: 403 });
  }
  const data = await getPortaleCredentialStatus(context.company.id);
  return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
}

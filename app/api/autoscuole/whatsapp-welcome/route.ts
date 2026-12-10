import { NextResponse } from "next/server";

import { getWhatsAppWelcomeContext } from "@/lib/actions/autoscuole-settings.actions";

/**
 * REG-767 / REG-865 — ciò che serve al tasto «Scrivi su WhatsApp» della scheda
 * allievo (testo dell'azienda, chi scrive, nome dell'azienda).
 *
 * GET e non azione del server: le azioni della pagina vanno una alla volta, e
 * questa restava in fila per secondi lasciando sotto il nome dell'allievo il
 * segnaposto grigio. Così arriva insieme al resto. Permessi e risposta sono
 * quelli dell'azione: chi non può scrivere riceve `allowed: false`.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const result = await getWhatsAppWelcomeContext();
  if (!result.success) {
    return NextResponse.json({ error: result.message }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  return NextResponse.json({ context: result.data }, { headers: { "Cache-Control": "private, no-store" } });
}

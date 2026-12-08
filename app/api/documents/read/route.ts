import { NextResponse } from "next/server";
import { z } from "zod";

import { READABLE_DOCUMENT_KINDS, readDocument, romeToday } from "@/lib/autoscuole/document-reading";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";

/**
 * REG-850 — interpreta un documento già letto sul telefono (niente AI, niente
 * immagini: arrivano solo le righe di testo e i codici a barre che il telefono
 * ha letto da fronte e retro). Restituisce i campi con l'affidabilità e i
 * controlli. Non salva niente: il fascicolo si scrive quando l'allievo conferma.
 * Solo a modulo Gestionale acceso (REG-961), altrimenti 403.
 *
 *   POST { kind, barcodes?, lines?, known? } → DocumentReading
 */
export const dynamic = "force-dynamic";

const text = z.string().max(200);
const bodySchema = z.object({
  kind: z.enum(READABLE_DOCUMENT_KINDS),
  barcodes: z.array(text).max(20).optional(),
  lines: z.array(text).max(400).optional(),
  known: z
    .object({
      taxCode: z.string().max(32).nullish(),
      firstName: z.string().max(80).nullish(),
      lastName: z.string().max(80).nullish(),
      birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
      sex: z.enum(["M", "F"]).nullish(),
    })
    .optional(),
});

export async function POST(request: Request) {
  const { denied } = await guardGestionaleRoute();
  if (denied) return denied;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Dati non validi" }, { status: 400 });
  }
  const reading = readDocument({ ...parsed.data, today: romeToday() });
  return NextResponse.json(reading, { headers: { "Cache-Control": "no-store" } });
}

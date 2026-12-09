import { NextResponse } from "next/server";
import { z } from "zod";

import {
  checkGuardianDocument,
  GUARDIAN_DOCUMENT_ERRORS,
  GUARDIAN_DOCUMENT_TYPES,
} from "@/lib/autoscuole/enrollment/guardian-page";
import { saveGuardianDocument } from "@/lib/autoscuole/enrollment/guardian-page-service";

import { openGuardianLink } from "../guard";

/**
 * REG-861 — documento del genitore, scritto a mano con le foto accanto (niente
 * AI, scelta 7.7). Con `document` salva tipo, foto, numero e scadenza e toglie
 * la conferma; con solo `confirm: true` («Sono giusti») lo conferma.
 */
export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    document: z
      .object({
        documentType: z.enum(GUARDIAN_DOCUMENT_TYPES),
        frontKey: z.string().max(200).nullable(),
        backKey: z.string().max(200).nullable(),
        number: z.string().max(40),
        expiresAt: z.string().max(10),
      })
      .optional(),
    confirm: z.boolean().optional(),
  })
  .strict();

type Params = { params: Promise<{ token: string }> };

export async function PUT(request: Request, { params }: Params) {
  const open = await openGuardianLink((await params).token);
  if (open.denied) return open.denied;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || (!parsed.data.document && !parsed.data.confirm)) {
    return NextResponse.json({ error: "Dati non validi" }, { status: 400 });
  }
  const g = open.link.guardian;
  if (!(g.firstName && g.lastName && g.taxCode)) {
    return NextResponse.json({ error: "Prima scrivi i tuoi dati." }, { status: 409 });
  }

  let input = null;
  if (parsed.data.document) {
    const check = checkGuardianDocument(parsed.data.document, open.link.today);
    if (!check.ok) {
      return NextResponse.json({ error: GUARDIAN_DOCUMENT_ERRORS[check.error], field: check.field }, { status: 422 });
    }
    input = check.value;
  }
  const saved = await saveGuardianDocument(g, input, Boolean(parsed.data.confirm), open.link.today);
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

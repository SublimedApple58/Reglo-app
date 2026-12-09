import { NextResponse } from "next/server";
import { z } from "zod";

import { checkGuardianData, GUARDIAN_DATA_ERRORS } from "@/lib/autoscuole/enrollment/guardian-page";
import { saveGuardianData } from "@/lib/autoscuole/enrollment/guardian-page-service";

import { openGuardianLink } from "../guard";

/**
 * REG-861 — «I tuoi dati»: nome, cognome e codice fiscale del genitore. Il
 * codice si controlla (forma, carattere di controllo, nome e cognome, genitore
 * maggiorenne); data di nascita e sesso vengono dal codice.
 */
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  firstName: z.string().max(80),
  lastName: z.string().max(80),
  taxCode: z.string().max(40),
});

type Params = { params: Promise<{ token: string }> };

export async function PUT(request: Request, { params }: Params) {
  const open = await openGuardianLink((await params).token);
  if (open.denied) return open.denied;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dati non validi" }, { status: 400 });

  const check = checkGuardianData(parsed.data, open.link.today);
  if (!check.ok) {
    return NextResponse.json({ error: GUARDIAN_DATA_ERRORS[check.error], field: check.field }, { status: 422 });
  }
  await saveGuardianData(open.link.guardian, check.value);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

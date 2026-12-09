import { NextResponse } from "next/server";
import { z } from "zod";

import { signAsGuardian } from "@/lib/autoscuole/enrollment/guardian-page-service";

import { openGuardianLink } from "../guard";

/**
 * REG-861 — firma del genitore (g03): contratto e informativa in vigore, con la
 * casella di conferma (decisione del 9/12: niente codice SMS). Registra la
 * firma (versioni, impronta del testo, IP, browser, ora), il consenso privacy
 * e chiude il genitore. Risponde `complete` per il testo di g04.
 */
export const dynamic = "force-dynamic";

const bodySchema = z.object({ accept: z.literal(true) }).strict();

type Params = { params: Promise<{ token: string }> };

export async function POST(request: Request, { params }: Params) {
  const open = await openGuardianLink((await params).token);
  if (open.denied) return open.denied;
  if (!bodySchema.safeParse(await request.json().catch(() => null)).success) {
    return NextResponse.json({ error: "Spunta la casella per firmare." }, { status: 400 });
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || null;
  const result = await signAsGuardian(open.link, { ip, userAgent: request.headers.get("user-agent") });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, complete: result.complete }, { headers: { "Cache-Control": "no-store" } });
}

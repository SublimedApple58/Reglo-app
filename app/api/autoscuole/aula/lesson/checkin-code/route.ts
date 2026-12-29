import { NextResponse } from "next/server";
import { z } from "zod";
import { aulaAppErrorResponse } from "@/lib/aula/live-app";
import { checkInWithPin } from "@/lib/aula/lesson-student";

const bodySchema = z.object({ code: z.string().max(32) });

// Lezioni v2 (Tiziano 29/12/2026): check-in scrivendo il codice proiettato sotto il QR, quando la fotocamera non va.
// Stesso check-in del QR; risponde con la lezione (`data`, come `[code]/checkin`) e `already` se era già dentro.
export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await request.json().catch(() => ({})));
    const { live, already } = await checkInWithPin(body.code);
    return NextResponse.json({ success: true, data: live, already });
  } catch (error) {
    return aulaAppErrorResponse(error);
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { aulaAppErrorResponse } from "@/lib/aula/live-app";
import { checkInToLesson } from "@/lib/aula/lesson-student";

const bodySchema = z.object({ t: z.string().max(64).nullish() });

// Lezioni v2: l'allievo entra in lezione col QR della sala d'attesa (`/aula-live/<code>?t=<token>`).
// Presenza confermata e collegamento; risponde con la lezione com'è adesso (`topic`, `endsAt`, `rev`).
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    const body = bodySchema.parse(await request.json().catch(() => ({})));
    return NextResponse.json({ success: true, data: await checkInToLesson(code, body.t ?? null) });
  } catch (error) {
    return aulaAppErrorResponse(error);
  }
}

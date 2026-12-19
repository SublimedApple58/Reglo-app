import { NextResponse } from "next/server";
import { z } from "zod";
import { aulaAppErrorResponse, appSubmitAnswer } from "@/lib/aula/live-app";

const bodySchema = z.object({
  answer: z.boolean(),
  // Tutte insieme (EXAM): la domanda a cui si risponde. Una alla volta: ignorata.
  questionId: z.string().uuid().optional(),
});

// Piano 010 — risposta dell'allievo dall'app. Idempotente; in EXAM si cambia fino alla fine.
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    await appSubmitAnswer(code, bodySchema.parse(await request.json()));
    return NextResponse.json({ success: true });
  } catch (error) {
    return aulaAppErrorResponse(error);
  }
}

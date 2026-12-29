import { NextResponse } from "next/server";
import { z } from "zod";
import { aulaAppErrorResponse } from "@/lib/aula/live-app";
import { registerLiveActivityToken, removeLiveActivityToken } from "@/lib/aula/lesson-student";

// Token push di ActivityKit (esadecimale): quello che `Activity.pushTokenUpdates` dà all'app.
const bodySchema = z.object({ token: z.string().regex(/^[0-9a-fA-F]{32,512}$/) });

// Lezioni v2: il token della Live Activity della lezione, per la push di aggiornamento con l'app chiusa.
export async function PUT(request: Request) {
  try {
    const { token } = bodySchema.parse(await request.json().catch(() => ({})));
    return NextResponse.json({ success: true, data: await registerLiveActivityToken(token) });
  } catch (error) {
    return aulaAppErrorResponse(error);
  }
}

export async function DELETE() {
  try {
    return NextResponse.json({ success: true, data: await removeLiveActivityToken() });
  } catch (error) {
    return aulaAppErrorResponse(error);
  }
}

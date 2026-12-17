import { NextResponse } from "next/server";
import { z } from "zod";
import { formatError } from "@/lib/utils";
import { reportPresence } from "@/lib/aula/live-public";

const bodySchema = z.object({
  participantId: z.string().uuid(),
  away: z.boolean(),
});

// REG-982: il telefono è uscito dalla pagina (away: true) o ci è tornato.
// Pubblica, no auth. Arriva anche da navigator.sendBeacon, che manda il JSON
// come testo semplice: per questo si legge il testo e non request.json().
export async function POST(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  try {
    const { code } = await params;
    const { participantId, away } = bodySchema.parse(JSON.parse(await request.text()));
    await reportPresence({ code, participantId, away });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: formatError(error) },
      { status: 400 },
    );
  }
}

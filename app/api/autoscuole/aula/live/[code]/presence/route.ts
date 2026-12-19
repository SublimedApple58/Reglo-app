import { NextResponse } from "next/server";
import { z } from "zod";
import { aulaAppErrorResponse, appReportPresence } from "@/lib/aula/live-app";

const bodySchema = z.object({ away: z.boolean() });

// Piano 010 — l'app è andata in background (away: true) o è tornata (false).
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await params;
    await appReportPresence(code, bodySchema.parse(await request.json()).away);
    return NextResponse.json({ success: true });
  } catch (error) {
    return aulaAppErrorResponse(error);
  }
}

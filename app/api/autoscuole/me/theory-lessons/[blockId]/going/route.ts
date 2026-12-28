import { NextResponse } from "next/server";
import { z } from "zod";
import { aulaAppErrorResponse } from "@/lib/aula/live-app";
import { setTheoryLessonGoing } from "@/lib/aula/lesson-student";

const blockIdSchema = z.string().uuid();

async function handle(params: Promise<{ blockId: string }>, going: boolean) {
  try {
    const { blockId } = await params;
    return NextResponse.json({ success: true, data: await setTheoryLessonGoing(blockIdSchema.parse(blockId), going) });
  } catch (error) {
    return aulaAppErrorResponse(error);
  }
}

// Lezioni v2: «Ci sarò» (PUT) e «Non ci sarò» (DELETE), solo prima dell'inizio.
export async function PUT(_request: Request, { params }: { params: Promise<{ blockId: string }> }) {
  return handle(params, true);
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ blockId: string }> }) {
  return handle(params, false);
}

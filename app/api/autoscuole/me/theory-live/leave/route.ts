import { NextResponse } from "next/server";
import { aulaAppErrorResponse } from "@/lib/aula/live-app";
import { leaveTheoryLive } from "@/lib/aula/lesson-student";

// Lezioni v2: «Esci dalla lezione». Si scollega, la presenza resta.
export async function POST() {
  try {
    return NextResponse.json({ success: true, data: await leaveTheoryLive() });
  } catch (error) {
    return aulaAppErrorResponse(error);
  }
}

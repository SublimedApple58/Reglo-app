import { NextResponse } from "next/server";

import {
  getAutoscuolaStudentDrivingRegister,
  getAutoscuolaStudentLessonCredits,
} from "@/lib/actions/autoscuole.actions";
import { getStudentAvailabilityForStaff } from "@/lib/actions/autoscuole-student-availability.actions";
import { getStudentMediaOverview } from "@/lib/actions/student-media.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/**
 * Allievi v2, scheda allievo (piano plans/ui/003-allievi-v2.md, fase 4): tutto
 * ciò che serve alla Panoramica in una GET, letto in parallelo sul server
 * (registro guide, crediti, disponibilità, firma e foto). Nel client le server
 * action andrebbero in fila.
 *
 * Decide l'esito solo il registro; gli altri pezzi seguono i permessi della loro
 * action e, se non permessi, tornano null e la scheda si disegna lo stesso.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [register, credits, availability, media] = await Promise.all([
    getAutoscuolaStudentDrivingRegister(id),
    getAutoscuolaStudentLessonCredits(id),
    getStudentAvailabilityForStaff({ studentId: id }),
    getStudentMediaOverview(id),
  ]);
  if (!register.success) {
    return NextResponse.json(register, { status: actionHttpStatus(register) });
  }
  return NextResponse.json({
    success: true,
    data: {
      register: register.data,
      credits: credits.success ? credits.data ?? null : null,
      availability: availability.success ? availability.data ?? null : null,
      media: media.success ? media.data : null,
    },
  });
}

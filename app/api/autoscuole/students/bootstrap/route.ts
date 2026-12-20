import { NextResponse } from "next/server";

import {
  getAutoscuolaInstructors,
  getAutoscuolaStudentsWithProgress,
  getDecidedLateCancellations,
  getLateCancellations,
  getPaymentMode,
} from "@/lib/actions/autoscuole.actions";
import { getAutoscuolaFormerStudents } from "@/lib/actions/autoscuole-former-students.actions";
import { getAutoscuolaLocations } from "@/lib/actions/autoscuola-locations.actions";
import { getAutoscuolaSettings, getQuizSeatsContext } from "@/lib/actions/autoscuole-settings.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/**
 * Allievi v2 (piano plans/ui/003-allievi-v2.md): tutto ciò che serve alla lista
 * in una GET sola, letto in parallelo sul server. Nel client le server action
 * vanno in fila (Next le serializza): qui partono insieme.
 *
 * Ogni pezzo segue i permessi della sua action: se uno non è permesso al ruolo
 * (ex allievi e cancellazioni tardive sono dell'ufficio, le licenze quiz di chi
 * gestisce le impostazioni) torna vuoto e la lista si disegna lo stesso.
 * Solo gli allievi decidono l'esito della risposta.
 */
export async function GET() {
  const [students, former, late, decided, quiz, instructors, locations, payment, settings] = await Promise.all([
    getAutoscuolaStudentsWithProgress(),
    getAutoscuolaFormerStudents(),
    getLateCancellations(),
    getDecidedLateCancellations(),
    getQuizSeatsContext(),
    getAutoscuolaInstructors(),
    getAutoscuolaLocations(),
    getPaymentMode(),
    getAutoscuolaSettings(),
  ]);
  if (!students.success) {
    return NextResponse.json(students, { status: actionHttpStatus(students) });
  }
  return NextResponse.json({
    success: true,
    data: {
      students: students.data ?? [],
      former: former.success ? former.data : [],
      late: late.success ? late.data ?? [] : [],
      lateDecided: decided.success ? decided.data ?? [] : [],
      quiz: quiz.success ? quiz.data : null,
      instructors: instructors.success ? instructors.data ?? [] : [],
      locations: locations.success ? locations.data ?? [] : [],
      payment: payment.success ? payment.data ?? null : null,
      // la scheda allievo: quali righe di Prenotazioni e Luoghi esistono
      settings:
        settings.success && settings.data
          ? {
              weeklyLimit: settings.data.weeklyBookingLimitEnabled ?? false,
              examPriority: settings.data.examPriorityEnabled ?? false,
              groupLessons: settings.data.groupLessonsEnabled === true,
              availabilityByLocation: settings.data.availabilityByLocation === true,
              // «Nuovo allievo» parte da qui
              defaultLicense: settings.data.defaultLicenseCategory ?? "B",
              defaultTransmission: settings.data.defaultTransmission ?? "manual",
            }
          : null,
    },
  });
}

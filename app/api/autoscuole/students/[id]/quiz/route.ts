import { NextResponse } from "next/server";

import { getQuizStudentDetailForStaff } from "@/lib/actions/autoscuole-quiz.actions";
import { getStudentSalaQuiz } from "@/lib/actions/sala-quiz.actions";
import { getStudentTheoryLessons, getStudentTheoryNoShows } from "@/lib/actions/theory-attendance.actions";
import { actionHttpStatus } from "@/lib/autoscuole/access";

/**
 * Allievi v2, scheda allievo, tab «Quiz» (piano plans/ui/003-allievi-v2.md,
 * fase 5): dettaglio dei quiz e sala quiz in una GET, letti in parallelo sul
 * server (nel client le server action andrebbero in fila).
 *
 * Decide l'esito solo il dettaglio; la sala quiz è del solo titolare e, se non
 * permessa, torna null e la tab si disegna lo stesso.
 *
 * REG-1004: anche le lezioni di teoria seguite (presenze confermate), nella
 * stessa GET così il tab entra con una sola dissolvenza.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [detail, sala, theory, noShows] = await Promise.all([
    getQuizStudentDetailForStaff(id),
    getStudentSalaQuiz(id),
    getStudentTheoryLessons(id),
    getStudentTheoryNoShows(id),
  ]);
  if (!detail.success) {
    return NextResponse.json(detail, { status: actionHttpStatus(detail) });
  }
  return NextResponse.json({
    success: true,
    data: {
      detail: detail.data ?? null,
      sala: sala.success ? sala.data : null,
      theoryLessons: theory.success ? theory.data : [],
      // Lezioni v2 (09): «ci sarò» senza presenza, solo su lezioni con registro.
      theoryNoShows: noShows.success ? noShows.data : 0,
    },
  });
}

import { NextResponse } from "next/server";
import { actionHttpStatus } from "@/lib/autoscuole/access";
import { getAutoscuolaStudentsWithProgress } from "@/lib/actions/autoscuole.actions";
import { getAutoscuolaSettings } from "@/lib/actions/autoscuole-settings.actions";

/**
 * Scheda «Gestione autonoma» (piano 004, fase 7): impostazioni dell'autoscuola
 * e allievi in una GET sola, letti in parallelo sul server. Nel client le
 * server action vanno in fila. L'id istruttore resta nel percorso per la cache
 * del browser; i dati dell'istruttore stanno già nella lista.
 */
export async function GET() {
  const [settings, students] = await Promise.all([getAutoscuolaSettings(), getAutoscuolaStudentsWithProgress()]);
  if (!settings.success) return NextResponse.json(settings, { status: actionHttpStatus(settings) });
  return NextResponse.json({
    success: true,
    data: {
      settings: settings.data,
      students: students.success ? students.data ?? [] : null,
    },
  });
}

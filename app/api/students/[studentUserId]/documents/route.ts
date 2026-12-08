import { NextResponse } from "next/server";

import { romeToday } from "@/lib/autoscuole/document-reading";
import { loadStudentDocuments } from "@/lib/autoscuole/documents/service";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";

/**
 * REG-849 — i documenti del fascicolo di un allievo: documenti richiesti (per
 * lui e la sua patente), stato di ognuno, dati e immagini con URL firmati di 5
 * minuti. Solo a modulo Gestionale acceso. Allievo (`me`), segreteria e
 * istruttori (sola lettura).
 */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ studentUserId: string }> }) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;

  const items = await loadStudentDocuments(context.company, access.studentId, romeToday());
  return NextResponse.json({ items }, { headers: { "Cache-Control": "private, no-store" } });
}

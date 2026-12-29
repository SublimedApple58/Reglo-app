import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/db/prisma";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { loadPortalePreviews } from "@/lib/portale/exam-request/load";
import { accodaInvio } from "@/lib/portale/coda/invii";
import { prismaCodaRepo } from "@/lib/portale/coda/repo";
import { previewHash } from "@/lib/portale/submit/hash";
import { portaleSubmitOrigin } from "@/lib/portale/submit/target";

/**
 * REG-882 I1 — «Invia al Portale». Parte SOLO verso il Portale finto in locale
 * (`portaleSubmitOrigin`): senza, 409 e niente registro. Solo il titolare, solo
 * una pratica pronta e non già inviata.
 * Piano 018 (regola fissa di Tiziano, 29/12: la coda non fa mai aspettare): qui si scrivono l'invio e
 * la sua operazione in coda e si risponde SUBITO. Lo esegue il worker, anche a Reglo chiuso; le
 * pratiche dell'autoscuola vanno sul Portale una alla volta perché la coda le fa in fila.
 */
export const dynamic = "force-dynamic";

const Body = z.object({ kind: z.enum(["exam_request", "driving_lessons", "exam_booking"]) });

export async function POST(request: Request, { params }: { params: Promise<{ studentUserId: string }> }) {
  if (!portaleSubmitOrigin()) return NextResponse.json({ error: "Invio spento" }, { status: 409 });
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const role = context.membership.autoscuolaRole;
  if (role !== "OWNER" && role !== "INSTRUCTOR_OWNER") return NextResponse.json({ error: "Solo il titolare" }, { status: 403 });
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Richiesta non valida" }, { status: 400 });

  const companyId = context.company.id;
  const loaded = await loadPortalePreviews(companyId, access.studentId);
  const preview = loaded?.previews.find((p) => p.kind === parsed.data.kind);
  if (!preview || !preview.ready || preview.sent) return NextResponse.json({ error: "Pratica non pronta" }, { status: 409 });

  // Mai due invii della stessa pratica; le altre pratiche si mettono in fila nella coda.
  const busy = await prisma.portaleSubmission.findFirst({
    where: { companyId, studentId: access.studentId, kind: preview.kind, status: { in: ["pending", "unknown", "sent"] } },
    select: { id: true },
  });
  if (busy) return NextResponse.json({ error: "C'è già un invio in corso o da verificare" }, { status: 409 });

  const sub = await prisma.portaleSubmission.create({
    data: {
      companyId,
      studentId: access.studentId,
      caseId: preview.caseId,
      kind: preview.kind,
      mode: "finto",
      status: "pending",
      dataHash: previewHash(preview),
      preview: preview as unknown as object,
      confirmedById: context.membership.userId,
      steps: [],
    },
  });
  try {
    await accodaInvio(prismaCodaRepo(prisma as never), { id: sub.id, companyId, studentId: access.studentId, kind: preview.kind, dataHash: sub.dataHash, requestedById: context.membership.userId });
  } catch {
    await prisma.portaleSubmission.update({ where: { id: sub.id }, data: { status: "stopped", errorCode: "error", finishedAt: new Date() } });
    return NextResponse.json({ error: "Invio non messo in coda" }, { status: 500 });
  }
  return NextResponse.json({ id: sub.id, inCoda: true });
}

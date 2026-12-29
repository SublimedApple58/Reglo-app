import { NextResponse, after } from "next/server";
import { z } from "zod";

import { prisma } from "@/db/prisma";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { loadPortalePreviews } from "@/lib/portale/exam-request/load";
import { previewHash, runPortaleSubmission } from "@/lib/portale/submit/run";
import { portaleSubmitOrigin } from "@/lib/portale/submit/target";

/**
 * REG-882 I1 — «Invia al Portale». Parte SOLO verso il Portale finto in locale
 * (`portaleSubmitOrigin`): senza, 409 e niente registro. Solo il titolare, un
 * invio alla volta per autoscuola, solo una pratica pronta e non già inviata.
 * Il giro gira dopo la risposta; il fascicolo ne segue i passi con la GET.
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

  const busy = await prisma.portaleSubmission.findFirst({
    where: { companyId, OR: [{ status: "pending" }, { studentId: access.studentId, kind: preview.kind, status: { in: ["unknown", "sent"] } }] },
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
  after(() => runPortaleSubmission(sub.id).catch(() => prisma.portaleSubmission.update({ where: { id: sub.id }, data: { status: "stopped", errorCode: "error", finishedAt: new Date() } })));
  return NextResponse.json({ id: sub.id });
}

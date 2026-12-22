import { NextResponse, after } from "next/server";
import { z } from "zod";

import { prisma } from "@/db/prisma";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { verifyPortaleSubmission } from "@/lib/portale/submit/run";
import { portaleSubmitOrigin } from "@/lib/portale/submit/target";

/**
 * REG-882 I1 — «Cerca sul Portale» per un invio dall'esito incerto. Solo
 * lettura sul Portale finto: trovato → inviato; non trovato → la pratica torna pronta.
 */
export const dynamic = "force-dynamic";

const Body = z.object({ id: z.string().uuid() });

export async function POST(request: Request, { params }: { params: Promise<{ studentUserId: string }> }) {
  if (!portaleSubmitOrigin()) return NextResponse.json({ error: "Invio spento" }, { status: 409 });
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  if (!access.canWrite || access.isSelf) return NextResponse.json({ error: "Solo per la segreteria" }, { status: 403 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Richiesta non valida" }, { status: 400 });
  const sub = await prisma.portaleSubmission.findFirst({
    where: { id: parsed.data.id, companyId: context.company.id, studentId: access.studentId, status: "unknown" },
    select: { id: true },
  });
  if (!sub) return NextResponse.json({ error: "Niente da verificare" }, { status: 409 });
  after(() => verifyPortaleSubmission(sub.id).catch(() => undefined));
  return NextResponse.json({ ok: true });
}

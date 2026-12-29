import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/db/prisma";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { chiediVerifica } from "@/lib/portale/coda/invii";
import { prismaCodaRepo, type Operazione } from "@/lib/portale/coda/repo";
import { STATI_ATTIVI } from "@/lib/portale/coda/famiglie";
import { portaleSubmitOrigin } from "@/lib/portale/submit/target";

/**
 * REG-882 I1 — «Cerca sul Portale» per un invio dall'esito incerto. Solo
 * lettura sul Portale finto: trovato → inviato; non trovato → la pratica si invia (una volta).
 * Piano 018: la verifica la fa il worker; qui l'operazione passa in cima alla coda e si risponde SUBITO.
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
    select: { id: true, companyId: true, studentId: true, kind: true, dataHash: true, confirmedById: true },
  });
  if (!sub) return NextResponse.json({ error: "Niente da verificare" }, { status: 409 });
  const op = await prisma.portaleOperazione.findFirst({ where: { submissionId: sub.id, stato: { in: [...STATI_ATTIVI] } }, orderBy: { createdAt: "desc" } });
  await chiediVerifica(
    prismaCodaRepo(prisma as never),
    { id: sub.id, companyId: sub.companyId, studentId: access.studentId, kind: sub.kind, dataHash: sub.dataHash ?? "", requestedById: sub.confirmedById },
    (op as unknown as Operazione | null) ?? null,
  );
  return NextResponse.json({ ok: true, inCoda: true });
}

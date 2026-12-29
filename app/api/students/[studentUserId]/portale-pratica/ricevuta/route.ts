import fs from "fs";
import path from "path";

import { NextResponse } from "next/server";

import { prisma } from "@/db/prisma";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { FINTO_RECEIPTS_DIR } from "@/lib/portale/submit/run";
import { portaleSubmitOrigin } from "@/lib/portale/submit/target";

/** REG-882 I1 — ricevuta di un invio sul Portale finto (cattura in una cartella temporanea locale). */
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ studentUserId: string }> }) {
  if (!portaleSubmitOrigin()) return NextResponse.json({ error: "Non disponibile" }, { status: 404 });
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  if (!access.canWrite || access.isSelf) return NextResponse.json({ error: "Solo per la segreteria" }, { status: 403 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const sub = await prisma.portaleSubmission.findFirst({
    where: { id, companyId: context.company.id, studentId: access.studentId },
    select: { receiptKey: true },
  });
  const name = sub?.receiptKey?.match(/^finto\/([0-9a-f-]{36})\.png$/)?.[1];
  if (!name) return NextResponse.json({ error: "Nessuna ricevuta" }, { status: 404 });
  const file = path.join(FINTO_RECEIPTS_DIR, `${name}.png`);
  if (!fs.existsSync(file)) return NextResponse.json({ error: "Nessuna ricevuta" }, { status: 404 });
  return new NextResponse(fs.readFileSync(file), { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store" } });
}

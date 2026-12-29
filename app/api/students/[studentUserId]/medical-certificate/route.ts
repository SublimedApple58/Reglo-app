import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";

import { prisma } from "@/db/prisma";
import { romeToday } from "@/lib/autoscuole/document-reading";
import {
  medicalCertificatePatchSchema,
  medicalCertificateView,
  resolveMedicalPatch,
} from "@/lib/autoscuole/medical-certificate";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { syncTodoAfterChange } from "@/lib/autoscuole/fascicolo/todo-notifications";

/**
 * REG-851 — certificato medico sulla pratica (`AutoscuolaCase.medical*`), senza
 * AI: protocollo scritto a mano, data della visita, tipo di medico, codici di
 * lenti e prescrizioni; scadenza calcolata. Mai la diagnosi. La foto della
 * ricevuta è il documento `medical_receipt` (REG-849).
 * Solo a modulo Gestionale acceso. Allievo e segreteria scrivono; istruttori leggono.
 *
 *   GET → { certificates: [...] } una per pratica aperta
 *   PUT { caseId?, protocol?, visitAt?, doctorType?, restrictionCodes? }
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ studentUserId: string }> };

const caseSelect = {
  id: true,
  medicalProtocol: true,
  medicalVisitAt: true,
  medicalDoctorType: true,
  medicalExpiresAt: true,
  medicalRestrictions: true,
  licensePath: { select: { licenseCategory: true } },
} as const;

/** Pratiche aperte dell'allievo: percorso patente non chiuso. */
const openCases = (companyId: string, studentId: string) =>
  prisma.autoscuolaCase.findMany({
    where: { companyId, studentId, licensePath: { closedAt: null } },
    orderBy: { createdAt: "desc" },
    select: caseSelect,
  });

type CaseRow = Awaited<ReturnType<typeof openCases>>[number];
const view = (row: CaseRow, today: string) =>
  medicalCertificateView({ ...row, licenseCategory: row.licensePath?.licenseCategory ?? null }, today);

export async function GET(_request: Request, { params }: Params) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;

  const today = romeToday();
  const cases = await openCases(context.membership.companyId, access.studentId);
  return NextResponse.json(
    { certificates: cases.map((c) => view(c, today)) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PUT(request: Request, { params }: Params) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  syncTodoAfterChange(context.membership.companyId);
  if (!access.canWrite) return NextResponse.json({ error: "Solo lettura" }, { status: 403 });

  const parsed = medicalCertificatePatchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Dati non validi", fields: parsed.error.issues.map((i) => i.path.join(".")) }, { status: 400 });
  }

  const today = romeToday();
  const cases = await openCases(context.membership.companyId, access.studentId);
  const target = parsed.data.caseId ? cases.find((c) => c.id === parsed.data.caseId) : cases.length === 1 ? cases[0] : null;
  if (!target) {
    return NextResponse.json(
      { error: cases.length ? "Scegli la pratica" : "Nessuna pratica aperta" },
      { status: cases.length ? 409 : 404 },
    );
  }

  const resolved = resolveMedicalPatch(parsed.data, target, today);
  if (!resolved.ok) {
    return NextResponse.json({ error: "La data della visita è nel futuro.", code: resolved.error }, { status: 422 });
  }
  const { medicalRestrictions, ...rest } = resolved.update;
  const updated = await prisma.autoscuolaCase.update({
    where: { id: target.id },
    data: {
      ...rest,
      ...(medicalRestrictions !== undefined ? { medicalRestrictions: medicalRestrictions as Prisma.InputJsonValue } : {}),
    },
    select: caseSelect,
  });
  return NextResponse.json({ certificate: view(updated, today) }, { headers: { "Cache-Control": "no-store" } });
}

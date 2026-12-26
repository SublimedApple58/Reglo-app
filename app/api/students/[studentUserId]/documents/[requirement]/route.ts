import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { prisma } from "@/db/prisma";
import { romeToday } from "@/lib/autoscuole/document-reading";
import { documentFor, documentStatus, IDENTITY_DOCUMENT_TYPES } from "@/lib/autoscuole/documents";
import {
  documentFileExists,
  documentSelect,
  loadStudentDocuments,
  requirementsFor,
} from "@/lib/autoscuole/documents/service";
import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { documentsBucket, isDocumentKeyOf } from "@/lib/storage/document-files";
import { ensureViewableKey } from "@/lib/storage/viewable-upload";
import { syncTodoAfterChange } from "@/lib/autoscuole/fascicolo/todo-notifications";

/**
 * REG-849 — scrive il documento di una voce (`identity`, `health_card`,
 * `residence_permit`, `medical_receipt`, `guardian:identity`, `other:<chiave>`):
 * immagini già caricate (chiavi di `…/documents/uploads`), dati letti o scritti
 * a mano, lettura del telefono (REG-850), conferma. Crea il documento se non
 * c'è. Cambiare i dati senza `confirm` toglie la conferma: vanno riguardati.
 * Solo a modulo Gestionale acceso; allievo e segreteria.
 */
export const dynamic = "force-dynamic";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const bodySchema = z
  .object({
    documentType: z.enum(IDENTITY_DOCUMENT_TYPES).nullable(),
    frontKey: z.string().max(200).nullable(),
    backKey: z.string().max(200).nullable(),
    number: z.string().trim().max(40).nullable(),
    issuer: z.string().trim().max(80).nullable(),
    issuedAt: isoDate.nullable(),
    expiresAt: isoDate.nullable(),
    readData: z.unknown().refine((v) => JSON.stringify(v ?? null).length <= 20_000, "readData troppo grande"),
    confirm: z.boolean(),
  })
  .partial()
  .strict();

type Params = { params: Promise<{ studentUserId: string; requirement: string }> };

export async function PUT(request: Request, { params }: Params) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const { studentUserId, requirement: requirementParam } = await params;
  const access = await resolveStudentAccess(context.membership, studentUserId);
  if (!access.ok) return access.response;
  syncTodoAfterChange(context.membership.companyId);
  if (!access.canWrite) return NextResponse.json({ error: "Solo lettura" }, { status: 403 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Dati non validi", fields: parsed.error.issues.map((i) => i.path.join(".")) }, { status: 400 });
  }
  const body = parsed.data;
  const companyId = context.membership.companyId;
  const today = romeToday();

  const requirementKey = decodeURIComponent(requirementParam);
  const requirement = (await requirementsFor(context.company, access.studentId, today)).find((r) => r.key === requirementKey);
  if (!requirement) return NextResponse.json({ error: "Documento non richiesto" }, { status: 404 });
  if (body.documentType && requirement.kind !== "identity") {
    return NextResponse.json({ error: "Il tipo vale solo per il documento d'identità" }, { status: 400 });
  }

  for (const key of [body.frontKey, body.backKey]) {
    if (!key) continue;
    if (!isDocumentKeyOf(key, companyId, access.studentId)) {
      return NextResponse.json({ error: "File non valido" }, { status: 400 });
    }
    if (!(await documentFileExists(key))) {
      return NextResponse.json({ error: "File non ancora caricato" }, { status: 409 });
    }
  }
  // L'app carica direttamente su R2 e dichiara `image/jpeg` anche quando i byte
  // sono HEIC (iPhone, dalla libreria): si collega il JPEG accanto, l'originale resta.
  const viewable = async (key: string | null | undefined) =>
    key ? ensureViewableKey({ key, bucket: documentsBucket() }) : key;
  body.frontKey = await viewable(body.frontKey);
  body.backKey = await viewable(body.backKey);

  const docs = await prisma.autoscuolaDocument.findMany({
    where: { companyId, studentId: access.studentId },
    select: documentSelect,
  });
  const existing = documentFor(requirement, docs);
  const guardianId =
    requirement.holder === "guardian"
      ? (
          await prisma.autoscuolaStudentGuardian.findUnique({
            where: { companyId_studentId: { companyId, studentId: access.studentId } },
            select: { id: true },
          })
        )?.id ?? null
      : null;

  const date = (v: string | null | undefined) =>
    v === undefined ? undefined : v === null ? null : new Date(`${v}T00:00:00.000Z`);
  const data = {
    documentType: body.documentType,
    frontKey: body.frontKey,
    backKey: body.backKey,
    number: body.number === undefined ? undefined : body.number || null,
    issuer: body.issuer === undefined ? undefined : body.issuer || null,
    issuedAt: date(body.issuedAt),
    expiresAt: date(body.expiresAt),
    ...(body.readData !== undefined
      ? { readData: (body.readData ?? null) as Prisma.InputJsonValue, readAt: new Date() }
      : {}),
  };
  // REG-965: chi ha caricato ogni immagine. Si scrive solo quando la chiave
  // cambia davvero: salvare i dati senza toccare le immagini non cambia l'autore.
  const uploader = (next: string | null | undefined, current: string | null | undefined) =>
    next === undefined || next === (current ?? null) ? undefined : next ? context.membership.userId : null;
  const authorship = {
    frontUploadedById: uploader(body.frontKey, existing?.frontKey),
    backUploadedById: uploader(body.backKey, existing?.backKey),
  };
  const changed = Object.entries(data).some(([k, v]) => v !== undefined && k !== "readAt");
  const confirmation = body.confirm
    ? { confirmedAt: new Date(), confirmedById: context.membership.userId }
    : changed
      ? { confirmedAt: null, confirmedById: null }
      : {};

  const merged = {
    kind: requirement.kind,
    holder: requirement.holder,
    requirementKey: requirement.requirementKey ?? null,
    frontKey: data.frontKey !== undefined ? data.frontKey : (existing?.frontKey ?? null),
    number: data.number !== undefined ? data.number : (existing?.number ?? null),
    expiresAt: data.expiresAt !== undefined ? data.expiresAt : (existing?.expiresAt ?? null),
    confirmedAt:
      "confirmedAt" in confirmation ? (confirmation.confirmedAt ?? null) : (existing?.confirmedAt ?? null),
  };
  const status = documentStatus(merged, today);

  if (existing) {
    await prisma.autoscuolaDocument.update({
      where: { id: existing.id },
      data: { ...data, ...authorship, ...confirmation, status, guardianId: guardianId ?? undefined },
    });
  } else {
    await prisma.autoscuolaDocument.create({
      data: {
        companyId,
        studentId: access.studentId,
        name: requirement.label,
        kind: requirement.kind,
        holder: requirement.holder,
        requirementKey: requirement.requirementKey ?? null,
        guardianId,
        ...data,
        ...authorship,
        ...confirmation,
        status,
      },
    });
  }

  const items = await loadStudentDocuments(context.company, access.studentId, today);
  return NextResponse.json(
    { item: items.find((i) => i.requirement.key === requirement.key) ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}

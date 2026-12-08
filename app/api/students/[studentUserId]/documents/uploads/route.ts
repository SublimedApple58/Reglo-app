import { NextResponse } from "next/server";
import { z } from "zod";

import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import {
  DOCUMENT_CONTENT_TYPES,
  DOCUMENT_MAX_BYTES,
  DOCUMENT_UPLOAD_TTL_SECONDS,
  newDocumentKey,
  presignDocumentUpload,
} from "@/lib/storage/document-files";

/**
 * REG-849 — URL firmato per caricare un'immagine (fronte o retro) di un
 * documento direttamente su R2, senza passare dal server (limite di Vercel).
 * Tipo e dimensione sono fissati nella firma; il link vale 10 minuti. Il file
 * si collega al documento con `PUT …/documents/<voce>`.
 */
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  contentType: z.string().refine((t) => t in DOCUMENT_CONTENT_TYPES),
  size: z.number().int().min(1).max(DOCUMENT_MAX_BYTES),
});

export async function POST(request: Request, { params }: { params: Promise<{ studentUserId: string }> }) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  if (!access.canWrite) return NextResponse.json({ error: "Solo lettura" }, { status: 403 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "File non valido: immagine JPEG, PNG, HEIC, WebP o PDF fino a 10 MB" },
      { status: 400 },
    );
  }
  const key = newDocumentKey(context.membership.companyId, access.studentId, parsed.data.contentType);
  const uploadUrl = await presignDocumentUpload(key, parsed.data.contentType, parsed.data.size);
  return NextResponse.json(
    {
      key,
      uploadUrl,
      method: "PUT",
      headers: { "Content-Type": parsed.data.contentType },
      expiresIn: DOCUMENT_UPLOAD_TTL_SECONDS,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

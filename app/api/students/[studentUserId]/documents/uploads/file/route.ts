import { PutObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";

import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { documentsBucket, newDocumentKey } from "@/lib/storage/document-files";
import { getR2Client } from "@/lib/storage/r2";

/**
 * REG-965 — carica dal web l'immagine (fronte o retro) di un documento del
 * fascicolo. L'app carica direttamente su R2 con l'URL firmato
 * (`…/documents/uploads`); dal browser quel giro vorrebbe il CORS sul bucket
 * dei documenti, che è privato e resta chiuso: qui il file passa dal server.
 * Per stare sotto il limite di Vercel il browser manda un'immagine già
 * ridotta (JPEG, PNG o WebP fino a 4 MB).
 *
 * Risponde la chiave: il file si collega al documento con `PUT …/documents/<voce>`,
 * come per l'app. Solo a modulo Gestionale acceso; allievo e segreteria.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WEB_DOCUMENT_MAX_BYTES = 4 * 1024 * 1024;
const WEB_DOCUMENT_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: Request, { params }: { params: Promise<{ studentUserId: string }> }) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  if (!access.canWrite) return NextResponse.json({ error: "Solo lettura" }, { status: 403 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !WEB_DOCUMENT_TYPES.has(file.type) || file.size < 1 || file.size > WEB_DOCUMENT_MAX_BYTES) {
    return NextResponse.json({ error: "File non valido: un'immagine JPEG, PNG o WebP fino a 4 MB" }, { status: 400 });
  }

  const key = newDocumentKey(context.membership.companyId, access.studentId, file.type);
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: documentsBucket(),
      Key: key,
      Body: Buffer.from(await file.arrayBuffer()),
      ContentType: file.type,
    }),
  );
  return NextResponse.json({ key }, { headers: { "Cache-Control": "no-store" } });
}

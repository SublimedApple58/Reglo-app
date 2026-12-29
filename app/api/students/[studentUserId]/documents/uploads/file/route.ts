import { NextResponse } from "next/server";

import { guardGestionaleRoute } from "@/lib/gestionale/route-guard";
import { resolveStudentAccess } from "@/lib/gestionale/student-access";
import { documentsBucket, newDocumentKey } from "@/lib/storage/document-files";
import { storeViewableUpload } from "@/lib/storage/viewable-upload";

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
// HEIC/HEIF (es. Safari sul Mac) si accetta: si salva l'originale e si usa il JPEG accanto.
const WEB_DOCUMENT_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

export async function POST(request: Request, { params }: { params: Promise<{ studentUserId: string }> }) {
  const { denied, context } = await guardGestionaleRoute();
  if (denied) return denied;
  const access = await resolveStudentAccess(context.membership, (await params).studentUserId);
  if (!access.ok) return access.response;
  if (!access.canWrite) return NextResponse.json({ error: "Solo lettura" }, { status: 403 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !WEB_DOCUMENT_TYPES.has(file.type) || file.size < 1 || file.size > WEB_DOCUMENT_MAX_BYTES) {
    return NextResponse.json({ error: "File non valido: un'immagine JPEG, PNG, WebP o HEIC fino a 4 MB" }, { status: 400 });
  }

  const { key } = await storeViewableUpload({
    key: newDocumentKey(context.membership.companyId, access.studentId, file.type),
    buffer: Buffer.from(await file.arrayBuffer()),
    contentType: file.type,
    bucket: documentsBucket(),
  });
  return NextResponse.json({ key }, { headers: { "Cache-Control": "no-store" } });
}

import type { Prisma } from "@prisma/client";

import { prisma } from "@/db/prisma";
import type { AppDossier, AppDossierItemKey } from "@/lib/autoscuole/student-checks/app-dossier";
import { loadAppDossier } from "@/lib/autoscuole/student-checks/load-app-dossier";

import { isExistingStudent } from "./existing-students";
import { loadExistingStudentsPolicy } from "./existing-students-server";
import { DOSSIER_GATE_PENDING } from "./gate";

/**
 * REG-965 — il «Primo accesso» nel cancello del fascicolo (decisione di
 * Tiziano, 10/12/2026). Solo a modulo «Gestionale» acceso.
 *
 * L'allievo creato dalla segreteria entra subito nell'app SOLO se tutte le
 * voci del fascicolo le ha caricate la segreteria. Se il fascicolo è vuoto, o
 * incompleto, o anche una sola voce l'ha caricata l'allievo, passa dall'attesa
 * di conferma come chi si registra dall'app.
 *
 * Si decide una volta, al primo accesso. Dopo, il cancello lo apre la
 * segreteria con «Dai il via».
 *
 * REG-872: chi era già allievo all'accensione del modulo non passa da qui.
 * Segue la scelta dell'autoscuola sui già iscritti (`existing-students.ts`),
 * che il cancello lo ricava alla lettura.
 */

/**
 * Le voci che si caricano o si compilano. «Contratto e privacy» e «Firma del
 * genitore» non sono qui: sono firme che mettono l'allievo e il genitore, la
 * segreteria non le può caricare al posto loro.
 */
export const FIRST_ACCESS_ITEMS: readonly AppDossierItemKey[] = [
  "personal_data",
  "tax_code",
  "identity_document",
  "residence",
  "photo_signature",
  "medical_certificate",
];

/** Un'immagine del fascicolo e chi l'ha caricata (`null` = non si sa). */
export type DossierUpload = { what: string; uploadedById: string | null };

export type UploadRows = {
  user: {
    image: string | null;
    signatureKey: string | null;
    photoUploadedKey: string | null;
    photoUploadedById: string | null;
    signatureUploadedKey: string | null;
    signatureUploadedById: string | null;
  } | null;
  /** I documenti dell'allievo (non del genitore). */
  documents: Array<{
    kind: string;
    frontKey: string | null;
    backKey: string | null;
    frontUploadedById: string | null;
    backUploadedById: string | null;
  }>;
};

/** L'autore vale solo per la chiave di adesso: caricata da un'altra strada, non si sa. */
const authorOf = (key: string | null, uploadedKey: string | null, uploadedById: string | null) =>
  key && uploadedKey === key ? uploadedById : null;

/** Tutte le immagini presenti nel fascicolo, con chi le ha caricate. */
export function dossierUploads(rows: UploadRows): DossierUpload[] {
  const out: DossierUpload[] = [];
  const { user } = rows;
  if (user?.image) {
    out.push({ what: "photo", uploadedById: authorOf(user.image, user.photoUploadedKey, user.photoUploadedById) });
  }
  if (user?.signatureKey) {
    out.push({
      what: "signature",
      uploadedById: authorOf(user.signatureKey, user.signatureUploadedKey, user.signatureUploadedById),
    });
  }
  for (const doc of rows.documents) {
    if (doc.frontKey) out.push({ what: `${doc.kind}:front`, uploadedById: doc.frontUploadedById });
    if (doc.backKey) out.push({ what: `${doc.kind}:back`, uploadedById: doc.backUploadedById });
  }
  return out;
}

/**
 * Entra subito? Sì solo se ogni voce che si carica è presente e nessuna
 * immagine l'ha caricata l'allievo. Una voce presente ma ancora da guardare
 * (`review`) conta come presente: l'ha messa la segreteria.
 */
export function entersWithoutReview(input: {
  studentId: string;
  dossier: Pick<AppDossier, "items">;
  uploads: readonly DossierUpload[];
}): boolean {
  const items = input.dossier.items.filter((item) => FIRST_ACCESS_ITEMS.includes(item.key));
  if (items.length < FIRST_ACCESS_ITEMS.length) return false;
  if (items.some((item) => item.state !== "done" && item.state !== "review")) return false;
  return !input.uploads.some((upload) => upload.uploadedById === input.studentId);
}

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Al «Primo accesso»: chiude il cancello dove serve. Vale per le autoscuole
 * dell'allievo con il modulo acceso e solo se il cancello non è mai stato
 * scritto (`dossierGate` null). Ritorna le autoscuole in cui l'allievo ora
 * aspetta la conferma. Salta i già iscritti all'accensione (REG-872).
 */
export async function applyFirstAccessGate(userId: string, db: Db = prisma, now: Date = new Date()): Promise<string[]> {
  const members = await db.companyMember.findMany({
    where: { userId, autoscuolaRole: "STUDENT", dossierGate: null },
    select: { companyId: true, licenseCategory: true, createdAt: true },
  });
  const gated: string[] = [];
  for (const member of members) {
    // null = modulo spento in quella autoscuola.
    const policy = await loadExistingStudentsPolicy(member.companyId);
    if (!policy || isExistingStudent(member, policy)) continue;
    const [dossier, user, documents] = await Promise.all([
      // Non già iscritto: il contratto su carta non vale (e qui non conta).
      loadAppDossier(
        { companyId: member.companyId, studentId: userId, licenseCategory: member.licenseCategory ?? null, contractOnPaper: false },
        db,
        now,
      ),
      db.user.findUnique({
        where: { id: userId },
        select: {
          image: true,
          signatureKey: true,
          photoUploadedKey: true,
          photoUploadedById: true,
          signatureUploadedKey: true,
          signatureUploadedById: true,
        },
      }),
      db.autoscuolaDocument.findMany({
        where: { companyId: member.companyId, studentId: userId, holder: "student" },
        select: { kind: true, frontKey: true, backKey: true, frontUploadedById: true, backUploadedById: true },
      }),
    ]);
    if (entersWithoutReview({ studentId: userId, dossier, uploads: dossierUploads({ user, documents }) })) continue;
    // Condizionato a `dossierGate: null`: non riapre né richiude un cancello già scritto.
    const result = await db.companyMember.updateMany({
      where: { companyId: member.companyId, userId, autoscuolaRole: "STUDENT", dossierGate: null },
      data: { dossierGate: DOSSIER_GATE_PENDING },
    });
    if (result.count > 0) gated.push(member.companyId);
  }
  return gated;
}

import 'server-only';

import { randomUUID } from 'crypto';
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import { getR2Bucket, getR2Client } from '@/lib/storage/r2';

/**
 * File dei documenti del fascicolo (REG-849): documento d'identità, tessera,
 * permesso, ricevuta del certificato. Dati personali delicati, quindi:
 * - **mai** l'URL pubblico (`R2_PUBLIC_BASE_URL`): solo URL firmati e brevi;
 * - chiavi casuali (UUID) sotto `fascicolo/<autoscuola>/<allievo>/`;
 * - bucket separato appena c'è: `R2_DOCUMENTS_BUCKET` (privato, senza dominio
 *   pubblico). Senza, si usa il bucket di sempre.
 */

export const DOCUMENT_UPLOAD_TTL_SECONDS = 600;
export const DOCUMENT_VIEW_TTL_SECONDS = 300;
export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;

export const DOCUMENT_CONTENT_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/heic': 'heic',
  'image/heif': 'heic',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

export const documentsBucket = () => process.env.R2_DOCUMENTS_BUCKET || getR2Bucket();

export const documentKeyPrefix = (companyId: string, studentId: string) =>
  `fascicolo/${companyId}/${studentId}/`;

export const newDocumentKey = (companyId: string, studentId: string, contentType: string) =>
  `${documentKeyPrefix(companyId, studentId)}${randomUUID()}.${DOCUMENT_CONTENT_TYPES[contentType]}`;

/**
 * La chiave è di questo allievo in questa autoscuola (e non esce dalla
 * cartella). `-view.jpg` è il JPEG salvato accanto a un HEIC arrivato con un
 * altro nome (`lib/storage/viewable-upload.ts`).
 */
export const isDocumentKeyOf = (key: string, companyId: string, studentId: string) =>
  key.startsWith(documentKeyPrefix(companyId, studentId)) &&
  /^[0-9a-f-]{36}(\.(jpg|png|heic|webp|pdf)|-view\.jpg)$/.test(key.slice(documentKeyPrefix(companyId, studentId).length));

/** URL firmato per caricare (PUT) un file: tipo e dimensione fissati nella firma. */
export const presignDocumentUpload = (key: string, contentType: string, size: number) =>
  getSignedUrl(
    getR2Client(),
    new PutObjectCommand({ Bucket: documentsBucket(), Key: key, ContentType: contentType, ContentLength: size }),
    { expiresIn: DOCUMENT_UPLOAD_TTL_SECONDS },
  );

/** URL firmato per vedere un file, sempre privato e breve. */
export const presignDocumentView = (key: string) =>
  getSignedUrl(getR2Client(), new GetObjectCommand({ Bucket: documentsBucket(), Key: key }), {
    expiresIn: DOCUMENT_VIEW_TTL_SECONDS,
  });

/** Il file esiste davvero (è stato caricato)? */
export async function documentFileExists(key: string): Promise<boolean> {
  try {
    await getR2Client().send(new HeadObjectCommand({ Bucket: documentsBucket(), Key: key }));
    return true;
  } catch {
    return false;
  }
}

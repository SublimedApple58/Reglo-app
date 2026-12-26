import "server-only";

import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";

import { heicJpegKey, heicToJpeg, isHeic } from "@/lib/images/heic";
import { getR2Bucket, getR2Client } from "@/lib/storage/r2";

/**
 * Punto UNICO per i file caricati nel fascicolo (fix/foto-fascicolo-app,
 * Tiziano 26/12/2026): foto, firma, documenti (identità, patente, tessera,
 * permesso, ricevuta del certificato, documenti extra).
 *
 * Chrome non apre l'HEIC/HEIF degli iPhone e lo `sharp` precompilato non lo
 * decodifica. Regola: l'originale resta su R2 e non si cancella né si
 * sovrascrive mai; accanto si salva il JPEG a piena risoluzione ed è la chiave
 * del JPEG quella che si scrive nel DB e si mostra. Gli altri formati (JPEG,
 * PNG, WebP, PDF) passano com'erano.
 *
 * Due ingressi:
 * - `storeViewableUpload`: il file passa dal server (multipart);
 * - `ensureViewableKey`: il file è già su R2 (caricamento diretto con URL
 *   firmato dall'app): si guarda nei primi byte, non nell'estensione, perché
 *   l'app dichiara `image/jpeg` anche quando i byte sono HEIC.
 */

export type ViewableUpload = { key: string; buffer: Buffer; contentType: string; originalKey: string };

const put = (Bucket: string, Key: string, Body: Buffer, ContentType: string) =>
  getR2Client().send(new PutObjectCommand({ Bucket, Key, Body, ContentType }));

/** Salva un file arrivato al server e dice quale chiave usare. */
export async function storeViewableUpload(input: {
  key: string;
  buffer: Buffer;
  contentType: string;
  bucket?: string;
}): Promise<ViewableUpload> {
  const bucket = input.bucket ?? getR2Bucket();
  const heic = isHeic(input.contentType, input.buffer);
  // Prima il JPEG: se la conversione fallisce non resta niente salvato a metà.
  const jpeg = heic ? await heicToJpeg(input.buffer) : null;
  if (!jpeg) {
    await put(bucket, input.key, input.buffer, input.contentType);
    return { key: input.key, buffer: input.buffer, contentType: input.contentType, originalKey: input.key };
  }
  // Anche se il client l'ha dichiarato con un altro tipo, l'originale si chiama `.heic`.
  const originalKey = /\.(heic|heif)$/i.test(input.key) ? input.key : input.key.replace(/(\.[a-z0-9]+)?$/i, ".heic");
  await put(bucket, originalKey, input.buffer, "image/heic");
  const key = heicJpegKey(originalKey);
  await put(bucket, key, jpeg, "image/jpeg");
  return { key, buffer: jpeg, contentType: "image/jpeg", originalKey };
}

/**
 * Per un file già su R2: se è HEIC salva accanto il JPEG (una volta sola) e ne
 * restituisce la chiave; altrimenti la chiave resta quella.
 */
export async function ensureViewableKey(input: { key: string; bucket?: string }): Promise<string> {
  const bucket = input.bucket ?? getR2Bucket();
  const client = getR2Client();
  const head = await client.send(new GetObjectCommand({ Bucket: bucket, Key: input.key, Range: "bytes=0-63" }));
  const first = await head.Body?.transformToByteArray();
  if (!first || !isHeic(null, Buffer.from(first))) return input.key;

  const key = heicJpegKey(input.key);
  const exists = await client
    .send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
    .then(() => true)
    .catch(() => false);
  if (exists) return key;

  const full = await client.send(new GetObjectCommand({ Bucket: bucket, Key: input.key }));
  const bytes = await full.Body?.transformToByteArray();
  if (!bytes) throw new Error("file vuoto");
  await put(bucket, key, await heicToJpeg(Buffer.from(bytes)), "image/jpeg");
  return key;
}

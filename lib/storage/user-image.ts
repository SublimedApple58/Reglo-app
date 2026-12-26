import "server-only";

import { PutObjectCommand } from "@aws-sdk/client-s3";

import { heicJpegKey, heicToJpeg, isHeic } from "@/lib/images/heic";
import { getR2Bucket, getR2Client } from "@/lib/storage/r2";

/**
 * Salva su R2 una foto o una firma di un utente e dice quale chiave usare.
 * L'originale si salva sempre com'è arrivato. Se è HEIC, accanto si salva il
 * JPEG a piena risoluzione e la chiave da usare (e il buffer per la copia
 * avatar) è quella del JPEG: l'HEIC resta su R2 e non si cancella mai.
 */
export async function putUserImage(input: { key: string; buffer: Buffer; contentType: string }) {
  const heic = isHeic(input.contentType, input.buffer);
  // Prima il JPEG: se la conversione fallisce non resta niente di salvato a metà.
  const jpeg = heic ? await heicToJpeg(input.buffer) : null;
  const put = (Key: string, Body: Buffer, ContentType: string) =>
    getR2Client().send(new PutObjectCommand({ Bucket: getR2Bucket(), Key, Body, ContentType }));

  if (!jpeg) {
    await put(input.key, input.buffer, input.contentType);
    return { key: input.key, buffer: input.buffer, contentType: input.contentType, originalKey: input.key };
  }

  // Anche se il client l'ha dichiarato con un altro tipo, l'originale si chiama `.heic`.
  const originalKey = /\.(heic|heif)$/i.test(input.key) ? input.key : input.key.replace(/\.[a-z0-9]+$/i, "") + ".heic";
  await put(originalKey, input.buffer, "image/heic");
  const key = heicJpegKey(originalKey);
  await put(key, jpeg, "image/jpeg");
  return { key, buffer: jpeg, contentType: "image/jpeg", originalKey };
}

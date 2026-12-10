import type { FascicoloUploadSlot } from "@/lib/autoscuole/fascicolo/staff-view";

/**
 * REG-965 — le immagini che la segreteria carica dalla finestra del documento.
 * Restano nel browser finché non si preme «Salva»: niente scrive prima.
 */
export type FascicoloFiles = Partial<Record<FascicoloUploadSlot, File>>;

export const UPLOAD_ACCEPT = "image/jpeg,image/png,image/webp";
const ACCEPTED = new Set(UPLOAD_ACCEPT.split(","));
/** Sopra questa misura l'immagine si riduce prima di partire (limite del server: 4 MB). */
const SEND_AS_IS_BYTES = 3 * 1024 * 1024;
const MAX_SIDE = 2400;
/** Oltre non la apriamo nemmeno: non è la foto di un documento. */
const MAX_PICK_BYTES = 30 * 1024 * 1024;

/** `null` se va bene, altrimenti la frase da dire. */
export function uploadProblem(file: File): string | null {
  if (!ACCEPTED.has(file.type)) return "Serve un'immagine JPEG, PNG o WebP.";
  if (file.size > MAX_PICK_BYTES) return "L'immagine è troppo grande.";
  return null;
}

/** L'immagine pronta da mandare: com'è se è leggera, altrimenti ridotta a JPEG. */
export async function prepareImage(file: File): Promise<File> {
  if (file.size <= SEND_AS_IS_BYTES) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) return file;
  // Fondo bianco: una firma su PNG trasparente non deve diventare nera.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  if (!blob) return file;
  return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
}

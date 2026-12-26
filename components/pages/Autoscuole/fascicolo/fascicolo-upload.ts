import type { FascicoloUploadSlot } from "@/lib/autoscuole/fascicolo/staff-view";

/**
 * REG-965 — le immagini che la segreteria carica dalla finestra del documento.
 * Restano nel browser finché non si preme «Salva»: niente scrive prima.
 */
export type FascicoloFiles = Partial<Record<FascicoloUploadSlot, File>>;

// HEIC/HEIF (foto da iPhone sul Mac) si accetta: parte com'è e il server salva
// accanto il JPEG (`lib/storage/viewable-upload.ts`). Chrome spesso non dà il
// tipo di un .heic: conta anche l'estensione.
export const UPLOAD_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";
const ACCEPTED = new Set(["image/jpeg", "image/png", "image/webp"]);
/** Un HEIC non si riduce nel browser (Chrome non lo apre): deve stare nel limite del server. */
const HEIC_MAX_BYTES = 4 * 1024 * 1024;

export function isHeicFile(file: File): boolean {
  return /^image\/hei[cf]$/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
}
/** Sopra questa misura l'immagine si riduce prima di partire (limite del server: 4 MB). */
const SEND_AS_IS_BYTES = 3 * 1024 * 1024;
const MAX_SIDE = 2400;
/** Oltre non la apriamo nemmeno: non è la foto di un documento. */
const MAX_PICK_BYTES = 30 * 1024 * 1024;

/** `null` se va bene, altrimenti la frase da dire. */
export function uploadProblem(file: File): string | null {
  if (isHeicFile(file)) return file.size > HEIC_MAX_BYTES ? "La foto HEIC è troppo grande: esportala in JPEG." : null;
  if (!ACCEPTED.has(file.type)) return "Serve un'immagine JPEG, PNG, WebP o HEIC.";
  if (file.size > MAX_PICK_BYTES) return "L'immagine è troppo grande.";
  return null;
}

/** L'immagine pronta da mandare: com'è se è leggera, altrimenti ridotta a JPEG. */
export async function prepareImage(file: File): Promise<File> {
  // Com'è, col tipo giusto anche se il browser non l'ha dato: lo converte il server.
  if (isHeicFile(file)) return file.type ? file : new File([file], file.name, { type: "image/heic" });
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

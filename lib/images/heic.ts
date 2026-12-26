import convert from "heic-convert";

/**
 * Foto e firme in HEIC/HEIF (fix/foto-fascicolo-app, Tiziano 26/12/2026).
 *
 * Gli iPhone danno HEIC quando si sceglie dalla libreria senza modifiche.
 * Chrome non lo apre, e lo `sharp` precompilato non decodifica HEVC (niente
 * copia avatar). Regola: l'originale HEIC resta su R2 e non si cancella mai;
 * accanto si salva un JPEG a piena risoluzione, ed è il JPEG la chiave usata
 * (`User.image` / `signatureKey`) e la base della copia avatar.
 *
 * Modulo senza `server-only`: lo usa anche lo script di recupero
 * (`scripts/heic-to-jpeg.ts`).
 */

export const HEIC_JPEG_QUALITY = 0.92;

const HEIC_TYPES = new Set(["image/heic", "image/heif", "image/heic-sequence", "image/heif-sequence"]);
const HEIC_BRANDS = new Set(["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1", "heif"]);

/** HEIC dal tipo dichiarato o, se il client dice altro, dai byte (`ftyp`). */
export function isHeic(contentType: string | null | undefined, buffer?: Buffer): boolean {
  if (contentType && HEIC_TYPES.has(contentType.toLowerCase())) return true;
  if (!buffer || buffer.length < 12 || buffer.toString("ascii", 4, 8) !== "ftyp") return false;
  // mif1/msf1 sono anche AVIF: è HEIC solo se non dichiara avif.
  const brands = buffer.toString("ascii", 8, Math.min(buffer.length, 64));
  if (/avi[fs]/.test(brands)) return false;
  return HEIC_BRANDS.has(buffer.toString("ascii", 8, 12));
}

/**
 * Chiave del JPEG accanto all'originale HEIC: stessa base con `.jpg`. Se
 * l'originale ha già un altro nome (l'app dichiara `image/jpeg` ma i byte sono
 * HEIC) si aggiunge `-view`, così l'originale non viene mai sovrascritto.
 */
export function heicJpegKey(originalKey: string): string {
  if (/\.(heic|heif)$/i.test(originalKey)) return originalKey.replace(/\.(heic|heif)$/i, ".jpg");
  return originalKey.replace(/(\.[a-z0-9]+)?$/i, "-view.jpg");
}

/** HEIC → JPEG a piena risoluzione (la rotazione del file è già applicata). */
export async function heicToJpeg(original: Buffer): Promise<Buffer> {
  const out = await convert({ buffer: original, format: "JPEG", quality: HEIC_JPEG_QUALITY });
  return Buffer.from(out);
}

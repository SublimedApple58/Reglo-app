import 'server-only';

import sharp from 'sharp';
import {
  PORTAL_PHOTO_SPEC,
  PORTAL_SIGNATURE_SPEC,
  specPixelSize,
  type PortalImageSpec,
} from '@/lib/portal-image-specs';

/**
 * Due modalità (REG-961):
 * - `official` (modulo Gestionale acceso): limiti ufficiali dell'Appendice B,
 *   200 dpi dichiarati nel file, errore oltre il peso massimo (REG-843);
 * - `legacy` (modulo spento, cioè tutte le autoscuole di oggi): esattamente il
 *   file di prima di REG-843 (72 dpi, obiettivo di peso vecchio, nessun
 *   errore). Stessi pixel in entrambe.
 */
export type PortalVariantMode = 'legacy' | 'official';

/**
 * Modalità `official`: cerca la qualità JPEG più alta che sta sotto targetMaxKb e scrive nel file
 * i DPI della specifica (sharp altrimenti dichiara 72 dpi, e per chi legge i
 * DPI la firma da 236 px risulterebbe larga 83 mm invece di 30).
 * Se nemmeno alla qualità minima si sta sotto il massimo ufficiale
 * (`limits.maxKb`) si lancia un errore: meglio nessun file che un file che
 * il Portale scarterebbe.
 */
const toJpegWithinTarget = async (
  pipeline: sharp.Sharp,
  spec: PortalImageSpec,
  mode: PortalVariantMode
) => {
  if (mode === 'legacy') return toJpegLegacy(pipeline, spec);
  const targetBytes = spec.targetMaxKb * 1024;
  const maxBytes = spec.limits.maxKb * 1024;
  const qualities = [92, 85, 78, 70, 60, 50, 40, 30];

  // Passaggio da PNG senza metadati: `withMetadata` (che serve per i DPI)
  // copierebbe altrimenti l'EXIF dell'originale (GPS, modello del telefono).
  const pixels = await pipeline.clone().png().toBuffer();

  let smallest: Buffer | null = null;
  for (const quality of qualities) {
    const buffer = await sharp(pixels)
      .withMetadata({ density: spec.dpi })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();
    smallest = buffer;
    if (buffer.byteLength <= targetBytes) {
      return buffer;
    }
  }
  if (smallest && smallest.byteLength <= maxBytes) {
    return smallest;
  }
  throw new Error(
    `Variante Portale oltre il limite di ${spec.limits.maxKb} KB anche alla qualità minima`
  );
};

/** Comportamento di prima di REG-843, invariato. */
const toJpegLegacy = async (pipeline: sharp.Sharp, spec: PortalImageSpec) => {
  const maxBytes = spec.legacyTargetMaxKb * 1024;
  const qualities = [92, 85, 78, 70, 60, 50, 40, 30];
  let best: Buffer | null = null;
  for (const quality of qualities) {
    const buffer = await pipeline.clone().jpeg({ quality, mozjpeg: true }).toBuffer();
    best = buffer;
    if (buffer.byteLength <= maxBytes) return buffer;
  }
  // Il target è indicativo: si restituisce comunque il più compresso.
  return best as Buffer;
};

/** Foto profilo → variante portale: crop 33:40 centrato + resize + JPEG. */
export const photoToPortalVariant = async (
  original: Buffer,
  mode: PortalVariantMode
) => {
  const { width, height } = specPixelSize(PORTAL_PHOTO_SPEC);
  const pipeline = sharp(original).rotate().resize(width, height, {
    fit: 'cover',
    position: 'centre',
  });
  const buffer = await toJpegWithinTarget(pipeline, PORTAL_PHOTO_SPEC, mode);
  return { buffer, contentType: 'image/jpeg', extension: 'jpg' };
};

/** Firma → variante portale: appiattita su bianco, contain 30x6mm, JPEG. */
export const signatureToPortalVariant = async (
  original: Buffer,
  mode: PortalVariantMode
) => {
  const { width, height } = specPixelSize(PORTAL_SIGNATURE_SPEC);
  // trim() toglie i margini vuoti del pad prima di adattare alla striscia
  // (fallisce su immagini a tinta unita: in quel caso teniamo l'originale).
  const trimmed = await sharp(original)
    .trim()
    .toBuffer()
    .catch(() => original);
  const pipeline = sharp(trimmed)
    .flatten({ background: '#ffffff' })
    .resize(width, height, {
      fit: 'contain',
      background: '#ffffff',
    });
  const buffer = await toJpegWithinTarget(pipeline, PORTAL_SIGNATURE_SPEC, mode);
  return { buffer, contentType: 'image/jpeg', extension: 'jpg' };
};

export type SignatureStroke = { points: Array<{ x: number; y: number }> };

/**
 * Ricostruisce l'SVG della firma esattamente come disegnata sul telefono
 * (stesse coordinate, stesso spessore) e la rasterizza in PNG trasparente.
 * `scale` moltiplica la risoluzione di output per nitidezza.
 */
export const rasterizeSignature = async (input: {
  strokes: SignatureStroke[];
  width: number;
  height: number;
  strokeWidth: number;
  scale: number;
}) => {
  const { strokes, width, height, strokeWidth, scale } = input;

  const paths = strokes
    .filter((stroke) => stroke.points.length > 0)
    .map((stroke) => {
      const [first, ...rest] = stroke.points;
      // Un tap singolo deve comunque lasciare un punto (round cap).
      const tail = rest.length
        ? rest.map((p) => `L ${round(p.x)} ${round(p.y)}`).join(' ')
        : `L ${round(first.x + 0.01)} ${round(first.y)}`;
      const d = `M ${round(first.x)} ${round(first.y)} ${tail}`;
      return `<path d="${d}" />`;
    })
    .join('');

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
    `viewBox="0 0 ${width} ${height}">` +
    `<g fill="none" stroke="#111111" stroke-width="${strokeWidth}" ` +
    `stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>`;

  const buffer = await sharp(Buffer.from(svg), {
    density: 72 * scale,
  })
    .png()
    .toBuffer();

  return { buffer, contentType: 'image/png', extension: 'png' };
};

const round = (value: number) => Math.round(value * 100) / 100;

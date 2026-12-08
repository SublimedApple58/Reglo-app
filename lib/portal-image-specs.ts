/**
 * Specifiche "Portale dell'automobilista" per foto profilo e firma allievo.
 *
 * Fonte ufficiale: Appendice B «Formato foto e Firma» delle specifiche MIT
 * «Gestione Richieste Patenti» v7.25 (giugno 2022), la stessa usata dai web
 * service della Motorizzazione (vedi plans/gestionale/003 §2.1):
 *   - foto: altezza 40 ± 5 mm, larghezza 33 ± 5 mm, base/altezza 0,79–1,00,
 *     DPI ≥ 200, max 35 KB;
 *   - firma: altezza 6 ± 0,5 mm, larghezza 30 ± 5 mm, altezza/base
 *     0,18–0,22, DPI ≥ 200, max 20 KB.
 * Tenere i valori QUI e solo qui. I pixel sono derivati da mm + dpi
 * (px = mm / 25.4 * dpi).
 */

export type PortalImageSpec = {
  /** Dimensioni fisiche con cui generiamo la variante "portale" */
  widthMm: number;
  heightMm: number;
  /** DPI scritti nel JPEG e usati per calcolare i pixel (minimo ufficiale 200) */
  dpi: number;
  /** Formato di output della variante "portale" */
  format: 'jpeg';
  /** Peso a cui puntiamo: si cerca la qualità più alta sotto questa soglia */
  targetMaxKb: number;
  /**
   * Obiettivo di peso della modalità «legacy» (modulo Gestionale spento,
   * REG-961): il valore di prima di REG-843, per non cambiare i file che le
   * autoscuole scaricano oggi.
   */
  legacyTargetMaxKb: number;
  /** Limiti ufficiali dell'Appendice B, usati da `checkPortalImage` */
  limits: PortalImageLimits;
};

export type PortalImageLimits = {
  /** Peso massimo ammesso dal Ministero (1 KB = 1024 byte) */
  maxKb: number;
  minDpi: number;
  widthMm: { min: number; max: number };
  heightMm: { min: number; max: number };
  /** Rapporto nel verso in cui lo scrive il Ministero */
  ratio: { kind: 'width/height' | 'height/width'; min: number; max: number };
};

export const PORTAL_PHOTO_SPEC: PortalImageSpec = {
  widthMm: 33,
  heightMm: 40,
  dpi: 200,
  format: 'jpeg',
  targetMaxKb: 27,
  legacyTargetMaxKb: 27,
  limits: {
    maxKb: 35,
    minDpi: 200,
    widthMm: { min: 28, max: 38 },
    heightMm: { min: 35, max: 45 },
    ratio: { kind: 'width/height', min: 0.79, max: 1 },
  },
};

export const PORTAL_SIGNATURE_SPEC: PortalImageSpec = {
  widthMm: 30,
  heightMm: 6,
  dpi: 200,
  format: 'jpeg',
  // Margine sotto il massimo ufficiale di 20 KB (in pratica la firma pesa
  // pochi KB: 236×47 px).
  targetMaxKb: 18,
  legacyTargetMaxKb: 35,
  limits: {
    maxKb: 20,
    minDpi: 200,
    widthMm: { min: 25, max: 35 },
    heightMm: { min: 5.5, max: 6.5 },
    ratio: { kind: 'height/width', min: 0.18, max: 0.22 },
  },
};

export const specPixelSize = (spec: PortalImageSpec) => ({
  width: Math.round((spec.widthMm / 25.4) * spec.dpi),
  height: Math.round((spec.heightMm / 25.4) * spec.dpi),
});

export type PortalImageIssue =
  | 'too_heavy'
  | 'dpi_too_low'
  | 'width_out_of_range'
  | 'height_out_of_range'
  | 'ratio_out_of_range';

/**
 * Controlla un'immagine già generata contro i limiti ufficiali.
 * `width`/`height` in pixel, `dpi` quello dichiarato nel file.
 * Restituisce l'elenco dei problemi (vuoto = va bene).
 */
export const checkPortalImage = (
  spec: PortalImageSpec,
  image: { bytes: number; width: number; height: number; dpi: number }
): PortalImageIssue[] => {
  const { limits } = spec;
  const issues: PortalImageIssue[] = [];
  if (image.bytes > limits.maxKb * 1024) issues.push('too_heavy');
  if (image.dpi < limits.minDpi) issues.push('dpi_too_low');
  const widthMm = (image.width / image.dpi) * 25.4;
  const heightMm = (image.height / image.dpi) * 25.4;
  // Piccola tolleranza per l'arrotondamento al pixel intero.
  const eps = 0.05;
  if (widthMm < limits.widthMm.min - eps || widthMm > limits.widthMm.max + eps)
    issues.push('width_out_of_range');
  if (heightMm < limits.heightMm.min - eps || heightMm > limits.heightMm.max + eps)
    issues.push('height_out_of_range');
  const ratio =
    limits.ratio.kind === 'width/height'
      ? image.width / image.height
      : image.height / image.width;
  if (ratio < limits.ratio.min || ratio > limits.ratio.max)
    issues.push('ratio_out_of_range');
  return issues;
};

/**
 * L'originale della firma viene rasterizzato dal tratto vettoriale a questa
 * scala rispetto al canvas disegnato sul telefono (per nitidezza).
 */
export const SIGNATURE_ORIGINAL_SCALE = 3;

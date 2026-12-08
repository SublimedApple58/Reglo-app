import sharp from "sharp";

import { photoToPortalVariant, signatureToPortalVariant } from "@/lib/images/portal";
import {
  PORTAL_PHOTO_SPEC,
  PORTAL_SIGNATURE_SPEC,
  checkPortalImage,
  specPixelSize,
} from "@/lib/portal-image-specs";

// Appendice B delle specifiche MIT v7.25 (REG-843).
describe("specifiche Portale (REG-843)", () => {
  it("la firma rispetta i limiti ufficiali: max 20 KB, altezza/base 0,18–0,22", () => {
    expect(PORTAL_SIGNATURE_SPEC.limits.maxKb).toBe(20);
    expect(PORTAL_SIGNATURE_SPEC.targetMaxKb).toBeLessThanOrEqual(20);
    const { width, height } = specPixelSize(PORTAL_SIGNATURE_SPEC);
    expect(height / width).toBeGreaterThanOrEqual(0.18);
    expect(height / width).toBeLessThanOrEqual(0.22);
  });

  it("la foto rispetta i limiti ufficiali: max 35 KB, base/altezza 0,79–1", () => {
    expect(PORTAL_PHOTO_SPEC.limits.maxKb).toBe(35);
    expect(PORTAL_PHOTO_SPEC.targetMaxKb).toBeLessThanOrEqual(35);
    const { width, height } = specPixelSize(PORTAL_PHOTO_SPEC);
    expect(width / height).toBeGreaterThanOrEqual(0.79);
    expect(width / height).toBeLessThanOrEqual(1);
  });

  it("checkPortalImage segnala peso, DPI, misure e rapporto fuori limite", () => {
    const ok = { bytes: 5000, width: 236, height: 47, dpi: 200 };
    expect(checkPortalImage(PORTAL_SIGNATURE_SPEC, ok)).toEqual([]);
    expect(checkPortalImage(PORTAL_SIGNATURE_SPEC, { ...ok, bytes: 20 * 1024 + 1 })).toEqual([
      "too_heavy",
    ]);
    // 236 px a 72 dpi = 83 mm: troppo larga, e DPI sotto il minimo.
    expect(checkPortalImage(PORTAL_SIGNATURE_SPEC, { ...ok, dpi: 72 })).toEqual(
      expect.arrayContaining(["dpi_too_low", "width_out_of_range"])
    );
    // Striscia troppo bassa: 236×38 → 0,16.
    expect(checkPortalImage(PORTAL_SIGNATURE_SPEC, { ...ok, height: 38 })).toEqual(
      expect.arrayContaining(["ratio_out_of_range", "height_out_of_range"])
    );
  });
});

const noise = async (width: number, height: number) => {
  const raw = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raw.length; i += 1) raw[i] = Math.floor(Math.random() * 256);
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .withExif({ IFD0: { Artist: "DATO-PRIVATO" } })
    .jpeg({ quality: 100 })
    .toBuffer();
};

describe("varianti Portale, modalità ufficiale col modulo Gestionale (REG-843, REG-961)", () => {
  it("la firma esce entro i limiti ufficiali, a 200 dpi", async () => {
    const { buffer } = await signatureToPortalVariant(await noise(900, 300), "official");
    const meta = await sharp(buffer).metadata();
    expect(meta.density).toBe(200);
    expect(
      checkPortalImage(PORTAL_SIGNATURE_SPEC, {
        bytes: buffer.byteLength,
        width: meta.width ?? 0,
        height: meta.height ?? 0,
        dpi: meta.density ?? 0,
      })
    ).toEqual([]);
  });

  it("la foto esce entro i limiti ufficiali, a 200 dpi e senza l'EXIF dell'originale", async () => {
    // Rumore puro: il caso peggiore per il peso.
    const { buffer } = await photoToPortalVariant(await noise(1200, 1500), "official");
    const meta = await sharp(buffer).metadata();
    expect(meta.density).toBe(200);
    // sharp scrive un EXIF minimo suo (risoluzione, dimensioni): niente dell'originale.
    expect(buffer.includes("DATO-PRIVATO")).toBe(false);
    expect(
      checkPortalImage(PORTAL_PHOTO_SPEC, {
        bytes: buffer.byteLength,
        width: meta.width ?? 0,
        height: meta.height ?? 0,
        dpi: meta.density ?? 0,
      })
    ).toEqual([]);
  });
});

describe("varianti Portale, modalità legacy a modulo Gestionale spento (REG-961)", () => {
  it("il file resta quello di prima: 72 dpi, nessun EXIF aggiunto, stessi pixel", async () => {
    const signature = await noise(900, 300);
    const legacy = await signatureToPortalVariant(signature, "legacy");
    const official = await signatureToPortalVariant(signature, "official");
    const meta = await sharp(legacy.buffer).metadata();
    expect(meta.density).toBe(72);
    expect(meta.exif).toBeUndefined();
    expect({ width: meta.width, height: meta.height }).toEqual(specPixelSize(PORTAL_SIGNATURE_SPEC));
    const [a, b] = await Promise.all([
      sharp(legacy.buffer).raw().toBuffer(),
      sharp(official.buffer).raw().toBuffer(),
    ]);
    expect(a.equals(b)).toBe(true);
  });

  it("obiettivo di peso di prima: firma 35 KB, foto 27 KB", () => {
    expect(PORTAL_SIGNATURE_SPEC.legacyTargetMaxKb).toBe(35);
    expect(PORTAL_PHOTO_SPEC.legacyTargetMaxKb).toBe(27);
  });
});

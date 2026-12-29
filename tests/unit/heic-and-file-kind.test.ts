import { heicJpegKey, isHeic } from "@/lib/images/heic";
import { fileKindOfUrl } from "@/lib/files/file-kind";

/** Primi byte di un file ISO-BMFF con il brand dato (`....ftyp<brand>....`). */
const ftyp = (brand: string, compatible = "") =>
  Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from(`ftyp${brand}\0\0\0\0${compatible}`, "ascii")]);

describe("isHeic", () => {
  it("riconosce il tipo dichiarato", () => {
    expect(isHeic("image/heic")).toBe(true);
    expect(isHeic("image/HEIF")).toBe(true);
    expect(isHeic("image/jpeg")).toBe(false);
  });

  it("riconosce un HEIC dichiarato come JPEG dai byte (l'app carica i documenti come image/jpeg)", () => {
    expect(isHeic("image/jpeg", ftyp("heic", "mif1heic"))).toBe(true);
    expect(isHeic(null, ftyp("mif1", "heic"))).toBe(true);
  });

  it("non scambia JPEG, PNG, AVIF o PDF per HEIC", () => {
    expect(isHeic("image/jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(false);
    expect(isHeic("image/png", Buffer.from("\x89PNG\r\n\x1a\n\0\0\0\0", "binary"))).toBe(false);
    expect(isHeic(null, ftyp("avif", "mif1avif"))).toBe(false);
    expect(isHeic(null, ftyp("mif1", "avif"))).toBe(false);
    expect(isHeic("application/pdf", Buffer.from("%PDF-1.7\n0000"))).toBe(false);
  });
});

describe("heicJpegKey", () => {
  it("stessa base con .jpg per un .heic/.heif", () => {
    expect(heicJpegKey("users/u/photo-abc.heic")).toBe("users/u/photo-abc.jpg");
    expect(heicJpegKey("fascicolo/c/s/x.HEIF")).toBe("fascicolo/c/s/x.jpg");
  });

  it("-view.jpg se l'originale ha un altro nome: l'originale non si sovrascrive mai", () => {
    expect(heicJpegKey("fascicolo/c/s/123.jpg")).toBe("fascicolo/c/s/123-view.jpg");
    expect(heicJpegKey("fascicolo/c/s/123")).toBe("fascicolo/c/s/123-view.jpg");
  });
});

describe("fileKindOfUrl", () => {
  it("guarda l'estensione del percorso, non la query degli URL firmati", () => {
    expect(fileKindOfUrl("https://r2.example/fascicolo/a.jpg?X-Amz-Signature=abc.pdf")).toBe("image");
    expect(fileKindOfUrl("https://r2.example/fascicolo/a.PNG")).toBe("image");
    expect(fileKindOfUrl("https://r2.example/fascicolo/a.pdf?X-Amz-Expires=300")).toBe("pdf");
    expect(fileKindOfUrl("https://pub.example/users/u/photo-1.heic")).toBe("file");
  });

  it("un URL blob (anteprima locale) si prova come immagine", () => {
    expect(fileKindOfUrl("blob:https://app.reglo.it/1b2c")).toBe("image");
  });
});

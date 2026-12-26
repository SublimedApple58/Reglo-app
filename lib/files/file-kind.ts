/**
 * Che cosa c'è dietro un URL di un file del fascicolo, dall'estensione del
 * percorso (gli URL firmati hanno la query dopo): un'immagine che il browser
 * apre, un PDF, o un altro file (es. un HEIC rimasto) da aprire a parte.
 * Le immagini senza estensione si provano come immagini.
 */
export type FileKind = "image" | "pdf" | "file";

const IMAGE_EXT = new Set(["jpg", "jpeg", "png", "webp", "gif", "avif", "svg"]);

export function fileKindOfUrl(url: string): FileKind {
  let path = url;
  try {
    path = new URL(url, "https://x.invalid").pathname;
  } catch {
    path = url.split(/[?#]/)[0];
  }
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase();
  if (!ext) return "image";
  if (ext === "pdf") return "pdf";
  return IMAGE_EXT.has(ext) ? "image" : "file";
}

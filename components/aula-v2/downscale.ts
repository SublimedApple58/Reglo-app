/**
 * Riduce una foto nel browser (canvas → JPEG) prima di caricarla: le server
 * action hanno un limite sul corpo della richiesta e per proiettare in aula
 * 1600 px sul lato lungo bastano. Stesso metodo dell'editor di prima.
 */
export async function downscaleImage(file: File, maxDim = 1600, quality = 0.85) {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("File immagine non valido"));
    image.src = dataUrl;
  });
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas non disponibile");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const out = canvas.toDataURL("image/jpeg", quality);
  return { base64: out.slice(out.indexOf(",") + 1), ext: "jpg", contentType: "image/jpeg" };
}

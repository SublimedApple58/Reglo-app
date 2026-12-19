import trim from "@/lib/quiz/figure-trim.json";
import sceneCovers from "@/lib/aula/scene-covers.json";

/**
 * Piano 010 — le figure come le vuole l'app: URL assoluto e cacheabile, più il
 * riquadro utile e il flag «composta» che il web applica con l'SVG `qfig`
 * (vedi `components/sala-quiz/QuizFigure.tsx`). Il web non usa questi campi.
 */

/** Riquadro utile in px dell'originale: [x, y, larghezza, altezza, larghezza totale, altezza totale]. */
export type FigureCrop = [number, number, number, number, number, number];

export type FigureMedia = {
  /** Assoluto, pubblico, che non scade: l'app lo può tenere in cache. */
  url: string;
  /** Chiave stabile per la cache (il percorso: la chiave R2 o `aula/…`), uguale fra staging e prod. */
  key: string;
  /** Null se la figura è già piena (niente bianco da togliere). */
  crop: FigureCrop | null;
  /** Il disegno occupa meno del 60% del quadro: va mostrato più grande. */
  composite: boolean;
};

const TRIM = trim as unknown as Record<string, FigureCrop>;

/** Il riquadro utile della figura, dal suo indirizzo (`…/quiz/images/NNN.gif`). */
export function figureTrim(src: string): FigureCrop | null {
  const n = /images\/(\d+)\.gif/.exec(src)?.[1];
  return (n && TRIM[n]) || null;
}

/** Figura composta (segnale col pannello, figure A/B…): il disegno occupa meno del 60% del quadro. */
export function isCompositeFigure(src: string | null | undefined): boolean {
  const box = src ? figureTrim(src) : null;
  return !!box && (box[2] * box[3]) / (box[4] * box[5]) < 0.6;
}

/** Un indirizzo relativo (`/aula/spie/695.png`) diventa assoluto sull'origine data. */
export function absoluteUrl(url: string, origin: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${origin.replace(/\/+$/, "")}/${url.replace(/^\/+/, "")}`;
}

/** Il percorso dell'indirizzo, senza host né query: `quiz/images/550.gif`, `aula/covers/22-alcol.webp`. */
export function figureKey(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname).replace(/^\/+/, "");
  } catch {
    return url.split("?")[0].replace(/^https?:\/\/[^/]+/i, "").replace(/^\/+/, "");
  }
}

export function figureMedia(url: string | null | undefined, origin: string): FigureMedia | null {
  if (!url) return null;
  const abs = absoluteUrl(url, origin);
  return { url: abs, key: figureKey(abs), crop: figureTrim(url), composite: isCompositeFigure(url) };
}

const COVERS = new Set(sceneCovers as string[]);

/**
 * Miniatura pre-renderizzata (WebP 512×512) di una scena di Aula, per l'app:
 * `public/aula/covers/<scena>.webp`, generata da `scripts/aula/render-scene-covers.cjs`.
 * Null se la scena non ha la sua immagine (il test lo segnala).
 */
export function sceneCoverPath(sceneKey: string | null | undefined): string | null {
  if (!sceneKey || !sceneKey.startsWith("scena:") || !COVERS.has(sceneKey)) return null;
  return `/aula/covers/${sceneKey.slice("scena:".length)}.webp`;
}

import type { CSSProperties } from "react";
import a from "./aula.module.css";

type Crop = [number, number, number, number, number, number];

/**
 * REG-982 — figura del quiz grande quanto il riquadro grigio che la contiene.
 * Le GIF del ministero (250×250, l'unica risoluzione che esiste) hanno un
 * margine bianco interno: se c'è, si mostra solo il riquadro utile
 * (`imageCrop`, calcolato una volta in lib/aula/quiz-image-crop.ts) e lo si
 * porta a tutta altezza (o larghezza) del riquadro, come object-fit: contain.
 * Il riquadro che la contiene deve avere `container-type: size` (classe
 * `figBox`): le misure si calcolano con le unità cq, senza JavaScript.
 */
export function QuizFigure({ src, crop, loading }: { src: string; crop: Crop | null; loading?: "lazy" }) {
  if (!crop) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={a.figFull} src={src} alt="" decoding="async" loading={loading} />;
  }
  const [w, h, x, y, cw, ch] = crop;
  return (
    <span className={a.figCrop} style={{ "--r": cw / ch } as CSSProperties}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        decoding="async"
        loading={loading}
        style={{
          width: `${(w / cw) * 100}%`,
          height: `${(h / ch) * 100}%`,
          left: `${(-x / cw) * 100}%`,
          top: `${(-y / ch) * 100}%`,
        }}
      />
    </span>
  );
}

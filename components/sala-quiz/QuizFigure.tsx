import { figureTrim } from "@/lib/quiz/figure-media";

/**
 * Piano 009, fase 2 — figura del ministero inquadrata sul disegno.
 *
 * Le GIF del banco sono 250×250 e nei segnali col pannello (A/B) il disegno
 * occupa poco: rimpicciolite nelle caselle diventano illeggibili. Il riquadro
 * utile (senza il bianco intorno) è calcolato una volta da
 * `scripts/quiz/figure-trim.py`; qui la figura si disegna in un SVG con quel
 * `viewBox`, che la adatta al contenitore come `object-fit: contain`. Le
 * figure senza riquadro (già piene) restano un'immagine normale. Il calcolo
 * sta in `lib/quiz/figure-media.ts` (piano 010: lo usa anche l'API dell'app).
 */
export { figureTrim, isCompositeFigure } from "@/lib/quiz/figure-media";

export function QuizFigure({ src, alt = "", className }: { src: string; alt?: string; className?: string }) {
  const box = figureTrim(src);
  if (!box) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={alt} className={className} />;
  }
  const [x, y, w, h, W, H] = box;
  return (
    <svg
      viewBox={`${x} ${y} ${w} ${h}`}
      preserveAspectRatio="xMidYMid meet"
      className={className}
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
    >
      <image href={src} x={0} y={0} width={W} height={H} />
    </svg>
  );
}

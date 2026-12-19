import trim from "@/lib/quiz/figure-trim.json";

/**
 * Piano 009, fase 2 — figura del ministero inquadrata sul disegno.
 *
 * Le GIF del banco sono 250×250 e nei segnali col pannello (A/B) il disegno
 * occupa poco: rimpicciolite nelle caselle diventano illeggibili. Il riquadro
 * utile (senza il bianco intorno) è calcolato una volta da
 * `scripts/quiz/figure-trim.py`; qui la figura si disegna in un SVG con quel
 * `viewBox`, che la adatta al contenitore come `object-fit: contain`. Le
 * figure senza riquadro (già piene) restano un'immagine normale.
 */
const TRIM = trim as unknown as Record<string, [number, number, number, number, number, number]>;

/** Il riquadro utile della figura, dal suo indirizzo (`…/quiz/images/NNN.gif`). */
export function figureTrim(src: string): [number, number, number, number, number, number] | null {
  const n = /images\/(\d+)\.gif/.exec(src)?.[1];
  return (n && TRIM[n]) || null;
}

/**
 * Figura composta (segnale col pannello, figure A/B…): il disegno occupa meno
 * del 60% del quadro. Le caselle la mostrano più grande, così pannelli e
 * scritte si leggono.
 */
export function isCompositeFigure(src: string | null | undefined): boolean {
  const box = src ? figureTrim(src) : null;
  return !!box && (box[2] * box[3]) / (box[4] * box[5]) < 0.6;
}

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

/** Margine delle pillole dal bordo del quadro (unità su 1000). */
const PILL_EDGE = 12;

/**
 * Pillole mai una sopra l'altra (piano 009): nell'ordine dei passi, una
 * pillola che toccherebbe una già messa scende di una riga (o sale, se è in
 * fondo al quadro). Le posizioni sono calcolate per tutte, anche quelle non
 * ancora accese, così nessuna si sposta quando ne compare un'altra.
 */
export function spreadPills(labels: Array<{ text: string; at: [number, number] }>): Array<[number, number]> {
  const boxes: Array<{ x: number; y: number; w: number }> = [];
  return labels.map((l) => {
    const w = Math.max(120, l.text.length * 12.5 + 44);
    const x = Math.min(1000 - PILL_EDGE - w / 2, Math.max(PILL_EDGE + w / 2, l.at[0]));
    let y = Math.min(1000 - PILL_EDGE - 26, Math.max(PILL_EDGE + 26, l.at[1]));
    const dir = y > 800 ? -1 : 1;
    const hits = () => boxes.some((b) => Math.abs(b.x - x) < (b.w + w) / 2 && Math.abs(b.y - y) < 52 + 8);
    for (let k = 0; k < 8 && hits(); k++) y += dir * 64;
    boxes.push({ x, y, w });
    return [x, y];
  });
}

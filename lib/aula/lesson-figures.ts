import { getSignedAssetUrl } from "@/lib/storage/r2";

/**
 * Piano 008, argomento 18 — le spie del cruscotto nelle LEZIONI (sala quiz,
 * pagina del tema, Aula) si vedono nel loro colore vero: le GIF del banco sono
 * pittogrammi neri. Le versioni colorate (solo il tratto nero cambia colore,
 * stesso disegno ministeriale) stanno in `public/aula/spie/NNN.png`. Le figure
 * delle DOMANDE restano quelle del banco: questa mappa si usa solo per i
 * blocchi `sign`/`image` delle lezioni e le figure delle lezioni in aula.
 */
const TINTED: Record<string, "blu" | "verde" | "rossa"> = {
  "quiz/images/695.gif": "blu", // abbaglianti
  "quiz/images/696.gif": "verde", // anabbaglianti
  "quiz/images/697.gif": "verde", // indicatori di direzione
  "quiz/images/698.gif": "rossa", // segnalazione luminosa di pericolo
  "quiz/images/704.gif": "rossa", // temperatura del liquido di raffreddamento
  "quiz/images/705.gif": "rossa", // ricarica della batteria
  "quiz/images/706.gif": "rossa", // pressione dell'olio
  "quiz/images/707.gif": "rossa", // cintura non allacciata
  "quiz/images/721.gif": "rossa", // impianto frenante
};

/** Percorso della versione colorata della spia, se c'è. */
export function tintedLessonFigure(r2Key: string): string | null {
  if (!TINTED[r2Key]) return null;
  const n = r2Key.match(/(\d+)\.gif$/)?.[1];
  return n ? `/aula/spie/${n}.png` : null;
}

/** URL della figura di una lezione: la spia colorata se c'è, altrimenti la GIF firmata del banco. */
export async function lessonFigureUrl(r2Key: string): Promise<string | null> {
  return tintedLessonFigure(r2Key) ?? getSignedAssetUrl(r2Key);
}

import { aulaLessonFor, topicCodes } from "@/lib/aula/lesson-registry";
import { sceneFor } from "@/lib/aula/scenes";

/**
 * Miniature dei temi senza figura (regola di Tiziano, 19/12/2026: mai
 * miniature vuote). Se nel contenuto del tema non c'è una figura del banco, la
 * miniatura è il fotogramma fermo di una scena di Aula:
 *   1. la scena scelta qui sotto per quel tema, se c'è;
 *   2. altrimenti la scena della prima slide della lezione in aula che copre
 *      i codici del tema.
 * I temi senza figura e senza scena hanno una scena disegnata apposta
 * (`coverOnly`). Il test `topic-covers.test.ts` controlla che nessun tema
 * delle lezioni in aula resti senza miniatura.
 */
const CHOSEN: Record<string, string> = {
  // Argomento 11: limiti di velocità
  "regolare-la-velocita": "scena:11-cover-tachimetro",
  "limiti-per-strada": "scena:11-cover-limiti",
  neopatentati: "scena:11-cover-neopatentati",
  "discese-e-passaggi-a-livello": "quiz/images/008.gif",
  // Argomento 17: due temi con la sola figura già usata dal tema vicino (rifiniture)
  "traino-di-veicoli-in-avaria": "scena:18-quattro-frecce",
  "rimorchio-norme-gancio-e-manutenzione": "scena:20-patente-be",
  // Argomento 19: il casco col motociclista
  casco: "scena:19-casco",
  // Argomento 20: patenti, punti e documenti
  "documenti-e-targhe-del-veicolo": "scena:20-documenti",
  "patenti-am-e-a1": "scena:20-patente-am-a1",
  "patenti-a2-e-a": "scena:20-patente-a2-a",
  "patenti-b1-e-b": "scena:20-patente-b",
  "rimorchi-codice-96-e-patente-be": "scena:20-patente-be",
  "ritiro-e-revisione-della-patente": "scena:20-ritiro",
  "sospensione-e-revoca-della-patente": "scena:20-sospensione",
  "patente-a-punti": "scena:20-punti",
  "validita-e-rinnovo-della-patente": "scena:20-scadenza",
  // Argomento 22: alcol, stanchezza e primo soccorso
  "alcol-e-guida": "scena:22-alcol",
  "droghe-farmaci-e-pasti": "scena:22-reazione",
  "stanchezza-e-lenti": "scena:22-piazzola",
  "soccorrere-un-ferito": "scena:22-incosciente",
  "ferite-emorragie-e-occhi": "scena:22-emorragia",
  "shock-e-incoscienza": "scena:22-shock",
  "fratture-torace-e-ustioni": "scena:22-torace",
  // Argomento 23: responsabilità, assicurazione, attenzione
  "responsabilita-civile": "scena:23-sinistro",
  "responsabilita-penale-e-sanzioni": "scena:20-sospensione",
  "assicurazione-rca-obbligatoria": "scena:23-certificato",
  "massimali-bonus-malus-e-risarcimento-diretto": "scena:23-tamponamento",
  "fondo-di-garanzia-furto-e-incendio": "scena:23-pirata",
  "attenzione-alla-guida": "scena:23-sguardo",
  // Argomento 24: consumi, rumore e inquinamento
  "consumare-meno-carburante": "scena:24-strappi",
  "rumore-dei-veicoli": "scena:24-rumore",
  "inquinamento-dell-aria": "scena:24-fumo-scuro",
  "guidare-inquinando-meno": "scena:24-motore-spento",
  "rifiuti-e-strada-pulita": "scena:24-rifiuti",
  // Argomento 25: il veicolo e la sicurezza
  aderenza: "scena:21-pioggia",
  "curve-e-ribaltamento": "scena:25-sbandata",
  pneumatici: "scena:21-neve",
  "ruota-di-scorta-e-incendio": "scena:21-incidente",
  "freni-e-abs": "scena:25-abs",
  "manutenzione-dei-freni": "scena:25-frenata",
  sospensioni: "scena:25-sospensioni",
  ammortizzatori: "scena:25-ammortizzatori",
  sterzo: "scena:25-sterzo",
  "oggetti-a-bordo-e-vetri": "scena:19-posto-di-guida",
  "impianto-di-scarico": "scena:24-rumore",
  "moto-e-ciclomotori": "scena:21-moto-rotaie",
};

/**
 * Temi con figura la cui prima figura è già la miniatura di un altro tema
 * dello stesso argomento: qui la miniatura è una scena, così ogni tema ha la
 * sua (nota di Hiro, 19/12/2026).
 */
const OVER_FIGURE: Record<string, string> = {
  "luci-in-marcia-nebbia-e-sosta": "scena:18-incrocio",
  "simboli-di-fari-e-frecce": "scena:18-quattro-frecce-accese",
};

/** La scena che sostituisce la prima figura come miniatura del tema, se c'è. */
export function topicCoverOverride(slug: string): string | null {
  const over = OVER_FIGURE[slug];
  return over && sceneFor(over) ? over : null;
}

/** La scena che fa da miniatura del tema, se c'è. */
export function topicCoverScene(chapterNumber: number, slug: string): string | null {
  const over = topicCoverOverride(slug);
  if (over) return over;
  const chosen = CHOSEN[slug];
  if (chosen && sceneFor(chosen)) return chosen;
  const codes = new Set(topicCodes(chapterNumber, slug));
  if (!codes.size) return null;
  const slide = aulaLessonFor(chapterNumber)?.slides.find(
    (s) => s.scene && (s.codes ?? []).some((c) => codes.has(c)) && sceneFor(s.scene),
  );
  return slide?.scene ?? null;
}

/** Per i test: le scelte fatte a mano. */
export const chosenTopicCovers = () => CHOSEN;

/**
 * Piano 009, fase 2 — miniature mai doppie nello stesso argomento. I temi, in
 * ordine, prendono come miniatura la prima figura del loro contenuto che
 * nessun tema precedente usa già; se tutte le loro figure sono già usate, la
 * loro scena (`scene(slug)`), e solo se manca anche quella la prima figura.
 * Restituisce la figura scelta per tema (null = si usa la scena).
 */
export function distinctTopicCovers(
  topics: { id: string; slug: string; figures: string[] }[],
  scene: (slug: string) => string | null,
): Map<string, string | null> {
  const used = new Set<string>();
  const out = new Map<string, string | null>();
  for (const t of topics) {
    if (topicCoverOverride(t.slug) || !t.figures.length) {
      out.set(t.id, null);
      continue;
    }
    const free = t.figures.find((f) => !used.has(f));
    const pick = free ?? (scene(t.slug) ? null : t.figures[0]);
    if (pick) used.add(pick);
    out.set(t.id, pick);
  }
  return out;
}

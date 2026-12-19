import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Argomento 11, «Limiti di velocità»: non ci sono figure del quiz da animare,
 * quindi le scene si legano a un paragrafo (Hiro, 17/12/2026: solo dove il
 * testo descrive chiaramente la situazione). Ogni riga riprende la lezione.
 * «Noi» è l'auto nera che sale dal basso.
 *
 * Scartati perché il testo non dice cosa fare o non descrive una scena:
 * «Accanto alle auto parcheggiate» (dice il pericolo, non il comportamento),
 * le barriere che si chiudono sui binari, limiti, consumi e curve.
 */

/** Strada urbana: carreggiata tra x = 380 e x = 620, noi sulla corsia di destra (x = 560). */
const US = "M560 860 L560 -140";
const FOLLOWER = "M560 960 L560 -140";
/** Rallentano insieme e si fermano prima del punto dove rotola il pallone (y = 330). */
const SLOW_STOP = 340;

export const SCENES_11: SceneSpec[] = [
  {
    id: "11-pallone",
    anchor: { chapter: 11, text: "vedi un pallone rotolare sulla carreggiata" },
    question: "Cosa fai?",
    setup: "In centro abitato un pallone rotola sulla carreggiata davanti a te. Dietro di te c'è un'altra auto.",
    board: { kind: "street" },
    cars: [
      { id: "N", color: "black", tag: null, path: US },
      { id: "F", color: "red", tag: null, path: FOLLOWER },
      { id: "B", color: "yellow", kind: "ball", tag: null, path: "M300 330 L1060 330" },
      { id: "P", color: "green", kind: "person", tag: null, path: "M-80 300 L1080 300" },
    ],
    steps: [
      // Il pallone si ferma in mezzo alla carreggiata, il bambino lo raggiunge: restano in vista.
      { car: "B", stopAt: 170, text: "Un pallone rotola sulla carreggiata: pensa che dietro può arrivare di corsa un bambino." },
      {
        car: ["N", "F"],
        stopAt: { N: SLOW_STOP, F: SLOW_STOP - 30 },
        text: "Diminuisci subito la velocità, in modo progressivo: una frenata di colpo fa rischiare il tamponamento da chi ti segue.",
      },
      { car: "P", stopAt: 480, text: "Arriva di corsa il bambino: avendo rallentato subito, puoi fermarti." },
    ],
  },
  {
    id: "11-precedenza",
    anchor: { chapter: 11, text: "anche con il diritto di precedenza hai l'obbligo di moderare la velocità" },
    question: "Hai la precedenza: come attraversi?",
    setup: "Incrocio senza segnali. B arriva da sinistra e deve darti la precedenza.",
    board: { kind: "junction", arms: [{ at: 0 }, { at: 90 }, { at: 180 }, { at: 270 }] },
    cars: [
      { id: "N", color: "black", tag: null, from: 270, to: 90 },
      { id: "B", color: "white", from: 180, to: 0 },
    ],
    steps: [
      {
        car: "N",
        stopAt: "stop",
        text: "Avvicinandoti all'incrocio usi la massima prudenza e regoli la velocità, anche se hai la precedenza.",
      },
      { car: "N", text: "Attraversi con attenzione: avere la precedenza non ti autorizza ad attraversare veloce." },
      { car: "B", text: "B passa dopo: ti ha dato la precedenza." },
    ],
  },
];

import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 4 (decisione 12) — scene nuove dell'argomento 2 per la
 * lezione in aula: slide 3 «Dove li trovi» e slide 9 «Quanto manca ai binari».
 * Stesso linguaggio delle altre: tavola grigia, «noi» è l'auto nera che sale
 * dal basso, un passo alla volta. Ogni frase riprende la lezione (Regolamento
 * art. 81 c. 7, art. 84 c. 2, 3 e 5, art. 87; CdS art. 141 e 147).
 * Sono legate a un paragrafo (`anchor`) solo per avere la chiave `scena:<id>`:
 * nella presentazione dal testo di studio compaiono dopo quella frase.
 */

/** «Noi» sale lungo la corsia di destra; la lunghezza lungo il tracciato è 980 - y del centro. */
const US = "M560 980 L560 -140";
/** Lunghezza lungo il tracciato perché il muso (40 davanti al centro) arrivi all'altezza y. */
const noseAt = (y: number) => 980 - (y + 40);

export const SCENES_2_NEW: SceneSpec[] = [
  {
    id: "02-dove",
    anchor: { chapter: 2, text: "di norma 150 metri prima del punto in cui inizia il pericolo" },
    question: "Dove sta il segnale?",
    setup: "Strada fuori città: prima un dosso, poi un tratto dissestato. Noi saliamo dal basso.",
    board: {
      kind: "road",
      signs: [
        { y: 880, icon: "dosso" },
        { y: 520, icon: "deformata", panel: "Estesa 380 m" },
      ],
      bumps: [640],
      rough: [110, 430],
      measures: [
        { from: 880, to: 652, label: "150 m", step: 1 },
        { from: 430, to: 110, label: "380 m", step: 2 },
      ],
    },
    cars: [{ id: "N", color: "black", tag: null, path: US }],
    steps: [
      {
        car: "N",
        stopAt: noseAt(700),
        text: "Il segnale di pericolo sta, di norma, 150 metri prima del punto in cui inizia il pericolo: un dosso che non vedresti in tempo.",
      },
      {
        car: "N",
        stopAt: noseAt(470),
        text: "Se il pericolo riguarda un tratto lungo, come una strada dissestata, il pannello «Estesa» ne indica la lunghezza.",
      },
      { car: "N", text: "Regoli la velocità per tutto il tratto, finché il pericolo non finisce." },
    ],
  },
  {
    id: "02-binari",
    anchor: { chapter: 2, text: "a 2/3 e a 1/3 della distanza" },
    question: "Quanto manca ai binari?",
    setup: "Passaggio a livello senza barriere: niente sbarre né luci. Noi saliamo dal basso.",
    board: {
      kind: "road",
      signs: [
        { y: 900, icon: "pl-senza" },
        { y: 900, icon: "bars3" },
        { y: 690, icon: "bars2" },
        { y: 480, icon: "bars1" },
        { y: 330, icon: "croce" },
      ],
      rails: 210,
      stopLine: 300,
    },
    cars: [
      { id: "N", color: "black", tag: null, path: US },
      { id: "T", color: "black", kind: "train", tag: null, path: "M1480 210 L-480 210" },
    ],
    steps: [
      {
        car: "N",
        stopAt: noseAt(830),
        text: "Il triangolo con la locomotiva annuncia un passaggio a livello senza barriere. Sotto, il primo pannello: 3 barre rosse.",
      },
      {
        car: "N",
        stopAt: noseAt(440),
        text: "Poi i pannelli con 2 barre e con 1 barra, a 2/3 e a 1/3 della distanza dai binari: sai sempre quanto manca.",
      },
      {
        car: "N",
        stopAt: noseAt(308),
        text: "Vicino ai binari la croce di Sant'Andrea: ci si ferma alla striscia di arresto se arriva un treno.",
      },
      { car: "T", text: "Passa il treno: si riparte solo dopo il suo passaggio." },
      { car: "N", text: "Nessun treno in vista: si attraversa." },
    ],
  },
];

import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 6 — scena dell'argomento 13 «Norme sulla circolazione dei
 * veicoli» per la lezione in aula (CdS art. 154 c. 3): svolta a sinistra su
 * strada a doppio senso. Noi (auto bianca) ci portiamo vicino all'asse della
 * carreggiata, lasciamo passare chi arriva di fronte (auto rossa) e svoltiamo
 * vicino al centro dell'incrocio. Zone in lime.
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

export const SCENES_13: SceneSpec[] = [
  {
    id: "13-svolta-sinistra",
    anchor: { chapter: 13, text: "svolta a sinistra" },
    question: "Come svolti a sinistra?",
    setup: "Incrocio tra strade a doppio senso. Noi saliamo dal basso e vogliamo andare a sinistra.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(0, 380, 1000, 620), tone: "road" },
        { d: rect(380, 0, 620, 1000), tone: "road" },
        { d: "M0 500 H380 M620 500 H1000", tone: "dash" },
        { d: "M500 0 V380 M500 620 V1000", tone: "dash" },
      ],
      zones: [
        { d: rect(503, 640, 560, 1000), label: "Vicino all'asse", at: [790, 820], step: 1, until: 3 },
        { d: rect(430, 430, 570, 570), label: "Centro dell'incrocio", at: [790, 300], step: 3 },
      ],
      signs: [],
    },
    cars: [
      { id: "N", color: "white", tag: null, path: "M560 1060 L560 900 C560 840 525 820 525 770 L525 600 C525 520 495 445 420 442 L-140 442" },
      { id: "O", color: "red", tag: null, path: "M440 -140 L440 1140" },
    ],
    steps: [
      { car: "N", stopAt: 430, text: "Segnali la svolta e ti porti vicino all'asse della strada." },
      { car: "O", text: "Non crei pericolo a chi arriva di fronte: lo lasci passare." },
      { car: "N", text: "Svolti vicino al centro dell'incrocio." },
    ],
  },
  {
    id: "13-cambio-corsia",
    // Finisce coi veicoli fermi in vista: la conclusione si vede (QA 19/12).
    endStopped: true,
    anchor: { chapter: 13, text: "cambio di corsia" },
    question: "Quando cambi corsia?",
    setup: "Carreggiata con due corsie nel nostro senso. Vogliamo passare nella corsia di sinistra.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(340, 0, 660, 1000), tone: "road" },
        { d: rect(280, 0, 340, 1000), tone: "verge" },
        { d: rect(660, 0, 720, 1000), tone: "verge" },
        { d: "M346 0 V1000 M654 0 V1000", tone: "line", w: 5 },
        { d: "M500 0 V1000", tone: "dash" },
      ],
      zones: [
        { d: rect(348, 640, 497, 1000), label: "Guardi negli specchi", at: [160, 820], step: 1, until: 3 },
        { d: rect(348, 300, 497, 560), label: "Corsia libera", at: [160, 430], step: 3 },
      ],
      signs: [],
    },
    cars: [
      { id: "N", color: "white", tag: null, path: "M580 1060 L580 640 C580 540 420 520 420 420 L420 -140" },
      { id: "O", color: "red", tag: null, path: "M420 1160 L420 -140" },
    ],
    steps: [
      { car: "N", stopAt: 400, text: "Prima di spostarti guardi negli specchi e segnali con la freccia." },
      // L'auto che passa si ferma in vista più avanti; noi entriamo nella corsia dietro di lei.
      { car: "O", stopAt: 960, text: "Da dietro arriva un'auto: la lasci passare." },
      { car: "N", stopAt: 740, text: "Ora la corsia è libera: ti sposti a sinistra." },
    ],
  },
  {
    id: "13-immissione",
    // Finisce coi veicoli fermi in vista: la conclusione si vede (QA 19/12).
    endStopped: true,
    anchor: { chapter: 13, text: "immettersi" },
    question: "Come riparti dal margine?",
    setup: "Sei fermo sul margine destro di una strada a doppio senso.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(340, 0, 660, 1000), tone: "road" },
        { d: rect(660, 0, 760, 1000), tone: "walk" },
        { d: rect(240, 0, 340, 1000), tone: "walk" },
        { d: "M660 0 V1000 M340 0 V1000", tone: "curb", w: 4 },
        { d: "M500 0 V1000", tone: "dash" },
      ],
      zones: [
        { d: rect(503, 600, 655, 1000), label: "Da qui arriva il traffico", at: [830, 900], step: 1, until: 3 },
        { d: rect(503, 220, 655, 560), label: "Corsia libera", at: [830, 380], step: 3 },
      ],
      signs: [],
    },
    cars: [
      { id: "N", color: "white", tag: null, path: "M622 600 L622 590 C622 520 575 500 575 430 L575 -140" },
      { id: "O", color: "red", tag: null, path: "M575 1160 L575 -140" },
    ],
    steps: [
      { car: "N", stopAt: 8, text: "Segnali con la freccia e guardi negli specchi." },
      { car: "O", stopAt: 1010, text: "Arriva un'auto: le dai la precedenza." },
      { car: "N", stopAt: 220, text: "Con la strada libera ti immetti nel traffico." },
    ],
  },
  {
    id: "13-inversione",
    // Finisce coi veicoli fermi in vista: la conclusione si vede (QA 19/12).
    endStopped: true,
    anchor: { chapter: 13, text: "inversione di marcia" },
    question: "Quando puoi invertire la marcia?",
    setup: "Strada a doppio senso, rettilinea e con buona visibilità. Vuoi tornare indietro.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(340, 0, 660, 1000), tone: "road" },
        { d: rect(280, 0, 340, 1000), tone: "verge" },
        { d: rect(660, 0, 720, 1000), tone: "verge" },
        { d: "M500 0 V1000", tone: "dash" },
      ],
      zones: [
        { d: rect(345, 0, 497, 520), label: "Chi arriva di fronte", at: [160, 260], step: 1, until: 3 },
        { d: rect(345, 380, 655, 640), label: "Inversione", at: [840, 510], step: 3 },
      ],
      signs: [],
    },
    cars: [
      { id: "N", color: "white", tag: null, path: "M580 1060 L580 600 C580 410 420 410 420 600 L420 1140" },
      { id: "O", color: "red", tag: null, path: "M420 -140 L420 1140" },
    ],
    steps: [
      { car: "N", stopAt: 440, text: "Accosti a destra, segnali a sinistra e guardi nei due sensi." },
      { car: "O", stopAt: 990, text: "Arriva un'auto di fronte: aspetti che passi." },
      { car: "N", stopAt: 810, text: "Con la strada libera nei due sensi inverti la marcia." },
    ],
  },
];

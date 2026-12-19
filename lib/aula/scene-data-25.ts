import type { PlanShape, SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 7 — scene dell'argomento 25 «Il veicolo e la sicurezza».
 * La curva presa troppo veloce, la frenata con l'ABS (freni e sterzi insieme)
 * e la sospensione vista di lato (tavola `suspension`): dopo una buca la
 * carrozzeria si assesta subito, o continua a oscillare se gli ammortizzatori
 * sono scarichi. Le frasi riprendono le domande del banco.
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

/** Curva a destra di 90°: si sale dal basso e si esce a destra (centro 900,900). */
const bend: PlanShape[] = [
  { d: "M230 1000 V900 A670 670 0 0 1 900 230 H1000 V300 H900 A600 600 0 0 0 300 900 V1000 Z", tone: "verge" },
  { d: "M300 1000 V900 A600 600 0 0 1 900 300 H1000 V700 H900 A200 200 0 0 0 700 900 V1000 Z", tone: "road" },
  { d: "M500 1000 V900 A400 400 0 0 1 900 500 H1000", tone: "dash" },
];

/** Strada a doppio senso, una corsia per senso. */
const twoWay: PlanShape[] = [
  { d: rect(230, 0, 300, 1000), tone: "verge" },
  { d: rect(700, 0, 770, 1000), tone: "verge" },
  { d: rect(300, 0, 700, 1000), tone: "road" },
  { d: "M306 0 V1000 M694 0 V1000", tone: "line", w: 5 },
  { d: "M500 0 V1000", tone: "dash" },
];

export const SCENES_25: SceneSpec[] = [
  {
    id: "25-curva",
    coverView: "250 360 420 420",
    cover: 2,
    anchor: { chapter: 25, text: "verso l'esterno" },
    question: "Curva troppo veloce?",
    setup: "Curva a destra. In curva il veicolo è spinto verso l'esterno.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: bend,
      zones: [{ d: "M300 560 L430 430 L380 380 L250 510 Z", label: "Verso l'esterno", at: [140, 300], step: 2 }],
    },
    cars: [
      { id: "S", color: "white", tag: null, path: "M600 1060 V900 A300 300 0 0 1 900 600 L1140 600" },
      { id: "F", color: "red", tag: null, path: "M600 1060 V900 C600 760 470 600 360 470" },
    ],
    endStopped: true,
    steps: [
      { car: "S", text: "A velocità adeguata l'auto segue la curva." },
      { car: "F", stopAt: 545, text: "Troppo veloce: sbanda verso l'esterno della curva." },
      { state: { blink: { F: "hazard" } }, text: "In curva regoli la velocità prima di entrarci, non dentro." },
    ],
  },
  {
    id: "25-abs",
    coverView: "340 170 340 340",
    cover: 2,
    anchor: { chapter: 25, text: "A.B.S." },
    question: "Frenata d'emergenza con l'ABS",
    setup: "Un ostacolo all'improvviso sulla tua corsia. L'auto ha l'ABS.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: twoWay,
      zones: [],
      signs: [{ at: [600, 260], icon: "barriera" }],
    },
    cars: [
      { id: "N", color: "white", tag: null, path: "M600 1060 L600 700 C600 560 420 560 420 420 L420 300" },
    ],
    endStopped: true,
    steps: [
      { car: "N", stopAt: 300, state: { blink: { N: "hazard" } }, text: "Freni a fondo e continui a premere: l'ABS non fa bloccare le ruote." },
      { car: "N", stopAt: 770, text: "Con le ruote che girano puoi anche sterzare ed evitare l'ostacolo." },
    ],
  },
  {
    id: "25-ammortizzatori",
    coverView: "100 200 800 600",
    cover: 2,
    anchor: { chapter: 25, text: "ammortizzatori" },
    question: "A cosa servono gli ammortizzatori?",
    setup: "Un'auto vista di lato: su ogni ruota la molla e l'ammortizzatore.",
    board: {
      kind: "suspension",
      labels: [
        { text: "Ammortizzatori efficienti", at: [300, 220], step: 1 },
        { text: "Ammortizzatori scarichi", at: [700, 220], step: 2 },
        { text: "Falli controllare", at: [500, 880], step: 3 },
      ],
    },
    cars: [],
    steps: [
      { state: { on: { good: true } }, text: "Su una buca la carrozzeria si solleva e si assesta subito." },
      { state: { on: { worn: true } }, text: "Con gli ammortizzatori scarichi continua a oscillare." },
      { state: { on: { check: true } }, text: "Li fai controllare e, se serve, sostituire." },
    ],
  },
  {
    // Solo figura della slide «Un veicolo efficiente» (QA 19/12: slide di solo testo).
    id: "25-efficiente-slide",
    coverOnly: true,
    coverView: "100 200 800 600",
    question: "Il veicolo è efficiente?",
    setup: "Un'auto vista di lato, in ordine.",
    board: { kind: "suspension", labels: [] },
    cars: [],
    steps: [{ state: { on: { good: true } }, text: "Veicolo in massima efficienza." }],
  },
  // Solo miniature: un passo diverso delle scene qui sopra, così ogni tema ha la sua.
  {
    id: "25-frenata",
    coverView: "440 470 320 320",
    coverOnly: true,
    question: "Frenata a fondo",
    setup: "Un ostacolo all'improvviso: freni a fondo.",
    board: { kind: "plan", corner: "tl", shapes: twoWay, zones: [], signs: [{ at: [600, 520], icon: "barriera" }] },
    cars: [{ id: "N", color: "white", tag: null, path: "M600 690 L600 689" }],
    steps: [{ state: { blink: { N: "hazard" } }, text: "Freni a fondo e continui a premere." }],
  },
  {
    id: "25-sospensioni",
    coverOnly: true,
    coverView: "100 200 800 600",
    question: "Sospensioni",
    setup: "Un'auto vista di lato: su ogni ruota la molla e l'ammortizzatore.",
    board: { kind: "suspension", labels: [] },
    cars: [],
    steps: [{ state: { on: { check: true } }, text: "Sospensioni tra la carrozzeria e le ruote." }],
  },
  {
    id: "25-sterzo",
    coverView: "550 545 280 280",
    coverOnly: true,
    endStopped: true,
    question: "In curva",
    setup: "Curva a destra.",
    board: { kind: "plan", corner: "tl", shapes: bend, zones: [] },
    cars: [{ id: "S", color: "white", tag: null, path: "M600 1060 V900 A300 300 0 0 1 900 600 L1140 600" }],
    steps: [{ car: "S", stopAt: 400, text: "L'auto segue la curva." }],
  },
  {
    // Solo miniatura (curve e ribaltamento): l'auto troppo veloce sbanda verso l'esterno.
    id: "25-sbandata",
    coverOnly: true,
    coverView: "220 330 440 440",
    endStopped: true,
    question: "Curva troppo veloce?",
    setup: "Curva a destra.",
    board: { kind: "plan", corner: "tl", shapes: bend, zones: [] },
    cars: [{ id: "F", color: "red", tag: null, path: "M600 1060 V900 C600 760 470 600 360 470" }],
    steps: [{ car: "F", stopAt: 545, state: { blink: { F: "hazard" } }, text: "Troppo veloce: sbanda verso l'esterno della curva." }],
  },
];

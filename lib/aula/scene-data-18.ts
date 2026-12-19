import type { PlanShape, SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 7 — scene dell'argomento 18 «Uso delle luci» per la lezione
 * in aula. Pianta vista dall'alto di una strada extraurbana a doppio senso:
 * «noi» è l'auto bianca che sale a destra. Le luci sono lo stato della scena
 * (`beams`: fascio corto o lungo; `blink`: frecce o quattro frecce), che cambia
 * al passo; il fascio si allunga e si accorcia senza scatti.
 * Le frasi dei passi riprendono la lezione (CdS artt. 152, 153, 154).
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

/** Strada a doppio senso, una corsia per senso, con le banchine. */
const twoWay: PlanShape[] = [
  { d: rect(230, 0, 300, 1000), tone: "verge" },
  { d: rect(700, 0, 770, 1000), tone: "verge" },
  { d: rect(300, 0, 700, 1000), tone: "road" },
  { d: "M306 0 V1000 M694 0 V1000", tone: "line", w: 5 },
  { d: "M500 0 V1000", tone: "dash" },
];

export const SCENES_18: SceneSpec[] = [
  {
    id: "18-incrocio",
    coverView: "380 380 440 440",
    cover: 1,
    anchor: { chapter: 18, text: "quando incroci un altro veicolo" },
    question: "Abbaglianti o anabbaglianti?",
    setup: "Di notte, fuori città, su una strada senza lampioni. Noi saliamo a destra.",
    board: { kind: "plan", corner: "tl", shapes: twoWay, zones: [] },
    cars: [
      { id: "N", color: "white", tag: null, path: "M600 900 L600 -140" },
      { id: "R", color: "red", tag: null, path: "M400 -140 L400 1060" },
    ],
    initial: { beams: { N: "high", R: "low" } },
    steps: [
      { car: "N", stopAt: 140, text: "Strada buia e libera: gli abbaglianti illuminano lontano." },
      { car: "R", stopAt: 330, state: { beams: { N: "low" } }, text: "Arriva un veicolo di fronte: passi agli anabbaglianti." },
      { car: ["N", "R"], stopAt: { N: 640, R: 860 }, text: "Vi incrociate senza abbagliarvi." },
      { car: ["N", "R"], state: { beams: { N: "high" } }, text: "Strada di nuovo libera: puoi tornare agli abbaglianti." },
    ],
  },
  {
    id: "18-frecce",
    anchor: { chapter: 18, text: "prima di cambiare corsia" },
    question: "Quando accendi le frecce?",
    setup: "Strada a doppio senso: davanti a noi un camion lento.",
    board: { kind: "plan", corner: "tl", shapes: twoWay, zones: [] },
    cars: [
      {
        id: "N",
        color: "white",
        tag: null,
        path: "M600 960 L600 820 C600 720 400 720 400 620 L400 420 C400 320 600 320 600 220 L600 -140",
      },
      { id: "T", color: "yellow", kind: "truck", tag: null, path: "M600 560 L600 -260" },
    ],
    steps: [
      { car: ["N", "T"], stopAt: { N: 100, T: 60 }, state: { blink: { N: "left" } }, text: "Prima di spostarti a sinistra, accendi la freccia sinistra." },
      { car: ["N", "T"], stopAt: { N: 650, T: 200 }, text: "Sorpassi solo se la corsia di sinistra è libera." },
      { car: ["N", "T"], stopAt: { N: 1050, T: 280 }, state: { blink: { N: "right" } }, text: "Per rientrare a destra, freccia destra." },
      { car: ["N", "T"], state: { blink: { N: "off" } }, text: "Manovra finita: spegni la freccia." },
    ],
  },
  {
    id: "18-quattro-frecce",
    endStopped: true,
    coverView: "590 330 290 290",
    cover: 1,
    anchor: { chapter: 18, text: "fermata di emergenza" },
    question: "A cosa servono le quattro frecce?",
    setup: "Un'auto è ferma sulla banchina per un guasto.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: twoWay,
      zones: [{ d: rect(700, 380, 770, 560), label: "Veicolo fermo", at: [860, 300], step: 1 }],
    },
    cars: [
      { id: "F", color: "red", tag: null, path: "M735 470 L735 469" },
      { id: "N", color: "white", tag: null, path: "M600 1060 L600 -140" },
    ],
    initial: { blink: { F: "hazard" } },
    steps: [
      { text: "Fermata di emergenza che è un pericolo: quattro frecce accese." },
      { car: "N", stopAt: 420, text: "Chi arriva lo vede da lontano e rallenta." },
      // Resta in vista più avanti nella sua corsia: il sorpasso a distanza si vede (QA 19/12).
      { car: "N", stopAt: 900, text: "Passi tenendoti a distanza." },
    ],
  },
];

/** L'auto vista da dietro: le luci che la fanno vedere di notte (slide «Catadiottri e targa»). */
export const SCENES_18_REAR: SceneSpec[] = [
  {
    id: "18-retro",
    anchor: { chapter: 18, text: "dispositivo a luce riflessa" },
    question: "Come ti vedono da dietro?",
    setup: "La nostra auto vista da dietro, al buio.",
    board: {
      kind: "rear",
      labels: [
        { text: "Luci di posizione", at: [500, 170], step: 1 },
        { text: "Catadiottri", at: [840, 705], step: 2 },
        { text: "Luce della targa", at: [500, 900], step: 3 },
      ],
    },
    cars: [],
    steps: [
      { state: { tail: true }, text: "Luci di posizione: dicono che ci sei e quanto sei largo." },
      { state: { reflect: true }, text: "Catadiottri: non si accendono, rimandano la luce di chi ti segue." },
      { state: { plate: true }, text: "Luce della targa: la illumina, accesa insieme alle luci di posizione." },
    ],
  },
  {
    // Solo miniatura (simboli di fari e frecce): l'auto ferma con le quattro frecce accese.
    id: "18-quattro-frecce-accese",
    coverOnly: true,
    coverView: "600 340 270 270",
    question: "A cosa servono le quattro frecce?",
    setup: "Un'auto è ferma sulla banchina per un guasto.",
    board: { kind: "plan", corner: "tl", shapes: twoWay, zones: [] },
    cars: [{ id: "F", color: "red", tag: null, path: "M735 470 L735 469" }],
    steps: [{ state: { blink: { F: "hazard" } }, text: "Fermata di emergenza che è un pericolo: quattro frecce accese." }],
  },
];

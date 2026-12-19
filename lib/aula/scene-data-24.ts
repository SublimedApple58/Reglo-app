import type { PlanShape, SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 7 — scene dell'argomento 24 «Consumi, rumore e
 * inquinamento». Il fumo dallo scarico (`state.smoke`) mostra quando si
 * consuma e si inquina di più: accelerazioni brusche, motore acceso da fermi,
 * fumo scuro. Le frasi riprendono le lezioni di studio dei temi.
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

/** Strada a senso unico con due corsie affiancate. */
const twoLanes: PlanShape[] = [
  { d: rect(230, 0, 300, 1000), tone: "verge" },
  { d: rect(700, 0, 770, 1000), tone: "verge" },
  { d: rect(300, 0, 700, 1000), tone: "road" },
  { d: "M306 0 V1000 M694 0 V1000", tone: "line", w: 5 },
  { d: "M500 0 V1000", tone: "dash" },
];

/** Strada di città con i marciapiedi e il cassonetto sul marciapiede destro. */
const BIN = rect(740, 400, 820, 470);
const street: PlanShape[] = [
  { d: rect(150, 0, 300, 1000), tone: "walk" },
  { d: rect(700, 0, 850, 1000), tone: "walk" },
  { d: rect(300, 0, 700, 1000), tone: "road" },
  { d: "M300 0 V1000 M700 0 V1000", tone: "curb", w: 6 },
  { d: "M500 0 V1000", tone: "dash" },
  { d: BIN, tone: "curb" },
];

export const SCENES_24: SceneSpec[] = [
  {
    id: "24-andatura",
    coverView: "330 300 340 340",
    cover: 1,
    anchor: { chapter: 24, text: "velocità costante" },
    question: "Come consumi meno?",
    setup: "Due auto sulla stessa strada. A sinistra si accelera e si frena di colpo, a destra si va costanti.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: twoLanes,
      zones: [
        { d: rect(310, 380, 490, 560), label: "Strappi: più carburante", at: [140, 300], step: 1, until: 3 },
        { d: rect(510, 380, 690, 560), label: "Velocità costante", at: [860, 300], step: 2 },
      ],
    },
    cars: [
      { id: "A", color: "red", tag: null, path: "M400 1060 L400 -140" },
      { id: "B", color: "white", tag: null, path: "M600 1060 L600 -140" },
    ],
    initial: { smoke: { A: "light", B: "light" } },
    steps: [
      {
        car: ["A", "B"],
        stopAt: { A: 590, B: 420 },
        state: { smoke: { A: "dark" } },
        text: "A sinistra si accelera di colpo: più carburante e più gas di scarico.",
      },
      {
        car: "B",
        stopAt: 590,
        state: { smoke: { A: "light" } },
        text: "Poi si frena: l'auto a velocità costante arriva lì lo stesso.",
      },
      { car: ["A", "B"], text: "Velocità costante, senza strappi: consumi e inquini meno." },
    ],
  },
  {
    id: "24-motore-spento",
    coverView: "300 300 520 520",
    anchor: { chapter: 24, text: "arresto prolungato" },
    question: "Lunga attesa: e il motore?",
    setup: "Passaggio a livello: si chiudono le barriere, l'attesa sarà lunga.",
    board: { kind: "level" },
    cars: [
      { id: "N", color: "white", tag: null, path: "M560 900 L560 -140" },
      { id: "T", color: "black", kind: "train", tag: null, path: "M-480 446 L1480 446" },
    ],
    initial: { smoke: { N: "light" } },
    steps: [
      { car: "N", stopAt: 248, state: { lights: true, barriers: true }, text: "Ti fermi davanti alle barriere chiuse." },
      { state: { smoke: { N: "off" } }, text: "Arresto prolungato: spegni il motore e non inquini." },
      { car: "T", text: "Passa il treno." },
      { car: "N", state: { barriers: false, lights: false, smoke: { N: "light" } }, text: "Barriere alzate: riaccendi e riparti senza strappi." },
    ],
  },
  {
    id: "24-fumo-scuro",
    coverView: "380 360 440 440",
    cover: 1,
    anchor: { chapter: 24, text: "fumo" },
    question: "Fumo scuro dallo scarico",
    setup: "Più avanti c'è un'auto che fa molto fumo.",
    board: { kind: "plan", corner: "tl", shapes: twoLanes, zones: [] },
    cars: [
      { id: "S", color: "white", tag: null, path: "M600 1060 L600 -140" },
    ],
    initial: { smoke: { S: "light" } },
    steps: [
      { car: "S", stopAt: 480, state: { smoke: { S: "dark" } }, text: "Fumo scuro e abbondante: il motore inquina di più." },
      { state: { smoke: { S: "light" } }, text: "Fai controllare il motore: iniettori, alimentazione, filtro dell'aria." },
      { car: "S", text: "In ordine e senza strappi, il veicolo consuma e inquina meno." },
    ],
  },
  {
    id: "24-rifiuti",
    coverView: "560 300 340 340",
    cover: 2,
    anchor: { chapter: 24, text: "rifiuti" },
    question: "E i rifiuti?",
    setup: "Città: sul marciapiede destro c'è un cassonetto.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: street,
      zones: [{ d: BIN, label: "Rifiuti nel contenitore", at: [860, 330], step: 2 }],
    },
    cars: [
      { id: "P", color: "black", kind: "person", tag: null, path: "M650 470 L760 480 L780 485 L760 520 L660 520" },
      { id: "N", color: "white", tag: null, path: "M600 1060 L600 700 C600 620 650 600 650 540 L650 470" },
    ],
    endStopped: true,
    steps: [
      { car: "N", stopAt: 590, text: "Dal veicolo in movimento non getti niente." },
      { car: "P", stopAt: 140, text: "Ti fermi dove è permesso e scendi: i rifiuti vanno nel contenitore." },
      { car: "P", text: "Sulla carreggiata non resta niente: la strada non si sporca." },
    ],
  },
  {
    id: "24-rumore",
    coverOnly: true,
    coverView: "440 380 320 320",
    question: "Da dove viene il rumore?",
    setup: "Un'auto con la marmitta rovinata.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        ...twoLanes,
        { d: "M565 610 Q600 640 635 610 M545 640 Q600 690 655 640 M525 670 Q600 740 675 670", tone: "line", w: 6 },
      ],
      zones: [],
    },
    cars: [{ id: "S", color: "red", tag: null, path: "M600 520 L600 519" }],
    steps: [{ state: { smoke: { S: "dark" } }, text: "Marmitta rovinata: più rumore e più fumo. Va sostituita con una approvata." }],
  },
  {
    // Solo miniatura (consumi): a sinistra lo strappo col fumo scuro, a destra l'andatura costante.
    id: "24-strappi",
    coverOnly: true,
    coverView: "300 330 400 400",
    endStopped: true,
    question: "Come consumi meno?",
    setup: "A sinistra si accelera di colpo, a destra si va costanti.",
    board: { kind: "plan", corner: "tl", shapes: twoLanes, zones: [] },
    cars: [
      { id: "A", color: "red", tag: null, path: "M400 1060 L400 -140" },
      { id: "B", color: "white", tag: null, path: "M600 1060 L600 -140" },
    ],
    initial: { smoke: { A: "light", B: "light" } },
    steps: [{ car: ["A", "B"], stopAt: { A: 590, B: 500 }, state: { smoke: { A: "dark" } }, text: "Lo strappo: più carburante e più gas di scarico." }],
  },
];

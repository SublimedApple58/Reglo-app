import type { PlanShape, SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 7 — scene dell'argomento 22 «Idoneità alla guida e primo
 * soccorso». Due piante (i riflessi rallentati dall'alcol, la sosta in
 * piazzola quando arriva la stanchezza) e quattro sequenze sul ferito disteso
 * (tavola `patient`): shock, emorragia, incoscienza, trauma al torace.
 * Le posizioni cambiano senza scatti, un passo alla volta.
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

/** Strada a doppio senso con la piazzola di sosta a destra. */
const LAYBY = "M700 300 L780 360 L780 560 L700 620 Z";
const withLayby: PlanShape[] = [
  { d: rect(230, 0, 300, 1000), tone: "verge" },
  { d: rect(700, 0, 770, 1000), tone: "verge" },
  { d: rect(300, 0, 700, 1000), tone: "road" },
  { d: LAYBY, tone: "road" },
  { d: "M306 0 V1000 M694 0 V300 M694 620 V1000", tone: "line", w: 5 },
  { d: "M694 300 V620", tone: "dash" },
  { d: "M500 0 V1000", tone: "dash" },
];

export const SCENES_22: SceneSpec[] = [
  {
    id: "22-riflessi",
    coverView: "320 130 360 360",
    cover: 2,
    anchor: { chapter: 22, text: "rallentare i riflessi" },
    question: "Cosa cambia con l'alcol?",
    setup: "Due auto alla stessa velocità, un ostacolo più avanti. A sinistra chi non ha bevuto, a destra chi ha bevuto.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: twoLanes,
      zones: [
        { d: rect(310, 230, 490, 300), label: "Senza alcol", at: [140, 420], step: 2 },
        { d: rect(510, 230, 690, 300), label: "Dopo aver bevuto", at: [860, 420], step: 2 },
      ],
      signs: [
        { at: [400, 180], icon: "barriera" },
        { at: [600, 180], icon: "barriera" },
      ],
    },
    cars: [
      { id: "A", color: "white", tag: null, path: "M400 1060 L400 -140" },
      { id: "B", color: "red", tag: null, path: "M600 1060 L600 -140" },
    ],
    endStopped: true,
    steps: [
      { car: ["A", "B"], stopAt: { A: 420, B: 420 }, text: "Stessa velocità, lo stesso ostacolo davanti." },
      { car: ["A", "B"], stopAt: { A: 640, B: 760 }, text: "Con l'alcol reagisci più tardi: ti fermi molto più avanti." },
    ],
  },  {
    // Solo miniatura (alcol): le due auto davanti all'ostacolo, quella di chi ha bevuto si ferma più avanti.
    id: "22-alcol",
    coverOnly: true,
    coverView: "300 120 400 400",
    endStopped: true,
    question: "Cosa cambia con l'alcol?",
    setup: "Due auto alla stessa velocità, un ostacolo più avanti.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: twoLanes,
      zones: [],
      signs: [
        { at: [400, 180], icon: "barriera" },
        { at: [600, 180], icon: "barriera" },
      ],
    },
    cars: [
      { id: "A", color: "white", tag: null, path: "M400 1060 L400 -140" },
      { id: "B", color: "red", tag: null, path: "M600 1060 L600 -140" },
    ],
    steps: [{ car: ["A", "B"], stopAt: { A: 640, B: 760 }, state: { blink: { B: "hazard" } }, text: "Con l'alcol reagisci più tardi: ti fermi molto più avanti." }],
  },
  {
    // Solo miniatura (droghe e farmaci): chi reagisce tardi si ferma oltre l'ostacolo.
    id: "22-reazione",
    coverOnly: true,
    coverView: "430 120 340 340",
    endStopped: true,
    question: "Reazioni più lente",
    setup: "Un ostacolo più avanti: chi reagisce tardi si ferma troppo avanti.",
    board: { kind: "plan", corner: "tl", shapes: twoLanes, zones: [], signs: [{ at: [600, 180], icon: "barriera" }] },
    cars: [{ id: "B", color: "red", tag: null, path: "M600 1060 L600 -140" }],
    steps: [{ car: "B", stopAt: 760, state: { blink: { B: "hazard" } }, text: "Reagisci più tardi: ti fermi molto più avanti." }],
  },

  {
    id: "22-piazzola",
    coverView: "520 300 400 400",
    cover: 3,
    anchor: { chapter: 22, text: "segni di stanchezza" },
    question: "Ti senti stanco: cosa fai?",
    setup: "Strada extraurbana, guidi da ore. Più avanti c'è una piazzola.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: withLayby,
      zones: [{ d: LAYBY, label: "Piazzola di sosta", at: [860, 220], step: 2 }],
    },
    cars: [
      { id: "L", color: "red", tag: null, path: "M600 360 L600 -140" },
      { id: "N", color: "white", tag: null, path: "M600 1060 L600 700 C600 620 740 600 740 520 L740 430" },
    ],
    endStopped: true,
    steps: [
      { car: ["N", "L"], stopAt: { N: 260 }, text: "Arriva la stanchezza: non insistere, cerca dove fermarti." },
      { car: "N", stopAt: 470, state: { blink: { N: "right" } }, text: "Freccia a destra: entri nella piazzola." },
      { car: "N", stopAt: 590, state: { blink: { N: "off" } }, text: "Ti fermi e riposi, poi riparti." },
    ],
  },
  {
    id: "22-shock",
    coverView: "140 200 790 790",
    anchor: { chapter: 22, text: "stato di shock" },
    question: "Ferito in stato di shock: come lo metti?",
    setup: "Pallido, sudato, freddo: sono i segni dello shock.",
    board: {
      kind: "patient",
      labels: [
        { text: "Disteso a terra", at: [420, 800], step: 1 },
        { text: "Gambe sollevate", at: [800, 470], step: 2 },
        { text: "Coperto", at: [560, 520], step: 3 },
      ],
    },
    cars: [],
    steps: [
      { state: { on: { lying: true } }, text: "Lo distendi a terra: mai seduto, mai farlo camminare." },
      { state: { on: { legsUp: true } }, text: "Se puoi, gli sollevi le gambe." },
      { state: { on: { blanket: true } }, text: "Lo copri perché non si raffreddi, e chiami i soccorsi." },
    ],
  },
  {
    id: "22-emorragia",
    coverView: "140 200 790 790",
    anchor: { chapter: 22, text: "emorragia" },
    question: "Una ferita che sanguina molto",
    setup: "Il ferito è disteso, sanguina da una gamba.",
    board: {
      kind: "patient",
      labels: [
        { text: "Ferita", at: [700, 520], step: 1 },
        { text: "Garza pulita", at: [700, 790], step: 2 },
        { text: "Pressione", at: [860, 340], step: 3 },
      ],
    },
    cars: [],
    initial: { on: { wound: true } },
    steps: [
      { state: { on: { lying: true } }, text: "Lo lasci disteso, senza farlo camminare." },
      { state: { on: { gauze: true } }, text: "Copri la ferita con garze sterili o un panno pulito." },
      { state: { on: { press: true } }, text: "Premi per fermare il sangue, e chiami subito i soccorsi." },
    ],
  },
  {
    id: "22-incosciente",
    coverView: "140 200 790 790",
    anchor: { chapter: 22, text: "stato di incoscienza" },
    question: "Il ferito non risponde",
    setup: "È disteso e incosciente.",
    board: {
      kind: "patient",
      labels: [
        { text: "La mano sul fianco", at: [640, 300], step: 1 },
        { text: "Respira", at: [380, 520], step: 2 },
        { text: "Naso e bocca liberi", at: [236, 520], step: 3 },
      ],
    },
    cars: [],
    steps: [
      { state: { on: { check: true } }, text: "Una mano sul fianco basso o sulla pancia: senti se respira." },
      { state: { on: { breath: true } }, text: "Respira: non lo muovi, se non sei certo che la schiena sia sana." },
      { state: { on: { airway: true } }, text: "Se fa fatica, gli liberi naso e bocca. Lo controlli fino all'ambulanza." },
    ],
  },
  {
    id: "22-torace",
    coverView: "140 200 790 790",
    anchor: { chapter: 22, text: "gabbia toracica" },
    question: "Un colpo al torace",
    setup: "Il ferito è cosciente, ma respira a fatica.",
    board: {
      kind: "patient",
      labels: [{ text: "Semiseduto", at: [360, 360], step: 1 }],
    },
    cars: [],
    steps: [
      { state: { on: { seated: true } }, text: "Semiseduto, con la schiena appoggiata: respira meglio." },
      { state: { on: { breath: true } }, text: "Niente respiri profondi, niente gambe sollevate: lo assisti fino ai soccorsi." },
    ],
  },
];

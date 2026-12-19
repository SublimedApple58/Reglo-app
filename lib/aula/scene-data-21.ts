import type { PlanShape, SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 7 — scene dell'argomento 21 «Prevenire gli incidenti e cosa
 * fare dopo». Pianta dall'alto di una strada a doppio senso: «noi» siamo
 * l'auto bianca che sale a destra. Il tempo (pioggia, nebbia, neve) è lo stato
 * della scena e si accende in dissolvenza; pozzanghere e ghiaccio sono forme
 * della pianta. Una scena per tema, dove un movimento spiega più di una figura.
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

/** Strada di città: marciapiede a destra oltre la banchina di sosta. */
const street: PlanShape[] = [
  { d: rect(150, 0, 300, 1000), tone: "walk" },
  { d: rect(700, 0, 850, 1000), tone: "walk" },
  { d: rect(300, 0, 700, 1000), tone: "road" },
  { d: "M300 0 V1000 M700 0 V1000", tone: "curb", w: 6 },
  { d: "M500 0 V1000", tone: "dash" },
];

export const SCENES_21: SceneSpec[] = [
  {
    id: "21-distanza",
    anchor: { chapter: 21, text: "tamponamenti" },
    question: "Perché si tampona?",
    setup: "In fila sulla stessa corsia: davanti a noi un'auto rossa.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: twoWay,
      zones: [{ d: rect(510, 300, 690, 600), label: "Distanza di sicurezza", at: [860, 450], step: 1 }],
    },
    cars: [
      { id: "L", color: "red", tag: null, path: "M600 560 L600 -140" },
      { id: "N", color: "white", tag: null, path: "M600 1060 L600 -140" },
    ],
    steps: [
      { car: ["L", "N"], stopAt: { L: 300, N: 420 }, text: "Tra te e chi ti precede tieni la distanza di sicurezza." },
      { car: "N", stopAt: 500, state: { blink: { L: "hazard" } }, text: "Se frena di colpo, quello spazio ti basta per fermarti." },
      { car: ["L", "N"], state: { blink: { L: "off" } }, text: "Troppo vicino, troppo veloce o distratto: così si tampona." },
    ],
  },
  {
    id: "21-pioggia",
    coverView: "400 150 400 400",
    cover: 3,
    anchor: { chapter: 21, text: "pioggia" },
    question: "Sotto la pioggia come guidi?",
    setup: "Strada a doppio senso: davanti a noi un'auto rossa.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [...twoWay, { d: "M530 330 C550 280 670 280 680 330 C690 390 550 395 530 330 Z", tone: "puddle" }],
      zones: [
        { d: rect(510, 180, 690, 660), label: "Più distanza", at: [860, 560], step: 2, until: 3 },
        { d: "M530 330 C550 280 670 280 680 330 C690 390 550 395 530 330 Z", label: "Acqua", at: [860, 330], step: 3 },
      ],
    },
    cars: [
      { id: "L", color: "red", tag: null, path: "M600 500 L600 -140" },
      { id: "N", color: "white", tag: null, path: "M600 1060 L600 -140" },
    ],
    initial: { weather: "clear" },
    steps: [
      { state: { weather: "rain" }, text: "Comincia a piovere: la strada bagnata tiene meno." },
      { car: ["L", "N"], stopAt: { L: 360, N: 360 }, text: "Rallenti e aumenti la distanza da chi ti precede." },
      { car: "N", stopAt: 560, text: "Sull'acqua le ruote possono scivolare: arrivi piano." },
      { car: ["L", "N"], text: "Niente frenate brusche, sterzo dolce." },
    ],
  },
  {
    id: "21-neve",
    coverView: "330 190 420 420",
    cover: 3,
    anchor: { chapter: 21, text: "neve" },
    question: "Neve e ghiaccio: come guidi?",
    setup: "Strada di montagna: noi saliamo a destra.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [...twoWay, { d: "M520 230 C520 205 545 200 600 200 C660 200 685 210 685 240 L685 300 C685 330 660 335 600 335 C545 335 520 330 520 300 Z", tone: "ice" }, { d: "M550 240 L590 225 M600 300 L660 275 M560 290 L585 280", tone: "line", w: 4 }],
      zones: [
        {
          d: "M520 230 C520 205 545 200 600 200 C660 200 685 210 685 240 L685 300 C685 330 660 335 600 335 C545 335 520 330 520 300 Z",
          label: "Ghiaccio",
          at: [860, 270],
          step: 3,
        },
      ],
    },
    // Sulla neve la nostra auto è nera: bianca non si distingueva (QA 19/12).
    cars: [
      { id: "N", color: "black", tag: null, path: "M600 1060 L600 -140" },
      { id: "R", color: "red", tag: null, path: "M400 -140 L400 1060" },
    ],
    initial: { weather: "clear" },
    steps: [
      { state: { weather: "snow" }, text: "Strada coperta di neve: gomme da neve o catene." },
      { car: "N", stopAt: 380, text: "Parti piano, senza accelerate brusche." },
      { car: ["N", "R"], stopAt: { N: 640, R: 620 }, text: "Sul ghiaccio si scivola ancora di più: ancora più piano." },
      { car: ["N", "R"], text: "Niente frenate né sterzate brusche, distanza da chi incroci." },
    ],
  },
  {
    id: "21-nebbia",
    anchor: { chapter: 21, text: "nebbia" },
    question: "Nebbia fitta: cosa fai?",
    setup: "Si vede poco lontano. Più avanti c'è un'auto ferma.",
    board: { kind: "plan", corner: "tl", shapes: twoWay, zones: [] },
    cars: [
      { id: "F", color: "red", tag: null, path: "M600 420 L600 419" },
      // Nella nebbia chiara la nostra auto è nera, sennò sparisce (QA 19/12).
      {
        id: "N",
        color: "black",
        tag: null,
        path: "M600 1060 L600 700 C600 620 400 620 400 540 L400 320 C400 240 600 240 600 160 L600 -140",
      },
    ],
    initial: { weather: "fog", blink: { F: "hazard" } },
    steps: [
      { state: { beams: { N: "low" } }, text: "Accendi gli anabbaglianti; sotto i 50 m di visibilità anche il retronebbia." },
      { car: "N", stopAt: 330, text: "Velocità adeguata a quello che vedi: l'auto ferma la scopri solo da vicino." },
      { car: "N", stopAt: 700, state: { blink: { N: "left" } }, text: "Lei ha le quattro frecce: rallenti e passi con prudenza." },
      { car: "N", state: { blink: { N: "off" } }, text: "Se ti fermi tu: luci accese e, se è un pericolo, quattro frecce." },
    ],
  },
  {
    id: "21-incidente",
    coverView: "420 200 360 360",
    cover: 1,
    anchor: { chapter: 21, text: "incidente" },
    question: "Dopo un incidente: cosa fai?",
    setup: "Fuori città, appena dopo una curva: abbiamo tamponato l'auto rossa. Chi arriva non ci vede da lontano.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: twoWay,
      zones: [],
      signs: [{ at: [600, 880], icon: "triangolo", step: 2 }],
    },
    cars: [
      { id: "A", color: "red", tag: null, path: "M600 330 L600 329" },
      { id: "N", color: "white", tag: null, path: "M600 432 L600 431" },
      { id: "P", color: "black", kind: "person", tag: null, path: "M520 440 L520 860 C520 900 470 900 470 860 L470 440" },
      { id: "R", color: "yellow", tag: null, path: "M400 -140 L400 1060" },
    ],
    steps: [
      { state: { blink: { A: "hazard", N: "hazard" } }, text: "Ti fermi subito e accendi le quattro frecce." },
      { car: "P", stopAt: 420, text: "Col giubbotto ad alta visibilità, metti dietro il triangolo." },
      { car: "R", stopAt: 560, text: "Chi arriva lo vede da lontano e rallenta." },
      { car: ["R", "P"], text: "Poi assisti i feriti e dai i tuoi dati: patente, targa, assicurazione." },
    ],
  },
  {
    id: "21-portiera",
    anchor: { chapter: 21, text: "portiera" },
    question: "Prima di aprire la portiera",
    setup: "Siamo in sosta a destra; dietro arriva una moto.",
    board: { kind: "plan", corner: "tl", shapes: street, zones: [] },
    cars: [
      // Chi scende parte da sotto l'auto: si vede solo quando esce.
      { id: "P", color: "black", kind: "person", tag: null, path: "M650 490 L760 470 L1060 450" },
      { id: "C", color: "white", tag: null, path: "M650 480 L650 479" },
      { id: "M", color: "black", kind: "moto", tag: null, path: "M560 1060 L560 -140" },
    ],
    steps: [
      { car: "M", stopAt: 420, text: "Prima di aprire guardi dietro: arriva una moto." },
      { car: "M", text: "Aspetti che passi: le due ruote si vedono meno." },
      { car: "P", text: "Poi apri senza pericolo e scendi dal lato del marciapiede." },
    ],
  },
  {
    id: "21-rotaie",
    anchor: { chapter: 21, text: "rotaie del tram" },
    question: "Rotaie e tombini bagnati",
    setup: "In moto, in città: più avanti le rotaie del tram.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        ...street,
        { d: "M300 380 H700 M300 420 H700", tone: "rails" },
        { d: "M300 500 H700 M300 540 H700", tone: "rails" },
        { d: "M582 700 a20 20 0 1 0 40 0 a20 20 0 1 0 -40 0", tone: "curb" },
      ],
      zones: [{ d: rect(300, 360, 700, 560), label: "Rotaie bagnate", at: [860, 460], step: 2 }],
    },
    cars: [{ id: "M", color: "black", kind: "moto", tag: null, path: "M560 1060 L560 -140" }],
    initial: { weather: "clear" },
    steps: [
      { state: { weather: "rain" }, text: "Piove: rotaie, tombini e strisce diventano scivolosi." },
      { car: "M", stopAt: 440, text: "Arrivi piano e diritto, senza frenare sopra." },
      { car: "M", text: "Le passi ad angolo retto, senza piegare la moto." },
    ],
  },
  {
    // Solo miniatura (moto e ciclomotori, argomento 25): la moto arriva sulle rotaie bagnate.
    id: "21-moto-rotaie",
    coverOnly: true,
    coverView: "420 350 260 260",
    endStopped: true,
    question: "Rotaie e tombini bagnati",
    setup: "In moto, in città, sotto la pioggia: più avanti le rotaie del tram.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        ...street,
        { d: "M300 380 H700 M300 420 H700", tone: "rails" },
        { d: "M300 500 H700 M300 540 H700", tone: "rails" },
      ],
      zones: [],
    },
    cars: [{ id: "M", color: "black", kind: "moto", tag: null, path: "M560 1060 L560 -140" }],
    initial: { weather: "rain" },
    steps: [{ car: "M", stopAt: 500, text: "Arrivi piano e diritto, senza frenare sopra." }],
  },
];

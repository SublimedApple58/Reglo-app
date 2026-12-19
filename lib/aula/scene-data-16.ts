import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 6 — scene dell'argomento 16 «Fermata, sosta, arresto e
 * partenza» per la lezione in aula (CdS artt. 157 e 158): dove sostare vicino a
 * un incrocio, la portiera da aprire solo a strada libera, la sosta di
 * emergenza nella piazzola. Noi siamo l'auto bianca; zone in lime.
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

export const SCENES_16: SceneSpec[] = [
  {
    id: "16-dove-sostare",
    anchor: { chapter: 16, text: "sosta" },
    question: "Dove ti fermi?",
    setup: "Strada in città a doppio senso. Più avanti, a destra, c'è un incrocio. Cerchi un posto per sostare.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(340, 0, 660, 1000), tone: "road" },
        { d: rect(660, 170, 1000, 300), tone: "road" },
        { d: rect(660, 0, 760, 170), tone: "walk" },
        { d: rect(660, 300, 760, 1000), tone: "walk" },
        { d: rect(240, 0, 340, 1000), tone: "walk" },
        { d: "M340 0 V1000 M660 0 V170 M660 300 V1000", tone: "curb", w: 4 },
        { d: "M500 0 V170 M500 300 V1000", tone: "dash" },
      ],
      zones: [
        // Il divieto non si accende in lime (il lime è «qui puoi»): solo il nome, accanto al tratto vietato.
        { d: "M627 365 Z", label: "Vicino all'incrocio: no", at: [830, 365], step: 1 },
        { d: rect(598, 560, 656, 760), label: "Qui puoi sostare", at: [850, 660], step: 2 },
      ],
      signs: [],
    },
    cars: [{ id: "N", color: "white", tag: null, path: "M570 1060 L570 830 C570 770 636 770 636 710 L636 650" }],
    steps: [
      { car: "N", stopAt: 200, text: "Vicino all'incrocio non puoi fermarti né sostare." },
      { text: "Prima dell'incrocio, a distanza, c'è posto." },
      { car: "N", text: "Sosti vicino al margine destro, parallelo e nel senso di marcia." },
    ],
  },
  {
    id: "16-portiera",
    anchor: { chapter: 16, text: "portiera" },
    question: "Quando apri la portiera?",
    setup: "Sei in sosta sul margine destro di una strada in città. Vuoi scendere.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(340, 0, 660, 1000), tone: "road" },
        { d: rect(660, 0, 760, 1000), tone: "walk" },
        { d: rect(240, 0, 340, 1000), tone: "walk" },
        { d: "M340 0 V1000 M660 0 V1000", tone: "curb", w: 4 },
        { d: "M500 0 V1000", tone: "dash" },
      ],
      zones: [
        { d: rect(503, 560, 598, 700), label: "Qui si apre la portiera", at: [180, 630], step: 1, until: 3 },
        { d: rect(503, 200, 598, 1000), label: "Strada libera", at: [180, 400], step: 3 },
      ],
      signs: [],
    },
    cars: [
      { id: "N", color: "white", tag: null, path: "M627 640 L627 600" },
      { id: "O", color: "red", tag: null, path: "M555 1160 L555 -140" },
    ],
    steps: [
      { text: "Prima di aprire la portiera guardi negli specchi e dietro di te." },
      { car: "O", text: "Arriva un'auto: aspetti che passi." },
      { text: "Ora la strada è libera: apri e scendi." },
    ],
  },
  {
    id: "16-piazzola",
    anchor: { chapter: 16, text: "emergenza" },
    question: "Dove ti fermi per un guasto?",
    setup: "Strada extraurbana. L'auto ha un guasto. Più avanti, a destra, c'è una piazzola.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(340, 0, 660, 1000), tone: "road" },
        { d: "M660 260 L740 330 V570 L660 640 Z", tone: "road" },
        { d: rect(280, 0, 340, 1000), tone: "verge" },
        { d: "M660 0 V260 L740 330 V570 L660 640 V1000 H720 V0 Z", tone: "verge" },
        { d: "M346 0 V1000 M654 0 V260 M654 640 V1000", tone: "line", w: 5 },
        { d: "M500 0 V1000", tone: "dash" },
      ],
      zones: [{ d: "M662 270 L736 335 V565 L662 630 Z", label: "Piazzola", at: [860, 450], step: 2 }],
      signs: [],
    },
    cars: [
      { id: "N", color: "white", tag: null, path: "M580 1060 L580 720 C580 650 700 640 700 560 L700 420" },
      { id: "O", color: "red", tag: null, path: "M580 1160 L580 -140" },
    ],
    steps: [
      { car: "N", stopAt: 250, text: "Un guasto: rallenti e segnali a destra." },
      { car: "N", text: "Ti fermi nella piazzola, fuori dalla carreggiata." },
      { car: "O", text: "Chi arriva passa senza intralcio." },
    ],
  },
];

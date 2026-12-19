import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 6 — scene dell'argomento 17 «Ingombro della carreggiata» per
 * la lezione in aula: il veicolo in avaria presegnalato col triangolo (CdS art.
 * 162), l'immissione in autostrada dalla corsia di accelerazione (CdS art.
 * 176) e il sorpasso di un ciclomotore lento (CdS art. 148). Noi siamo l'auto
 * bianca; frecce e quattro frecce si accendono coi passi; zone in lime.
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

const TWO_WAY = [
  { d: rect(340, 0, 660, 1000), tone: "road" as const },
  { d: rect(280, 0, 340, 1000), tone: "verge" as const },
  { d: rect(660, 0, 720, 1000), tone: "verge" as const },
  { d: "M346 0 V1000 M654 0 V1000", tone: "line" as const, w: 5 },
  { d: "M500 0 V1000", tone: "dash" as const },
];

export const SCENES_17: SceneSpec[] = [
  {
    id: "17-triangolo",
    anchor: { chapter: 17, text: "triangolo" },
    question: "Ti fermi per un guasto: e adesso?",
    setup: "Strada extraurbana. L'auto ha un guasto e resta ferma sulla carreggiata.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: TWO_WAY,
      zones: [{ d: rect(503, 470, 655, 760), label: "Almeno 50 m", at: [850, 615], step: 2 }],
      signs: [{ at: [580, 800], icon: "triangolo", step: 2 }],
    },
    cars: [
      { id: "N", color: "white", tag: null, path: "M580 1060 L580 420" },
      { id: "P", color: "yellow", kind: "person", tag: null, path: "M690 450 L690 790" },
      { id: "O", color: "red", tag: null, path: "M580 1160 L580 900 C580 830 420 830 420 760 L420 300 C420 230 580 230 580 160 L580 -140" },
    ],
    steps: [
      { car: "N", state: { blink: { N: "hazard" } }, text: "L'auto si ferma: accendi le quattro frecce." },
      { car: "P", text: "Col giubbotto addosso metti il triangolo dietro all'auto, ad almeno 50 m." },
      { car: "O", text: "Chi arriva vede il triangolo, rallenta e ti supera." },
    ],
  },
  {
    id: "17-autostrada",
    anchor: { chapter: 17, text: "autostrad" },
    question: "Come entri in autostrada?",
    setup: "Arrivi dalla rampa sulla corsia di accelerazione. In autostrada c'è traffico.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(340, 0, 660, 1000), tone: "road" },
        { d: "M660 1000 V560 L660 420 L740 560 V1000 Z", tone: "road" },
        { d: rect(280, 0, 340, 1000), tone: "verge" },
        { d: "M660 0 V420 L740 560 V1000 H800 V0 Z", tone: "verge" },
        { d: "M346 0 V1000 M654 0 V420", tone: "line", w: 5 },
        { d: "M500 0 V1000 M660 560 V1000", tone: "dash" },
      ],
      zones: [
        { d: "M662 1000 V575 L736 600 V1000 Z", label: "Corsia di accelerazione", at: [880, 800], step: 1, until: 3 },
        { d: rect(503, 160, 655, 470), label: "Corsia libera", at: [860, 300], step: 3 },
      ],
      signs: [],
    },
    cars: [
      { id: "N", color: "white", tag: null, path: "M700 1060 L700 620 C700 540 580 520 580 450 L580 -140" },
      { id: "O", color: "red", tag: null, path: "M580 1160 L580 -140" },
    ],
    steps: [
      { car: "N", stopAt: 330, state: { blink: { N: "left" } }, text: "Sulla corsia di accelerazione prendi velocità e segnali a sinistra." },
      { car: "O", text: "Dai la precedenza a chi è già in autostrada." },
      { car: "N", state: { blink: { N: "off" } }, text: "Corsia libera: ti immetti." },
    ],
  },
  {
    id: "17-ciclomotore",
    anchor: { chapter: 17, text: "ciclomotor" },
    question: "Come superi un ciclomotore lento?",
    setup: "Strada a doppio senso. Davanti a noi, vicino al margine, un ciclomotore lento.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: TWO_WAY,
      zones: [{ d: rect(348, 0, 497, 640), label: "Chi arriva di fronte", at: [160, 320], step: 1, until: 3 }, { d: rect(503, 260, 600, 560), label: "Spazio di lato", at: [850, 410], step: 3 }],
      signs: [],
    },
    cars: [
      { id: "M", color: "black", kind: "moto", tag: null, path: "M625 520 L625 -140" },
      { id: "N", color: "white", tag: null, path: "M580 1060 L580 760 C580 690 430 690 430 620 L430 330 C430 260 580 260 580 190 L580 -140" },
      { id: "O", color: "red", tag: null, path: "M420 -140 L420 1140" },
    ],
    steps: [
      { car: "N", stopAt: 280, text: "Resti dietro: dall'altra parte arriva qualcuno." },
      { car: "O", text: "Lasci passare l'auto che arriva di fronte." },
      { car: "N", stopAt: 900, state: { blink: { N: "left" } }, text: "Segnali e superi lasciando spazio di lato al ciclomotore." },
      { car: ["N", "M"], state: { blink: { N: "off" } }, text: "Rientri a destra senza stringerlo." },
    ],
  },
];

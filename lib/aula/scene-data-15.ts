import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 6 — scene dell'argomento 15 «Norme sul sorpasso» per la
 * lezione in aula (CdS art. 148): il sorpasso fatto bene, il dosso che toglie
 * la visibilità, il sorpasso a destra di chi svolta a sinistra e cosa fa chi
 * viene sorpassato. Noi siamo sempre l'auto bianca; zone in lime.
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

const ROAD = [
  { d: rect(340, 0, 660, 1000), tone: "road" as const },
  { d: rect(280, 0, 340, 1000), tone: "verge" as const },
  { d: rect(660, 0, 720, 1000), tone: "verge" as const },
  { d: "M346 0 V1000 M654 0 V1000", tone: "line" as const, w: 5 },
];

export const SCENES_15: SceneSpec[] = [
  {
    id: "15-sorpasso",
    anchor: { chapter: 15, text: "sorpasso" },
    question: "Come sorpassi?",
    setup: "Strada a doppio senso con la striscia discontinua. Davanti a noi c'è un veicolo lento.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [...ROAD, { d: "M500 0 V1000", tone: "dash" }],
      zones: [
        { d: rect(348, 0, 497, 700), label: "Corsia opposta libera", at: [160, 560], step: 1, until: 2 },
        { d: rect(348, 330, 497, 700), label: "Sorpasso", at: [160, 520], step: 2, until: 3 },
        { d: rect(503, 100, 652, 320), label: "Rientro a destra", at: [850, 210], step: 3 },
      ],
      signs: [],
    },
    cars: [
      { id: "T", color: "red", tag: null, path: "M580 520 L580 -140" },
      { id: "N", color: "white", tag: null, path: "M580 1060 L580 760 C580 690 420 690 420 620 L420 380 C420 310 580 310 580 240 L580 -140" },
    ],
    steps: [
      { car: "N", stopAt: 300, text: "Guardi negli specchi e davanti: la corsia opposta è libera. Segnali a sinistra." },
      { car: "N", stopAt: 715, text: "Ti sposti a sinistra e superi il veicolo lento." },
      { car: "N", stopAt: 960, text: "Segnali a destra e rientri, senza stringere chi hai superato." },
      { car: "T", text: "Il veicolo superato prosegue." },
      { car: "N", text: "Prosegui nella tua corsia." },
    ],
  },
  {
    id: "15-dosso",
    // Finisce coi veicoli fermi in vista: la conclusione si vede (QA 19/12).
    endStopped: true,
    anchor: { chapter: 15, text: "dosso" },
    question: "Sorpassi prima del dosso?",
    setup: "Strada a doppio senso. Davanti a noi un veicolo lento, più avanti un dosso.",
    board: {
      kind: "plan",
      corner: "tl",
      // Il dosso disegnato sulla strada: la fascia in rilievo dove la strada scollina.
      shapes: [...ROAD, { d: rect(346, 235, 654, 285), tone: "verge" }, { d: "M500 0 V1000", tone: "dash" }],
      zones: [{ d: rect(348, 120, 652, 400), label: "Dosso: oltre non vedi", at: [160, 260], step: 1, until: 4 }],
      signs: [{ at: [800, 640], icon: "dosso" }],
    },
    cars: [
      { id: "T", color: "red", tag: null, path: "M580 440 L580 -140" },
      { id: "N", color: "white", tag: null, path: "M580 1060 L580 -140" },
      { id: "O", color: "red", tag: null, path: "M420 -140 L420 1140" },
    ],
    steps: [
      { car: "N", stopAt: 480, text: "Davanti c'è un dosso: chi arriva di fronte non si vede." },
      { car: "O", stopAt: 940, text: "Infatti da oltre il dosso arriva un'auto." },
      { car: "T", text: "Il veicolo lento supera il dosso." },
      { car: "N", stopAt: 560, text: "Tu resti dietro: il sorpasso lo fai dove vedi la strada libera." },
    ],
  },
  {
    id: "15-sorpasso-destra",
    anchor: { chapter: 15, text: "sorpasso a destra" },
    question: "Da che parte lo sorpassi?",
    setup: "Strada a doppio senso. L'auto davanti vuole svoltare a sinistra nella strada laterale.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        ...ROAD.slice(0, 1),
        { d: rect(0, 170, 340, 290), tone: "road" },
        { d: "M500 0 V170 M500 290 V1000", tone: "dash" },
        { d: "M0 230 H340", tone: "dash" },
      ],
      zones: [{ d: rect(560, 180, 655, 760), label: "Sorpasso a destra", at: [850, 470], step: 2, until: 3 }],
      signs: [],
    },
    cars: [
      { id: "O", color: "red", tag: null, path: "M580 620 L580 470 C580 420 520 420 520 370 L520 330 C520 260 440 260 340 260 L-140 260" },
      { id: "N", color: "white", tag: null, path: "M610 1060 L610 -140" },
    ],
    steps: [
      { car: "O", stopAt: 250, text: "L'auto davanti segnala a sinistra e si porta verso il centro." },
      { car: "N", stopAt: 760, text: "Puoi sorpassarla a destra." },
      { car: "O", text: "Lei svolta nella strada laterale." },
      { car: "N", text: "Prosegui nella tua corsia." },
    ],
  },
  {
    id: "15-sorpassato",
    anchor: { chapter: 15, text: "sorpassato" },
    question: "Se ti sorpassano?",
    setup: "Strada a doppio senso. Un'auto dietro di noi vuole sorpassarci.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [...ROAD, { d: "M500 0 V1000", tone: "dash" }],
      zones: [{ d: rect(560, 0, 652, 1000), label: "Tieniti a destra", at: [850, 300], step: 1 }],
      signs: [],
    },
    cars: [
      { id: "N", color: "white", tag: null, path: "M600 1060 L600 -140" },
      { id: "O", color: "red", tag: null, path: "M580 1260 L580 1000 C580 930 420 930 420 860 L420 300 C420 230 580 230 580 160 L580 -140" },
    ],
    steps: [
      { car: "N", stopAt: 500, text: "Dietro di te un'auto segnala il sorpasso." },
      { car: "O", text: "Ti tieni a destra e non acceleri: lei ti supera e rientra." },
      { car: "N", text: "Riprendi la tua andatura." },
    ],
  },
];

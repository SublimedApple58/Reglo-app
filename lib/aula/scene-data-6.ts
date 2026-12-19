import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 5 — scena dell'argomento 6 «Segnaletica orizzontale» per la
 * lezione in aula: striscia continua e poi discontinua (Regolamento art. 139).
 * Noi (auto bianca) restiamo dietro il camion finché la striscia è continua;
 * dove diventa discontinua sorpassiamo e rientriamo. Zone accese in lime.
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

export const SCENES_6: SceneSpec[] = [
  {
    id: "06-sorpasso",
    // Finisce coi veicoli fermi in vista: la conclusione si vede (QA 19/12).
    endStopped: true,
    anchor: { chapter: 6, text: "striscia continua" },
    question: "Qui puoi sorpassare?",
    setup: "Una corsia per senso di marcia. Noi saliamo dietro un camion lento.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(300, 0, 700, 1000), tone: "road" },
        { d: rect(240, 0, 300, 1000), tone: "verge" },
        { d: rect(700, 0, 760, 1000), tone: "verge" },
        { d: "M306 0 V1000 M694 0 V1000", tone: "line", w: 5 },
        { d: "M500 560 V1000", tone: "line", w: 6 },
        { d: "M500 0 V560", tone: "dash" },
      ],
      zones: [
        { d: rect(300, 560, 700, 1000), label: "Continua", at: [130, 780], step: 1, until: 2 },
        { d: rect(300, 0, 700, 560), label: "Discontinua", at: [130, 280], step: 2 },
      ],
    },
    cars: [
      { id: "T", color: "red", kind: "truck", tag: null, path: "M600 640 L600 -240" },
      {
        id: "N",
        color: "white",
        tag: null,
        // Esce e rientra dove la striscia è discontinua (y < 560), davanti al camion fermo a y ≈ 380.
        path: "M600 1060 L600 610 C600 545 400 565 400 500 L400 270 C400 205 600 225 600 160 L600 -140",
      },
    ],
    steps: [
      { car: "N", stopAt: 260, text: "Striscia continua: non la superi, resti dietro." },
      { car: "T", stopAt: 260, text: "Ora la striscia è discontinua: si può sorpassare." },
      { car: "N", stopAt: 1200, text: "Sorpassi e rientri nella tua corsia." },
      { car: ["N", "T"], stopAt: { T: 390 }, text: "Il camion prosegue dietro di te." },
    ],
  },
  {
    id: "06-preselezione",
    anchor: { chapter: 6, text: "preselezione" },
    question: "In quale corsia ti metti?",
    setup: "Tre corsie verso l'incrocio, ognuna con la sua freccia. Noi svoltiamo a sinistra.",
    board: {
      kind: "plan",
      corner: "tr",
      shapes: [
        // Incrocio a quattro bracci: la freccia «diritto» porta alla strada in alto.
        { d: rect(0, 180, 1000, 420), tone: "road" },
        { d: rect(300, 0, 660, 180), tone: "road" },
        { d: "M480 0 V180", tone: "dash" },
        { d: rect(300, 420, 660, 1000), tone: "road" },
        { d: "M0 300 H300 M660 300 H1000", tone: "dash" },
        { d: "M420 450 V720 M540 450 V720", tone: "line", w: 5 },
        { d: "M420 720 V1000 M540 720 V1000", tone: "dash" },
        { d: "M300 440 H660", tone: "stop", w: 10 },
        // Frecce a terra: sinistra, diritto, destra.
        { d: "M360 710 V625 Q360 592 328 592 H318 M336 570 L312 592 L336 614", tone: "line", w: 10 },
        { d: "M480 710 V582 M458 606 L480 580 L502 606", tone: "line", w: 10 },
        { d: "M600 710 V625 Q600 592 632 592 H642 M624 570 L648 592 L624 614", tone: "line", w: 10 },
      ],
      zones: [{ d: rect(300, 450, 660, 720), label: "Preselezione", at: [830, 640], step: 1 }],
    },
    cars: [
      { id: "N", color: "white", tag: null, path: "M360 1060 L360 420 C360 300 300 240 200 240 L-140 240" },
      { id: "R", color: "red", tag: null, path: "M600 1060 L600 440 C600 395 630 360 700 360 L1140 360" },
    ],
    steps: [
      { car: "N", stopAt: 290, text: "Prima della striscia continua scegli la corsia della tua direzione." },
      { car: "R", stopAt: 290, text: "Freccia a destra: chi è in quella corsia svolta a destra." },
      { car: "N", text: "Dalla corsia con la freccia a sinistra svolti a sinistra." },
      { car: "R", text: "La rossa svolta a destra: nessuno taglia le corsie." },
    ],
  },
];

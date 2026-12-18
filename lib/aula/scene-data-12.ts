import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 6 — scena dell'argomento 12 «Distanza di sicurezza» per la
 * lezione in aula (CdS art. 149 c. 1): l'auto davanti frena di colpo; noi
 * (auto bianca) prima reagiamo e intanto avanziamo (spazio di reazione), poi
 * freniamo (spazio di frenatura) e ci fermiamo in tempo. Zone in lime.
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

export const SCENES_12: SceneSpec[] = [
  {
    id: "12-distanza",
    anchor: { chapter: 12, text: "distanza di sicurezza" },
    question: "Riesci a fermarti in tempo?",
    setup: "Strada extraurbana. Viaggi dietro un'altra auto, nella stessa corsia.",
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
        { d: rect(512, 345, 648, 715), label: "Distanza di sicurezza", at: [170, 530], step: 1, until: 3 },
        { d: rect(512, 560, 648, 717), label: "Spazio di reazione", at: [170, 640], step: 3 },
        { d: rect(512, 315, 648, 558), label: "Spazio di frenatura", at: [170, 430], step: 4 },
      ],
      signs: [],
    },
    cars: [
      { id: "O", color: "red", tag: null, path: "M580 300 L580 -140" },
      { id: "N", color: "white", tag: null, path: "M580 1060 L580 -140" },
    ],
    steps: [
      { car: "N", stopAt: 300, text: "Tieni una distanza che ti lasci il tempo di fermarti." },
      { car: "O", stopAt: 140, text: "L'auto davanti frena di colpo." },
      { car: "N", stopAt: 460, text: "Prima di frenare reagisci: intanto l'auto avanza." },
      { car: "N", stopAt: 790, text: "Poi freni: ti fermi senza toccare l'auto davanti." },
      { car: "O", text: "Il traffico riparte." },
      { car: "N", text: "Riparti anche tu, alla stessa distanza." },
    ],
  },
];

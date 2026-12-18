import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 5 — scena dell'argomento 3 «Segnali di divieto» per la
 * lezione in aula: fin dove vale un divieto. Pianta vista dall'alto con un
 * incrocio; le frasi riprendono il Regolamento art. 104 c. 2 e 3 (segnali di
 * prescrizione a destra, ripetuti dopo ogni intersezione). Zone in lime, «noi»
 * è l'auto bianca (mai nero a contatto col lime).
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

export const SCENES_3: SceneSpec[] = [
  {
    id: "03-validita",
    anchor: { chapter: 3, text: "devono essere ripetuti dopo ogni intersezione" },
    question: "Fin dove vale il divieto?",
    setup: "Divieto di sorpasso, poi un incrocio. Noi saliamo dal basso.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(380, 0, 620, 1000), tone: "road" },
        { d: rect(0, 380, 1000, 620), tone: "road" },
        { d: "M500 0 V330 M500 670 V1000 M0 500 H330 M670 500 H1000", tone: "dash" },
      ],
      zones: [
        { d: rect(380, 620, 620, 1000), label: "Vale il divieto", at: [250, 800], step: 1 },
        { d: rect(380, 380, 620, 620), label: "Intersezione", at: [820, 500], step: 2 },
        { d: rect(380, 0, 620, 380), label: "Ripetuto: vale ancora", at: [220, 190], step: 3 },
      ],
      signs: [
        { at: [700, 900], icon: "sorpasso" },
        { at: [700, 190], icon: "sorpasso", step: 3 },
      ],
    },
    cars: [{ id: "N", color: "white", tag: null, path: "M560 1060 L560 -140" }],
    steps: [
      { car: "N", stopAt: 330, text: "Il segnale di divieto sta sul lato destro della strada." },
      { text: "Lungo il tratto, il divieto va ripetuto dopo ogni intersezione." },
      { car: "N", text: "Qui il segnale è ripetuto: il divieto continua." },
    ],
  },
];

import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 5 — scena dell'argomento 4 «Segnali di obbligo» per la
 * lezione in aula: il passaggio obbligatorio. Pianta vista dall'alto, strada a
 * doppio senso con un'isola di traffico in mezzo; il segnale (fig. II.82/b,
 * quiz 102) sta sulla testata dell'isola (Regolamento art. 122). Zone in lime,
 * «noi» è l'auto bianca. Il blu è solo quello del segnale vero.
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

export const SCENES_4: SceneSpec[] = [
  {
    id: "04-passaggio",
    anchor: { chapter: 4, text: "sulla testata dell'isola di traffico" },
    question: "Da che parte passi?",
    setup: "Strada a doppio senso con un'isola in mezzo. Noi saliamo a destra.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(240, 0, 300, 1000), tone: "verge" },
        { d: rect(700, 0, 760, 1000), tone: "verge" },
        { d: rect(300, 0, 700, 1000), tone: "road" },
        { d: "M435 380 H565 V610 Q565 665 500 665 Q435 665 435 610 Z", tone: "island" },
        { d: "M306 0 V1000 M694 0 V1000", tone: "line", w: 5 },
        { d: "M500 0 V340 M500 700 V1000", tone: "dash" },
      ],
      zones: [
        { d: "M435 380 H565 V610 Q565 665 500 665 Q435 665 435 610 Z", label: "Isola di traffico", at: [230, 500], step: 1 },
        { d: rect(565, 380, 700, 665), label: "Passi a destra", at: [830, 500], step: 2 },
      ],
      signs: [{ at: [500, 720], icon: "obbligo-destra" }],
    },
    cars: [{ id: "N", color: "white", tag: null, path: "M625 1060 L625 -140" }],
    steps: [
      { car: "N", stopAt: 200, text: "Il segnale sta sulla testata dell'isola di traffico." },
      { car: "N", text: "Freccia in basso a destra: passi a destra dell'isola." },
    ],
  },
];

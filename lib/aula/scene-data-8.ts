import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 5 — scena dell'argomento 8 «Segnali di indicazione» per la
 * lezione in aula: il preavviso di intersezione (Regolamento art. 127). Noi
 * (auto bianca) incontriamo il preavviso con lo schema del bivio a T, poi al
 * bivio svoltiamo a sinistra come dice la nostra freccia. Zone in lime.
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

export const SCENES_8: SceneSpec[] = [
  {
    id: "08-preavviso",
    anchor: { chapter: 8, text: "preavviso di intersezione" },
    question: "A cosa serve il preavviso?",
    setup: "Strada extraurbana che arriva a un bivio a T. Noi saliamo dal basso e andiamo a sinistra.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(0, 180, 1000, 420), tone: "road" },
        { d: rect(380, 420, 620, 1000), tone: "road" },
        { d: "M0 300 H1000", tone: "dash" },
        { d: "M500 440 V1000", tone: "dash" },
        { d: "M505 440 H620", tone: "stop", w: 8 },
      ],
      zones: [
        { d: rect(380, 700, 620, 920), label: "Preavviso", at: [200, 810], step: 1, until: 2 },
        { d: rect(380, 180, 620, 420), label: "Incrocio", at: [200, 520], step: 2 },
      ],
      signs: [{ at: [730, 780], icon: "preavviso-t" }],
    },
    cars: [{ id: "N", color: "white", tag: null, path: "M560 1060 L560 470 C560 340 470 240 360 240 L-140 240" }],
    steps: [
      { car: "N", stopAt: 230, text: "Il preavviso ti mostra l'incrocio che arriva e le direzioni." },
      { car: "N", stopAt: 560, text: "Sai già da che parte andare: arrivi al bivio pronto." },
      { car: "N", text: "Svolti a sinistra, nella direzione che avevi scelto dal preavviso." },
    ],
  },
];

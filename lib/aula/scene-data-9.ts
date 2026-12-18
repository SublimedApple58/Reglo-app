import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 5 — scena dell'argomento 9 «Segnali complementari» per la
 * lezione in aula: cantiere con la corsia di destra chiusa (Regolamento artt.
 * 31, 34, 43). Il segnale giallo di corsia chiusa avvisa prima, i coni
 * incanalano: noi (auto bianca) ci spostiamo nella corsia libera e passiamo
 * accanto ai lavori. Zone in lime, segnali disegnati come le figure (coni e
 * barriera visti dall'alto) e fuori dalla zona accesa.
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

export const SCENES_9: SceneSpec[] = [
  {
    id: "09-cantiere",
    anchor: { chapter: 9, text: "corsia chiusa" },
    question: "Come passi il cantiere?",
    setup: "Due corsie nel nostro senso di marcia. Più avanti la corsia di destra è chiusa per lavori.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(340, 0, 660, 1000), tone: "road" },
        { d: rect(280, 0, 340, 1000), tone: "verge" },
        { d: rect(660, 0, 720, 1000), tone: "verge" },
        { d: "M346 0 V1000 M654 0 V1000", tone: "line", w: 5 },
        { d: "M500 0 V1000", tone: "dash" },
        { d: rect(512, 120, 648, 432), tone: "island" },
      ],
      zones: [
        { d: rect(505, 110, 660, 640), label: "Corsia chiusa", at: [840, 300], step: 1, until: 3 },
        { d: rect(340, 110, 500, 640), label: "Corsia libera", at: [160, 380], step: 2 },
      ],
      signs: [
        { at: [790, 840], icon: "corsia-chiusa" },
        { at: [580, 445], icon: "barriera" },
        { at: [660, 620], icon: "cono" },
        { at: [629, 584], icon: "cono" },
        { at: [598, 548], icon: "cono" },
        { at: [567, 512], icon: "cono" },
        { at: [536, 476], icon: "cono" },
        { at: [505, 440], icon: "cono" },
        { at: [505, 420], icon: "cono" },
        { at: [505, 360], icon: "cono" },
        { at: [505, 300], icon: "cono" },
        { at: [505, 240], icon: "cono" },
        { at: [505, 180], icon: "cono" },
        { at: [505, 120], icon: "cono" },
      ],
    },
    cars: [{ id: "N", color: "white", tag: null, path: "M580 1060 L580 800 C580 690 420 700 420 590 L420 -140" }],
    steps: [
      { car: "N", stopAt: 180, text: "Il segnale giallo avvisa: la corsia di destra è chiusa." },
      { car: "N", stopAt: 520, text: "I coni delimitano il cantiere: ti sposti nella corsia libera." },
      { car: "N", text: "Passi accanto al cantiere, fuori dalla zona dei lavori." },
    ],
  },
];

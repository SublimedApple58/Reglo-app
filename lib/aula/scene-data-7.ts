import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 5 — scena dell'argomento 7 «Segnalazioni semaforiche» per la
 * lezione in aula: incrocio col semaforo (CdS art. 41, Regolamento art. 159).
 * Noi (auto bianca) col rosso ci fermiamo alla linea di arresto; la rossa, che
 * ha il verde, attraversa; poi per noi scatta il verde e passiamo. Il semaforo
 * è disegnato fuori dalla zona accesa (mai nero sul lime).
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

export const SCENES_7: SceneSpec[] = [
  {
    id: "07-semaforo",
    anchor: { chapter: 7, text: "linea di arresto" },
    question: "Quando passi?",
    setup: "Incrocio regolato dal semaforo. Noi saliamo dal basso.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(0, 380, 1000, 620), tone: "road" },
        { d: rect(380, 0, 620, 1000), tone: "road" },
        { d: "M0 500 H380 M620 500 H1000", tone: "dash" },
        { d: "M500 0 V380 M500 620 V1000", tone: "dash" },
        { d: "M505 640 H620", tone: "stop", w: 10 },
        { d: "M380 360 H495", tone: "stop", w: 10 },
      ],
      zones: [{ d: rect(505, 640, 620, 1000), label: "Linea di arresto", at: [810, 900], step: 1, until: 3 }],
      signs: [
        { at: [700, 700], icon: "semaforo-rosso", until: 3 },
        { at: [700, 700], icon: "semaforo-verde", step: 3 },
      ],
    },
    cars: [
      { id: "N", color: "white", tag: null, path: "M560 1060 L560 -140" },
      { id: "O", color: "red", tag: null, path: "M-140 560 L1140 560" },
    ],
    steps: [
      { car: "N", stopAt: 370, text: "Rosso: ti fermi prima della linea di arresto." },
      { car: "O", text: "Chi ha il verde attraversa l'incrocio." },
      { car: "N", text: "Ora per te è verde: passi." },
    ],
  },
];

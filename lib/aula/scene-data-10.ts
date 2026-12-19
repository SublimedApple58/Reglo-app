import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 5 — scena dell'argomento 10 «Pannelli integrativi dei
 * segnali» per la lezione in aula (Regolamento art. 83, modello II.5): il
 * divieto di sosta col pannello di inizio, poi lo stesso segnale col pannello
 * di fine. Il tratto in mezzo si accende in lime: lì il divieto vale. Noi
 * (auto bianca) percorriamo la strada dal basso.
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

export const SCENES_10: SceneSpec[] = [
  {
    id: "10-inizio-fine",
    anchor: { chapter: 10, text: "inizio" },
    question: "Dove vale il divieto?",
    setup: "Strada in città con un divieto di sosta. Sotto il segnale c'è un pannello integrativo.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(360, 0, 640, 1000), tone: "road" },
        { d: rect(640, 0, 720, 1000), tone: "walk" },
        { d: rect(280, 0, 360, 1000), tone: "walk" },
        { d: "M500 0 V1000", tone: "dash" },
        { d: "M640 0 V1000", tone: "curb", w: 4 },
        { d: "M360 0 V1000", tone: "curb", w: 4 },
      ],
      zones: [
        { d: rect(520, 250, 638, 760), label: "Qui il divieto vale", at: [180, 500], step: 2 },
      ],
      signs: [
        { at: [790, 760], icon: "sosta-inizio", step: 1 },
        { at: [790, 250], icon: "sosta-fine", step: 3 },
      ],
    },
    cars: [{ id: "N", color: "white", tag: null, path: "M580 1060 L580 -140" }],
    steps: [
      { car: "N", stopAt: 260, text: "Pannello con le frecce su e giù: da qui comincia il divieto." },
      { car: "N", stopAt: 560, text: "Lungo tutto il tratto non puoi sostare." },
      { car: "N", stopAt: 790, text: "Pannello con la sola freccia in giù: qui il divieto finisce." },
      { car: "N", text: "Oltre il segnale di fine, il divieto non vale più." },
    ],
  },
];

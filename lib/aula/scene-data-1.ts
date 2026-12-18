import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 5 — scene dell'argomento 1 «Definizioni stradali» per la
 * lezione in aula. Pianta vista dall'alto (`board.kind = "plan"`): le parti
 * della strada si accendono una per passo, con il nome accanto, e l'auto bianca
 * («noi») mostra a cosa servono. Le frasi riprendono le definizioni del CdS
 * art. 3 (carreggiata, corsia, banchina, spartitraffico, corsie di
 * accelerazione e decelerazione).
 * Colori: la zona accesa è lime (brand), mai blu; per non mettere il nero a
 * contatto col lime, qui «noi» è l'auto bianca (non la nera delle altre scene).
 * Legate a un paragrafo (`anchor`) solo per avere la chiave `scena:<id>`.
 */

const full = (x0: number, x1: number) => `M${x0} 0 H${x1} V1000 H${x0} Z`;

export const SCENES_1: SceneSpec[] = [
  {
    id: "01-parti",
    anchor: { chapter: 1, text: "parte della strada destinata allo scorrimento dei veicoli" },
    question: "Come è fatta la strada?",
    setup: "Strada con due carreggiate, vista dall'alto. Noi saliamo a destra.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: full(70, 130), tone: "verge" },
        { d: full(870, 930), tone: "verge" },
        { d: full(130, 430), tone: "road" },
        { d: full(570, 870), tone: "road" },
        { d: full(430, 570), tone: "island" },
        { d: "M136 0 V1000 M424 0 V1000 M576 0 V1000 M864 0 V1000", tone: "line", w: 5 },
        { d: "M280 0 V1000 M720 0 V1000", tone: "dash" },
      ],
      zones: [
        { d: full(570, 870), label: "Carreggiata", at: [795, 140], step: 1 },
        { d: full(720, 870), label: "Corsia", at: [795, 330], step: 2 },
        { d: full(870, 930), label: "Banchina", at: [870, 520], step: 3 },
        { d: full(430, 570), label: "Spartitraffico", at: [500, 840], step: 4 },
      ],
    },
    cars: [{ id: "N", color: "white", tag: null, path: "M645 1060 L645 -140" }],
    steps: [
      { text: "Carreggiata: la parte della strada dove passano i veicoli." },
      { car: "N", stopAt: 420, text: "Corsia: larga quanto basta per una sola fila di veicoli." },
      { text: "Banchina: tra il margine della carreggiata e il ciglio della strada." },
      { car: "N", text: "Spartitraffico: separa le due carreggiate, non ci si passa." },
    ],
  },
  {
    id: "01-corsie",
    anchor: { chapter: 1, text: "corsia specializzata per consentire ed agevolare l'ingresso" },
    question: "A cosa servono le corsie laterali?",
    setup: "Carreggiata a due corsie: in basso un'entrata, in alto un'uscita.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: full(250, 550), tone: "road" },
        { d: "M550 1000 L700 1000 L700 600 L550 460 Z", tone: "road" },
        { d: "M550 400 L700 260 L700 0 L550 0 Z", tone: "road" },
        { d: "M256 0 V1000 M700 1000 V600 M700 260 V0 M550 460 V400", tone: "line", w: 5 },
        { d: "M400 0 V1000", tone: "dash" },
        { d: "M550 1000 V610 M550 250 V0", tone: "dash" },
      ],
      zones: [
        { d: "M550 1000 L700 1000 L700 600 L550 460 Z", label: "Accelerazione", at: [850, 800], step: 1 },
        { d: "M550 400 L700 260 L700 0 L550 0 Z", label: "Decelerazione", at: [850, 130], step: 3 },
      ],
    },
    cars: [
      { id: "A", color: "white", tag: null, path: "M625 1060 L625 660 C625 560 475 540 475 440 L475 -140" },
      { id: "B", color: "red", tag: null, path: "M475 1060 L475 420 C475 330 625 330 625 240 L625 -140" },
    ],
    steps: [
      { car: "A", stopAt: 380, text: "Accelerazione: qui prendi velocità prima di entrare." },
      { car: "A", text: "Poi entri nella carreggiata, quando la corsia è libera." },
      { car: "B", text: "Decelerazione: rallenti lì, senza frenare chi prosegue." },
    ],
  },
];

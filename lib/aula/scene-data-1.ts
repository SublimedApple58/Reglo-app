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
      // La nostra carreggiata è larga (due corsie da 250) perché i nomi stiano
      // dentro la parte che indicano, non a cavallo delle strisce.
      shapes: [
        { d: full(0, 290), tone: "road" },
        { d: full(360, 860), tone: "road" },
        { d: full(290, 360), tone: "island" },
        { d: full(860, 920), tone: "verge" },
        { d: "M284 0 V1000 M366 0 V1000 M854 0 V1000", tone: "line", w: 5 },
        { d: "M145 0 V1000 M610 0 V1000", tone: "dash" },
      ],
      zones: [
        { d: full(360, 860), label: "Carreggiata", at: [485, 140], step: 1 },
        { d: full(610, 860), label: "Corsia", at: [735, 330], step: 2 },
        { d: full(860, 920), label: "Banchina", at: [850, 520], step: 3 },
        { d: full(290, 360), label: "Spartitraffico", at: [325, 840], step: 4 },
      ],
    },
    // Noi teniamo la destra: corsia di destra a strada libera.
    cars: [{ id: "N", color: "white", tag: null, path: "M735 1060 L735 -140" }],
    steps: [
      { text: "Carreggiata: la parte della strada dove passano i veicoli." },
      { car: "N", stopAt: 420, text: "Corsia: larga quanto basta per una sola fila di veicoli." },
      { text: "Banchina: tra il margine della carreggiata e il ciglio della strada." },
      { car: "N", text: "Spartitraffico: separa le due carreggiate, non ci si passa." },
    ],
  },
  {
    id: "01-corsie",
    // Finisce coi veicoli fermi in vista: la conclusione si vede (QA 19/12).
    endStopped: true,
    anchor: { chapter: 1, text: "corsia specializzata per consentire ed agevolare l'ingresso" },
    question: "A cosa servono le corsie laterali?",
    setup: "Carreggiata a due corsie: in basso un'entrata, in alto un'uscita.",
    board: {
      kind: "plan",
      corner: "tl",
      // Corsie laterali parallele alla carreggiata, col raccordo a punta e la
      // striscia di margine continua: si leggono come corsie, non come tacche.
      shapes: [
        { d: full(250, 550), tone: "road" },
        { d: "M550 1000 H700 V560 L550 400 Z", tone: "road" },
        { d: "M550 360 L700 200 V0 H550 Z", tone: "road" },
        { d: "M256 0 V1000 M700 1000 V560 L550 400 V360 L700 200 V0", tone: "line", w: 5 },
        { d: "M400 0 V1000", tone: "dash" },
        { d: "M550 1000 V560 M550 200 V0", tone: "dash" },
      ],
      zones: [
        { d: "M550 1000 H700 V560 L550 400 Z", label: "Accelerazione", at: [850, 820], step: 1 },
        { d: "M550 360 L700 200 V0 H550 Z", label: "Decelerazione", at: [850, 110], step: 3 },
      ],
    },
    cars: [
      { id: "A", color: "white", tag: null, path: "M625 1060 L625 660 C625 560 475 540 475 440 L475 -140" },
      { id: "B", color: "red", tag: null, path: "M475 1060 L475 420 C475 330 625 330 625 240 L625 -140" },
    ],
    steps: [
      { car: "A", stopAt: 380, text: "Accelerazione: qui prendi velocità prima di entrare." },
      { car: "A", stopAt: 1000, text: "Poi entri nella carreggiata, quando la corsia è libera." },
      { car: "B", text: "Decelerazione: rallenti lì, senza frenare chi prosegue." },
    ],
  },
];

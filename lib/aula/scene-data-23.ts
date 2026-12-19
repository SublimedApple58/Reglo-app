import type { PlanShape, SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 7 — scene dell'argomento 23 «Responsabilità e
 * assicurazione». Dove un movimento spiega: lo sguardo tolto dalla strada,
 * l'incrocio in cui ti fermi se non sei certo, il tamponamento che crea
 * l'obbligo di risarcire, il veicolo che scappa (fondo di garanzia), e il
 * certificato di assicurazione tra i documenti di bordo.
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

/** Strada a doppio senso, una corsia per senso, con le banchine. */
const twoWay: PlanShape[] = [
  { d: rect(230, 0, 300, 1000), tone: "verge" },
  { d: rect(700, 0, 770, 1000), tone: "verge" },
  { d: rect(300, 0, 700, 1000), tone: "road" },
  { d: "M306 0 V1000 M694 0 V1000", tone: "line", w: 5 },
  { d: "M500 0 V1000", tone: "dash" },
];

export const SCENES_23: SceneSpec[] = [
  {
    id: "23-sguardo",
    coverView: "440 220 320 320",
    anchor: { chapter: 23, text: "distogliere lo sguardo" },
    question: "Solo un'occhiata al telefono?",
    setup: "Segui un'auto rossa sulla tua corsia.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: twoWay,
      zones: [{ d: rect(510, 440, 690, 640), label: "Occhi sul telefono", at: [860, 540], step: 2, until: 3 }],
    },
    cars: [
      { id: "L", color: "red", tag: null, path: "M600 520 L600 -140" },
      { id: "N", color: "white", tag: null, path: "M600 1060 L600 -140" },
    ],
    steps: [
      { car: ["L", "N"], stopAt: { L: 160, N: 340 }, text: "Guidi dietro un'auto, alla giusta distanza." },
      {
        car: ["L", "N"],
        stopAt: { L: 220, N: 520 },
        state: { blink: { L: "hazard" } },
        text: "Guardi il telefono un istante: intanto percorri metri senza guardare, e quella davanti frena.",
      },
      { car: "N", stopAt: 560, text: "Te ne accorgi tardi: lo spazio per fermarti si è accorciato." },
      { car: ["L", "N"], state: { blink: { L: "off" } }, text: "Occhi sulla strada: anche col viva voce l'attenzione cala." },
    ],
  },
  {
    id: "23-incrocio",
    anchor: { chapter: 23, text: "non sei certo" },
    question: "Non sei sicuro di passare?",
    setup: "Incrocio: da destra arriva un'auto.",
    board: { kind: "junction", arms: [{ at: 0 }, { at: 90 }, { at: 180 }, { at: 270 }] },
    cars: [
      { id: "N", color: "white", tag: null, from: 270, to: 90 },
      { id: "B", color: "red", from: 0, to: 180 },
    ],
    steps: [
      { car: "N", stopAt: "stop", text: "Non sei certo di passare in sicurezza: ti fermi." },
      { car: "B", text: "Aspetti che transitino i veicoli con cui ti puoi scontrare." },
      { car: "N", text: "Poi passi, senza fretta: arrivare più veloce non ti dà la precedenza." },
    ],
  },
  {
    id: "23-sinistro",
    coverView: "420 260 360 360",
    anchor: { chapter: 23, text: "risarcire" },
    question: "Chi paga i danni?",
    setup: "In coda in città: davanti a te un'auto ferma.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: twoWay,
      zones: [{ d: rect(530, 330, 670, 570), label: "Danni da risarcire", at: [860, 450], step: 3 }],
    },
    cars: [
      { id: "L", color: "red", tag: null, path: "M600 400 L600 399" },
      { id: "N", color: "white", tag: null, path: "M600 1060 L600 300" },
    ],
    endStopped: true,
    steps: [
      { car: "N", stopAt: 440, text: "Ti avvicini all'auto ferma." },
      {
        car: "N",
        stopAt: 568,
        state: { blink: { L: "hazard", N: "hazard" } },
        text: "Un attimo di distrazione e la tamponi.",
      },
      { state: { on: { damage: true } }, text: "Chi causa il danno lo risarcisce: alle cose e alle persone." },
      { state: { on: { insurance: true } }, text: "Ne rispondono conducente e proprietario; paga l'assicurazione, fino al massimale." },
    ],
  },  {
    // Solo miniatura (massimali e risarcimento): il momento del tamponamento.
    id: "23-tamponamento",
    coverOnly: true,
    coverView: "460 300 280 280",
    endStopped: true,
    question: "Il tamponamento",
    setup: "In coda: tamponi l'auto ferma davanti.",
    board: { kind: "plan", corner: "tl", shapes: twoWay, zones: [] },
    cars: [
      { id: "L", color: "red", tag: null, path: "M600 400 L600 399" },
      { id: "N", color: "white", tag: null, path: "M600 1060 L600 300" },
    ],
    steps: [{ car: "N", stopAt: 568, state: { blink: { L: "hazard", N: "hazard" } }, text: "Un attimo di distrazione e la tamponi." }],
  },

  {
    id: "23-pirata",
    coverView: "340 330 400 400",
    cover: 1,
    anchor: { chapter: 23, text: "non identificati" },
    question: "Chi ti urta scappa",
    setup: "Sei fermo a destra. Dall'altra corsia arriva un'auto che sbanda.",
    board: { kind: "plan", corner: "tl", shapes: twoWay, zones: [] },
    cars: [
      { id: "N", color: "white", tag: null, path: "M610 520 L610 519" },
      {
        id: "R",
        color: "black",
        tag: null,
        path: "M400 -140 L400 300 C400 400 568 420 568 520 C568 600 400 620 400 720 L400 1140",
      },
    ],
    steps: [
      { car: "R", stopAt: 672, text: "Un'auto invade la tua corsia e ti urta." },
      { car: "R", text: "Non si ferma: nessuno vede la targa." },
      {
        state: { blink: { N: "hazard" } },
        text: "Danni alle persone da un veicolo non identificato o senza assicurazione: risarcisce il Fondo di garanzia.",
      },
    ],
  },
  {
    id: "23-certificato",
    coverView: "460 60 500 500",
    anchor: { chapter: 23, text: "certificato di assicurazione" },
    question: "Firmato il contratto, cosa ricevi?",
    setup: "I documenti che porti con te quando guidi.",
    board: {
      kind: "licence",
      view: "documents",
      labels: [
        { text: "Certificato di assicurazione", at: [710, 110], step: 1 },
        { text: "Carta di circolazione", at: [290, 110], step: 2 },
      ],
    },
    cars: [],
    // Il quadro di partenza non è sbiadito: gli altri documenti ci sono già, manca il certificato.
    initial: { on: { registration: true, licence: true, plate: true } },
    steps: [
      { state: { on: { insurance: true } }, text: "L'impresa ti rilascia il certificato di assicurazione." },
      { state: { on: { insurance: true } }, text: "Lo tieni a bordo, con gli altri documenti del veicolo." },
    ],
  },
  {
    // Solo figura della slide «Dopo le lesioni gravi» (QA 19/12: slide di solo testo).
    id: "23-revisione-slide",
    coverOnly: true,
    coverView: "110 125 780 780",
    question: "Quando si rivede la patente?",
    setup: "La patente da rivedere.",
    board: { kind: "licence", stamp: "REVISIONE", labels: [] },
    cars: [],
    steps: [{ state: { on: { stamp: true } }, text: "È sempre disposta la revisione della patente." }],
  },
  {
    // Solo figura della slide «Attenzione alla guida»: ognuno nella sua corsia, nessuno intralcia.
    id: "23-attenzione-slide",
    coverOnly: true,
    endStopped: true,
    coverView: "150 0 700 1000",
    question: "Come guidi?",
    setup: "Strada a doppio senso: tu sali, un'auto scende.",
    board: { kind: "plan", corner: "tl", shapes: twoWay, zones: [] },
    cars: [
      { id: "N", color: "white", tag: null, path: "M600 1060 L600 -140" },
      { id: "R", color: "red", tag: null, path: "M400 -140 L400 1060" },
    ],
    steps: [{ car: ["N", "R"], stopAt: { N: 420, R: 380 }, text: "Ognuno nella sua corsia, senza pericolo né intralcio." }],
  },
];

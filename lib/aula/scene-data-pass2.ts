import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 6, secondo passaggio — scene in più per gli argomenti 3, 4,
 * 7, 9 e 12 (regola di Tiziano del 19/12: una scena dove un movimento o una
 * sequenza spiegano meglio di una figura ferma). Noi siamo l'auto bianca; zone
 * in lime; segnali disegnati come le figure ministeriali.
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

const TWO_WAY = [
  { d: rect(340, 0, 660, 1000), tone: "road" as const },
  { d: rect(280, 0, 340, 1000), tone: "verge" as const },
  { d: rect(660, 0, 720, 1000), tone: "verge" as const },
  { d: "M346 0 V1000 M654 0 V1000", tone: "line" as const, w: 5 },
  { d: "M500 0 V1000", tone: "dash" as const },
];

const CROSS = [
  { d: rect(0, 380, 1000, 620), tone: "road" as const },
  { d: rect(380, 0, 620, 1000), tone: "road" as const },
  { d: "M0 500 H380 M620 500 H1000", tone: "dash" as const },
  { d: "M500 0 V380 M500 620 V1000", tone: "dash" as const },
];

export const SCENES_PASS2: SceneSpec[] = [
  {
    id: "03-senso-vietato",
    anchor: { chapter: 3, text: "senso vietato" },
    question: "Puoi svoltare a destra?",
    setup: "Incrocio in città. All'ingresso della strada a destra c'è il segnale di senso vietato.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(380, 0, 620, 1000), tone: "road" },
        { d: rect(620, 380, 1000, 620), tone: "road" },
        { d: rect(620, 0, 720, 380), tone: "walk" },
        { d: rect(620, 620, 720, 1000), tone: "walk" },
        { d: rect(280, 0, 380, 1000), tone: "walk" },
        { d: "M380 0 V1000 M620 0 V380 M620 620 V1000 M620 380 H1000 M620 620 H1000", tone: "curb", w: 4 },
        { d: "M500 0 V380 M500 620 V1000", tone: "dash" },
      ],
      zones: [{ d: rect(624, 384, 1000, 616), label: "Senso vietato", at: [840, 300], step: 1, until: 3 }],
      signs: [{ at: [690, 700], icon: "senso-vietato" }],
    },
    cars: [
      { id: "N", color: "white", tag: null, path: "M560 1060 L560 -140" },
      { id: "O", color: "red", tag: null, path: "M1140 440 L700 440 C600 440 440 500 440 620 L440 1140" },
    ],
    steps: [
      { car: "N", stopAt: 330, text: "A destra c'è il senso vietato: in quella strada non entri." },
      { car: "O", text: "Chi la percorre arriva nell'altro senso, verso l'incrocio." },
      { car: "N", text: "Tu prosegui diritto." },
    ],
  },
  {
    id: "03-fine-limite",
    anchor: { chapter: 3, text: "fine del limite" },
    question: "Fin dove vale il limite?",
    setup: "Strada fuori città. A destra c'è il segnale di limite massimo di velocità 50.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: TWO_WAY,
      zones: [{ d: rect(503, 250, 655, 830), label: "Qui vale il limite", at: [860, 540], step: 1, until: 3 }],
      signs: [
        { at: [790, 830], icon: "limite-50" },
        { at: [790, 250], icon: "fine-limite-50", step: 2 },
      ],
    },
    cars: [{ id: "N", color: "white", tag: null, path: "M580 1060 L580 -140" }],
    steps: [
      { car: "N", stopAt: 360, text: "Limite 50: da qui non superi i 50 km/h." },
      { car: "N", stopAt: 720, text: "Il limite vale fino al segnale di fine limite." },
      { car: "N", text: "Finito il limite, tornano i limiti generali di quella strada." },
    ],
  },
  {
    id: "03-divieto-sorpasso",
    anchor: { chapter: 3, text: "divieto di sorpasso" },
    question: "Chi puoi sorpassare?",
    setup: "Strada a doppio senso con la striscia discontinua. C'è il divieto di sorpasso. Davanti a noi una moto e, più avanti, un'auto.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: TWO_WAY,
      zones: [{ d: rect(505, 160, 655, 330), label: "L'auto: resti dietro", at: [850, 245], step: 3 }],
      signs: [{ at: [790, 880], icon: "sorpasso" }],
    },
    cars: [
      { id: "M", color: "black", kind: "moto", tag: null, path: "M625 660 L625 560" },
      { id: "O", color: "red", tag: null, path: "M580 180 L580 170" },
      { id: "N", color: "white", tag: null, path: "M580 1060 L580 800 C580 740 430 740 430 680 L430 480 C430 420 580 420 580 360 L580 290" },
    ],
    steps: [
      { car: "N", stopAt: 240, text: "Divieto di sorpasso: non sorpassi i veicoli a motore." },
      { car: ["N", "M"], text: "La moto la puoi sorpassare: il divieto non vale per ciclomotori e motocicli." },
      { text: "L'auto davanti invece non la sorpassi: resti dietro." },
    ],
  },
  {
    id: "04-direzione",
    anchor: { chapter: 4, text: "direzione obbligatoria" },
    question: "Dove puoi andare?",
    setup: "Incrocio. Prima dell'incrocio, a destra, il segnale di direzione obbligatoria a destra.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: CROSS,
      zones: [{ d: rect(624, 505, 1000, 616), label: "L'unica direzione", at: [820, 690], step: 2 }],
      signs: [{ at: [700, 760], icon: "direzione-destra" }],
    },
    cars: [{ id: "N", color: "white", tag: null, path: "M560 1060 L560 650 C560 590 590 560 650 560 L1140 560" }],
    steps: [
      { car: "N", stopAt: 330, text: "Il segnale ti indica l'unica direzione consentita: a destra." },
      { car: "N", text: "Svolti a destra: diritto e a sinistra non puoi andare." },
    ],
  },
  {
    id: "07-giallo",
    anchor: { chapter: 7, text: "luce gialla" },
    question: "Scatta il giallo: cosa fai?",
    setup: "Incrocio col semaforo verde. Davanti a noi un'auto è già vicina all'incrocio.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [...CROSS, { d: "M505 640 H620", tone: "stop", w: 10 }],
      zones: [{ d: rect(505, 640, 620, 760), label: "Ti fermi qui", at: [820, 880], step: 3 }],
      signs: [
        { at: [700, 700], icon: "semaforo-verde", until: 2 },
        { at: [700, 700], icon: "semaforo-giallo", step: 2 },
      ],
    },
    cars: [
      { id: "R", color: "red", tag: null, path: "M560 720 L560 -140" },
      { id: "N", color: "white", tag: null, path: "M560 1060 L560 690" },
    ],
    steps: [
      { car: ["R", "N"], stopAt: { R: 40, N: 160 }, text: "Verde: ti avvicini all'incrocio." },
      { car: "R", text: "Giallo: chi è troppo vicino per fermarsi libera l'incrocio con prudenza." },
      { car: "N", text: "Tu puoi fermarti in sicurezza: ti fermi prima della striscia di arresto." },
    ],
  },
  {
    id: "07-svolta-pedoni",
    anchor: { chapter: 7, text: "pedoni" },
    question: "Col verde svolti a destra: chi passa prima?",
    setup: "Incrocio col semaforo verde. Noi svoltiamo a destra; sulla strada dove entriamo ci sono le strisce pedonali.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [...CROSS, { d: "M755 385 V615", tone: "zebra" }],
      zones: [{ d: rect(720, 384, 790, 616), label: "Pedoni col via libera", at: [880, 300], step: 2, until: 3 }],
      signs: [{ at: [690, 740], icon: "semaforo-verde" }],
    },
    cars: [
      { id: "N", color: "white", tag: null, path: "M560 1060 L560 650 C560 590 590 560 650 560 L1140 560" },
      { id: "P", color: "green", kind: "person", tag: null, path: "M755 330 L755 680" },
    ],
    steps: [
      { car: "N", stopAt: 560, text: "Col verde svolti a destra, ma prima delle strisce rallenti." },
      { car: "P", text: "I pedoni hanno il via libera: dai loro la precedenza." },
      { car: "N", text: "Strisce libere: finisci la svolta." },
    ],
  },
  {
    id: "09-veicolo-operativo",
    // Finisce coi veicoli fermi in vista: la conclusione si vede (QA 19/12).
    endStopped: true,
    anchor: { chapter: 9, text: "veicolo operativo" },
    question: "Da che parte lo superi?",
    setup: "Strada con due corsie per senso. Nella corsia di destra c'è un veicolo operativo fermo per lavori: dietro mostra la freccia.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(380, 0, 620, 1000), tone: "road" },
        { d: rect(320, 0, 380, 1000), tone: "verge" },
        { d: rect(620, 0, 680, 1000), tone: "verge" },
        { d: "M386 0 V1000 M614 0 V1000", tone: "line", w: 5 },
        { d: "M500 0 V1000", tone: "dash" },
      ],
      zones: [{ d: rect(388, 180, 497, 720), label: "Il lato della freccia", at: [190, 450], step: 2 }],
      signs: [{ at: [560, 560], icon: "obbligo-sinistra" }],
    },
    cars: [
      { id: "T", color: "yellow", kind: "truck", tag: null, path: "M560 420 L560 410" },
      { id: "N", color: "white", tag: null, path: "M560 1060 L560 800 C560 740 440 740 440 680 L440 -140" },
    ],
    steps: [
      { car: "N", stopAt: 200, text: "Il veicolo operativo mostra il segnale con la freccia verso sinistra." },
      // Si ferma oltre il veicolo operativo, nella corsia di sinistra: il sorpasso resta in vista.
      { car: "N", stopAt: 930, text: "Lo superi dal lato della freccia: a sinistra." },
    ],
  },
  {
    id: "12-sgombraneve",
    anchor: { chapter: 12, text: "sgombraneve" },
    question: "A che distanza lo segui?",
    setup: "Strada fuori città con la neve. Davanti a noi uno sgombraneve al lavoro.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: TWO_WAY,
      zones: [{ d: rect(505, 290, 655, 515), label: "Almeno 20 m", at: [860, 400], step: 2 }],
      signs: [],
    },
    cars: [
      { id: "T", color: "yellow", kind: "truck", tag: null, path: "M580 420 L580 -220" },
      { id: "N", color: "white", tag: null, path: "M580 1060 L580 360" },
    ],
    steps: [
      { car: "N", stopAt: 300, text: "Davanti a te uno sgombraneve sta lavorando: massima cautela." },
      { car: ["T", "N"], stopAt: { T: 200, N: 200 }, text: "Lo segui ad almeno 20 m dalle macchine al lavoro." },
      { car: ["T", "N"], text: "Mantieni la distanza finché lavora davanti a te." },
    ],
  },
];

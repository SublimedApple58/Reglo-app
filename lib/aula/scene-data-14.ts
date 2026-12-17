import type { Arm } from "@/lib/aula/scene-geometry";
import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Argomento 14, «Esempi di precedenza»: una scena per figura del quiz.
 * Copione dalla lezione (testo sotto la figura e didascalia); CdS art. 145
 * (precedenza a destra, tram) e art. 154 (svolte). I colori sono quelli della
 * figura. Figure non animate perché dubbie: 614, 638, 654, 665, 667, 668, 669
 * (motivi nel piano 006, fase 4).
 */

const Q = "Chi passa per primo?";
const cross = (h: Partial<Record<0 | 90 | 180 | 270, Partial<Arm>>> = {}): Arm[] =>
  ([0, 90, 180, 270] as const).map((at) => ({ at, ...(h[at] ?? {}) }));
/** Incroci a cinque strade delle figure 659–664 (stessa forma). */
const FIVE: Arm[] = [
  { at: 90, half: 100 },
  { at: 180, half: 100 },
  { at: 0, half: 100 },
  { at: 231, half: 100 },
  { at: 301, half: 100 },
];
const WIDE = { half: 150 };
const MEDIAN = { half: 150, median: true };

export const SCENES_14: SceneSpec[] = [
  // ── Incroci a tre strade ──────────────────────────────────────────────────
  {
    id: "615",
    question: Q,
    setup: "R scende dall'alto, A arriva da destra, C sale dal basso a sinistra.",
    board: { kind: "junction", arms: [{ at: 0 }, { at: 90 }, { at: 180 }, { at: 235 }] },
    cars: [
      { id: "R", color: "red", from: 90, to: 235 },
      { id: "A", color: "yellow", from: 0, to: 180 },
      { id: "C", color: "blue", from: 235, to: 90 },
    ],
    steps: [
      { car: "R", text: "R ha la destra libera: passa per primo." },
      { car: "A", text: "A ha R alla sua destra: passa dopo R." },
      { car: "C", text: "C ha A alla sua destra: passa per ultimo, dopo R e A." },
    ],
  },
  {
    id: "606",
    question: Q,
    setup: "E arriva da sinistra e svolta a destra, C arriva da destra e svolta a sinistra, M sale dal basso e svolta a sinistra.",
    board: { kind: "junction", arms: [{ at: 0 }, { at: 180 }, { at: 250 }] },
    cars: [
      { id: "E", color: "yellow", from: 180, to: 250 },
      { id: "C", color: "red", from: 0, to: 250 },
      { id: "M", color: "blue", from: 250, to: 180 },
    ],
    steps: [
      { car: "E", text: "E svolta a destra stando sul margine destro: passa per primo." },
      { car: "C", text: "C ha la destra libera ma svolta a sinistra e ha E di fronte: passa dopo E." },
      { car: "M", text: "M ha C alla sua destra: passa per ultimo." },
    ],
  },
  {
    id: "616",
    question: Q,
    setup: "B arriva da sinistra e va diritto, T scende dall'alto a sinistra verso il basso, S arriva da destra e va diritto.",
    board: { kind: "junction", arms: [{ at: 0 }, { at: 125 }, { at: 180 }, { at: 235 }] },
    cars: [
      { id: "B", color: "blue", from: 180, to: 0 },
      { id: "T", color: "yellow", from: 125, to: 235 },
      { id: "S", color: "red", from: 0, to: 180 },
    ],
    steps: [
      { car: "B", text: "B ha la destra libera: passa per primo e non deve dare la precedenza a T." },
      { car: "T", text: "T ha B alla sua destra: passa dopo B." },
      { car: "S", text: "S ha T alla sua destra: passa per ultimo." },
    ],
  },
  {
    id: "632",
    question: Q,
    setup: "D sale dal basso e svolta a destra, P arriva da sinistra e va diritto, B scende dall'alto a sinistra verso il basso, N arriva da destra e va diritto.",
    board: { kind: "junction", arms: [{ at: 0 }, { at: 125 }, { at: 180 }, { at: 255 }] },
    cars: [
      { id: "D", color: "blue", from: 255, to: 0 },
      { id: "P", color: "yellow", from: 180, to: 0 },
      { id: "B", color: "black", from: 125, to: 255 },
      { id: "N", color: "red", from: 0, to: 180 },
    ],
    steps: [
      { car: "D", text: "D svolta a destra: passa prima degli altri." },
      { car: "P", text: "P ha D alla sua destra: passa dopo D e prima di B." },
      { car: "B", text: "B ha P alla sua destra: passa dopo P e prima di N." },
      { car: "N", text: "N ha B alla sua destra: passa per ultimo." },
    ],
  },

  // ── Incroci a quattro strade ──────────────────────────────────────────────
  {
    id: "618",
    question: Q,
    setup: "L arriva da sinistra e va diritto, C scende dall'alto e svolta a sinistra, H arriva da destra e svolta a sinistra.",
    board: { kind: "junction", arms: cross() },
    cars: [
      { id: "L", color: "blue", from: 180, to: 0 },
      { id: "C", color: "yellow", from: 90, to: 0 },
      { id: "H", color: "red", from: 0, to: 270 },
    ],
    steps: [
      { car: "L", text: "L ha la destra libera: attraversa per primo." },
      { car: "C", text: "C ha L alla sua destra: passa dopo L e prima di H." },
      { car: "H", text: "H ha C alla sua destra: attraversa per ultimo." },
    ],
  },
  {
    id: "640",
    question: Q,
    setup: "B (un autocarro) arriva da sinistra, R da destra, D dal basso: vanno tutti diritto. L ha già superato l'incrocio.",
    board: { kind: "junction", arms: cross() },
    cars: [
      { id: "L", color: "black", path: "M760 560 L1140 560" },
      { id: "B", color: "red", kind: "truck", from: 180, to: 0 },
      { id: "R", color: "green", from: 0, to: 180 },
      { id: "D", color: "blue", from: 270, to: 90 },
    ],
    steps: [
      { car: "L", text: "L non conta: è già oltre l'incrocio." },
      { car: "R", text: "R ha la destra libera: impegna l'incrocio senza dare la precedenza a nessuno." },
      { car: "D", text: "D ha R alla sua destra: passa dopo R, non per primo." },
      { car: "B", text: "B ha D alla sua destra: passa dopo tutti gli altri, cioè dopo R e D." },
    ],
  },
  {
    id: "637",
    question: Q,
    setup: "D e L vanno diritto. Dal basso, affiancati: A svolta a sinistra, C va diritto.",
    board: { kind: "junction", arms: cross() },
    cars: [
      { id: "L", color: "black", from: 0, to: 180 },
      { id: "D", color: "blue", from: 180, to: 0 },
      { id: "A", color: "green", from: 270, to: 180, lane: 30 },
      { id: "C", color: "red", from: 270, to: 90, lane: 90 },
    ],
    steps: [
      { car: "L", text: "L ha la destra libera: passa per primo." },
      { car: ["A", "C"], text: "A e C hanno L alla loro destra: passano dopo L, insieme, perché sono affiancati e non si tagliano la strada." },
      { car: "D", text: "D ha A e C alla sua destra: è l'ultimo a passare." },
    ],
  },
  {
    id: "643",
    question: Q,
    setup: "H svolta a destra, D e L vanno diritto, B svolta a sinistra.",
    board: { kind: "junction", arms: cross() },
    cars: [
      { id: "H", color: "red", from: 90, to: 180 },
      { id: "D", color: "blue", from: 0, to: 180 },
      { id: "B", color: "green", from: 270, to: 180 },
      { id: "L", color: "yellow", from: 180, to: 0 },
    ],
    steps: [
      { car: "H", text: "H svolta a destra: passa per primo, senza aspettare D e B." },
      { car: "D", text: "D ha H alla sua destra: passa dopo H." },
      { car: "B", text: "B ha D alla sua destra: passa dopo D e prima di L." },
      { car: "L", text: "L ha B alla sua destra: passa per ultimo." },
    ],
  },
  {
    id: "644",
    question: Q,
    setup: "B scende dall'alto e svolta a sinistra, L arriva da destra e D da sinistra e vanno diritto, P sale dal basso e svolta a destra.",
    board: { kind: "junction", arms: cross() },
    cars: [
      { id: "B", color: "green", from: 90, to: 0 },
      { id: "L", color: "blue", from: 0, to: 180 },
      { id: "D", color: "yellow", from: 180, to: 0 },
      { id: "P", color: "red", from: 270, to: 0 },
    ],
    steps: [
      { car: "P", text: "P svolta a destra: può passare per primo, senza aspettare gli altri." },
      { car: "D", text: "D ha P alla sua destra: passa dopo P." },
      { car: "B", text: "B ha D alla sua destra: aspetta che passino P e D." },
      { car: "L", text: "L ha B alla sua destra: deve dare la precedenza a B e passa per ultimo." },
    ],
  },
  {
    id: "617",
    question: "Nessuno ha la destra libera",
    setup: "R ha N alla sua destra, A ha R alla sua destra, N svolta a sinistra e ha A di fronte. Come si scioglie?",
    board: { kind: "junction", arms: cross() },
    cars: [
      { id: "N", color: "black", from: 90, to: 0 },
      { id: "R", color: "red", from: 0, to: 180 },
      { id: "A", color: "blue", from: 270, to: 90 },
    ],
    steps: [
      { car: "N", stopAt: "center", text: "N entra per primo e si ferma al centro dell'incrocio." },
      { car: "R", text: "R attraversa e conclude per primo." },
      { car: "A", text: "Poi passa A." },
      { car: "N", text: "N completa la svolta a sinistra per ultimo." },
    ],
  },
  // ── Incroci a cinque strade ───────────────────────────────────────────────
  {
    id: "662",
    question: Q,
    setup: "Cinque strade. E arriva dall'alto, A da sinistra, B da destra.",
    board: { kind: "junction", arms: FIVE },
    cars: [
      { id: "E", color: "red", from: 90, to: 231 },
      { id: "A", color: "blue", from: 180, to: 90 },
      { id: "B", color: "yellow", from: 0, to: 231 },
    ],
    steps: [
      { car: "A", text: "A non ha nessuno alla sua destra: passa per primo e non deve dare la precedenza ad alcun veicolo." },
      { car: "E", text: "E ha A alla sua destra: passa dopo A." },
      { car: "B", text: "B ha E alla sua destra: passa dopo E, per ultimo." },
    ],
  },
  {
    id: "659",
    question: Q,
    setup: "Cinque strade. R arriva da destra, A dalla strada in basso a destra, C da quella in basso a sinistra.",
    board: { kind: "junction", arms: FIVE },
    cars: [
      { id: "R", color: "yellow", from: 0, to: 231 },
      { id: "A", color: "blue", from: 301, to: 231 },
      { id: "C", color: "red", from: 231, to: 0 },
    ],
    steps: [
      { car: "R", text: "R non ha nessuno alla sua destra: passa per primo." },
      { car: "A", text: "A ha R alla sua destra: passa dopo R." },
      { car: "C", text: "C ha A alla sua destra: deve dare la precedenza ad A e passa per ultimo." },
    ],
  },
  {
    id: "660",
    question: Q,
    setup: "Cinque strade. H dall'alto svolta a destra, B da sinistra svolta a sinistra verso l'alto, D da destra va dritto.",
    board: { kind: "junction", arms: FIVE },
    cars: [
      { id: "H", color: "red", from: 90, to: 180 },
      { id: "B", color: "blue", from: 180, to: 90 },
      { id: "D", color: "yellow", from: 0, to: 180 },
    ],
    steps: [
      { car: "H", text: "H svolta a destra e non taglia la strada a nessuno: passa per primo." },
      { car: "D", text: "D va nella stessa strada in cui entra H, che gli sta a destra: D dà la precedenza a H." },
      { car: "B", text: "B svolta a sinistra: dal centro, D che arriva di fronte gli sta a destra. B passa per ultimo." },
    ],
  },
  {
    id: "661",
    question: Q,
    setup: "Cinque strade. E arriva dall'alto, C da destra, L dalla strada in basso a destra.",
    board: { kind: "junction", arms: FIVE },
    cars: [
      { id: "E", color: "red", from: 90, to: 231 },
      { id: "C", color: "yellow", from: 0, to: 231 },
      { id: "L", color: "blue", from: 301, to: 90 },
    ],
    steps: [
      { car: "E", text: "E non ha nessuno alla sua destra: passa per primo." },
      { car: "C", text: "C ha E alla sua destra: dà la precedenza a E." },
      { car: "L", text: "L ha C alla sua destra: deve attendere il transito di E e di C, passa per ultimo." },
    ],
  },
  {
    id: "663",
    question: Q,
    setup: "Cinque strade. R dall'alto, B da destra, D dalla strada in basso a destra, T da quella in basso a sinistra.",
    board: { kind: "junction", arms: FIVE },
    cars: [
      { id: "R", color: "red", from: 90, to: 231 },
      { id: "B", color: "yellow", from: 0, to: 231 },
      { id: "D", color: "black", from: 301, to: 231 },
      { id: "T", color: "blue", from: 231, to: 0 },
    ],
    steps: [
      { car: "R", text: "R passa per primo: nessuno alla sua destra gli taglia la strada." },
      { car: "B", text: "B ha R alla sua destra: passa dopo R." },
      { car: "D", text: "D ha B alla sua destra: passa dopo B, non prima." },
      { car: "T", text: "T ha D alla sua destra: passa per ultimo." },
    ],
  },
  {
    id: "664",
    question: Q,
    setup: "Cinque strade. S dall'alto, B da destra, L dalla strada in basso a destra, D da quella in basso a sinistra.",
    board: { kind: "junction", arms: FIVE },
    cars: [
      { id: "S", color: "red", from: 90, to: 231 },
      { id: "B", color: "yellow", from: 0, to: 231 },
      { id: "L", color: "blue", from: 301, to: 90 },
      { id: "D", color: "green", from: 231, to: 90 },
    ],
    steps: [
      { car: "S", text: "S passa per primo." },
      { car: "B", text: "B ha S alla sua destra: deve dare la precedenza a S." },
      { car: "L", text: "L ha B alla sua destra: passa dopo B." },
      { car: "D", text: "D ha L alla sua destra: passa dopo L, per ultimo." },
    ],
  },

  // ── Incroci con il tram ───────────────────────────────────────────────────
  {
    id: "642",
    question: Q,
    setup: "Il tram e la moto M vanno da destra a sinistra, A arriva da sinistra e svolta a sinistra, O scende dall'alto e va diritto.",
    board: { kind: "junction", arms: cross({ 0: WIDE, 180: WIDE }) },
    cars: [
      { id: "T", color: "green", kind: "tram", from: 0, to: 180, lane: 32 },
      { id: "M", color: "black", kind: "moto", from: 0, to: 180, lane: 112 },
      { id: "A", color: "yellow", from: 180, to: 90, waitAt: 0.6 },
      { id: "O", color: "black", from: 90, to: 270 },
    ],
    steps: [
      { car: "T", text: "Il tram ha la precedenza sugli altri e passa per primo." },
      { car: "A", stopAt: "center", text: "A svolta a sinistra e si porta al centro: il tram e M, che arrivano di fronte, gli stanno a destra." },
      { car: "O", text: "O aveva A alla sua destra: aspetta il tram e che A si porti al centro, poi passa. Non dà la precedenza a M." },
      { car: "M", text: "M ha O alla sua destra: aspetta il transito di O." },
      { car: "A", text: "Infine A completa la svolta." },
    ],
  },
  {
    id: "639",
    question: Q,
    setup: "Il tram e il camion C vanno da destra a sinistra, A scende dall'alto e va diritto, B arriva da sinistra e va diritto.",
    board: { kind: "junction", arms: cross({ 0: WIDE, 180: WIDE }) },
    cars: [
      { id: "T", color: "green", kind: "tram", from: 0, to: 180, lane: 32 },
      { id: "C", color: "red", kind: "truck", from: 0, to: 180, lane: 108 },
      { id: "A", color: "black", from: 90, to: 270 },
      { id: "B", color: "yellow", from: 180, to: 0 },
    ],
    steps: [
      { car: ["T", "B"], text: "B non ha nessuno alla sua destra e va in senso opposto al tram senza tagliargli la strada: T e B passano insieme, per primi." },
      { car: "A", text: "A deve dare la precedenza al tram e a B, che gli arriva da destra." },
      { car: "C", text: "C ha A alla sua destra: passa per ultimo." },
    ],
  },
  {
    id: "607",
    question: Q,
    setup: "Incrocio a T. Il tram va da sinistra a destra, P arriva da destra e svolta a sinistra, l'autobus M sale dal basso e svolta a sinistra.",
    board: { kind: "junction", arms: [{ at: 0, ...WIDE }, { at: 180, ...WIDE }, { at: 270 }] },
    cars: [
      { id: "T", color: "green", kind: "tram", from: 180, to: 0, lane: 32 },
      { id: "P", color: "red", from: 0, to: 270 },
      { id: "M", color: "blue", kind: "bus", from: 270, to: 180 },
    ],
    steps: [
      { car: "T", text: "Il tram passa per primo: l'autobus M non ha la precedenza perché fa un servizio di linea." },
      { car: "P", text: "P passa dopo il tram." },
      { car: "M", text: "M ha P alla sua destra: passa dopo P, per ultimo." },
    ],
  },
  {
    id: "610",
    question: Q,
    setup: "Dall'alto A svolta a destra e C svolta a sinistra, L arriva da sinistra e svolta a sinistra, il tram va da destra a sinistra.",
    board: { kind: "junction", arms: [{ at: 0, ...WIDE }, { at: 90 }, { at: 180, ...WIDE }] },
    cars: [
      { id: "T", color: "green", kind: "tram", from: 0, to: 180, lane: 32 },
      { id: "A", color: "yellow", from: 90, to: 180, lane: 90 },
      { id: "C", color: "red", from: 90, to: 0, lane: 30 },
      { id: "L", color: "blue", from: 180, to: 90 },
    ],
    steps: [
      { car: "T", text: "Il tram passa per primo." },
      { car: ["L", "A"], text: "Poi passano insieme L e A: A svolta a destra stretto e non taglia la strada a L." },
      { car: "C", text: "Per ultimo C, che svolta a sinistra e ha L alla sua destra." },
    ],
  },
  {
    id: "613",
    question: Q,
    setup: "O scende dall'alto e va diritto, il tram e il camion A arrivano da destra e vanno diritto a sinistra.",
    board: { kind: "junction", arms: cross({ 0: WIDE, 180: WIDE }) },
    cars: [
      { id: "O", color: "black", from: 90, to: 270 },
      { id: "T", color: "green", kind: "tram", from: 0, to: 180, lane: 32 },
      { id: "A", color: "red", kind: "truck", from: 0, to: 180, lane: 108 },
    ],
    steps: [
      { car: "T", text: "Il tram passa per primo e non aspetta né O né A." },
      { car: "O", text: "O deve attendere il transito del tram, poi passa prima di A." },
      { car: "A", text: "A ha O alla sua destra: deve attendere il transito di O." },
    ],
  },
  {
    id: "636",
    question: Q,
    setup: "Il tram scende dall'alto sui binari, A arriva da sinistra e va diritto, il camion S arriva da destra e svolta a sinistra.",
    board: { kind: "junction", arms: cross({ 90: WIDE, 270: WIDE }) },
    cars: [
      { id: "T", color: "green", kind: "tram", from: 90, to: 270, lane: 32 },
      { id: "A", color: "yellow", from: 180, to: 0 },
      { id: "S", color: "red", kind: "truck", from: 0, to: 270 },
    ],
    steps: [
      { car: "T", text: "Il tram passa per primo, non A." },
      { car: "A", text: "A non ha nessuno alla sua destra: passa subito dopo il tram." },
      { car: "S", text: "S svolta a sinistra: dal centro, A che arriva di fronte gli sta a destra. S passa per ultimo." },
    ],
  },

  // ── Incroci con «Dare precedenza» ─────────────────────────────────────────
  {
    id: "647",
    question: Q,
    setup: "Senza segnale: H e L vanno diritto. Con Dare precedenza: B svolta a destra, O svolta a sinistra.",
    board: { kind: "junction", arms: [{ at: 0 }, { at: 90, give: true }, { at: 180 }, { at: 290, give: true }] },
    cars: [
      { id: "B", color: "red", from: 90, to: 180 },
      { id: "L", color: "blue", from: 0, to: 180 },
      { id: "H", color: "yellow", from: 180, to: 0 },
      { id: "O", color: "green", from: 290, to: 180 },
    ],
    steps: [
      { car: ["L", "H"], text: "L e H sono sulla strada senza segnale e vanno diritto in sensi opposti: passano insieme, per primi." },
      { car: "B", text: "B passa dopo L e H." },
      { car: "O", text: "O svolta a sinistra e B arriva di fronte: O dà la precedenza a tutti e passa per ultimo." },
    ],
  },
  {
    id: "655",
    question: Q,
    setup: "Senza segnale: A svolta a sinistra, l'autocarro S va diritto. Con Dare precedenza: E va diritto, l'autocarro R svolta a sinistra.",
    board: { kind: "junction", arms: cross({ 0: { give: true }, 180: { give: true } }) },
    cars: [
      { id: "A", color: "blue", from: 90, to: 0 },
      { id: "S", color: "white", kind: "truck", from: 270, to: 90 },
      { id: "E", color: "green", from: 180, to: 0 },
      { id: "R", color: "red", kind: "truck", from: 0, to: 270 },
    ],
    steps: [
      { car: "S", text: "S e A sono sulla strada senza segnale. A svolta a sinistra e S arriva di fronte: S passa prima di tutti." },
      { car: "A", text: "Poi passa A." },
      { car: "E", text: "E e R hanno il Dare precedenza. R svolta a sinistra ed E arriva di fronte: passa prima E." },
      { car: "R", text: "R transita per ultimo." },
    ],
  },
  {
    id: "648",
    question: Q,
    setup: "Senza segnale: il tram arriva da destra e svolta verso il basso, G va diritto. Con Dare precedenza: B svolta a sinistra, P va diritto.",
    board: { kind: "junction", arms: cross({ 90: { give: true }, 270: { give: true } }) },
    cars: [
      { id: "T", color: "green", kind: "tram", from: 0, to: 270, lane: 26, laneOut: 26 },
      { id: "G", color: "red", from: 180, to: 0 },
      { id: "B", color: "blue", from: 90, to: 0 },
      { id: "P", color: "black", from: 270, to: 90 },
    ],
    steps: [
      { car: "T", text: "Il tram passa per primo." },
      { car: "G", text: "G deve attendere il tram, poi passa." },
      { car: "P", text: "P ha il Dare precedenza: lo dà al tram e a G, non solo a chi viene dalla sua destra." },
      { car: "B", text: "B svolta a sinistra e P arriva di fronte: B dà la precedenza a tutti ed è l'ultimo." },
    ],
  },
  {
    id: "633",
    question: Q,
    setup: "Senza segnale: N svolta a sinistra. Con Dare precedenza: A va diritto, R svolta a sinistra.",
    board: { kind: "junction", arms: cross({ 0: { give: true }, 180: { give: true } }) },
    cars: [
      { id: "N", color: "green", from: 270, to: 180 },
      { id: "A", color: "red", from: 0, to: 180 },
      { id: "R", color: "black", from: 180, to: 90 },
    ],
    steps: [
      { car: "N", text: "N è sulla strada senza segnale e passa per primo." },
      { car: "A", text: "A e R hanno il Dare precedenza. R svolta a sinistra e A arriva di fronte: A passa prima di R." },
      { car: "R", text: "R passa per ultimo." },
    ],
  },

  // ── Incroci con lo spartitraffico ─────────────────────────────────────────
  {
    id: "646",
    question: Q,
    setup: "Il camion C scende nella metà di sinistra, D arriva da sinistra e svolta a destra, A arriva da destra, H sale nella metà di destra.",
    board: { kind: "junction", arms: cross({ 90: MEDIAN, 270: MEDIAN }) },
    cars: [
      { id: "C", color: "red", kind: "truck", from: 90, to: 270 },
      { id: "D", color: "blue", from: 180, to: 270 },
      { id: "A", color: "yellow", from: 0, to: 180 },
      { id: "H", color: "white", from: 270, to: 90 },
    ],
    steps: [
      { car: "D", text: "Nella metà di sinistra D arriva dalla destra di C: D è il primo a impegnare l'incrocio." },
      { car: "C", text: "C aspetta D, poi passa." },
      { car: "A", text: "A, per entrare nella metà di sinistra, trova C alla sua destra: passa dopo C." },
      { car: "H", text: "Nella metà di destra A arriva dalla destra di H: H aspetta A ed è l'ultimo." },
    ],
  },
  {
    id: "651",
    question: Q,
    setup: "Dall'alto, nella metà di sinistra: E va diritto, S svolta a sinistra. D arriva da sinistra e A da destra: svoltano entrambi a sinistra.",
    board: { kind: "junction", arms: cross({ 90: MEDIAN, 270: MEDIAN }) },
    cars: [
      { id: "E", color: "green", from: 90, to: 270, lane: 112 },
      { id: "S", color: "yellow", from: 90, to: 0, lane: 52 },
      { id: "D", color: "red", from: 180, to: 90 },
      { id: "A", color: "blue", from: 0, to: 270 },
    ],
    steps: [
      { car: "D", text: "D ha la destra libera: non deve dare la precedenza a nessuno e passa per primo." },
      { car: "E", text: "E trova D alla sua destra e lo aspetta: passa dopo D." },
      { car: "S", text: "Poi passa S." },
      { car: "A", text: "A ha la destra occupata da E e S, che scendono nella metà di sinistra: aspetta D, E e S e passa per ultimo." },
    ],
  },
  {
    id: "620",
    question: Q,
    setup: "B scende nella metà di sinistra, P arriva da sinistra e C da destra: svoltano entrambi a sinistra.",
    board: { kind: "junction", arms: cross({ 90: MEDIAN, 270: MEDIAN }) },
    cars: [
      { id: "B", color: "red", from: 90, to: 270 },
      { id: "P", color: "blue", from: 180, to: 90 },
      { id: "C", color: "yellow", from: 0, to: 270 },
    ],
    steps: [
      { car: "P", text: "P ha la destra libera e transita per primo." },
      { car: "B", text: "Nella metà di sinistra P arriva dalla destra di B: B deve attendere P." },
      { car: "C", text: "C ha la destra occupata da B, che scende nella metà di sinistra: aspetta anche B e passa per ultimo." },
    ],
  },

  // ── Autobus, filobus e mezzi pesanti ──────────────────────────────────────
  {
    id: "608",
    question: Q,
    setup: "Incrocio a T. L'autobus B arriva da destra, C da sinistra: vanno diritto. L'autobus H sale dal basso e svolta a sinistra.",
    board: { kind: "junction", arms: [{ at: 0 }, { at: 180 }, { at: 270 }] },
    cars: [
      { id: "B", color: "red", kind: "bus", from: 0, to: 180 },
      { id: "C", color: "yellow", from: 180, to: 0 },
      { id: "H", color: "blue", kind: "bus", from: 270, to: 180 },
    ],
    steps: [
      { car: "B", text: "B ha la destra libera: non deve dare la precedenza agli altri due e passa per primo." },
      { car: "H", text: "H trova B alla sua destra e lo aspetta: passa per secondo." },
      { car: "C", text: "C trova H alla sua destra: deve dare la precedenza ad H e passa per ultimo." },
    ],
  },
  {
    id: "631",
    question: Q,
    setup: "R arriva da sinistra e va diritto, l'autocarro D scende dall'alto, il filobus F arriva da destra e svolta a sinistra.",
    board: { kind: "junction", arms: cross() },
    cars: [
      { id: "R", color: "yellow", from: 180, to: 0 },
      { id: "D", color: "red", kind: "truck", from: 90, to: 270 },
      { id: "F", color: "blue", kind: "bus", from: 0, to: 270 },
    ],
    steps: [
      { car: "R", text: "R ha la destra libera e passa per primo." },
      { car: "D", text: "D trova R alla sua destra e lo aspetta." },
      { car: "F", text: "Il filobus F trova D alla sua destra: lo aspetta e passa per ultimo." },
    ],
  },
  {
    id: "650",
    question: Q,
    setup: "E arriva da sinistra, l'autocarro N scende dall'alto, il filobus R arriva da destra e svolta a sinistra, L sale dal basso e svolta a destra.",
    board: { kind: "junction", arms: cross() },
    cars: [
      { id: "E", color: "white", from: 180, to: 0 },
      { id: "N", color: "red", kind: "truck", from: 90, to: 270 },
      { id: "R", color: "blue", kind: "bus", from: 0, to: 270 },
      { id: "L", color: "yellow", from: 270, to: 0 },
    ],
    steps: [
      { car: "L", text: "L svolta a destra stretto, non taglia la strada a nessuno e passa per primo." },
      { car: "E", text: "E deve dare la precedenza a L, che viene dalla sua destra: passa dopo L e prima dell'autocarro N." },
      { car: "N", text: "N trova E alla sua destra e lo aspetta." },
      { car: "R", text: "Il filobus R trova N alla sua destra e aspetta E ed N: passa per ultimo." },
    ],
  },
  {
    id: "604",
    question: Q,
    setup: "Incrocio a Y. R va diritto verso destra, il veicolo eccezionale D scende verso destra, A arriva da destra e va diritto.",
    board: { kind: "junction", arms: [{ at: 0 }, { at: 140 }, { at: 200 }] },
    cars: [
      { id: "R", color: "blue", from: 200, to: 0 },
      { id: "D", color: "red", kind: "truck", from: 140, to: 0 },
      { id: "A", color: "yellow", from: 0, to: 200 },
    ],
    steps: [
      { car: "R", text: "R ha la destra libera e passa per primo." },
      { car: "D", text: "D trova R alla sua destra e lo aspetta." },
      { car: "A", text: "A trova D alla sua destra e lo aspetta. A e R vanno in sensi opposti ma non passano insieme: tra loro c'è D." },
    ],
  },
  {
    id: "634",
    question: Q,
    setup: "A, in basso a sinistra, svolta a destra. L'autocarro C, in alto a sinistra, va verso destra in basso. L, in basso a destra, svolta a sinistra.",
    board: { kind: "junction", arms: [{ at: 70 }, { at: 135 }, { at: 225 }, { at: 315 }] },
    cars: [
      { id: "A", color: "yellow", from: 225, to: 315 },
      { id: "C", color: "red", kind: "truck", from: 135, to: 315 },
      { id: "L", color: "blue", from: 315, to: 225 },
    ],
    steps: [
      { car: "A", text: "A svolta a destra stretto, non taglia la strada a nessuno e passa per primo." },
      { car: "C", text: "C trova A alla sua destra: deve dare la precedenza ad A." },
      { car: "L", text: "L svolta a sinistra e C arriva di fronte: L aspetta C e passa per ultimo." },
    ],
  },
  {
    id: "652",
    question: Q,
    setup: "Come la figura prima, con in più l'autobus F che scende verso sinistra in basso. H svolta a destra, l'autocarro A va verso destra in basso, L svolta a sinistra.",
    board: { kind: "junction", arms: [{ at: 80 }, { at: 135 }, { at: 225 }, { at: 315 }] },
    cars: [
      { id: "H", color: "yellow", from: 225, to: 315 },
      { id: "A", color: "red", kind: "truck", from: 135, to: 315 },
      { id: "F", color: "blue", kind: "bus", from: 80, to: 225 },
      { id: "L", color: "blue", from: 315, to: 225 },
    ],
    steps: [
      { car: "H", text: "H svolta a destra stretto e transita per primo, senza aspettare F o L." },
      { car: "A", text: "A deve attendere H, che viene dalla sua destra." },
      { car: "F", text: "L'autobus F trova A alla sua destra: deve attendere A." },
      { car: "L", text: "L deve attendere A ed F e transita per ultimo." },
    ],
  },
];

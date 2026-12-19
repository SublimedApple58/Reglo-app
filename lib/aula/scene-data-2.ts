import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Argomento 2, «Segnali di pericolo»: solo dove il movimento spiega qualcosa
 * (piano 006, aggiunta 6). Le figure sono i segnali: «noi» è l'auto nera che
 * sale dal basso. Frasi dalla lezione (CdS art. 147 per il passaggio a
 * livello, Regolamento fig. II.384–386 e senso unico alternato per le
 * strettoie, circolazione rotatoria).
 */

/** Passaggio a livello: «noi» sale dal basso; ferma col muso prima della linea a y = 600. */
const LEVEL_CAR = "M560 900 L560 -140";
const LEVEL_STOP = 900 - 652;
const TRAIN = "M-480 446 L1480 446";

/** Strettoia simmetrica tra y = 380 e y = 620, una corsia sola al centro. */
const NARROW_UP = "M560 950 L560 700 C560 650 500 660 500 610 L500 390 C500 340 560 350 560 300 L560 -140";
const NARROW_DOWN = "M440 70 L440 300 C440 350 500 340 500 390 L500 610 C500 660 440 650 440 700 L440 1140";
const NARROW_STOP = 950 - 760;

/** Rotatoria: si entra dal basso, si gira in senso antiorario, si esce a sinistra. */
const ROUND = "M560 960 L560 790 Q560 700 595 664.5 A190 190 0 1 0 321.5 435 C280 440 250 440 200 440 L-140 440";

export const SCENES_2: SceneSpec[] = [
  {
    id: "008",
    question: "Quando si passa?",
    setup: "Passaggio a livello con barriere. A destra della strada c'è la luce rossa fissa che avverte della chiusura.",
    board: { kind: "level" },
    cars: [
      { id: "N", color: "black", tag: null, path: LEVEL_CAR },
      { id: "T", color: "black", kind: "train", tag: null, path: TRAIN },
    ],
    steps: [
      {
        car: "N",
        stopAt: LEVEL_STOP,
        state: { lights: true, barriers: true },
        text: "Si accende la luce rossa e le barriere si stanno chiudendo: non si impegna il passaggio a livello, ci si ferma.",
      },
      // Il treno si ferma appena oltre la strada: a scena ferma si vede (coda a x ≈ 690).
      { car: "T", stopAt: 1380, text: "Passa il treno. Con le barriere chiuse non si attraversa." },
      { car: "T", state: { barriers: false }, text: "Le barriere si stanno aprendo: anche adesso non si passa." },
      { car: "N", state: { lights: false }, text: "Barriere alzate e luce spenta: si attraversa, senza fermarsi sui binari." },
    ],
  },
  {
    id: "912",
    question: "Chi passa per primo?",
    setup: "Una strettoia (A) e poi il segnale tondo (B): senso unico alternato. Noi saliamo dal basso.",
    board: { kind: "narrow" },
    cars: [
      { id: "N", color: "black", tag: null, path: NARROW_UP },
      { id: "O", color: "red", tag: null, path: NARROW_DOWN },
    ],
    steps: [
      { car: "N", stopAt: NARROW_STOP, text: "La carreggiata si restringe: si modera la velocità e, se occorre, ci si arresta." },
      { car: "O", text: "Il cerchio con la freccia rossa dice di dare la precedenza ai veicoli dal senso opposto: passa prima chi viene di fronte." },
      { car: "N", text: "Poi passiamo noi." },
    ],
  },
  {
    id: "913",
    question: "Chi passa per primo?",
    setup: "Una strettoia (A) e poi il segnale quadrato blu (B): senso unico alternato. Noi saliamo dal basso.",
    board: { kind: "narrow" },
    cars: [
      { id: "N", color: "black", tag: null, path: NARROW_UP },
      { id: "O", color: "red", tag: null, path: NARROW_DOWN },
    ],
    steps: [
      { car: "N", stopAt: NARROW_STOP, text: "La carreggiata si restringe: si modera la velocità anche quando si ha la precedenza." },
      { car: "N", text: "Il quadrato blu con la freccia bianca dà il diritto di precedenza: passiamo per primi." },
      { car: "O", text: "Chi viene dal senso opposto aspetta e passa dopo." },
    ],
  },
  {
    id: "029",
    question: "In che senso si gira?",
    setup: "Circolazione rotatoria: le tre frecce in cerchio mostrano il senso in cui si gira nell'incrocio.",
    board: { kind: "round" },
    cars: [{ id: "N", color: "black", tag: null, path: ROUND }],
    steps: [{ car: "N", text: "Si circola nel senso indicato dalle frecce, fino all'uscita." }],
  },
];

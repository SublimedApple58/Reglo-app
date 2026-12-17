/**
 * REG-978 piano 006, aggiunta 6 — animazioni didattiche degli incroci.
 *
 * Ogni scena è legata a una figura del quiz (`r2Key` dell'immagine nella
 * lezione): se la lezione contiene la figura, la presentazione mostra
 * l'animazione. Copione e ordine vengono dal testo della lezione
 * (argomento 14) e seguono il CdS art. 145 c. 2 (precedenza a destra) e
 * art. 154 c. 3 (svolte). Ogni passo cita la frase della lezione.
 *
 * Geometria: incrocio a croce in un quadrato 1000×1000, guida a destra.
 * Corsie: chi scende dall'alto x=440, chi sale dal basso x=560, chi va a
 * sinistra (arriva da destra) y=440, chi va a destra (arriva da sinistra) y=560.
 */

export type SceneCar = {
  id: string;
  /** Tracciato SVG completo, dalla linea d'arresto fino fuori dal quadro. */
  path: string;
  kind?: "car" | "truck";
  /** Colore della macchinina nella figura del quiz: l'allievo collega subito le due. */
  color: SceneColor;
};

export type SceneColor = "red" | "blue" | "yellow" | "green" | "black";

export type SceneStep = {
  /** Uno o più veicoli che passano insieme (affiancati che non si tagliano la strada). */
  car: string | string[];
  /** Dove si ferma questo passo (lunghezza lungo il tracciato); assente = esce. */
  stopAt?: number;
  text: string;
};

export type Scene = {
  id: string;
  /** Domanda che resta sulla slide prima del primo passo. */
  question: string;
  /** Perché la scena è così (una riga, dalla lezione). */
  setup: string;
  cars: SceneCar[];
  steps: SceneStep[];
};

// Tracciati di base (dalla posizione d'attesa).
const FROM_N_RIGHT = "M440 300 L440 380 A60 60 0 0 1 380 440 L-120 440";
const FROM_N_LEFT = "M440 300 L440 380 A180 180 0 0 0 620 560 L1120 560";
const FROM_E_STRAIGHT = "M700 440 L-120 440";
const FROM_W_STRAIGHT = "M300 560 L1120 560";
const FROM_S_LEFT = "M560 700 L560 620 A180 180 0 0 0 380 440 L-120 440";
const FROM_S_STRAIGHT = "M560 700 L560 -120";
// Affiancati dal basso (figura 637): A a sinistra svolta a sinistra, C a destra va diritto.
const FROM_S_LEFT_INNER = "M530 700 L530 620 A180 180 0 0 0 350 440 L-120 440";
const FROM_S_STRAIGHT_OUTER = "M590 700 L590 -120";

/** Lunghezza dal via al centro della svolta a sinistra da nord (80 + metà arco). */
const N_LEFT_CENTER = 80 + (Math.PI * 180) / 4;

export const SCENES: Record<string, Scene> = {
  // Lezione «Incroci a quattro strade», figura 637: due affiancati passano insieme.
  "quiz/images/637.gif": {
    id: "637",
    question: "Chi passa per primo?",
    setup: "D e L vanno diritto. Dal basso, affiancati: A svolta a sinistra, C va diritto.",
    cars: [
      { id: "L", path: FROM_E_STRAIGHT, color: "black" },
      { id: "D", path: FROM_W_STRAIGHT, color: "blue" },
      { id: "A", path: FROM_S_LEFT_INNER, color: "green" },
      { id: "C", path: FROM_S_STRAIGHT_OUTER, color: "red" },
    ],
    steps: [
      { car: "L", text: "L ha la destra libera: passa per primo." },
      { car: ["A", "C"], text: "A e C hanno L alla loro destra: passano dopo L, insieme, perché sono affiancati e non si tagliano la strada." },
      { car: "D", text: "D ha A e C alla sua destra: è l'ultimo a passare." },
    ],
  },
  // Lezione «Incroci a quattro strade», figura 643.
  "quiz/images/643.gif": {
    id: "643",
    question: "Chi passa per primo?",
    setup: "H svolta a destra, D e L vanno diritto, B svolta a sinistra.",
    cars: [
      { id: "H", path: FROM_N_RIGHT, color: "red" },
      { id: "D", path: FROM_E_STRAIGHT, color: "blue" },
      { id: "B", path: FROM_S_LEFT, color: "green" },
      { id: "L", path: FROM_W_STRAIGHT, color: "yellow" },
    ],
    steps: [
      { car: "H", text: "H svolta a destra: passa per primo, senza aspettare D e B." },
      { car: "D", text: "D ha H alla sua destra: passa dopo H." },
      { car: "B", text: "B ha D alla sua destra: passa dopo D e prima di L." },
      { car: "L", text: "L ha B alla sua destra: passa per ultimo." },
    ],
  },
  // Lezione «Incroci a quattro strade», figura 617: nessuno ha la destra libera.
  "quiz/images/617.gif": {
    id: "617",
    question: "Nessuno ha la destra libera",
    setup: "R ha N alla sua destra, A ha R alla sua destra, N svolta a sinistra e ha A di fronte. Come si scioglie?",
    cars: [
      { id: "N", path: FROM_N_LEFT, color: "black" },
      { id: "R", path: FROM_E_STRAIGHT, color: "red" },
      { id: "A", path: FROM_S_STRAIGHT, color: "blue" },
    ],
    steps: [
      { car: "N", stopAt: N_LEFT_CENTER, text: "N entra per primo e si ferma al centro dell'incrocio." },
      { car: "R", text: "R attraversa e conclude per primo." },
      { car: "A", text: "Poi passa A." },
      { car: "N", text: "N completa la svolta a sinistra per ultimo." },
    ],
  },
};

/** I veicoli che si muovono in un passo. */
export const stepCars = (s: SceneStep): string[] => (Array.isArray(s.car) ? s.car : [s.car]);

export const sceneFor = (r2Key: string): Scene | null => SCENES[r2Key] ?? null;

/**
 * REG-978 piano 006, aggiunta 6 e fase 4 — animazioni didattiche.
 *
 * Ogni scena è legata a una figura del quiz (`r2Key` dell'immagine nella
 * lezione): se la lezione contiene la figura, la presentazione mostra
 * l'animazione. Copione e ordine vengono dal testo della lezione e dalla
 * didascalia della figura; ogni passo riprende una frase della lezione.
 * Le figure dubbie non hanno scena (elenco nel piano 006, fase 4).
 *
 * Incroci: la scena descrive i bracci e da dove a dove va ogni veicolo; i
 * tracciati si calcolano in `scene-geometry.ts`. Le altre scene (passaggio a
 * livello, strettoia, rotatoria) hanno tracciati scritti a mano.
 */

import { route, rails, emptyCorner, giveSigns, type Arm, type FigureSpot } from "@/lib/aula/scene-geometry";
import { SCENES_14 } from "@/lib/aula/scene-data-14";
import { SCENES_2 } from "@/lib/aula/scene-data-2";
import { SCENES_11 } from "@/lib/aula/scene-data-11";
import { SCENES_2_NEW } from "@/lib/aula/scene-data-2-road";
import { SCENES_1 } from "@/lib/aula/scene-data-1";
import { SCENES_3 } from "@/lib/aula/scene-data-3";
import { SCENES_4 } from "@/lib/aula/scene-data-4";
import { SCENES_5 } from "@/lib/aula/scene-data-5";
import { SCENES_6 } from "@/lib/aula/scene-data-6";
import { SCENES_7 } from "@/lib/aula/scene-data-7";
import { SCENES_8 } from "@/lib/aula/scene-data-8";
import { SCENES_9 } from "@/lib/aula/scene-data-9";
import { SCENES_10 } from "@/lib/aula/scene-data-10";
import { SCENES_12 } from "@/lib/aula/scene-data-12";
import { SCENES_13 } from "@/lib/aula/scene-data-13";
import { SCENES_15 } from "@/lib/aula/scene-data-15";
import { SCENES_16 } from "@/lib/aula/scene-data-16";
import { SCENES_17 } from "@/lib/aula/scene-data-17";
import { SCENES_PASS2 } from "@/lib/aula/scene-data-pass2";
import { SCENES_18, SCENES_18_REAR } from "@/lib/aula/scene-data-18";
import { SCENES_19 } from "@/lib/aula/scene-data-19";
import { SCENES_20 } from "@/lib/aula/scene-data-20";
import { SCENES_21 } from "@/lib/aula/scene-data-21";
import { SCENES_22 } from "@/lib/aula/scene-data-22";
import { SCENES_23 } from "@/lib/aula/scene-data-23";
import { SCENES_24 } from "@/lib/aula/scene-data-24";
import { SCENES_25 } from "@/lib/aula/scene-data-25";
import { SCENES_COVERS } from "@/lib/aula/scene-data-covers";

export type SceneColor = "red" | "blue" | "yellow" | "green" | "black" | "white";
export type VehicleKind = "car" | "truck" | "bus" | "tram" | "moto" | "train" | "ball" | "person";

/** Lunghezza e larghezza dei veicoli nel quadro 1000×1000. */
export const VEHICLE: Record<VehicleKind, { len: number; wid: number }> = {
  car: { len: 80, wid: 42 },
  truck: { len: 124, wid: 46 },
  bus: { len: 146, wid: 46 },
  tram: { len: 190, wid: 46 },
  moto: { len: 46, wid: 18 },
  train: { len: 420, wid: 50 },
  ball: { len: 38, wid: 38 },
  person: { len: 40, wid: 54 },
};

export type SceneCarSpec = {
  id: string;
  color: SceneColor;
  kind?: VehicleKind;
  /** Lettera sul veicolo; null = nessuna (es. «noi» nelle scene dei segnali). */
  tag?: string | null;
  /** Incroci: braccio di arrivo e di uscita (gradi, come in `Arm.at`). */
  from?: number;
  to?: number;
  /** Corsia (distanza dall'asse), per i veicoli affiancati o il tram sui binari. */
  lane?: number;
  laneOut?: number;
  /** Dove si ferma «al centro», in frazione della curva (default a metà): lascia passare chi attraversa. */
  waitAt?: number;
  /** Tracciato scritto a mano (scene che non sono incroci). */
  path?: string;
};

/** Fari di un veicolo (argomento 18): il fascio davanti, corto o lungo. */
export type SceneBeam = "off" | "low" | "high";
/** Indicatori di direzione di un veicolo (argomento 18): da un lato o tutti e quattro. */
export type SceneBlink = "off" | "left" | "right" | "hazard";

/** Etichetta a pillola delle tavole disegnate: compare dal passo `step`. */
export type SceneLabel = { text: string; at: [number, number]; step: number };

export type SceneState = {
  /** Passaggio a livello: luce rossa accesa. */
  lights?: boolean;
  /** Passaggio a livello: barriere abbassate. */
  barriers?: boolean;
  /** Fari accesi per veicolo (id → fascio); i veicoli non nominati restano come prima. */
  beams?: Record<string, SceneBeam>;
  /** Frecce per veicolo (id → lato); i veicoli non nominati restano come prima. */
  blink?: Record<string, SceneBlink>;
  /** Vista posteriore (argomento 18): luci di posizione, catadiottri illuminati, luce della targa. */
  tail?: boolean;
  reflect?: boolean;
  plate?: boolean;
  /**
   * Parti accese o messe (tavole `seat` e `rider`, argomento 19): cintura,
   * poggiatesta, airbag, casco, giacca… Si fondono passo dopo passo.
   */
  on?: Record<string, boolean>;
  /**
   * Il tempo sulla pianta (argomento 21): pioggia, nebbia (fitta lontano, rada
   * vicino a noi che stiamo in basso) o neve. Gli strati restano montati e
   * passano dall'uno all'altro in dissolvenza.
   */
  weather?: SceneWeather;
  /**
   * Fumo dallo scarico per veicolo (argomento 24): chiaro, scuro (motore che
   * inquina di più) o spento. Si fonde per veicolo come le frecce.
   */
  smoke?: Record<string, SceneSmoke>;
};

export type SceneSmoke = "off" | "light" | "dark";

export type SceneWeather = "clear" | "rain" | "fog" | "snow";

export type SceneStep = {
  /** Uno o più veicoli che passano insieme; nessuno = cambia solo lo stato (barriere, luci). */
  car?: string | string[];
  /**
   * Dove si ferma: lunghezza lungo il tracciato, «center» (al centro dell'incrocio), «stop» (alla linea d'arresto).
   * Con più veicoli a velocità diverse: una lunghezza per veicolo (chi non c'è va fino in fondo).
   */
  stopAt?: number | "center" | "stop" | Record<string, number>;
  /** Lo stato della scena da questo passo in poi. */
  state?: SceneState;
  text: string;
};

/** Segnale a bordo strada (scene dei segnali): triangolo, croce o pannello distanziometrico. */
export type RoadSignIcon = "dosso" | "deformata" | "pl-senza" | "croce" | "bars3" | "bars2" | "bars1" | "sorpasso" | "obbligo-destra" | "obbligo-sinistra" | "sua-dare" | "sua-precedenza" | "semaforo-rosso" | "semaforo-giallo" | "semaforo-verde" | "preavviso-t" | "corsia-chiusa" | "cono" | "barriera" | "sosta-inizio" | "sosta-fine" | "triangolo" | "senso-vietato" | "limite-50" | "fine-limite-50" | "direzione-destra";
export type RoadSign = {
  /** Altezza del segnale nel quadro (0 in alto, 1000 in basso). */
  y: number;
  icon: RoadSignIcon;
  /** Pannello integrativo sotto il segnale («Estesa 380 m»). */
  panel?: string;
};
/** Misura che compare accanto alla strada da un certo passo in poi («150 m»). */
export type RoadMeasure = { from: number; to: number; label: string; step: number };

/**
 * Pianta della strada vista dall'alto (piano 008, fase 5): forme disegnate a
 * mano e zone che si accendono una per passo, con l'etichetta accanto
 * (carreggiata, corsia, banchina…). Serve agli argomenti che spiegano le parti
 * della strada e la segnaletica a terra.
 */
export type PlanTone = "road" | "walk" | "island" | "verge" | "dash" | "line" | "curb" | "zebra" | "rails" | "stop" | "puddle" | "ice";
export type PlanShape = { d: string; tone: PlanTone; /** spessore del tratto (line, dash, zebra) */ w?: number };
/** Segnale sulla pianta: compare dal passo `step` (se c'è). */
export type PlanSign = { at: [number, number]; icon: RoadSignIcon; step?: number; until?: number };
export type PlanZone = {
  /** Area che si accende. */
  d: string;
  label: string;
  /** Centro dell'etichetta. */
  at: [number, number];
  /** Passo da cui compare (1 = primo «Avanti»). */
  step: number;
  /** Passo da cui sparisce (zone che si sovrappongono). */
  until?: number;
};

export type Board =
  | { kind: "junction"; arms: Arm[]; min?: number }
  | { kind: "plan"; shapes: PlanShape[]; zones: PlanZone[]; signs?: PlanSign[]; corner?: FigureSpot }
  | { kind: "level" }
  | { kind: "narrow" }
  | { kind: "round" }
  /**
   * L'auto vista da dietro (argomento 18): luci di posizione, catadiottri e
   * luce della targa si accendono con lo stato; `labels` è il nome accanto,
   * dal passo indicato.
   */
  | { kind: "rear"; labels: SceneLabel[] }
  /**
   * Il posto di guida visto di fianco (argomento 19): sedile, poggiatesta,
   * cintura e airbag (`on.belt`, `on.headrest`, `on.airbag`). Con `child` è il
   * sedile del passeggero col seggiolino rivolto all'indietro e l'airbag
   * frontale (`on.airbagRisk`: l'airbag attivo che lo colpirebbe; `on.airbagOff`).
   */
  | { kind: "seat"; child?: boolean; labels: SceneLabel[] }
  /** Il motociclista visto di fronte (argomento 19): `on.helmet`, `on.jacket`, `on.gloves`, `on.boots`. */
  | { kind: "rider"; labels: SceneLabel[] }
  /** Il ferito disteso visto di lato (argomento 22, primo soccorso): `on` = legsUp, blanket, seated, wound, gauze, press, check, breath. */
  | { kind: "patient"; labels: SceneLabel[] }
  /**
   * Ruota e sospensione viste di lato (argomento 25): dopo una buca la
   * carrozzeria si assesta subito (`on.good`) o continua a oscillare
   * (`on.worn`, ammortizzatori scarichi).
   */
  | { kind: "suspension"; labels: SceneLabel[] }
  /**
   * La patente vista di fronte (argomento 20), oppure i documenti del veicolo
   * (`view: "documents"`). Stato `on`: `cat:<categoria>` evidenzia la
   * categoria, `points` il contatore dei punti, `expiry` il calendario della
   * scadenza, `stamp` il timbro (`stamp`), `trailer` l'auto col rimorchio;
   * nei documenti `registration`, `insurance`, `licence`, `plate`.
   */
  | {
      kind: "licence";
      view?: "card" | "documents";
      points?: number;
      years?: number;
      stamp?: string;
      labels: SceneLabel[];
    }
  /**
   * Il tachimetro e i cartelli dei limiti (argomento 11): `on.needle` porta la
   * lancetta a `value`, `on["sign:<n>"]` mostra il cartello del limite n.
   */
  | { kind: "speedo"; value?: number; signs: number[]; labels: SceneLabel[] }
  /** Strada urbana diritta, con i marciapiedi (argomento 11). */
  | { kind: "street" }
  /**
   * Strada extraurbana diritta con i segnali a bordo (piano 008, fase 4):
   * dossi, tratto dissestato, binari senza barriere, misure che compaiono.
   */
  | {
      kind: "road";
      signs: RoadSign[];
      /** Dossi: altezza della fascia. */
      bumps?: number[];
      /** Tratto dissestato: da y a y. */
      rough?: [number, number];
      /** Binari senza barriere: altezza del centro dei binari. */
      rails?: number;
      /** Striscia di arresto per chi sale. */
      stopLine?: number;
      measures?: RoadMeasure[];
    };

export type SceneSpec = {
  id: string;
  /** Domanda che resta sulla slide prima del primo passo. */
  question: string;
  /** La situazione in una riga (dalla didascalia della figura). */
  setup: string;
  board: Board;
  cars: SceneCarSpec[];
  /** Stato prima del primo passo (es. fari già accesi). */
  initial?: SceneState;
  steps: SceneStep[];
  /**
   * Scena legata a un paragrafo invece che a una figura (argomento 11): compare
   * dopo la slide con questa frase della lezione. Se il testo cambia e la frase
   * non c'è più, la scena non compare.
   */
  anchor?: { chapter: number; text: string };
  /**
   * Scena fatta solo per la miniatura di un tema (nessuna slide la usa): la
   * chiave è comunque `scena:<id>`.
   */
  coverOnly?: boolean;
  /** Passo da mostrare fermo come miniatura del tema (di base: l'ultimo, o il penultimo se i veicoli escono). */
  cover?: number;
  /** Inquadratura della miniatura (viewBox SVG «x y w h»), per stringere sul dettaglio che conta. */
  coverView?: string;
  /** La scena finisce con i veicoli fermi (es. l'auto che si ferma nella piazzola): l'ultimo movimento può avere `stopAt`. */
  endStopped?: boolean;
};

/** Veicolo pronto da disegnare: tracciato e punti notevoli calcolati. */
export type SceneCar = SceneCarSpec & {
  kind: VehicleKind;
  path: string;
  /** Lunghezza al centro della curva (per «center»). */
  center?: number;
  /** Lunghezza alla linea d'arresto (per «stop»). */
  stopLine?: number;
  /** Binari del tram, da fuori quadro a fuori quadro. */
  rails?: string;
};

export type Scene = Omit<SceneSpec, "cars"> & {
  cars: SceneCar[];
  /** Angolo (o lato) vuoto del quadro dove sta la figura del quiz. */
  corner: FigureSpot;
};

/** Calcola i tracciati di una scena. */
export function buildScene(spec: SceneSpec): Scene {
  const board = spec.board;
  const cars: SceneCar[] = spec.cars.map((c) => {
    const kind = c.kind ?? "car";
    if (c.path) return { ...c, kind, path: c.path };
    if (board.kind !== "junction" || c.from === undefined || c.to === undefined) {
      throw new Error(`SCENE_CAR_WITHOUT_PATH ${spec.id}/${c.id}`);
    }
    const input = {
      arms: board.arms,
      from: c.from,
      to: c.to,
      lane: c.lane,
      laneOut: c.laneOut,
      waitAt: c.waitAt,
      halfLen: VEHICLE[kind].len / 2,
      min: board.min,
    };
    const r = route(input);
    return {
      ...c,
      kind,
      path: r.d,
      center: r.center,
      stopLine: r.stopLine,
      ...(kind === "tram" ? { rails: rails(input) } : {}),
    };
  });
  return {
    ...spec,
    cars,
    corner:
      board.kind === "junction"
        ? // La figura non copre i segnali «Dare precedenza» (piano 009, fase 3).
          emptyCorner(board.arms, giveSigns(board.arms, board.min).map((g) => g.pt))
        : board.kind === "round"
          ? "br"
          : board.kind === "road" || board.kind === "rear" || board.kind === "seat" || board.kind === "rider" || board.kind === "patient" || board.kind === "suspension" || board.kind === "licence" || board.kind === "speedo"
            ? "tl"
            : board.kind === "plan"
              ? (board.corner ?? "tl")
              : "tr",
  };
}

const ALL: SceneSpec[] = [...SCENES_14, ...SCENES_2, ...SCENES_11, ...SCENES_2_NEW, ...SCENES_1, ...SCENES_3, ...SCENES_4, ...SCENES_5, ...SCENES_6, ...SCENES_7, ...SCENES_8, ...SCENES_9, ...SCENES_10, ...SCENES_12, ...SCENES_13, ...SCENES_15, ...SCENES_16, ...SCENES_17, ...SCENES_PASS2, ...SCENES_18, ...SCENES_18_REAR, ...SCENES_19, ...SCENES_20, ...SCENES_21, ...SCENES_22, ...SCENES_23, ...SCENES_24, ...SCENES_25, ...SCENES_COVERS];
/** Chiave della scena: la figura del quiz, o `scena:<id>` per quelle legate a un paragrafo. */
export const sceneKey = (s: SceneSpec) => (s.anchor || s.coverOnly ? `scena:${s.id}` : `quiz/images/${s.id}.gif`);
const BY_KEY: Record<string, SceneSpec> = Object.fromEntries(ALL.map((s) => [sceneKey(s), s]));

/** Testo confrontabile: minuscole, apostrofi e spazi uniformi. */
const norm = (s: string) => s.toLowerCase().replace(/[’`´]/g, "'").replace(/\s+/g, " ").trim();

/** Le scene legate a un paragrafo che compaiono dopo questi testi della lezione. */
export function sceneKeysForText(chapter: number, texts: string[]): string[] {
  const all = norm(texts.join(" "));
  return ALL.filter((s) => s.anchor?.chapter === chapter && all.includes(norm(s.anchor.text))).map(sceneKey);
}
const built = new Map<string, Scene>();

/** I veicoli che si muovono in un passo. */
export const stepCars = (s: SceneStep): string[] => (s.car === undefined ? [] : Array.isArray(s.car) ? s.car : [s.car]);

/** La scena della figura del quiz, se c'è. */
export function sceneFor(r2Key: string): Scene | null {
  const spec = BY_KEY[r2Key];
  if (!spec) return null;
  let s = built.get(r2Key);
  if (!s) {
    s = buildScene(spec);
    built.set(r2Key, s);
  }
  return s;
}

/**
 * Il passo che fa da miniatura: quello scelto dalla scena, altrimenti l'ultimo;
 * con dei veicoli il penultimo, perché all'ultimo di solito escono dal quadro.
 */
export function coverStep(scene: Scene): number {
  if (scene.cover !== undefined) return Math.min(Math.max(0, scene.cover), scene.steps.length);
  return scene.cars.length ? Math.max(1, scene.steps.length - 1) : scene.steps.length;
}

/** Tutte le scene (per i test e le catture). */
export const allSceneSpecs = (): SceneSpec[] => ALL;

/** Lo stato della scena dopo `step` passi. */
export function stateAt(scene: Scene, step: number): SceneState {
  const out: SceneState = { lights: false, barriers: false };
  // Stato iniziale (passo 0) poi i passi in ordine: fari e frecce si fondono per veicolo.
  for (const st of [scene.initial, ...scene.steps.slice(0, step).map((s) => s.state)]) {
    if (!st) continue;
    const { beams, blink, on, smoke, ...rest } = st;
    Object.assign(out, rest);
    if (on) out.on = { ...(out.on ?? {}), ...on };
    if (beams) out.beams = { ...(out.beams ?? {}), ...beams };
    if (blink) out.blink = { ...(out.blink ?? {}), ...blink };
    if (smoke) out.smoke = { ...(out.smoke ?? {}), ...smoke };
  }
  return out;
}

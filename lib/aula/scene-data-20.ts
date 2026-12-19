import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 7 — scene dell'argomento 20 «Patenti di guida, punti e
 * documenti» (tavola `licence`). Servono alle slide di Aula e, ferme, da
 * miniature dei temi (`lib/aula/topic-covers.ts`), che nel banco non hanno
 * figure. Le frasi riprendono le lezioni di studio (CdS artt. 115, 116, 126,
 * 126-bis, 180, 216, 218).
 */
const cat = (...c: string[]) => Object.fromEntries(c.map((k) => [`cat:${k}`, true]));

export const SCENES_20: SceneSpec[] = [
  {
    id: "20-documenti",
    coverOnly: true,
    coverView: "60 80 880 880",
    question: "Cosa porti con te quando guidi?",
    setup: "I documenti del veicolo e del conducente.",
    board: {
      kind: "licence",
      view: "documents",
      labels: [
        { text: "Carta di circolazione", at: [290, 110], step: 1 },
        { text: "Assicurazione", at: [710, 110], step: 2 },
        { text: "Patente", at: [665, 720], step: 3 },
        { text: "Targa", at: [500, 900], step: 4 },
      ],
    },
    cars: [],
    // Il quadro fermo mostra i documenti accesi (QA 19/12): i passi aggiungono i nomi uno alla volta.
    initial: { on: { registration: true, insurance: true, licence: true, plate: true } },
    steps: [
      { state: { on: { registration: true } }, text: "La carta di circolazione del veicolo." },
      { state: { on: { insurance: true } }, text: "Il certificato di assicurazione obbligatoria." },
      { state: { on: { licence: true } }, text: "La patente valida per quel veicolo." },
      { state: { on: { plate: true } }, text: "La targa identifica il veicolo." },
    ],
  },
  {
    id: "20-patente-am-a1",
    coverOnly: true,
    coverView: "150 450 420 420",
    question: "Quale patente per il ciclomotore?",
    setup: "Le categorie in fondo alla patente.",
    board: { kind: "licence", labels: [] },
    cars: [],
    steps: [
      { state: { on: cat("AM") }, text: "AM: ciclomotori e quadricicli leggeri, da 14 anni." },
      { state: { on: cat("A1") }, text: "A1: moto leggere, da 16 anni." },
    ],
  },
  {
    id: "20-patente-a2-a",
    coverOnly: true,
    coverView: "290 450 420 420",
    question: "Quale patente per la moto?",
    setup: "Le categorie in fondo alla patente.",
    board: { kind: "licence", labels: [] },
    cars: [],
    steps: [
      { state: { on: cat("A2") }, text: "A2: moto fino a 35 kW, da 18 anni." },
      { state: { on: cat("A") }, text: "A: tutte le moto, da 24 anni, o da 20 con la A2 da due anni." },
    ],
  },
  {
    id: "20-patente-b",
    coverOnly: true,
    coverView: "470 450 420 420",
    question: "Quale patente per l'auto?",
    setup: "Le categorie in fondo alla patente.",
    board: { kind: "licence", labels: [] },
    cars: [],
    steps: [
      { state: { on: cat("B1") }, text: "B1: quadricicli, da 16 anni." },
      { state: { on: cat("B") }, text: "B: autoveicoli fino a 3.500 kg e otto posti oltre il conducente, da 18 anni." },
    ],
  },
  {
    id: "20-patente-be",
    coverOnly: true,
    coverView: "430 60 560 720",
    question: "E se attacchi un rimorchio?",
    setup: "La patente e l'auto col rimorchio.",
    board: { kind: "licence", labels: [] },
    cars: [],
    steps: [
      // CdS art. 116 c. 3 lett. f n. 1 e lett. g; il numero 96 dalle domande 20010-20011.
      { state: { on: cat("B") }, text: "Con la B attacchi un rimorchio fino a 750 kg." },
      { state: { on: { trailer: true } }, text: "Rimorchio più pesante: basta la B se l'insieme resta entro 3.500 kg; fino a 4.250 kg servono la prova e il codice 96." },
      { state: { on: cat("BE") }, text: "Per complessi più pesanti serve la BE: motrice B con un rimorchio fino a 3.500 kg." },
    ],
  },
  {
    id: "20-punti",
    coverOnly: true,
    coverView: "540 50 480 480",
    question: "Quanti punti ha la patente?",
    setup: "La patente e il suo punteggio.",
    board: { kind: "licence", points: 20, labels: [] },
    cars: [],
    steps: [{ state: { on: { points: true } }, text: "All'inizio la patente ha 20 punti." }],
  },
  {
    // Accanto al testo della slide «Due anni senza violazioni» (QA 19/12): la
    // patente intera col punteggio, non l'inquadratura stretta della miniatura.
    id: "20-punti-slide",
    coverOnly: true,
    coverView: "100 60 860 860",
    question: "Quanti punti ha la patente?",
    setup: "La patente e il suo punteggio.",
    board: { kind: "licence", points: 20, labels: [] },
    cars: [],
    steps: [{ state: { on: { points: true } }, text: "All'inizio la patente ha 20 punti." }],
  },
  {
    id: "20-scadenza",
    coverOnly: true,
    coverView: "560 70 440 440",
    question: "Quanto vale la patente B?",
    setup: "La patente e la sua scadenza.",
    board: { kind: "licence", years: 10, labels: [] },
    cars: [],
    steps: [{ state: { on: { expiry: true } }, text: "Dieci anni; cinque se hai superato i 50, tre oltre i 70." }],
  },
  {
    id: "20-ritiro",
    coverOnly: true,
    coverView: "110 125 780 780",
    question: "Quando la patente viene ritirata?",
    setup: "La patente ritirata sul posto.",
    board: { kind: "licence", stamp: "RITIRATA", labels: [] },
    cars: [],
    steps: [{ state: { on: { stamp: true } }, text: "Gli agenti la ritirano sul posto." }],
  },
  {
    id: "20-sospensione",
    coverOnly: true,
    coverView: "110 125 780 780",
    question: "Sospesa o revocata?",
    setup: "La patente sospesa.",
    board: { kind: "licence", stamp: "SOSPESA", labels: [] },
    cars: [],
    steps: [{ state: { on: { stamp: true } }, text: "Sospesa: per un periodo non puoi guidare." }],
  },
];

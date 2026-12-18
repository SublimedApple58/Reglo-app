import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 7 — scene dell'argomento 19 «Cinture, casco e dispositivi
 * di sicurezza». Tavole disegnate (non piante): il posto in auto visto di
 * fianco (`seat`) e il motociclista visto di fronte (`rider`). Le parti si
 * attivano un passo alla volta (`on`). Le frasi riprendono le lezioni di
 * studio dei temi (CdS art. 172; programma d'esame per gli indumenti).
 */
export const SCENES_19: SceneSpec[] = [
  {
    id: "19-posto-di-guida",
    coverView: "120 140 780 780",
    anchor: { chapter: 19, text: "lavorano insieme. La cintura ti tiene al sedile" },
    question: "Cosa ti protegge in auto?",
    setup: "Il posto di guida visto di fianco.",
    board: {
      kind: "seat",
      labels: [
        { text: "Cintura", at: [470, 700], step: 1 },
        { text: "Poggiatesta", at: [200, 120], step: 2 },
        { text: "Airbag", at: [600, 230], step: 3 },
      ],
    },
    cars: [],
    steps: [
      { state: { on: { belt: true } }, text: "La cintura ti tiene attaccato al sedile." },
      { state: { on: { headrest: true } }, text: "Il poggiatesta, all'altezza della testa, ferma la testa nel colpo di frusta." },
      { state: { on: { airbag: true } }, text: "Nell'urto l'airbag si gonfia da solo: lavora insieme alla cintura." },
    ],
  },
  {
    id: "19-seggiolino",
    coverView: "290 300 660 560",
    anchor: { chapter: 19, text: "con lo schienale verso il parabrezza" },
    question: "Seggiolino rivolto all'indietro, davanti?",
    setup: "Il sedile del passeggero, col seggiolino rivolto all'indietro.",
    board: {
      kind: "seat",
      child: true,
      labels: [
        { text: "Seggiolino rivolto all'indietro", at: [400, 200], step: 1 },
        { text: "Airbag frontale", at: [760, 300], step: 2 },
        { text: "Airbag disattivato", at: [780, 680], step: 3 },
      ],
    },
    cars: [],
    steps: [
      { state: { on: { childSeat: true } }, text: "Lo schienale del seggiolino è verso il parabrezza." },
      { state: { on: { airbagRisk: true } }, text: "Se l'airbag frontale si gonfiasse, colpirebbe il seggiolino." },
      { state: { on: { airbagOff: true } }, text: "Davanti si può, solo con l'airbag disattivato. Altrimenti, dietro." },
    ],
  },
  {
    id: "19-motociclista",
    coverView: "230 80 540 860",
    anchor: { chapter: 19, text: "stivali, guanti e giacca fatti apposta" },
    question: "Come ti vesti per andare in moto?",
    setup: "Il motociclista visto di fronte.",
    board: {
      kind: "rider",
      labels: [
        { text: "Casco", at: [230, 200], step: 1 },
        { text: "Giacca", at: [800, 330], step: 2 },
        { text: "Guanti", at: [200, 640], step: 3 },
        { text: "Stivali", at: [800, 840], step: 4 },
      ],
    },
    cars: [],
    steps: [
      { state: { on: { helmet: true } }, text: "Casco omologato, allacciato." },
      { state: { on: { jacket: true } }, text: "Giacca con protezioni rigide su spalle e gomiti." },
      { state: { on: { gloves: true } }, text: "Guanti: il dorso contro gli urti, il palmo contro l'asfalto." },
      { state: { on: { boots: true } }, text: "Stivali da moto, senza stringhe." },
    ],
  },
];

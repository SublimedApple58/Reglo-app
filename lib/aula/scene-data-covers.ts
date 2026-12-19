import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Scene fatte solo per le miniature dei temi che non hanno né una figura del
 * banco né una scena di Aula (`lib/aula/topic-covers.ts`). Nessuna slide le
 * usa: il testo dei passi serve solo se un giorno ci finiscono.
 */
export const SCENES_COVERS: SceneSpec[] = [
  {
    id: "11-cover-tachimetro",
    coverView: "50 210 620 620",
    coverOnly: true,
    question: "Quanto vai?",
    setup: "Il tachimetro.",
    board: { kind: "speedo", value: 50, signs: [], labels: [] },
    cars: [],
    steps: [{ state: { on: { needle: true } }, text: "La velocità la regoli tu, secondo la strada e il traffico." }],
  },
  {
    id: "11-cover-limiti",
    coverView: "60 300 880 400",
    coverOnly: true,
    question: "Che limite c'è?",
    setup: "I limiti di velocità.",
    board: { kind: "speedo", signs: [50, 90, 130], labels: [] },
    cars: [],
    steps: [{ state: { on: { "sign:50": true, "sign:90": true, "sign:130": true } }, text: "Il limite cambia con la strada." }],
  },
  {
    id: "11-cover-neopatentati",
    coverView: "60 200 900 640",
    coverOnly: true,
    question: "E chi ha la patente da poco?",
    setup: "Il tachimetro e i limiti per i neopatentati.",
    board: { kind: "speedo", value: 90, signs: [100, 90], labels: [] },
    cars: [],
    steps: [{ state: { on: { needle: true, "sign:100": true, "sign:90": true } }, text: "Nei primi tre anni limiti più bassi." }],
  },
  {
    id: "19-casco",
    coverView: "360 80 280 280",
    coverOnly: true,
    question: "Il casco",
    setup: "Il motociclista col casco.",
    board: { kind: "rider", labels: [] },
    cars: [],
    steps: [{ state: { on: { helmet: true } }, text: "Casco omologato, allacciato." }],
  },
];

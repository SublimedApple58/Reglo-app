import type { SceneSpec } from "@/lib/aula/scenes";

/**
 * Piano 008, fase 5 — scena dell'argomento 5 «Segnali di precedenza» per la
 * lezione in aula: la strettoia a senso unico alternato (Regolamento art. 110 e
 * 114). Noi (auto bianca) abbiamo «dare precedenza nei sensi unici alternati»
 * (quiz 045) e aspettiamo; la rossa di fronte ha «diritto di precedenza nei
 * sensi unici alternati» (quiz 053) e passa per prima. Segnali disegnati come
 * le figure; la strettoia accesa è lime, mai blu.
 */

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0} H${x1} V${y1} H${x0} Z`;

export const SCENES_5: SceneSpec[] = [
  {
    id: "05-strettoia",
    anchor: { chapter: 5, text: "dare la precedenza alla corrente di traffico proveniente in senso inverso" },
    question: "Chi passa per primo?",
    setup: "Strettoia: ci passa una sola fila. Noi saliamo, la rossa scende.",
    board: {
      kind: "plan",
      corner: "tl",
      shapes: [
        { d: rect(300, 0, 700, 1000), tone: "road" },
        { d: "M300 330 L400 400 V600 L300 670 Z", tone: "verge" },
        { d: "M700 330 L600 400 V600 L700 670 Z", tone: "verge" },
        { d: "M306 0 V334 M694 0 V334 M306 666 V1000 M694 666 V1000", tone: "line", w: 5 },
        { d: "M500 0 V320 M500 680 V1000", tone: "dash" },
      ],
      zones: [{ d: rect(400, 400, 600, 600), label: "Strettoia", at: [820, 500], step: 1 }],
      signs: [
        { at: [780, 800], icon: "sua-dare" },
        { at: [220, 200], icon: "sua-precedenza" },
      ],
    },
    cars: [
      {
        id: "N",
        color: "white",
        tag: null,
        path: "M625 1060 L625 700 C625 650 500 650 500 590 L500 410 C500 350 625 350 625 300 L625 -140",
      },
      {
        id: "O",
        color: "red",
        tag: null,
        path: "M375 -60 L375 300 C375 350 500 350 500 410 L500 590 C500 650 375 650 375 700 L375 1140",
      },
    ],
    steps: [
      { car: "N", stopAt: 260, text: "Il tuo segnale: chi arriva di fronte passa per primo." },
      { car: "O", text: "La rossa ha il segnale blu: ha la precedenza e passa." },
      { car: "N", text: "Strettoia libera: ora passi tu." },
    ],
  },
];

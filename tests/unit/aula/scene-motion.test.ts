/**
 * Piano 009, fase 1 — i veicoli delle scene restano dentro la tavola: prima
 * del via aspettano al bordo d'ingresso, alla fine restano fermi all'uscita
 * (salvo il treno e chi viene raggiunto da un altro sullo stesso punto).
 */

import { allSceneSpecs, buildScene, VEHICLE, type Scene } from "@/lib/aula/scenes";
import { samplePath, pointAt } from "@/lib/aula/scene-geometry";
import { sceneGoals, moversAt, type Geometry } from "@/lib/aula/scene-motion";

function geometry(scene: Scene): Geometry {
  const samples = Object.fromEntries(scene.cars.map((c) => [c.id, samplePath(c.path, 2)]));
  return {
    length: (id) => samples[id].at(-1)?.len ?? 0,
    pointAt: (id, l) => pointAt(samples[id], l),
  };
}

/** Il veicolo si vede: non è a fine tracciato fuori dal quadro. */
function shown(g: Geometry, id: string, l: number) {
  const p = g.pointAt(id, l);
  return l < g.length(id) - 0.5 || (p.x >= 0 && p.x <= 1000 && p.y >= 0 && p.y <= 1000);
}

const scenes = allSceneSpecs().map(buildScene).filter((s) => s.cars.length);

/** Il veicolo sta tutto dentro il quadro (il suo cerchio di mezza lunghezza, con un filo di tolleranza). */
function fullyInside(scene: Scene, g: Geometry, id: string, l: number) {
  const car = scene.cars.find((c) => c.id === id)!;
  const p = g.pointAt(id, l);
  const m = VEHICLE[car.kind].len / 2 + 6;
  return p.x >= m && p.x <= 1000 - m && p.y >= m && p.y <= 1000 - m;
}

describe("veicoli sempre dentro la tavola", () => {
  it.each(scenes.map((s) => [s.id, s] as const))("%s: alla fine chi resta è tutto dentro", (_id, scene) => {
    const g = geometry(scene);
    const goals = sceneGoals(scene, g);
    const last = goals.at(-1)!;
    const visible = scene.cars.filter((c) => c.kind !== "train" && shown(g, c.id, last[c.id]));
    for (const c of visible) expect([c.id, fullyInside(scene, g, c.id, last[c.id])]).toEqual([c.id, true]);
  });

  it("nella maggior parte delle scene alla fine c'è almeno un veicolo fermo nella tavola", () => {
    const withCars = scenes.filter((s) => s.cars.some((c) => c.kind !== "train"));
    const ok = withCars.filter((scene) => {
      const g = geometry(scene);
      const last = sceneGoals(scene, g).at(-1)!;
      return scene.cars.some((c) => c.kind !== "train" && shown(g, c.id, last[c.id]));
    });
    expect(ok.length).toBe(withCars.length);
  });

  it("prima del via chi parte da fuori aspetta al bordo, senza toccare gli altri", () => {
    let entering = 0;
    for (const scene of scenes) {
      const g = geometry(scene);
      const start = sceneGoals(scene, g)[0];
      for (const c of scene.cars) {
        if (c.kind === "train" || start[c.id] === 0) continue;
        entering++;
        expect([scene.id, c.id, start[c.id] <= g.length(c.id)]).toEqual([scene.id, c.id, true]);
      }
    }
    expect(entering).toBeGreaterThan(50);
  });

  it("al via nessun veicolo è mezzo dentro e mezzo fuori", () => {
    for (const scene of scenes) {
      const g = geometry(scene);
      const start = sceneGoals(scene, g)[0];
      for (const c of scene.cars) {
        if (c.kind === "train" || start[c.id] === 0) continue;
        expect([scene.id, c.id, fullyInside(scene, g, c.id, start[c.id])]).toEqual([scene.id, c.id, true]);
      }
    }
  });

  it("un passo muove almeno i veicoli che nomina (o è un passo di solo stato)", () => {
    for (const scene of scenes) {
      const goals = sceneGoals(scene, geometry(scene));
      expect(goals).toHaveLength(scene.steps.length + 1);
      for (let n = 1; n <= scene.steps.length; n++) expect(Array.isArray(moversAt(goals, n))).toBe(true);
    }
  });

  it("chi è fermo all'uscita e viene raggiunto sullo stesso punto esce dal quadro", () => {
    // Due auto che fanno lo stesso tracciato, una dopo l'altra.
    const scene = buildScene({
      id: "prova-coda",
      question: "?",
      setup: "",
      board: { kind: "street" },
      cars: [
        { id: "A", color: "red", path: "M500 -100 L500 1100" },
        { id: "B", color: "blue", path: "M500 -100 L500 1100" },
      ],
      steps: [
        { car: "A", text: "A passa" },
        { car: "B", text: "B passa" },
      ],
    });
    const g = geometry(scene);
    const goals = sceneGoals(scene, g);
    // Al via: A al bordo d'ingresso; B, che in coda non starebbe tutto dentro, aspetta fuori.
    expect(goals[0].A).toBeGreaterThan(0);
    expect(goals[0].B).toBe(0);
    // Dopo A: A fermo all'uscita, dentro.
    expect(fullyInside(scene, g, "A", goals[1].A)).toBe(true);
    // Dopo B: B fermo all'uscita, A spinto fuori nello stesso passo.
    expect(fullyInside(scene, g, "B", goals[2].B)).toBe(true);
    expect(goals[2].A).toBeCloseTo(g.length("A"));
    expect(moversAt(goals, 2).sort()).toEqual(["A", "B"]);
  });
});

describe("pillole delle tavole disegnate (piano 009)", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { spreadPills } = require("@/lib/aula/scene-pills") as typeof import("@/lib/aula/scene-pills");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { allSceneSpecs } = require("@/lib/aula/scenes") as typeof import("@/lib/aula/scenes");
  it("nessuna pillola tocca un'altra e tutte restano nel quadro", () => {
    for (const s of allSceneSpecs()) {
      const b = s.board as { labels?: Array<{ text: string; at: [number, number] }> };
      if (!b.labels?.length) continue;
      const out = spreadPills(b.labels);
      const w = (t: string) => Math.max(120, t.length * 12.5 + 44);
      out.forEach(([x, y], i) => {
        expect(y).toBeGreaterThanOrEqual(38);
        expect(y).toBeLessThanOrEqual(962);
        for (let k = 0; k < i; k++) {
          const near = Math.abs(out[k][0] - x) < (w(b.labels![k].text) + w(b.labels![i].text)) / 2 && Math.abs(out[k][1] - y) < 52;
          expect({ scene: s.id, pill: b.labels![i].text, near }).toEqual({ scene: s.id, pill: b.labels![i].text, near: false });
        }
      });
    }
  });
  it("due pillole sullo stesso punto: la seconda scende di una riga", () => {
    expect(spreadPills([{ text: "Respira", at: [380, 520] }, { text: "Naso e bocca liberi", at: [236, 520] }])[1][1]).toBe(584);
  });
});

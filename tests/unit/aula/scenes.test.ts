/**
 * REG-978 piano 006, fase 4 — le scene animate delle figure del quiz.
 * Ogni scena si costruisce, ogni passo muove veicoli che esistono, e la
 * geometria degli incroci classifica bene le svolte (guida a destra).
 */

import { allSceneSpecs, buildScene, sceneFor, sceneKeysForText, stepCars, stateAt } from "@/lib/aula/scenes";
import { route, armCore, emptyCorner, samplePath, pointAt, type Arm } from "@/lib/aula/scene-geometry";

const CROSS: Arm[] = [{ at: 0 }, { at: 90 }, { at: 180 }, { at: 270 }];

describe("geometria degli incroci", () => {
  it("con quattro bracci a 90° l'incrocio è largo quanto la strada", () => {
    expect(armCore(CROSS, 0)).toBeCloseTo(120);
  });

  it("chi scende dall'alto sta sulla corsia a sinistra dello schermo (guida a destra)", () => {
    expect(route({ arms: CROSS, from: 90, to: 270 }).d.startsWith("M440 ")).toBe(true);
    expect(route({ arms: CROSS, from: 270, to: 90 }).d.startsWith("M560 ")).toBe(true);
  });

  it("classifica le svolte", () => {
    expect(route({ arms: CROSS, from: 90, to: 180 }).turn).toBe("right");
    expect(route({ arms: CROSS, from: 90, to: 0 }).turn).toBe("left");
    expect(route({ arms: CROSS, from: 180, to: 0 }).turn).toBe("straight");
    expect(route({ arms: CROSS, from: 270, to: 0 }).turn).toBe("right");
  });

  it("chi svolta a sinistra si ferma oltre la linea d'arresto, a metà curva", () => {
    const r = route({ arms: CROSS, from: 90, to: 0 });
    expect(r.center).toBeGreaterThan(r.stopLine);
  });

  it("la figura va nell'angolo più lontano dai bracci", () => {
    expect(emptyCorner(CROSS)).toBe("br");
    expect(emptyCorner([{ at: 90 }, { at: 180 }, { at: 0 }, { at: 231 }, { at: 301 }])).toMatch(/^t/);
  });
});

describe("scene delle figure", () => {
  const specs = allSceneSpecs();

  it("ci sono le figure previste e non quelle dubbie", () => {
    const ids = specs.map((s) => s.id);
    for (const id of ["637", "643", "617", "615", "642", "647", "646", "608", "662", "008", "912", "913", "029"]) {
      expect(ids).toContain(id);
    }
    for (const id of ["614", "638", "654", "665", "667", "668", "669"]) expect(ids).not.toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(specs.map((s) => [s.id, s] as const))("la scena %s si costruisce e i passi sono coerenti", (_id, spec) => {
    const scene = buildScene(spec);
    const ids = new Set(scene.cars.map((c) => c.id));
    expect(scene.steps.length).toBeGreaterThan(0);
    scene.steps.forEach((step, i) => {
      expect(step.text.length).toBeGreaterThan(5);
      for (const id of stepCars(step)) expect(ids.has(id)).toBe(true);
      // Un passo senza veicoli cambia qualcosa: lo stato o, nella pianta, la zona che si accende.
      const lights = scene.board.kind === "plan" && scene.board.zones.some((z) => z.step === i + 1);
      if (!stepCars(step).length && !lights) expect(step.state).toBeDefined();
    });
    // Pianta: ogni zona si accende in un passo che esiste.
    if (scene.board.kind === "plan") for (const z of scene.board.zones) expect(z.step).toBeLessThanOrEqual(scene.steps.length);
    // Ogni veicolo che si muove parte da un tracciato valido.
    for (const c of scene.cars) expect(c.path).toMatch(/^M-?\d/);
    // Chi si ferma a metà poi riparte: nessun veicolo resta fermo dentro l'incrocio alla fine.
    const last = new Map<string, boolean>();
    for (const step of scene.steps) for (const id of stepCars(step)) last.set(id, step.stopAt !== undefined);
    // Il pallone (argomento 11) finisce con le auto ferme: la lezione si chiude lì («puoi fermarti»).
    if (spec.board.kind !== "street" && !spec.endStopped) for (const [, stopped] of last) expect(stopped).toBe(false);
  });

  it("sceneFor cerca per chiave della figura", () => {
    expect(sceneFor("quiz/images/643.gif")?.id).toBe("643");
    expect(sceneFor("quiz/images/614.gif")).toBeNull();
  });

  it("il passaggio a livello: barriere giù col treno, su prima di ripartire", () => {
    const s = sceneFor("quiz/images/008.gif")!;
    expect(stateAt(s, 0)).toEqual({ lights: false, barriers: false });
    expect(stateAt(s, 2)).toEqual({ lights: true, barriers: true });
    expect(stateAt(s, 4)).toEqual({ lights: false, barriers: false });
  });
});

describe("le curve come nelle scene approvate", () => {
  it("svolta a destra stretta (raggio 60) e a sinistra larga (raggio 180)", () => {
    expect(route({ arms: CROSS, from: 90, to: 180 }).d).toContain("A60 60 0 0 1");
    expect(route({ arms: CROSS, from: 270, to: 180 }).d).toContain("A180 180 0 0 0");
  });
});

describe("nessuno scontro", () => {
  /** Distanza minima tra i centri: due macchine affiancate su corsie vicine stanno a 60. */
  const MIN = 52;
  const specs = allSceneSpecs().filter((s) => s.board.kind === "junction");

  it.each(specs.map((s) => [s.id, s] as const))("scena %s: chi si muove non passa sopra gli altri", (_id, spec) => {
    const scene = buildScene(spec);
    const samples = Object.fromEntries(scene.cars.map((c) => [c.id, samplePath(c.path)]));
    const total = (id: string) => samples[id][samples[id].length - 1].len;
    const target = (id: string, s: (typeof scene.steps)[number]) => {
      const c = scene.cars.find((x) => x.id === id)!;
      if (s.stopAt === "center") return c.center!;
      if (typeof s.stopAt === "number") return s.stopAt;
      return total(id);
    };
    const pos: Record<string, number> = Object.fromEntries(scene.cars.map((c) => [c.id, 0]));
    const inBoard = (p: { x: number; y: number }) => p.x > -40 && p.x < 1040 && p.y > -40 && p.y < 1040;
    for (const step of scene.steps) {
      const movers = stepCars(step);
      const from = Object.fromEntries(movers.map((id) => [id, pos[id]]));
      const to = Object.fromEntries(movers.map((id) => [id, target(id, step)]));
      for (let f = 0; f <= 1.0001; f += 0.02) {
        const at = (id: string) =>
          pointAt(samples[id], movers.includes(id) ? from[id] + (to[id] - from[id]) * f : pos[id]);
        for (const m of movers) {
          const pm = at(m);
          if (!inBoard(pm)) continue;
          for (const o of scene.cars) {
            if (o.id === m || (pos[o.id] >= total(o.id) - 1 && !movers.includes(o.id))) continue;
            const po = at(o.id);
            if (!inBoard(po)) continue;
            const d = Math.hypot(pm.x - po.x, pm.y - po.y);
            if (d < MIN) throw new Error(`${m} tocca ${o.id} al passo «${step.text.slice(0, 30)}…» (${d.toFixed(0)})`);
          }
        }
      }
      for (const id of movers) pos[id] = to[id];
    }
  });
});

describe("posto della figura", () => {
  it("con tutti gli angoli occupati va al centro di un lato libero", () => {
    expect(emptyCorner([{ at: 70 }, { at: 135 }, { at: 225 }, { at: 315 }])).toBe("b");
  });
});

describe("scene legate a un paragrafo (argomento 11)", () => {
  // Frasi della lezione di Reglo sul DB dev, 17/12/2026.
  const PALLONE =
    "Se in centro abitato vedi un pallone rotolare sulla carreggiata, pensa che dietro può arrivare di corsa un bambino.";
  const PRECEDENZA =
    "Quindi anche con il diritto di precedenza hai l’obbligo di moderare la velocità quando attraversi un incrocio.";

  it("compaiono dopo la frase giusta, anche con apostrofi e spazi diversi", () => {
    expect(sceneKeysForText(11, [PALLONE])).toEqual(["scena:11-pallone"]);
    expect(sceneKeysForText(11, ["intro", PRECEDENZA.replace(/ /g, "  ")])).toEqual(["scena:11-precedenza"]);
    expect(sceneFor("scena:11-pallone")?.board.kind).toBe("street");
  });

  it("non compaiono se il testo è cambiato o in un altro argomento", () => {
    expect(sceneKeysForText(11, ["Se vedi una palla, frena."])).toEqual([]);
    expect(sceneKeysForText(14, [PALLONE, PRECEDENZA])).toEqual([]);
  });

  it("le scene delle figure restano legate alla figura", () => {
    expect(sceneKeysForText(14, ["Avvicinandosi a un incrocio, i conducenti devono usare la massima prudenza"])).toEqual([]);
    expect(sceneFor("quiz/images/643.gif")?.id).toBe("643");
  });
});

import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import { topicCoverScene } from "@/lib/aula/topic-covers";
import { absoluteUrl, figureMedia, isCompositeFigure, sceneCoverPath } from "@/lib/quiz/figure-media";

/**
 * Piano 010 — figure per l'app: URL assoluti, riquadro del web, miniature
 * delle scene pre-renderizzate per ogni tema che può usarle.
 */
const ORIGIN = "https://app.reglo.it";

describe("figureMedia", () => {
  it("rende assoluti i percorsi relativi (spie colorate) e lascia stare gli URL pieni", () => {
    expect(absoluteUrl("/aula/spie/695.png", ORIGIN)).toBe("https://app.reglo.it/aula/spie/695.png");
    expect(absoluteUrl("https://cdn.example/quiz/images/001.gif", ORIGIN)).toBe("https://cdn.example/quiz/images/001.gif");
    expect(figureMedia(null, ORIGIN)).toBeNull();
    expect(figureMedia("/aula/spie/695.png", ORIGIN)!.key).toBe("aula/spie/695.png");
    expect(figureMedia("https://pub.r2.dev/quiz/images/550.gif?x=1", ORIGIN)!.key).toBe("quiz/images/550.gif");
  });

  it("porta il riquadro del web e il flag composta", () => {
    const trim = JSON.parse(readFileSync(join(__dirname, "../../../lib/quiz/figure-trim.json"), "utf8")) as Record<
      string,
      number[]
    >;
    const n = Object.keys(trim)[0];
    const m = figureMedia(`https://cdn.example/quiz/images/${n}.gif`, ORIGIN)!;
    expect(m.crop).toEqual(trim[n]);
    expect(m.composite).toBe(isCompositeFigure(m.url));
    expect(figureMedia("https://cdn.example/quiz/images/zzz.png", ORIGIN)!.crop).toBeNull();
  });
});

describe("miniature-scena per l'app", () => {
  const ROOT = join(__dirname, "../../../content/quiz-theory/topics");
  const scenes = new Set(
    readdirSync(ROOT)
      .filter((f) => /^ch\d+\.json$/.test(f))
      .flatMap((f) => {
        const t = JSON.parse(readFileSync(join(ROOT, f), "utf8")) as { chapterNumber: number; topics: { slug: string }[] };
        return t.topics.map((x) => topicCoverScene(t.chapterNumber, x.slug));
      })
      .filter((k): k is string => !!k && k.startsWith("scena:")),
  );

  it.each([...scenes].sort())("%s ha la sua immagine (rilancia scripts/aula/render-scene-covers.cjs)", (key) => {
    const path = sceneCoverPath(key);
    expect(path).not.toBeNull();
    expect(existsSync(join(__dirname, "../../../public", path!))).toBe(true);
  });
});

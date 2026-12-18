import { parseResume, resumeHref } from "@/lib/aula/resume";

const base = { chapterNumber: 99, chapterTitle: "Strada", tema: "incroci", title: "Incroci", slide: 5, total: 20, savedAt: 1_000 };

describe("Aula: Riprendi", () => {
  it("legge una posizione valida", () => {
    expect(parseResume(JSON.stringify(base), 2_000)).toEqual({ ...base, format: "testo" });
  });
  it("tutto l'argomento: tema nullo", () => {
    expect(parseResume(JSON.stringify({ ...base, tema: undefined }), 2_000)?.tema).toBeNull();
  });
  it("niente se la presentazione è finita, scaduta o rovinata", () => {
    expect(parseResume(JSON.stringify({ ...base, slide: 20 }), 2_000)).toBeNull();
    expect(parseResume(JSON.stringify(base), 1_000 + 15 * 24 * 3600 * 1000)).toBeNull();
    expect(parseResume("{", 2_000)).toBeNull();
    expect(parseResume(JSON.stringify({ slide: 3 }), 2_000)).toBeNull();
    expect(parseResume(null)).toBeNull();
  });
  it("argomento passato alla lezione in aula: la posizione della presentazione di prima non vale", () => {
    const old = { ...base, chapterNumber: 2 };
    expect(parseResume(JSON.stringify(old), 2_000)).toBeNull();
    expect(parseResume(JSON.stringify({ ...old, format: "testo" }), 2_000)).toBeNull();
    expect(parseResume(JSON.stringify({ ...old, format: "lezione" }), 2_000)?.format).toBe("lezione");
  });
  it("link alla slide giusta", () => {
    expect(resumeHref("/it/aula", base)).toBe("/it/aula/presenta/99?tema=incroci&slide=5");
    expect(resumeHref("/it/aula", { ...base, tema: null })).toBe("/it/aula/presenta/99?slide=5");
  });
});

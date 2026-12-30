import { viewOf } from "@/components/aula-v2/lesson/view-of";

describe("viewOf: capitolo e tema aperti in Aula (segnale POST chapter)", () => {
  it("pagina del tema: capitolo e slug", () => {
    expect(viewOf("/argomenti/3/temi/curva-pericolosa", null)).toMatchObject({
      view: { kind: "chapter" },
      chapterNumber: 3,
      themeSlug: "curva-pericolosa",
    });
    expect(viewOf("/argomenti/3/temi/segnali%20vari", null).themeSlug).toBe("segnali vari");
  });

  it("pagina del capitolo: nessun tema", () => {
    expect(viewOf("/argomenti/3", null)).toMatchObject({ chapterNumber: 3, themeSlug: null });
  });

  it("presentazione di un tema (?tema=) o del capitolo intero", () => {
    expect(viewOf("/presenta/3?tema=curva-pericolosa&slide=2", 2)).toMatchObject({
      view: { kind: "present", slide: 2 },
      chapterNumber: 3,
      themeSlug: "curva-pericolosa",
    });
    expect(viewOf("/presenta/3?slide=4", 4)).toMatchObject({ chapterNumber: 3, themeSlug: null });
  });

  it("fuori dai capitoli: niente capitolo né tema", () => {
    expect(viewOf("/lezione", null)).toMatchObject({ chapterNumber: null });
    expect(viewOf("/lezione", null).themeSlug ?? null).toBeNull();
  });
});

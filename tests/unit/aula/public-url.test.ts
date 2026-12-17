import { aulaJoinLabel, aulaJoinUrl, aulaPublicOrigin } from "@/lib/aula/public-url";

describe("Aula: indirizzo pubblico del quiz in classe", () => {
  it("in produzione usa l'URL pubblico, non l'host da cui si apre la console", () => {
    const o = aulaPublicOrigin("https://app.reglo.it", "http://127.0.0.1:3637");
    expect(aulaJoinUrl(o, "ABC234")).toBe("https://app.reglo.it/aula-live/ABC234");
    expect(aulaJoinLabel(o)).toBe("app.reglo.it/aula-live");
  });
  it("toglie la barra finale", () => {
    expect(aulaPublicOrigin("https://app.reglo.it/", "x")).toBe("https://app.reglo.it");
  });
  it("in sviluppo (URL locale o assente) usa l'origine della pagina", () => {
    expect(aulaPublicOrigin("http://localhost:3000", "http://127.0.0.1:3637")).toBe("http://127.0.0.1:3637");
    expect(aulaPublicOrigin(undefined, "http://192.168.1.5:3637")).toBe("http://192.168.1.5:3637");
  });
});
